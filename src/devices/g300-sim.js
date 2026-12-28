// A pretend G300 with the WebHID surface of the real one's second interface. It refuses every report and value that
// the sources in g300.js don't describe, and corrupts a profile if it is disturbed mid-save. That last part is seen on
// the G600; nobody has checked the G300, so assume the worst.
import { fromHex } from '../protocol.js';

const IDS = [0xf3, 0xf4, 0xf5];
// Factory settings listed in RatSlap's G300s_Default_Configuration.txt, encoded by hand.
export const sampleProfiles = () => [
  'f30603' + '0284060a40' + '010000020000030000040000050000' + '000100' + '000400' + '0d0000' + '0c0000',
  'f40700' + '0284060a02' + '010000020000030000040000050000' + '0b0000' + '0a0000' + '0d0000' + '0e0000',
  'f50403' + '8404040440' + '010000020000030000040000050000' + '000106' + '000119' + '0d0000' + '00011b',
].map(fromHex);

function check(b) { // b includes the ID
  const levels = [...b.slice(3, 7)];
  if (b.length !== 35) throw new Error('stall: size');
  if (b[2] > 3) throw new Error('stall: rate');
  if (levels.some(v => (v & 0x7f) > 10) || levels.filter(v => v & 0x80).length !== 1) throw new Error('stall: dpi');
  if (!(b[7] & 0x40) && (b[7] & 0x0f) > 10) throw new Error('stall: dpi shift');
}

export class SimulatedG300 {
  vendorId = 0x046d; productId = 0xc246; productName = 'Simulated G300'; opened = false;
  // The usage page is a guess borrowed from the G600; nothing depends on it.
  collections = [{ usagePage: 0xff80, usage: 0x80, children: [], inputReports: [], outputReports: [], featureReports: [0xf0, 0xf1, 0xf2, ...IDS].map(reportId => ({ reportId })) }];
  log = []; active = 0; level = 1; busyUntil = 0; saving = null;
  constructor({ busyMs = 20, profiles = sampleProfiles(), withId = true } = {}) { this.busyMs = busyMs; this.withId = withId; this.mem = profiles.map(p => p.slice()); }
  async open() { this.opened = true; }
  async close() { this.opened = false; }
  #hit() {
    if (!this.opened) throw new Error('not open');
    if (Date.now() < this.busyUntil && this.saving !== null) { this.mem[this.saving].copyWithin(5, 4, 34); this.corrupted = true; this.saving = null; }
  }
  async receiveFeatureReport(id) {
    this.#hit();
    const i = IDS.indexOf(id);
    if (id !== 0xf0 && i < 0) throw new Error('stall: unknown report');
    const b = id === 0xf0 ? Uint8Array.of(id, (this.active << 4) | (this.level << 1), 0, 0) : this.mem[i];
    return new DataView(b.slice(this.withId ? 0 : 1).buffer);
  }
  async sendFeatureReport(id, data) {
    this.#hit();
    this.log.push([id, ...data]);
    if (id === 0xf0) {
      const slot = (data[0] >> 4) & 7;
      if (data.length !== 3 || (data[0] & 0x8f) !== 0x80 || slot > 2 || data[1] || data[2]) throw new Error('stall: command');
      this.active = slot;
      this.level = [...this.mem[slot].slice(3, 7)].findIndex(v => v & 0x80);
      return;
    }
    const i = IDS.indexOf(id), b = Uint8Array.of(id, ...data);
    if (i < 0) throw new Error('stall: unknown report');
    check(b);
    if (i === this.active) this.wroteActive = true;
    this.mem[i] = b; this.saving = i; this.busyUntil = Date.now() + this.busyMs;
  }
}
