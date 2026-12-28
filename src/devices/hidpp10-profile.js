// One stored profile of an HID++ 1.0 mouse: a whole 512-byte flash page. Pure functions, no device access.
// Source names in brackets are explained in hidpp10.js.
import { toHex, fromHex, hex, sameBytes } from '../protocol.js';

export const PAGE_SIZE = 512; // [LR] HIDPP10_PAGE_SIZE
const CRC_AT = PAGE_SIZE - 2;

/** CRC-CCITT, start 0xffff, stored high byte first. [LR] hidpp-generic.c hidpp_crc_ccitt, hidpp10_read_page. Checked against real pages in the tests. */
export function crc(bytes) {
  let c = 0xffff;
  for (const b of bytes) { let q = (c >> 8) ^ b; q ^= q >> 4; c = ((c << 8) ^ q ^ (q << 5) ^ (q << 12)) & 0xffff; }
  return c;
}
export const crcOk = page => crc(page.subarray(0, CRC_AT)) === (page[CRC_AT] << 8 | page[CRC_AT + 1]);
export function seal(page) { const out = page.slice(), c = crc(out.subarray(0, CRC_AT)); out[CRC_AT] = c >> 8; out[CRC_AT + 1] = c & 255; return out; }

// Button bindings are 3 bytes, the first being the type: [LR] union _hidpp10_button_binding, [CV] profile.md.
// Here a function's code is those 3 bytes read as one number. A type below 0x80 is no type but the page of a macro.
const MOUSE = 0x81, KEYS = 0x82, SPECIAL = 0x83, MEDIA = 0x84, OFF = 0x8f, PAGE0 = 1 << 24; // PAGE0 keeps the code of 00 xx xx above 0
const TYPES = [MOUSE, KEYS, SPECIAL, MEDIA, OFF];
export const LEFT_CLICK = 0x810100;
const mouse = n => [MOUSE << 16 | (1 << n - 1 & 255) << 8 | 1 << n - 1 >> 8, ['Left click', 'Right click', 'Middle click', 'Back', 'Forward'][n - 1] ?? `Mouse button ${n}`];
const special = (n, name) => [SPECIAL << 16 | n << 8, name], media = (n, name) => [MEDIA << 16 | n, name];
// [CV] profile.md lists what each special does and on which mice it was seen to work; [LR] hidpp10_profiles_specials agrees.
const COMMON = [special(1, 'Scroll left'), special(2, 'Scroll right'), special(4, 'DPI up'), special(8, 'DPI down')];
const SWITCH = [special(0x10, 'Next profile'), special(0x20, 'Previous profile')];
const G700_ONLY = [special(5, 'Cycle DPI up'), special(9, 'Cycle DPI down'), special(0x11, 'Cycle profiles up'), special(0x21, 'Cycle profiles down'), special(3, 'Show battery level')];
const CONSUMER = [media(0xcd, 'Play / pause'), media(0xb5, 'Next track'), media(0xb6, 'Previous track'), media(0xb7, 'Stop'), media(0xe2, 'Mute'), media(0xe9, 'Volume up'), media(0xea, 'Volume down')]; // HID usage tables, consumer page
const MICE = Array.from({ length: 16 }, (_, i) => mouse(i + 1));
const NAMES = new Map([...MICE, ...COMMON, ...SWITCH, ...G700_ONLY, ...CONSUMER]);
export const functionsFor = spec => [...MICE.slice(0, 8), ...COMMON, ...(spec.profiles > 1 ? SWITCH : []), ...(spec.g700 ? G700_ONLY : []), ...CONSUMER].map(([code, name]) => ({ code, name }));

// The level lights on real G500 and G700 mice, lowest level first ([#1316], [#979]; meaning in [CV] profile/g500.md). Used when a level is switched on.
const LEVEL_LEDS = [[0x22, 0x11], [0x22, 0x12], [0x22, 0x22], [0x12, 0x22], [0x12, 0x21]];
const LEVELS = 5; // [LR] PROFILE_NUM_DPI_MODES
const BACKUP = [0x48, 0x10, 1]; // our own tag and version, then product ID, slot and the page

