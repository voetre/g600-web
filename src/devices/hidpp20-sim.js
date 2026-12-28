// A pretend HID++ 2.0 gaming mouse with the same WebHID surface. Refuses whatever a real one could: bad checksums, writes out of order,
// sectors that don't exist, writing while software is in control. Replies are shaped like the recordings named in hidpp20-profile.js.
import { VENDOR_ID } from '../protocol.js';
import { crc16, withCrc } from './hidpp20-profile.js';

const ERR = { value: 2, hardware: 4, feature: 6, fn: 7 }, FEATURE_AT = 0x0e, ROOT = 0;
// Factory bindings by button count, from the recordings.
const row = (...codes) => codes.flatMap(c => typeof c === 'number' ? [0x90, c, 255, 255] : [0x80, 1, 0, c[0]]), basics = [[1], [2], [4], [8], [16]];
const FACTORY = { 6: row(...basics, 5), 8: row(...basics, 7, 4, 3), 11: row(...basics, 7, 4, 3, 10, 2, 1), 12: row(...basics, [8], [16], 4, 3, 1, 2, 10) };

export class SimulatedHidpp20 {
  opened = false; log = []; mode = 1; current = [0, 1]; dpi = 1; writing = null; listeners = new Set(); silent = false; refuse = null; noise = false; corrupt = null; cutAfter = 0;
  /** desc: [format, profiles, built-in profiles, buttons, sectors, sector size]. empty: profiles that were never set up. */
  constructor({ productId, name, desc: [format, count, romCount, buttons, sectors, size], lights = [], empty = [], enabled = [0] }) {
    this.vendorId = VENDOR_ID; this.productId = productId; this.productName = `Simulated ${name}`;
    const report = (reportId, n) => ({ reportId, items: [{ reportSize: 8, reportCount: n }] }), both = [report(0x10, 6), report(0x11, 19)];
    this.collections = [{ usagePage: 0xff00, usage: 1, inputReports: [both[0]], outputReports: [both[0]] }, { usagePage: 0xff00, usage: 2, inputReports: [both[1]], outputReports: [both[1]] }];
    this.desc = [1, format, 1, count, romCount, buttons, sectors, size >> 8, size & 255, 0x0a, 1]; this.size = size; this.sectors = sectors;
    this.rom = new Map(); this.mem = new Map();
    for (let s = 0; s < sectors; s++) this.mem.set(s, new Uint8Array(size));
    const make = n => {
      const b = new Uint8Array(size).fill(0xff), dpi = [400, 800, 1600, 3200, 0].flatMap(v => [v & 255, v >> 8]);
      b.set([1, 1, 0, ...dpi]); b.set(FACTORY[buttons], 32);
      const led = [[0x0a, 0, 0xdc, 0xff, 0x1f, 0x40, 0, 0, 0, 0, 0], [1, 255, 80, 48, 0, 0, 0, 0, 0, 0, 0], [3, 0, 0, 0, 0, 0, 0x1f, 0x40, 0, 0, 0]][n % 3];
      if (format > 1) for (const o of lights.length ? [208, 219, 230, 241] : [208, 219]) b.set(led, o);
      return b;
    };
    for (let i = 0; i < romCount; i++) this.rom.set(0x101 + i, make(i));
    const dir = new Uint8Array(size).fill(0xff); for (let i = 0; i < count; i++) dir.set([0, i + 1, enabled.includes(i) ? 1 : 0, 0], i * 4); dir.set([255, 255, 0, 0], count * 4);
    this.mem.set(0, withCrc(dir));
    for (let i = 0; i < count; i++) if (!empty.includes(i)) this.mem.set(i + 1, withCrc(make(i)));
    if (count < 2) { const b = this.mem.get(1); b.set([0x90, 0x0b, 255, 255], 32 + 4 * (buttons - 1)); b.set([0x80, 2, 1, 6], 96 + 4 * 3); this.mem.set(1, withCrc(b)); }
  }
  async open() { this.opened = true; this.writing = null; }
  async close() { this.opened = false; }
  addEventListener(type, f) { if (type === 'inputreport') this.listeners.add(f); }
  removeEventListener(type, f) { this.listeners.delete(f); }
  #emit(bytes, reportId = 0x11) { const b = new Uint8Array(reportId === 0x11 ? 19 : 6); b.set(bytes); setTimeout(() => { if (this.opened) for (const f of this.listeners) f({ reportId, device: this, data: new DataView(b.buffer) }); }, 0); }

