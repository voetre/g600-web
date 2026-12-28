// A pretend HID++ 1.0 mouse: RAM, flash that only clears bits until erased, numbered packets, and pulling the cable at any point.
// Behaviour follows the sources listed in hidpp10.js. Anything a real mouse is not known to accept is refused and noted in `faults`.
import { seal, PAGE_SIZE, crcOk } from './hidpp10-profile.js';

const text = s => [...s].flatMap(c => [c.charCodeAt(0), 0]);
const LEDS = [[0x22, 0x11], [0x22, 0x12], [0x22, 0x22], [0x12, 0x22], [0x12, 0x21]];
const SHARED = [[0x81, 1, 0], [0x81, 2, 0], [0x81, 4, 0], [0x81, 8, 0], [0x81, 16, 0]], TILT = [[0x83, 1, 0], [0x83, 2, 0]], DPI = [[0x83, 4, 0], [0x83, 8, 0]], OFF = [0x8f, 0, 0];

/** Laid out as LGS leaves it: profile, "LGS02", names, 0xff, checksum ([CV] memory.md; [#1316] and [#979] show real ones). */
export function samplePage(spec, slot) {
  const { fmt, sensor: s } = spec, b = new Uint8Array(PAGE_SIZE).fill(0xff); b.fill(0, 0, fmt.size + 425);
  if (fmt.color !== null) b.set([...[[255, 0, 0], [0, 120, 255], [0, 255, 80], [255, 160, 0], [160, 0, 255]][slot], fmt.wide ? 0x80 : 0], 0);
  [400, 800, 1600, 2400, 3200].forEach((v, i) => { const o = fmt.modes + i * fmt.mode, raw = s.toRaw(v); for (const a of fmt.axes) if (fmt.wide) b.set([raw >> 8, raw & 255], o + a); else b[o + a] = raw; b.set(LEDS[i], o + fmt.leds); });
  if (fmt.wide) b.set([1, 1, 0x10, 0x10, 1], 34);
  else if (fmt.color === null) b.set([1, 0x80, 1, 0x10, 1, 1, 0x2c, 2, 0x58, 0x64, 0xff, 0xbc, 0, 9, 0x31], 20); // [LR] _hidpp10_profile_700_unknown1/2
  else b.set([1, 0x21, 0xa2, 1], 19); // [CV] profile/g9.md
  const macro = [7, slot * 8, 0], key = k => [0x82, 0, k];
  const rows = spec.g700 ? [...SHARED, key(0x3a), [0x82, 1, 6], macro, ...DPI, [0x83, 0x11, 0], ...TILT] : [...SHARED, spec.home ? macro : OFF, ...TILT, ...DPI, OFF, OFF, OFF];
  rows.slice(0, fmt.slots).forEach((r, i) => b.set(r, fmt.buttons + i * 3));
  if (!spec.g700 && !spec.home) b.set(macro, fmt.buttons + 4 * 3);
  b.set([...text('LGS02').filter((_, i) => i % 2 === 0), ...text(`Profile ${slot + 1}`)], fmt.size);
  return seal(b);
}
export function sampleMemory(spec) {
  const flash = Array.from({ length: 19 }, () => new Uint8Array(PAGE_SIZE).fill(0xff)), dir = new Uint8Array(PAGE_SIZE).fill(0xff), pages = spec.home ? [spec.home] : [2, 3, 4, 5, 6];
  flash[0] = new Uint8Array(PAGE_SIZE); // RAM is all zero after plugging in
  pages.forEach((p, i) => { flash[p] = samplePage(spec, i); dir.set([p, 0, (7 << i >> 2) & 7], i * 3); }); flash[1] = seal(dir); // light bits: [LR] hidpp10_write_profile_directory
  const m = new Uint8Array(PAGE_SIZE).fill(0xff); for (let i = 0; i < 5; i++) m.set([0x20, 4 + i, 0x21, 4 + i, 0xff], i * 16); flash[7] = seal(m); // press and release a key, end
  return flash;
}

