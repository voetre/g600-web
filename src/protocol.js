// G600 onboard profile format. Pure functions only: no browser or device access.
// Layout facts come from libratbag (MIT) and were checked against a real G600.
export const VENDOR_ID = 0x046d;
export const PRODUCT_ID = 0xc24a;
export const USAGE_PAGE = 0xff80;
export const STATUS_ID = 0xf0;
export const PROFILE_IDS = [0xf3, 0xf4, 0xf5];
export const PROFILE_SIZE = 154; // includes the report ID
export const DPI_MIN = 200, DPI_MAX = 8200, DPI_STEP = 50;

const OFF = { rgb: 1, effect: 4, duration: 5, rate: 11, dpiShift: 12, dpiDefault: 13, dpi: 14, normal: 31, shiftRgb: 91, shift: 94 };
export const LAYERS = ['normal', 'shift'];
export const RATES = [1000, 500, 250, 125];
export const EFFECTS = ['Solid', 'Breathing', 'Colour cycle'];

export const BUTTONS = [
  'Left click', 'Right click', 'Wheel click', 'Wheel tilt left', 'Wheel tilt right', 'Ring-finger button',
  'G7', 'G8', 'G9', 'G10', 'G11', 'G12', 'G13', 'G14', 'G15', 'G16', 'G17', 'G18', 'G19', 'G20',
].map((name, i) => ({ index: i, id: `G${i + 1}`, name }));

export const FUNCTIONS = [
  [0x01, 'Left click'], [0x02, 'Right click'], [0x03, 'Middle click'], [0x04, 'Back'], [0x05, 'Forward'],
  [0x11, 'DPI up'], [0x12, 'DPI down'], [0x13, 'Cycle DPI'], [0x15, 'DPI shift (hold)'],
  [0x14, 'Next profile'], [0x17, 'G-Shift (hold)'],
].map(([code, name]) => ({ code, name }));

export const MODIFIERS = [
  [0x01, 'Left Ctrl'], [0x02, 'Left Shift'], [0x04, 'Left Alt'], [0x08, 'Left Super'],
  [0x10, 'Right Ctrl'], [0x20, 'Right Shift'], [0x40, 'Right Alt'], [0x80, 'Right Super'],
].map(([bit, name]) => ({ bit, name }));

// [HID usage, label, KeyboardEvent.code]
const K = [];
for (let i = 0; i < 26; i++) { const c = String.fromCharCode(65 + i); K.push([0x04 + i, c, `Key${c}`]); }
for (let i = 1; i <= 10; i++) K.push([0x1d + i, String(i % 10), `Digit${i % 10}`]);
K.push([0x28, 'Enter', 'Enter'], [0x29, 'Esc', 'Escape'], [0x2a, 'Backspace', 'Backspace'], [0x2b, 'Tab', 'Tab'], [0x2c, 'Space', 'Space'],
  [0x2d, '-', 'Minus'], [0x2e, '=', 'Equal'], [0x2f, '[', 'BracketLeft'], [0x30, ']', 'BracketRight'], [0x31, '\\', 'Backslash'],
  [0x33, ';', 'Semicolon'], [0x34, "'", 'Quote'], [0x35, '`', 'Backquote'], [0x36, ',', 'Comma'], [0x37, '.', 'Period'], [0x38, '/', 'Slash'],
  [0x39, 'Caps Lock', 'CapsLock']);
for (let i = 1; i <= 12; i++) K.push([0x39 + i, `F${i}`, `F${i}`]);
K.push([0x46, 'Print Screen', 'PrintScreen'], [0x47, 'Scroll Lock', 'ScrollLock'], [0x48, 'Pause', 'Pause'], [0x49, 'Insert', 'Insert'],
  [0x4a, 'Home', 'Home'], [0x4b, 'Page Up', 'PageUp'], [0x4c, 'Delete', 'Delete'], [0x4d, 'End', 'End'], [0x4e, 'Page Down', 'PageDown'],
  [0x4f, 'Right arrow', 'ArrowRight'], [0x50, 'Left arrow', 'ArrowLeft'], [0x51, 'Down arrow', 'ArrowDown'], [0x52, 'Up arrow', 'ArrowUp'],
  [0x53, 'Num Lock', 'NumLock'], [0x54, 'Num /', 'NumpadDivide'], [0x55, 'Num *', 'NumpadMultiply'], [0x56, 'Num -', 'NumpadSubtract'],
  [0x57, 'Num +', 'NumpadAdd'], [0x58, 'Num Enter', 'NumpadEnter']);
