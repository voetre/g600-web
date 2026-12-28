// The stored profile of Logitech's HID++ 2.0 gaming mice (feature 0x8100, "onboard profiles"). Pure functions, no device access.
// Sources, named in the comments below:
//   [LR]  libratbag (MIT): src/hidpp20.c, src/hidpp20.h, src/hidpp-generic.c
//   [CV]  cvuchener/hidpp: src/libhidpp/hidpp20/ProfileFormat.cpp and profile_format.md (facts only, no code used)
//   [LOG] raw traffic from real mice, attached to libratbag issues: #664 and #471 G402, #975 G502 Core, #1798 G502 Spectrum,
//         #1847 G900, #1193 G903, #1121 G203
import { describe as describeKey, fromHex, toHex, hex, sameBytes } from '../protocol.js';

// [LR] union hidpp20_internal_profile; the same offsets are in [CV] Fields. DPI is little-endian, everything else big-endian.
const OFF = { rate: 0, dpiDefault: 1, dpiShift: 2, dpi: 3, normal: 32, shift: 96, leds: 208, altLeds: 230 };
const LED_SIZE = 11;
export const DPI_LEVELS = 5, MAX_BUTTONS = 16;
const be16 = (b, o) => b[o] << 8 | b[o + 1];
export { be16 };

/** [LR] hidpp_crc_ccitt: CRC-CCITT, start 0xffff, stored big-endian in the sector's last two bytes. */
export function crc16(bytes) {
  let crc = 0xffff;
  for (const b of bytes) { crc ^= b << 8; for (let i = 0; i < 8; i++) crc = (crc & 0x8000 ? crc << 1 ^ 0x1021 : crc << 1) & 0xffff; }
  return crc;
}
export const crcOk = b => crc16(b.subarray(0, -2)) === be16(b, b.length - 2);
/** Never set up: a recorded G502 Spectrum holds only 00 there (#1798), newer mice only ff (#1875). */
export const isBlank = b => (b[0] === 0 || b[0] === 0xff) && b.every(v => v === b[0]);
export function withCrc(bytes) { const b = bytes.slice(), crc = crc16(b.subarray(0, -2)); b.set([crc >> 8, crc & 255], b.length - 2); return b; }

// A binding is four bytes ([LR] union hidpp20_button_binding). As a code it is those bytes read as one number;
// macros start with a zero byte, so they get 2^32 added to keep every code above 0.
const NONE = { code: 0, mods: 0, key: 0 }, MACRO = 2 ** 32;
const raw = b => (b[0] << 24 | b[1] << 16 | b[2] << 8 | b[3]) >>> 0;
const bytesOf = code => { const n = code % MACRO; return [n >>> 24, n >>> 16 & 255, n >>> 8 & 255, n & 255]; };
const isMacro = b => b[0] >> 4 <= 2; // 0x00 [LR] HIDPP20_BUTTON_MACRO; Solaar's documentation also lists 1 and 2 as "stop macro"
const mouse = n => (0x80010000 | 1 << n) >>> 0;           // [LR] HIDPP20_BUTTON_HID_TYPE_MOUSE, a bit per button
const special = n => (0x9000ffff | n << 16) >>> 0;         // [LR] HIDPP20_BUTTON_SPECIAL_*; the unused bytes are ff in every wired mouse in [LOG]
const media = usage => (0x80030000 | usage) >>> 0;         // [LR] HIDPP20_BUTTON_HID_TYPE_CONSUMER_CONTROL; 800300e9 is in [LOG] #1847
export const FUNCTIONS = [
  [mouse(0), 'Left click'], [mouse(1), 'Right click'], [mouse(2), 'Middle click'], [mouse(3), 'Back'], [mouse(4), 'Forward'],
  [special(1), 'Scroll left'], [special(2), 'Scroll right'],
  [special(3), 'DPI up'], [special(4), 'DPI down'], [special(5), 'Cycle DPI'], [special(6), 'Starting DPI'], [special(7), 'DPI shift (hold)'],
  [special(8), 'Next profile'], [special(9), 'Previous profile'], [special(0x0a), 'Cycle profiles'], [special(0x0b), 'G-Shift (hold)'],
  [media(0xe9), 'Volume up'], [media(0xea), 'Volume down'], [media(0xe2), 'Mute'], [media(0xcd), 'Play / pause'], [media(0xb5), 'Next track'], [media(0xb6), 'Previous track'],
].map(([code, name]) => ({ code, name }));
export const BATTERY = { code: special(0x0c), name: 'Show battery level' }; // [LR] HIDPP20_BUTTON_SPECIAL_BATTERY_INDICATOR; seen on a G903 in [LOG] #1193
const KNOWN = new Map([...FUNCTIONS, BATTERY].map(f => [f.code, f.name]));
const OTHER = { 0x0d: 'Switch to a set profile', 0x0e: 'Performance mode', 0x0f: 'Host button', 0x10: 'Scroll down', 0x11: 'Scroll up' };
const LEFT = mouse(0), GSHIFT = special(0x0b);