  async sendReport(reportId, data) {
    if (!this.opened) throw new Error('not open');
    if (reportId !== 0x11 || data.length !== 19) throw new Error('Failed to write the report.');
    const [index, feature, address] = data, p = [...data.subarray(3)], fn = address >> 4; this.log.push([feature, fn, ...p]);
    if (index !== 0xff || !(address & 15)) throw new Error('bad header');
    if (this.noise) { this.#emit([0xff, feature, 0x10, 0, 2]); this.#emit([0xff, feature, address ^ 3, 9, 9]); this.#emit([1, feature, address, 9, 9]); this.#emit([0xff, 0x41, 0, 0], 0x10); }
    if (this.silent) return;
    let out; try { if (this.refuse?.(feature, fn, p)) throw 5; out = feature === ROOT ? this.#root(fn, p) : feature === FEATURE_AT ? this.#onboard(fn, p) : this.#no(ERR.feature); }
    catch (code) { if (typeof code !== 'number') throw code; this.lastError = [fn, code]; return this.#emit([0xff, 0xff, feature, address, code]); }
    this.#emit([0xff, feature, address, ...out]);
  }
  #no(code) { throw code; }
  #root(fn, p) { return fn === 0 ? [p[0] === 0x81 && p[1] === 0 ? FEATURE_AT : 0, 0, 0] : fn === 1 ? [4, 2, p[2]] : this.#no(ERR.fn); }
  #onboard(fn, p) {
    const at = p[0] << 8 | p[1], offset = p[2] << 8 | p[3], w = this.writing;
    if (w && fn !== 7 && fn !== 8) { this.writing = null; this.#no(ERR.value); } // anything else in the middle of a write
    switch (fn) {
      case 0: return this.desc;
      case 1: if (p[0] !== 1 && p[0] !== 2) this.#no(ERR.value); this.mode = p[0]; return [];
      case 2: return [this.mode];
      case 3: if (this.mode !== 1 || p[0] || !p[1] || p[1] > this.desc[3]) this.#no(ERR.value); this.current = [0, p[1]]; return [];
      case 4: return this.current;
      case 5: { const s = (at & 0x100 ? this.rom : this.mem).get(at); if (!s || offset > this.size - 16) this.#no(ERR.value); return [...s.subarray(offset, offset + 16)]; }
      case 6: if (this.mode !== 1 || !this.mem.has(at) || offset || (p[4] << 8 | p[5]) !== this.size) this.#no(ERR.value); this.writing = { at, data: [] }; return [];
      case 7: if (!w || w.data.length >= this.size) this.#no(ERR.value); w.data.push(...p);
        // Unplugged after this many blocks: the new part is stored, the rest is erased, and no reply comes. A guess at what a real one leaves behind.
        if (this.cutAfter && w.data.length >= this.cutAfter * 16) { const b = new Uint8Array(this.size).fill(0xff); b.set(w.data); this.mem.set(w.at, b); this.cutAfter = 0; this.opened = false; throw new Error('The device was disconnected.'); }
        return [0, Math.ceil(w.data.length / 16)];
      case 8: {
        this.writing = null; if (!w || w.data.length < this.size) this.#no(ERR.value);
        const b = Uint8Array.from(w.data.slice(0, this.size)); if (crc16(b.subarray(0, -2)) !== (b.at(-2) << 8 | b.at(-1))) this.#no(ERR.hardware);
        this.corrupt?.(b); this.mem.set(w.at, b); return [];
      }
      case 11: return [this.dpi];
      case 12: if (p[0] > 4) this.#no(ERR.value); this.dpi = p[0]; return [];
      default: return this.#no(ERR.fn);
    }
  }
}