for (let i = 1; i <= 10; i++) K.push([0x58 + i, `Num ${i % 10}`, `Numpad${i % 10}`]);
K.push([0x63, 'Num .', 'NumpadDecimal'], [0x64, 'ISO \\', 'IntlBackslash'], [0x65, 'Menu', 'ContextMenu']);
for (let i = 13; i <= 24; i++) K.push([0x5b + i, `F${i}`, `F${i}`]);
K.push([0x7f, 'Mute *', 'AudioVolumeMute'], [0x80, 'Volume up *', 'AudioVolumeUp'], [0x81, 'Volume down *', 'AudioVolumeDown']);
export const KEYS = K.map(([usage, name, code]) => ({ usage, name, code }));
const KEY_BY_USAGE = new Map(KEYS.map(k => [k.usage, k]));
export const KEY_BY_CODE = new Map(KEYS.map(k => [k.code, k]));
export const MOD_BY_CODE = new Map([['ControlLeft', 1], ['ShiftLeft', 2], ['AltLeft', 4], ['MetaLeft', 8], ['ControlRight', 16], ['ShiftRight', 32], ['AltRight', 64], ['MetaRight', 128]]);

export const hex = n => n.toString(16).padStart(2, '0');
export const toHex = b => [...b].map(hex).join('');
export function fromHex(s) {
  if (typeof s !== 'string' || s.length % 2 || /[^0-9a-f]/i.test(s)) throw new Error('Not valid hex data');
  return Uint8Array.from(s.match(/../g) ?? [], x => parseInt(x, 16));
}
export const sameBytes = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
const isRgb = c => /^#[0-9a-f]{6}$/i.test(c);

function checkShape(b) {
  if (!(b instanceof Uint8Array) || b.length !== PROFILE_SIZE) throw new Error(`A profile must be ${PROFILE_SIZE} bytes`);
  if (!PROFILE_IDS.includes(b[0])) throw new Error('Not a G600 profile');
}

/** Wraps raw bytes. Every setter changes only its own bytes, so unknown fields always survive. */
export class Profile {
  constructor(bytes) { checkShape(bytes); this.bytes = bytes.slice(); }
  clone() { return new Profile(this.bytes); }
  get slot() { return PROFILE_IDS.indexOf(this.bytes[0]); }
  equals(o) { return sameBytes(this.bytes, o.bytes); }
  toHex() { return toHex(this.bytes); }

