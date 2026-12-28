// A pretend G600 with the same WebHID surface. It corrupts a profile if anything is sent or read mid-save, as the real one can.
import { VENDOR_ID, PRODUCT_ID, USAGE_PAGE, PROFILE_IDS, Profile, fromHex } from './protocol.js';

const row = (mods, keys) => keys.map(k => [0, mods, k]).flat();
function sample(id, rgb, effect, keys) {
  const b = new Uint8Array(154);
  b.set([id, ...rgb, effect, effect ? 4 : 0]); b.set([1, 8, 2, 64, 24, 40, 72], 11); b[24] = 2;
  const top = [1, 0, 0, 2, 0, 0, 3, 0, 0, 4, 0, 0, 5, 0, 0, 0x17, 0, 0, 0, 2, 5, 0x14, 0, 0];
  b.set([...top, ...row(0, keys)], 31); b.set(rgb, 91); b.set([...top, ...row(1, keys)], 94);
  return b;
}
const seq = (from, n = 12) => [...Array(n).keys()].map(i => from + i);
export const sampleProfiles = () => [
  sample(0xf3, [0x3d, 0x9c, 0xff], 0, [...seq(0x1e, 10), 0x2d, 0x2e]),
  sample(0xf4, [0x20, 0xd0, 0x60], 0, [...seq(0x59, 10), 0x56, 0x57]),
  sample(0xf5, [0xff, 0x50, 0x30], 1, seq(0x68)),
].map(b => new Profile(b));

export class SimulatedG600 {
  vendorId = VENDOR_ID; productId = PRODUCT_ID; productName = 'Simulated G600'; opened = false;
  collections = [{ usagePage: USAGE_PAGE, usage: 0x80 }];
  log = []; active = 0; dpi = 1; busyUntil = 0; flagDelay = 0;
  constructor({ busyMs = 20, profiles = sampleProfiles() } = {}) { this.busyMs = busyMs; this.mem = profiles.map(p => p.bytes.slice()); }
  async open() { this.opened = true; }
  async close() { this.opened = false; }
  #hit() { if (Date.now() < this.busyUntil && this.saving != null) { const m = this.mem[this.saving]; m.copyWithin(5, 4, 153); this.corrupted = true; this.saving = null; } }
  async receiveFeatureReport(id) {
    if (!this.opened) throw new Error('not open');
    this.#hit();
    if (id === 0xf0) { const idle = Date.now() >= this.busyUntil; return new DataView(Uint8Array.of(0xf0, (this.active << 4) | (idle ? 8 : 0) | (this.dpi << 1), 0, 0).buffer); }
    const i = PROFILE_IDS.indexOf(id); if (i < 0) throw new Error('stall');
    return new DataView(this.mem[i].slice().buffer);
  }
  async sendFeatureReport(id, data) {
    if (!this.opened) throw new Error('not open');
    this.#hit();
    this.log.push([id, ...data]);
    if (id === 0xf0) { if (data[0] & 0x80) this.active = (data[0] >> 4) & 7; else if (data[0] & 0x40) this.dpi = (data[0] >> 1) & 3; return; }
    const i = PROFILE_IDS.indexOf(id); if (i < 0 || data.length !== 153) throw new Error('stall');
    if (i === this.active) this.wroteActive = true;
    this.mem[i] = Uint8Array.of(id, ...data); this.saving = i; this.busyUntil = Date.now() + this.busyMs;
  }
}