/** Setters change only their own bytes. The checksum follows by itself: `page` is always sealed. */
export class Profile {
  /** `loaded` is the page as first read, for telling which odd values were already there. */
  constructor(spec, slot, page, { pid = spec.pids[0], loaded = page.slice(), intact = crcOk(page), remarks = [] } = {}) {
    if (!(page instanceof Uint8Array) || page.length !== PAGE_SIZE) throw new Error(`A ${spec.name} profile must be ${PAGE_SIZE} bytes`);
    Object.assign(this, { spec, slot, pid, loaded, intact, remarks, bytes: page.slice() });
  }
  static parse(spec, text) {
    const b = fromHex(text), wrong = `Not a ${spec.name} profile`, pid = b[3] << 8 | b[4];
    if (b.length !== 6 + PAGE_SIZE || b[0] !== BACKUP[0] || b[1] !== BACKUP[1] || !spec.pids.includes(pid) || b[5] >= spec.profiles) throw new Error(wrong);
    if (b[2] !== BACKUP[2]) throw new Error('That backup was made by a newer version of this page');
    const p = new Profile(spec, b[5], b.slice(6), { pid }); if (!p.intact) throw new Error(`${wrong}: its checksum is wrong`);
    return p;
  }
  clone() { return new Profile(this.spec, this.slot, this.bytes, this); }
  /** The page as it goes to flash. A page that arrived damaged keeps its wrong checksum. */
  get page() { return this.intact ? seal(this.bytes) : this.bytes.slice(); }
  equals(o) { return this.slot === o.slot && sameBytes(this.page, o.page); }
  toHex() { return toHex([...BACKUP, this.pid >> 8, this.pid & 255, this.slot]) + toHex(this.page); }