export class SimulatedHidpp10 extends EventTarget {
  vendorId = 0x046d; opened = false; plugged = true;
  faults = []; log = []; chatter = 0; seq = 0;
  /** `on(step, count)` may return 'unplug', 'half' (unplug partway), 'error' or 'silent'. Steps: get, set, read, upload, erase, copy. */
  constructor(spec, { pid = spec.pids[0], mem = sampleMemory(spec), delay = 0, on = () => {} } = {}) {
    super(); this.spec = spec; this.productId = pid; this.productName = `Simulated ${spec.name}`; this.mem = mem; this.delay = delay; this.on = on; this.steps = {};
    const reports = ids => ids.map(reportId => ({ reportId }));
    this.collections = [{ usagePage: 1, usage: 6, outputReports: [] }, { usagePage: 0xff00, usage: 1, inputReports: reports([0x10]), outputReports: reports([0x10]) }, { usagePage: 0xff00, usage: 2, inputReports: reports([0x11]), outputReports: reports([0x11]) }];
    const kept = new Map(); this.journal = { get: k => kept.get(k), set: (k, v) => kept.set(k, structuredClone(v)), delete: k => kept.delete(k) }; // never the browser's own
    this.saved = 0; this.power();
  }
  /** What plugging in does. A one-profile mouse starts from its fixed page and counts from page 2 ([#282]); the others remember their choice. */
  power() { this.mem[0].fill(0); this.seq = 0; this.busy = false; this.block = null; this.active = this.spec.home ? this.spec.home - 2 : this.saved; this.running = this.load(this.active, Boolean(this.spec.home)); }
  load(i, fixed) { if (i === 'factory' || (!fixed && !crcOk(this.mem[1]))) return null; const page = fixed ? this.spec.home : this.mem[1][i * 3]; return this.mem[page]?.slice() ?? null; }
  replug() { this.plugged = true; this.opened = false; this.power(); }
  unplug() { this.plugged = this.opened = false; this.dispatchEvent(new Event('unplugged')); }
  async open() { if (!this.plugged) throw new Error('Failed to open the device'); this.opened = true; }
  async close() { this.opened = false; }