const EFFECT_WIRE = [0x00, 0x01, 0x0a, 0x03]; // [LR] enum hidpp20_led_mode: off, on, breathing, cycle
export const EFFECTS = ['Off', 'Solid', 'Breathing', 'Colour cycle'];
const [NO_LIGHT, SOLID, BREATHING, CYCLE] = [0, 1, 2, 3];

// Backups need more than the sector's bytes, so they start with a small header of this page's own.
const MAGIC = [0x48, 0x32, 0x30, 1], HEAD = 16;

/**
 * One profile. `info`: { device, slot, sector, format, buttons, shift, enabled, rom, damaged }.
 * rom = these are the mouse's built-in settings, shown because the stored profile is empty or damaged. Read-only.
 * damaged = only with rom: the stored profile is there but its checksum is wrong, as after an interrupted write. See repair() in hidpp20.js.
 */
export class Hidpp20Profile {
  #kept;
  constructor(bytes, info, kept) {
    this.bytes = bytes.slice(); this.info = info;
    this.#kept = kept ?? new Set(this.#bindings().map(b => this.#read(b).code)); // bindings that may be put back, such as macros
  }
  clone() { return new Hidpp20Profile(this.bytes, this.info, this.#kept); }
  get slot() { return this.info.slot; }
  get readOnly() { return this.info.rom; }
  get damaged() { return Boolean(this.info.rom && this.info.damaged); }
  /** The checksum is left out: it is only brought up to date when saving. */
  equals(o) { return this.slot === o.slot && this.info.sector === o.info.sector && this.info.rom === o.info.rom && sameBytes(this.bytes.subarray(0, -2), o.bytes.subarray(0, -2)); }
  /** The sector as it should be stored. */
  image() { return withCrc(this.bytes); }
  toHex() {
    const { device, slot, format, buttons, rom, enabled, shift, sector } = this.info, damaged = this.damaged, n = this.bytes.length, pid = device.productId;
    return toHex([...MAGIC, pid >> 8, pid & 255, slot, format, buttons, rom | enabled << 1 | shift << 2 | damaged << 3, sector >> 8, sector & 255, n >> 8, n & 255, 0, 0]) + toHex(rom ? this.bytes : this.image());
  }

  // ---- buttons
  #at(layer, i) {
    if (!['normal', 'shift'].includes(layer) || !Number.isInteger(i) || i < 0 || i >= this.info.buttons) throw new Error('Bad button');
    return OFF[layer] + i * 4;
  }
  #read(b) {
    if (b[0] === 0xff || ((b[0] === 0x80 || b[0] === 0x90) && b[1] === 0)) return NONE; // [CV] ButtonDisabled; [LR] HIDPP20_BUTTON_HID_TYPE_NOOP and _SPECIAL_NOOP
    if (b[0] === 0x80 && b[1] === 2) return { code: 0, mods: b[2], key: b[3] }; // [LR] HIDPP20_BUTTON_HID_TYPE_KEYBOARD
    if (b[0] === 0x90 && KNOWN.has(special(b[1]))) return { code: special(b[1]), mods: 0, key: 0 }; // the other two bytes vary, and only matter to 0x0d
    return { code: raw(b) + (b[0] ? 0 : MACRO), mods: 0, key: 0 };
  }
  #bindings() { return ['normal', 'shift'].flatMap(l => Array.from({ length: this.info.buttons }, (_, i) => this.bytes.subarray(OFF[l] + i * 4, OFF[l] + i * 4 + 4))); }
  /** Macros live in other sectors, so a profile may only point at ones the mouse already holds. */
  macros() { return this.#bindings().filter(isMacro).map(raw); }
  /** True when every macro lies inside the user sectors: 4 bits + 8 bits of sector, then 16 bits of position ([CV] MacroPage, MacroOffset; Solaar). */
  macrosFit(sectors) { return this.macros().every(m => { const at = m >>> 16 & 0xfff; return at > 0 && at < sectors && (m & 0xffff) < this.bytes.length; }); }
  getButton(layer, i) { const o = this.#at(layer, i); return { ...this.#read(this.bytes.subarray(o, o + 4)) }; }
  setButton(layer, i, { code = 0, mods = 0, key = 0 }) {
    const o = this.#at(layer, i), now = this.getButton(layer, i);
    if (layer === 'shift' && !this.info.shift) throw new Error('This mouse has no G-Shift layer');
    if (now.code === code && now.mods === mods && now.key === key) return;
    for (const v of [mods, key]) if (!Number.isInteger(v) || v < 0 || v > 255) throw new Error('Bad button value');
    if (code && !this.info.device.functions.some(f => f.code === code) && !this.#kept.has(code)) throw new Error('Bad button value');
    // Unassigned: 80 00 ff ff was tested on a G502 Hero (libratbag #1898). On the G-Shift layer Logitech's own profiles use ff ff ff ff ([LOG] #1798, ROM sector 0x0103).
    this.bytes.set(code ? bytesOf(code) : mods || key ? [0x80, 2, mods, key] : layer === 'shift' ? [255, 255, 255, 255] : [0x80, 0, 255, 255], o);
  }
  describe({ code = 0, mods = 0, key = 0 }) {
    if (!code) return describeKey({ code: 0, mods, key }, []);
    if (KNOWN.has(code)) return KNOWN.get(code);
    const b = bytesOf(code);
    if (isMacro(b)) return 'Macro (kept as it is)';
    if (b[0] === 0x80 && b[1] === 1) { const bits = be16(b, 2), n = Math.log2(bits); return Number.isInteger(n) ? `Mouse button ${n + 1}` : `Mouse buttons 0x${hex(b[2])}${hex(b[3])}`; }
    if (b[0] === 0x80 && b[1] === 3) return `Media key 0x${hex(b[2])}${hex(b[3])}`;
    return (b[0] === 0x90 && OTHER[b[1]]) || `Unknown (${b.map(hex).join(' ')})`;
  }

  // ---- speed
  /** [LR] hidpp20_onboard_profiles_parse_profile: the interval in milliseconds. */
  get rate() { return Math.round(1000 / Math.max(1, this.bytes[OFF.rate])); }
  set rate(hz) { if (!this.info.device.rates.includes(hz)) throw new Error('Bad polling rate'); this.bytes[OFF.rate] = 1000 / hz; }
  /** 0 and ffff both mean "no level" ([CV] ProfileFormat::read). */
  get dpi() { return Array.from({ length: DPI_LEVELS }, (_, i) => { const o = OFF.dpi + i * 2, v = this.bytes[o] | this.bytes[o + 1] << 8; return v === 0xffff ? 0 : v; }); }
  #level(i) { if (!Number.isInteger(i) || i < 0 || i >= DPI_LEVELS) throw new Error('Bad DPI level'); return i; }
  setDpi(i, v) {
    this.#level(i); if (this.dpi[i] === v) return;
    const { min, max, step } = this.info.device.dpi;
    if (v !== 0 && (!Number.isInteger((v - min) / step) || v < min || v > max)) throw new Error(`DPI must be ${min}-${max} in steps of ${step}`);
    this.bytes.set([v & 255, v >> 8], OFF.dpi + i * 2);
  }
  /** 0-based, as stored. */
  get defaultDpi() { return this.bytes[OFF.dpiDefault]; }
  set defaultDpi(i) { this.bytes[OFF.dpiDefault] = this.#level(i); }
  /** These mice hold a level number here, not a DPI value. -1 = none. */
  get dpiShiftLevel() { const i = this.bytes[OFF.dpiShift]; return i < DPI_LEVELS ? i : -1; }
  set dpiShiftLevel(i) { this.bytes[OFF.dpiShift] = i === -1 ? 255 : this.#level(i); }

  // ---- lights
  #light(id) { const l = this.info.device.lights.find(x => x.id === id); if (!l) throw new Error('This mouse has no such light'); return l; }
  getLight(id) {
    const { slots } = this.#light(id), o = OFF.leds + slots.at(-1) * LED_SIZE, b = this.bytes, effect = EFFECT_WIRE.indexOf(b[o]);
    // [LR] struct hidpp20_internal_led. Brightness 0 means 100. Solid colours have no brightness of their own.
    const out = { effect, color: effect === SOLID || effect === BREATHING ? '#' + toHex(b.subarray(o + 1, o + 4)) : '#ffffff' };
    if (effect === BREATHING || effect === CYCLE) { const p = o + (effect === CYCLE ? 6 : 4); out.duration = Math.round(be16(b, p) / 1000); out.brightness = b[o + (effect === CYCLE ? 8 : 7)] || 100; }
    return out;
  }
  setLight(id, { color, effect, duration, brightness }) {
    const { slots, duration: span } = this.#light(id), was = this.getLight(id);
    if (color !== undefined && !/^#[0-9a-f]{6}$/i.test(color)) throw new Error('Bad colour');
    if (effect !== undefined && !(effect in EFFECTS)) throw new Error('Bad effect');
    if (duration !== undefined && (!Number.isInteger(duration) || duration < span.min || duration > span.max)) throw new Error('Bad duration');
    if (brightness !== undefined && (!Number.isInteger(brightness) || brightness < 0 || brightness > 100)) throw new Error('Bad brightness');
    let to = effect ?? was.effect; if (color !== undefined && effect === undefined && to !== BREATHING) to = SOLID; // only these two have a colour
    if (to < 0) throw new Error('Choose a lighting effect first');
    const main = OFF.leds + slots.at(-1) * LED_SIZE;
    const led = to === was.effect ? this.bytes.slice(main, main + LED_SIZE) : Uint8Array.of(EFFECT_WIRE[to], ...Array(LED_SIZE - 1).fill(0)); // [LR] hidpp20_onboard_profiles_write_led
    if (to === SOLID || to === BREATHING) { if (color || to !== was.effect) led.set(fromHex((color ?? was.color).slice(1)), 1); }
    if (to === BREATHING || to === CYCLE) {
      const p = to === CYCLE ? 6 : 4, ms = duration !== undefined ? duration * 1000 : to === was.effect ? null : (was.duration || 8) * 1000;
      if (ms !== null) led.set([ms >> 8, ms & 255], p);
      const level = brightness ?? (to === was.effect ? undefined : was.brightness); // 1 is the dimmest: a stored 0 means 100
      if (level !== undefined) led[to === CYCLE ? 8 : 7] = level === 100 ? 0 : Math.max(1, level);
    }
    // A second copy follows the first two. libratbag always writes both the same ([LR] hidpp20_onboard_profiles_write_profile); with only one a G203 kept its old light (#1121).
    for (const s of slots) { this.bytes.set(led, OFF.leds + s * LED_SIZE); this.bytes.set(led, OFF.altLeds + s * LED_SIZE); }
  }

  /** Problems that would leave the mouse hard to use. Saving is blocked while any exist. */
  problems() {
    if (this.info.rom) return ['These are the mouse’s built-in settings, which can’t be saved.'];
    const out = [], dpi = this.dpi, { min, max } = this.info.device.dpi, all = Array.from({ length: this.info.buttons }, (_, i) => this.getButton('normal', i).code);
    if (!all.includes(LEFT)) out.push('No button is set to left click.');
    if (!dpi[this.defaultDpi]) out.push('The starting DPI level is switched off.');
    if (dpi.some(v => v && (v < min || v > max))) out.push('A DPI level is out of range.');
    if (!this.info.device.rates.includes(this.rate)) out.push('The polling rate isn’t one this page knows.');
    return out;
  }
  notes() {
    const out = [], { device, enabled, buttons, rom } = this.info, has = c => Array.from({ length: buttons }, (_, i) => this.getButton('normal', i).code).includes(c), dpi = this.dpi;
    if (rom) return [this.damaged ? 'This profile is damaged on the mouse, so the mouse’s built-in settings are shown and can’t be edited.' : 'This profile was never set up on the mouse, so the mouse’s built-in settings are shown and can’t be edited.'];
    if (!enabled) out.push('This profile is switched off in the mouse, so profile buttons skip it. This page can’t switch it on.');
    if (this.info.shift && !has(GSHIFT)) out.push('No button is set to G-Shift, so the G-Shift layer can’t be reached.');
    if (has(special(7)) && !dpi[this.dpiShiftLevel]) out.push('A button is set to DPI shift, but no DPI level is chosen for it.');
    if (dpi.some((v, i) => !v && dpi.slice(i + 1).some(Boolean))) out.push('Switch DPI levels off from the end. A gap can stop the DPI buttons from reaching later levels.'); // libratbag #1894
    if (device.lights.some(l => this.getLight(l.id).effect < 0)) out.push('This profile uses a lighting effect this page doesn’t know. It is kept unless you choose another.');
    return out;
  }
}

/** For backups. */
export function parseProfile(device, text) {
  const all = fromHex(text), bad = why => { throw new Error(`That isn’t a ${device.name} profile (${why})`); };
  if (all.length < HEAD || !sameBytes(all.subarray(0, 4), MAGIC)) bad('unknown format');
  if (be16(all, 4) !== device.productId) bad('it is from another mouse');
  const [slot, format, buttons, flags] = all.subarray(6, 10), bytes = all.slice(HEAD), info = { device, slot, format, buttons, rom: Boolean(flags & 1), enabled: Boolean(flags & 2), shift: Boolean(flags & 4), damaged: Boolean(flags & 8), sector: be16(all, 10) };
  if (bytes.length !== be16(all, 12) || !SECTOR_SIZES.includes(bytes.length) || !FORMATS.includes(format) || buttons < 1 || buttons > MAX_BUTTONS) bad('unknown layout');
  // Built-in profiles sit at 0x0100 and up and stored ones below it, so one can't pass for the other.
  if (info.rom !== info.sector > 0xff || !info.sector || (info.damaged && !info.rom)) bad('its place in the memory makes no sense');
  if (!info.rom && !crcOk(bytes)) bad('the data is damaged');
  return new Hidpp20Profile(bytes, info);
}
// [LR] hidpp20_onboard_profiles_validate accepts formats 1 to 5. 5 is left out: only mice newer than these use it.
export const FORMATS = [1, 2, 3, 4], SECTOR_SIZES = [255, 256, 1024]; // sizes: [LOG], 1024 on the G402, 256 on the others, 255 on newer mice