  #mode(i) { if (!Number.isInteger(i) || i < 0 || i >= LEVELS) throw new Error('Bad DPI level'); return this.spec.fmt.modes + i * this.spec.fmt.mode; }
  /** Stored numbers for X (and Y) of a level. 16-bit ones are high byte first ([LR] hidpp10_fill_dpi_modes_16). */
  #raw(i, bytes = this.bytes) { const { axes, wide } = this.spec.fmt, o = this.#mode(i); return axes.map(a => wide ? bytes[o + a] << 8 | bytes[o + a + 1] : bytes[o + a]); }
  get dpi() { return Array.from({ length: LEVELS }, (_, i) => { const [x] = this.#raw(i); return x && this.spec.sensor.toDpi(x); }); }
  setDpi(i, v) {
    const { fmt, sensor: s } = this.spec, o = this.#mode(i);
    if (v !== 0 && (!Number.isInteger((v - s.min) / s.step) || v < s.min || v > s.max)) throw new Error(`DPI must be ${s.min}-${s.max} in steps of ${s.step}`);
    if (v === this.dpi[i] && new Set(this.#raw(i)).size === 1) return; // same value: keep the exact number stored
    const raw = v && s.toRaw(v); for (const a of fmt.axes) if (fmt.wide) this.bytes.set([raw >> 8, raw & 255], o + a); else this.bytes[o + a] = raw;
    // An off level is all zero on the G500 ([CV]) but keeps its lights on a real G700 ([#979]) and the G9 ([CV]).
    if (!v && fmt.wide) this.bytes.set([0, 0], o + fmt.leds);
    if (v && !this.bytes[o + fmt.leds] && !this.bytes[o + fmt.leds + 1]) this.bytes.set(LEVEL_LEDS[i], o + fmt.leds);
  }
  /** Counted from 0: [#979] shows a real G700 at its level index 2 with 2 stored. The top bit has an unknown meaning (LGS sets it in profile 5) and is kept. */
  get defaultDpi() { return this.bytes[this.spec.fmt.def] & 0x7f; }
  set defaultDpi(i) { this.#mode(i); this.bytes[this.spec.fmt.def] = this.bytes[this.spec.fmt.def] & 0x80 | i; }

  get rate() { const ms = this.bytes[this.spec.fmt.rate]; return ms ? Math.round(1000 / ms) : 0; }
  set rate(hz) { if (![1000, 500, 250, 125].includes(hz)) throw new Error('Bad polling rate'); this.bytes[this.spec.fmt.rate] = 1000 / hz; }

  #light(id) { if (id !== 'color' || this.spec.fmt.color === null || this.spec.noLight) throw new Error('This mouse has no such light'); return this.spec.fmt.color; }
  getLight(id) { const o = this.#light(id); return { color: '#' + toHex(this.bytes.subarray(o, o + 3)) }; }
  setLight(id, { color }) { const o = this.#light(id); if (color === undefined) return; if (!/^#[0-9a-f]{6}$/i.test(color)) throw new Error('Bad colour'); this.bytes.set(fromHex(color.slice(1)), o); }

  #at(i) { if (!Number.isInteger(i) || i < 0 || i >= this.spec.fmt.slots) throw new Error('Bad button'); return this.spec.fmt.buttons + i * 3; }
  #read(i, bytes = this.bytes) {
    const o = this.#at(i), [t, a, b] = bytes.subarray(o, o + 3);
    if (t === OFF) return { code: 0, mods: 0, key: 0 };
    if (t === KEYS) return { code: 0, mods: a, key: b };
    return { code: t << 16 | a << 8 | b || PAGE0, mods: 0, key: 0 };
  }
  #layer(l) { if (l !== 'normal') throw new Error('This mouse has no G-Shift layer'); }
  getButton(layer, i) { this.#layer(layer); return this.#read(i); }
  setButton(layer, i, { code = 0, mods = 0, key = 0 }) {
    this.#layer(layer); const o = this.#at(i), now = this.#read(i);
    for (const v of [mods, key]) if (!Number.isInteger(v) || v < 0 || v > 255) throw new Error('Bad button value');
    if (now.code === code && now.mods === mods && now.key === key) return;
    if (!code) { this.bytes.set(mods || key ? [KEYS, mods, key] : [OFF, 0, 0], o); return; }
    // Macros and anything unknown may only be moved around, never made up.
    if (!this.spec.functions.some(f => f.code === code) && !this.#slots().some(n => this.#read(n, this.loaded).code === code)) throw new Error('Bad button value');
    this.bytes.set([code >> 16 & 255, code >> 8 & 255, code & 255], o);
  }
  #slots() { return Array.from({ length: this.spec.fmt.slots }, (_, i) => i); }
  /** Text for a function, a macro or something unknown. Null for plain keys, which the page words itself. */
  describe({ code }) {
    if (!code) return null;
    const type = code >> 16 & 255, a = code >> 8 & 255, b = code & 255;
    if (NAMES.has(code)) return NAMES.get(code);
    if (type < 0x80) return `Macro (page ${type}, ${a})`;
    if (type === SPECIAL && a === 0x40) return `Switch to profile ${b + 1}`; // [CV] profile.md
    if (type === SPECIAL && NAMES.has(SPECIAL << 16 | a << 8)) return NAMES.get(SPECIAL << 16 | a << 8); // the last byte is an optional extra event
    return type === MEDIA ? `Media key 0x${hex(a)}${hex(b)}` : `Unknown (0x${hex(type)}${hex(a)}${hex(b)})`;
  }
  /** Where this profile's macros start. */
  macros() { return this.#slots().map(i => this.bytes.subarray(this.#at(i), this.#at(i) + 3)).filter(b => b[0] < 0x80).map(([page, offset]) => ({ page, offset })); }

  /** Anything that would leave the mouse hard to use, or shows this page doesn't understand what is stored. Saving is blocked while any exist. */
  problems() {
    const { fmt, sensor, locked, buttons } = this.spec, out = [], raws = Array.from({ length: LEVELS }, (_, i) => this.#raw(i)), on = raws.map(r => r[0] > 0), count = on.filter(Boolean).length;
    if (!this.intact) out.push('This profile’s checksum is wrong, so what is stored can’t be trusted. Restore it with Logitech Gaming Software first.'); // LGS won't overwrite such a page either, [CV] memory.md
    if (this.#slots().some(i => { const t = this.bytes[this.#at(i)]; return t < 2 || (t >= 0x80 && !TYPES.includes(t)); })) out.push('A button holds a kind of setting this page doesn’t know.'); // pages 0 and 1 are RAM and the profile list, never macros
    if (!buttons.some(b => this.#read(b.index).code === LEFT_CLICK)) out.push('No button is set to left click.');
    // Whether the mouse accepts a gap is not documented, and [CV2] stops reading at the first level that is off.
    if (!count || on.some((v, i) => v !== i < count)) out.push('DPI levels must be used in order: level 1 first, with no gaps.');
    if (this.defaultDpi >= LEVELS || !on[this.defaultDpi]) out.push('The starting DPI level is switched off.'); // [#1425]: a G700s written with unusable levels became unusable itself
    if (raws.some(r => r.some(v => v && (v > sensor.top || v < (sensor.low ?? 1)) || !v !== !r[0]))) out.push('A DPI level is out of range.');
    if (locked && (this.bytes[fmt.def] !== this.loaded[fmt.def] || on.some((v, i) => v !== this.#raw(i, this.loaded)[0] > 0))) out.push(`On the ${this.spec.name}, the starting DPI level and the levels in use can’t be changed.`);
    const ms = this.bytes[fmt.rate]; if (![1, 2, 3, 4, 5, 8].includes(ms)) out.push('The polling rate stored is not one this mouse knows.'); // [CV] commands/64-usbrate.md
    return out;
  }
  notes() {
    const out = [...this.remarks];
    if (this.#raw(this.defaultDpi < LEVELS ? this.defaultDpi : 0).length > 1 && Array.from({ length: LEVELS }, (_, i) => this.#raw(i)).some(([x, y]) => x !== y)) out.push('Some DPI levels differ sideways and up-down. Only the sideways value is shown; changing a level sets both.');
    return out;
  }
}