  #rgb(o) { return '#' + toHex(this.bytes.subarray(o, o + 3)); }
  #setRgb(o, c) { if (!isRgb(c)) throw new Error('Bad colour'); this.bytes.set(fromHex(c.slice(1)), o); }
  get color() { return this.#rgb(OFF.rgb); }
  set color(c) { this.#setRgb(OFF.rgb, c); }
  get shiftColor() { return this.#rgb(OFF.shiftRgb); }
  set shiftColor(c) { this.#setRgb(OFF.shiftRgb, c); }
  get effect() { return this.bytes[OFF.effect]; }
  set effect(v) { if (!(v in EFFECTS)) throw new Error('Bad effect'); this.bytes[OFF.effect] = v; }
  get duration() { return this.bytes[OFF.duration]; }
  set duration(v) { if (!Number.isInteger(v) || v < 0 || v > 15) throw new Error('Bad duration'); this.bytes[OFF.duration] = v; }

  /** The effect is shared by both colours. */
  getLight(id) { return { color: id === 'shift' ? this.shiftColor : this.color, effect: this.effect, duration: this.duration }; }
  setLight(id, { color, effect, duration }) { if (color !== undefined) this[id === 'shift' ? 'shiftColor' : 'color'] = color; if (effect !== undefined) this.effect = effect; if (duration !== undefined) this.duration = duration; }

  get rate() { return Math.round(1000 / (this.bytes[OFF.rate] + 1)); }
  set rate(hz) { if (!RATES.includes(hz)) throw new Error('Bad polling rate'); this.bytes[OFF.rate] = 1000 / hz - 1; }

  #dpi(v) {
    if (v === 0) return 0;
    if (!Number.isInteger(v / DPI_STEP) || v < DPI_MIN || v > DPI_MAX) throw new Error(`DPI must be ${DPI_MIN}-${DPI_MAX} in steps of ${DPI_STEP}`);
    return v / DPI_STEP;
  }
  get dpi() { return [0, 1, 2, 3].map(i => this.bytes[OFF.dpi + i] * DPI_STEP); }
  setDpi(i, v) { if (!(i >= 0 && i < 4)) throw new Error('Bad DPI level'); this.bytes[OFF.dpi + i] = this.#dpi(v); }
  get dpiShift() { return this.bytes[OFF.dpiShift] * DPI_STEP; }
  set dpiShift(v) { this.bytes[OFF.dpiShift] = this.#dpi(v); }
  /** 0-based here; the mouse stores it 1-based. */
  get defaultDpi() { return this.bytes[OFF.dpiDefault] - 1; }
  set defaultDpi(i) { if (!(i >= 0 && i < 4)) throw new Error('Bad DPI level'); this.bytes[OFF.dpiDefault] = i + 1; }

  #at(layer, i) { if (!LAYERS.includes(layer) || !(i >= 0 && i < 20)) throw new Error('Bad button'); return OFF[layer] + i * 3; }
  getButton(layer, i) { const o = this.#at(layer, i); return { code: this.bytes[o], mods: this.bytes[o + 1], key: this.bytes[o + 2] }; }
  setButton(layer, i, { code = 0, mods = 0, key = 0 }) {
    for (const v of [code, mods, key]) if (!Number.isInteger(v) || v < 0 || v > 255) throw new Error('Bad button value');
    this.bytes.set([code, mods, key], this.#at(layer, i));
  }

  /** Problems that would leave the mouse hard to use. Saving is blocked while any exist. */
  problems() {
    const out = [], dpi = this.dpi, all = [...Array(20).keys()];
    if (!all.some(i => this.getButton('normal', i).code === 1)) out.push('No button is set to left click.');
    if (!(this.defaultDpi >= 0 && this.defaultDpi < 4) || !dpi[this.defaultDpi]) out.push('The starting DPI level is switched off.');
    if (dpi.some(v => v && (v < DPI_MIN || v > DPI_MAX))) out.push('A DPI level is out of range.');
    return out;
  }
  /** Worth knowing, but harmless. */
  notes() {
    const out = [], has = (l, c) => [...Array(20).keys()].some(i => this.getButton(l, i).code === c);
    if (!has('normal', 0x17)) out.push('No button is set to G-Shift, so the G-Shift layer can’t be reached.');
    if (!has('normal', 0x14)) out.push('No button switches profile, so you’d need this page to leave this profile.');
    return out;
  }
}

export function describe({ code, mods, key }, functions = FUNCTIONS) {
  if (code) return functions.find(f => f.code === code)?.name ?? `Unknown (0x${hex(code)})`;
  const parts = MODIFIERS.filter(m => mods & m.bit).map(m => m.name.replace('Left ', ''));
  if (key) parts.push(KEY_BY_USAGE.get(key)?.name.replace(' *', '') ?? `Key 0x${hex(key)}`);
  return parts.join(' + ') || 'Unassigned';
}

/** Long shortcuts go on two lines: modifiers, then the key. */
export function splitLabel(text) {
  const i = text.lastIndexOf(' + ');
  return text.length > 9 && i > 0 ? [text.slice(0, i + 2), text.slice(i + 3)] : [text];
}

export function parseStatus(b) {
  if (b.length < 2 || b[0] !== STATUS_ID) throw new Error('Unexpected status reply');
  return { profile: b[1] >> 4, dpi: (b[1] >> 1) & 3, idle: Boolean(b[1] & 8) };
}

export const makeBackup = (profiles, date = new Date()) => JSON.stringify({
  format: 'g600-backup', version: 1, created: date.toISOString(), profiles: profiles.map(p => toHex(p.bytes)),
}, null, 2);

export function readBackup(text) {
  let d; try { d = JSON.parse(text); } catch { throw new Error('That file isn’t a G600 backup'); }
  if (d?.format !== 'g600-backup' || d.version !== 1 || !Array.isArray(d.profiles) || d.profiles.length !== 3) throw new Error('That file isn’t a G600 backup');
  const ps = d.profiles.map(h => new Profile(fromHex(h)));
  if (ps.some((p, i) => p.slot !== i)) throw new Error('The profiles in that backup are out of order');
  return ps;
}