  #emit(reportId, bytes) {
    const send = (id, b) => { if (!this.opened) return; const e = new Event('inputreport'); e.reportId = id; e.data = new DataView(Uint8Array.from(b).buffer); this.dispatchEvent(e); };
    setTimeout(() => {
      if (this.chatter++ % 7 === 3) { send(0x01, [0, 0, 0, 0, 0, 0]); send(0x10, [0, 0x0d, 0x2a, 0, 0, 0]); } // key reports and notices arrive in between, as in [#1316]
      this.busy = false; send(reportId, bytes);
    }, this.delay);
  }
  #short(...b) { const out = new Uint8Array(6); out.set([0, ...b]); this.#emit(0x10, out); }
  #refuse(cmd, reg, code, why) { if (why) this.faults.push(why); this.#short(0x8f, cmd, reg, code); }
  /** Flash can only turn ones into zeros until it is erased. */
  #program(page, at, data) { data.forEach((v, i) => { if (page === 0) { if (at + i < 400) this.mem[0][at + i] = v; } else this.mem[page][at + i] &= v; }); }

  async sendReport(id, data) {
    if (!this.opened || !this.plugged) throw new Error('Failed to write the report.');
    const b = new Uint8Array(data), [dev, cmd, reg, ...p] = b;
    if (b.length !== { 0x10: 6, 0x11: 19 }[id]) { this.faults.push('wrong report size'); throw new Error('Failed to write the report.'); }
    if (this.busy) this.faults.push('sent before the last answer'); this.busy = true;
    this.log.push([id, ...b]); if (dev !== 0) { this.faults.push('wrong device index'); return; }
    const flash = cmd === 0x82 && reg === 0xa0, step = cmd === 0x92 || cmd === 0x93 ? 'upload' : flash ? { 2: 'erase', 3: 'copy' }[p[0]] : { 0x80: 'set', 0x81: 'get', 0x83: 'read' }[cmd];
    const act = this.on(step, this.steps[step] = (this.steps[step] ?? 0) + 1, this);
    if (act === 'unplug') { this.unplug(); return; }
    if (act === 'silent') { this.busy = false; return; }
    if (act === 'error') return this.#refuse(cmd, reg, 7);
    if (step === 'upload') return this.#upload(b);
    if (id !== (cmd === 0x82 ? 0x11 : 0x10)) return this.#refuse(cmd, reg, 1, 'wrong report for this command');
    if (cmd === 0x83 && reg === 0xa2) return p[0] >= this.mem.length || p[1] > 0xf8 ? this.#refuse(cmd, reg, 0x0b, 'read outside memory') : this.#emit(0x11, [0, cmd, reg, ...this.mem[p[0]].subarray(p[1] * 2, p[1] * 2 + 16)]);
    if (cmd === 0x80 && reg === 0xa1) { if (p[0] !== 1) return this.#refuse(cmd, reg, 3, 'bad sequence reset'); this.seq = 0; return this.#short(cmd, reg); }
    if (reg === 0x0f && cmd === 0x81) return this.#short(cmd, reg, this.active === 'factory' ? 0xff : 0, this.active === 'factory' ? 0 : this.active);
    if (reg === 0x0f && cmd === 0x80) {
      if (p[0] !== 0 && p[0] !== 0xff) return this.#refuse(cmd, reg, 3, 'unknown way to pick a profile');
      if (p[0] === 0 && this.mem[1][p[1] * 3] === 0xff) return this.#refuse(cmd, reg, 3, 'picked a profile that is not listed');
      this.active = this.saved = p[0] ? 'factory' : p[1]; this.running = this.load(this.active); return this.#short(cmd, reg);
    }
    if (flash) return this.#flash(p, act);
    this.#refuse(cmd, reg, 2, `unexpected command ${cmd.toString(16)} ${reg.toString(16)}`);
  }
  #upload([, cmd, seq, ...p]) {
    if (seq !== this.seq || (cmd === 0x93 && !this.block)) { this.faults.push('bad packet number'); return this.#short(0x50, 2, seq); }
    let data = p;
    if (cmd === 0x92) {
      const size = p[5] << 8 | p[6]; if (p[0] !== 1 || p[1] !== 0 || p[2] * 2 + size > 400) { this.faults.push('upload outside RAM'); return this.#short(0x50, 3, seq); }
      this.block = { at: p[2] * 2, left: size }; data = p.slice(9);
    }
    data = data.slice(0, this.block.left); this.#program(0, this.block.at, data); this.block.at += data.length; if (!(this.block.left -= data.length)) this.block = null;
    this.seq = this.seq + 1 & 255; this.#short(0x50, 1, seq);
  }
  #flash(p, act) {
    const page = p[6], at = p[7] * 2, size = p[10] << 8 | p[11];
    if (page < 2 || page > 16) return this.#refuse(0x82, 0xa0, 0x0b, `touched page ${page}`);
    if (this.running && this.active !== 'factory') this.faults.push('changed flash while a stored profile was in use');
    if (p[0] === 2) { if (act === 'half') { this.mem[page].fill(0xff, 0, 200); this.unplug(); return; } this.mem[page].fill(0xff); return this.#short(0x82, 0xa0); }
    if (p[0] !== 3 || p[2] !== 0 || p[3] * 2 + size > 400 || at + size > PAGE_SIZE) return this.#refuse(0x82, 0xa0, 0x0b, 'bad copy');
    if (this.mem[page].subarray(at, at + size).some(v => v !== 0xff)) this.faults.push('wrote to flash that was not erased');
    this.#program(page, at, this.mem[0].slice(p[3] * 2, p[3] * 2 + (act === 'half' ? 50 : size)));
    if (act === 'half') { this.unplug(); return; }
    this.#short(0x82, 0xa0);
  }
}
