// Logitech G300 / G300s (same USB ID, same protocol). Never tried on a real mouse.
// Sources, named beside each fact:
//   [L] libratbag (MIT), src/driver-logitech-g300.c
//   [R] facts only, no code, from RatSlap (GPL): G300s_USB_sniffing.txt (captured USB traffic),
//       G300s_Default_Configuration.txt and the waits in main.c, github.com/krayon/ratslap
import { describe as describeKey, fromHex, hex, sameBytes, toHex } from '../protocol.js';
import { SimulatedG300 } from './g300-sim.js';

const VENDOR_ID = 0x046d, PRODUCT_ID = 0xc246; // [L] data/devices/logitech-g300.device
const STATUS_ID = 0xf0, STATUS_SIZE = 4;       // [L] REPORT_ID_GET_ACTIVE / SET_ACTIVE, REPORT_SIZE_ACTIVE
const PROFILE_IDS = [0xf3, 0xf4, 0xf5];        // [L] REPORT_ID_PROFILE_0..2, [R] "Button set"
const PROFILE_SIZE = 35;                       // [L] REPORT_SIZE_PROFILE, including the report ID; [R] wLength 0x23
// Every report above is a FEATURE report: [L] HID_FEATURE_REPORT in each raw_request, [R] wValue 03xx, wIndex 1 (interface 1).
// Never sent: F1 and F2. [R] saw Logitech's software send them, says they aren't needed, and one may reset the mouse.

// [L] struct logitech_g300_profile_report; [R] agrees byte for byte
const OFF = { color: 1, rate: 2, dpi: 3, dpiShift: 7, buttons: 8 };
const LEVELS = 4, STEP = 250, DPI_MIN = 250, DPI_MAX = 2500; // [L] NUM_DPI, "dpi = 250*value", range 1-10
const IS_DEFAULT = 0x80;  // [L] is_default, top bit of a level; [R] "High nibble 8 == DEFAULT"
const SHIFT_OFF = 0x40;   // [R] "40 == No shift DPI point". [L] only says "dpi index for shift, but something else too"
const SHIFT_VALUE = 0x0f; // [R] 01-0a = 250-2500, the same scale as the levels
const RATE_RAW = { 0: 1000, 1: 125, 2: 250, 3: 500 }; // [L] logitech_g300_frequency_mapping, [R] "Report rate"

// Order: [R] "Button 1" to "G9", which also gives the positions. [L] has the same nine three-byte entries, unnamed.
const BUTTONS = [
  ['Left click', 'left'], ['Right click', 'right'], ['Wheel click', 'wheel'],
  ['Left side, back', 'g4'], ['Left side, front', 'g5'], ['Right side, back', 'g6'], ['Right side, front', 'g7'],
  ['Middle, back', 'g8'], ['Middle, front', 'g9'],
].map(([name, zone], index) => ({ index, id: `G${index + 1}`, name, zone }));

// [L] logitech_g300_button_mapping, [R] "Button 1" list. The code is the stored byte; 0 means a key or nothing.
// [R] calls 4-9 "Button 6-11" (it counts the wheel as 4 and 5); as HID buttons, 4 and 5 are what computers treat as back and forward.
const FUNCTIONS = [
  [0x01, 'Left click'], [0x02, 'Right click'], [0x03, 'Middle click'], [0x04, 'Back'], [0x05, 'Forward'],
  [0x06, 'Mouse button 6'], [0x07, 'Mouse button 7'], [0x08, 'Mouse button 8'], [0x09, 'Mouse button 9'],
  [0x0a, 'DPI up'], [0x0b, 'DPI down'], [0x0c, 'Cycle DPI'], [0x0e, 'DPI shift (hold)'], [0x0f, 'Default DPI'], [0x0d, 'Next profile'],
].map(([code, name]) => ({ code, name }));

// One bit per channel: [L] led_red/green/blue :1 in that order, [R] "Light colour" 00-07
const PALETTE = [...Array(8).keys()].map(v => '#' + [1, 2, 4].map(bit => (v & bit ? 'ff' : '00')).join(''));

/** Wraps raw bytes. Every setter changes only its own bits, so unknown fields always survive. */
export class Profile {
  #codes; // functions we know, plus any unknown ones that came from the mouse (so Undo can put them back)
  constructor(bytes, codes = []) {
    if (!(bytes instanceof Uint8Array) || bytes.length !== PROFILE_SIZE || !PROFILE_IDS.includes(bytes[0])) throw new Error('Not a G300 profile');
    this.bytes = bytes.slice();
    this.#codes = new Set([0, ...FUNCTIONS.map(f => f.code), ...codes, ...BUTTONS.map(b => bytes[OFF.buttons + b.index * 3])]);
  }
  clone() { return new Profile(this.bytes, this.#codes); }
  get slot() { return PROFILE_IDS.indexOf(this.bytes[0]); }
  equals(o) { return sameBytes(this.bytes, o.bytes); }
  toHex() { return toHex(this.bytes); }

  #at(layer, i) { if (layer !== 'normal' || !BUTTONS[i]) throw new Error('Bad button'); return OFF.buttons + i * 3; }
  /** [L] struct logitech_g300_button: code, modifier bits, keyboard usage. */
  getButton(layer, i) { const o = this.#at(layer, i); return { code: this.bytes[o], mods: this.bytes[o + 1], key: this.bytes[o + 2] }; }
  setButton(layer, i, { code = 0, mods = 0, key = 0 }) {
    for (const v of [code, mods, key]) if (!Number.isInteger(v) || v < 0 || v > 255) throw new Error('Bad button value');
    if (!this.#codes.has(code)) throw new Error('The G300 doesn’t have that function');
    this.bytes.set([code, mods, key], this.#at(layer, i));
  }
  describe(v) { return v.code ? FUNCTIONS.find(f => f.code === v.code)?.name ?? `Unknown (0x${hex(v.code)})` : describeKey(v); }

  #dpi(v) {
    if (!Number.isInteger(v / STEP) || v < DPI_MIN || v > DPI_MAX) throw new Error(`DPI must be ${DPI_MIN}-${DPI_MAX} in steps of ${STEP}`);
    return v / STEP;
  }
  #level(i) { if (!(Number.isInteger(i) && i >= 0 && i < LEVELS)) throw new Error('Bad DPI level'); return OFF.dpi + i; }
  get dpi() { return [0, 1, 2, 3].map(i => (this.bytes[OFF.dpi + i] & 0x7f) * STEP); }
  /** 0 isn't accepted: no source shows a way to switch a level off, and [R] reads a stored 0 as 4000 DPI. */
  setDpi(i, v) {
    const o = this.#level(i);
    if (v === 0) throw new Error('G300 DPI levels can’t be switched off. Give two levels the same value instead.');
    this.bytes[o] = (this.bytes[o] & IS_DEFAULT) | this.#dpi(v);
  }
  /** 0-based; -1 if the mouse has none marked. */
  get defaultDpi() { return [0, 1, 2, 3].findIndex(i => this.bytes[OFF.dpi + i] & IS_DEFAULT); }
  set defaultDpi(level) {
    this.#level(level);
    for (let i = 0; i < LEVELS; i++) this.bytes[OFF.dpi + i] = (this.bytes[OFF.dpi + i] & 0x7f) | (i === level ? IS_DEFAULT : 0);
  }
  get dpiShift() { const b = this.bytes[OFF.dpiShift]; return b & SHIFT_OFF ? 0 : (b & SHIFT_VALUE) * STEP; }
  set dpiShift(v) {
    const b = this.bytes[OFF.dpiShift];
    this.bytes[OFF.dpiShift] = v === 0 ? b | SHIFT_OFF : (b & ~(SHIFT_OFF | SHIFT_VALUE)) | this.#dpi(v);
  }

  /** 0 when the stored value isn't one we know. */
  get rate() { return RATE_RAW[this.bytes[OFF.rate]] ?? 0; }
  set rate(hz) {
    const raw = Object.keys(RATE_RAW).find(k => RATE_RAW[k] === hz);
    if (raw === undefined) throw new Error('Bad polling rate');
    this.bytes[OFF.rate] = Number(raw);
  }

  #light(id) { if (id !== 'color') throw new Error('Bad light'); }
  getLight(id) { this.#light(id); return { color: PALETTE[this.bytes[OFF.color] & 7] }; }
  setLight(id, { color }) {
    this.#light(id);
    if (color === undefined) return;
    const v = PALETTE.indexOf(String(color).toLowerCase());
    if (v < 0) throw new Error('The G300 can only show its eight fixed colours');
    this.bytes[OFF.color] = (this.bytes[OFF.color] & ~7) | v;
  }

  /** Problems that would leave the mouse hard to use, or data we don't understand. Saving is blocked while any exist. */
  problems() {
    const out = [], dpi = this.dpi, marked = dpi.filter((_, i) => this.bytes[OFF.dpi + i] & IS_DEFAULT).length;
    if (!BUTTONS.some(b => this.getButton('normal', b.index).code === 1)) out.push('No button is set to left click.');
    if (marked !== 1) out.push('Choose one starting DPI level.');
    else if (!dpi[this.defaultDpi]) out.push('The starting DPI level has no value.');
    if ([...dpi, this.dpiShift].some(v => v > DPI_MAX)) out.push('A DPI level is out of range.');
    if (!this.rate) out.push('The polling rate stored on the mouse isn’t one this page knows. Choose one.');
    return out;
  }
  /** Worth knowing, but harmless. */
  notes() {
    const out = [], has = c => BUTTONS.some(b => this.getButton('normal', b.index).code === c);
    if (!has(0x0d)) out.push('No button switches profile, so you’d need this page to leave this profile.');
    if (has(0x0e) && !this.dpiShift) out.push('A button is set to DPI shift, but DPI shift is off.');
    return out;
  }
}

const nap = ms => new Promise(r => setTimeout(r, ms));

/**
 * All traffic to the mouse. One operation at a time, and never a write to the profile in use.
 * Unlike the G600 there is no known "finished saving" flag ([L] reads that bit as part of the DPI level), so the
 * only protection is silence after a write. [R] waits 0.5 s and says "Writes are SLOW"; this waits 1 s.
 */
export class G300 {
  #queue = Promise.resolve();
  #broken = null;
  constructor(hid, timing = {}) { this.hid = hid; this.t = { settle: 2000, quiet: 1000, gap: 20, timeout: 4000, ...timing }; }

  async open(progress = () => {}) {
    progress('open');
    if (!this.hid.opened) await this.#limit(this.hid.open());
    progress('settle', this.t.settle);
    await nap(this.t.settle);
  }
  async close() { if (this.hid.opened) await this.hid.close(); }

  #run(job) {
    const locked = () => {
      if (this.#broken) throw new Error(`Writing is paused after an earlier failure (${this.#broken}). Unplug the mouse, plug it back in and reconnect.`);
      return globalThis.navigator?.locks ? navigator.locks.request('g300-device', job) : job();
    };
    const p = this.#queue.then(locked);
    this.#queue = p.catch(() => {});
    return p;
  }
  /** A request that never finished may still be running inside the mouse, so nothing may follow it. */
  #limit(request) {
    let timer;
    const late = new Promise((_, no) => { timer = setTimeout(() => no(new Error(this.#broken = 'The mouse didn’t answer in time')), this.t.timeout); });
    return Promise.race([request, late]).finally(() => clearTimeout(timer));
  }

  async #get(id, size) {
    const v = await this.#limit(this.hid.receiveFeatureReport(id));
    let b = new Uint8Array(v.buffer, v.byteOffset, v.byteLength);
    if (b.length === size - 1) b = Uint8Array.of(id, ...b); // some WebHID implementations leave the ID out
    if (b.length < size || b[0] !== id) throw new Error(`Unexpected reply to report ${id.toString(16)}`);
    await nap(this.t.gap); // [R] pauses 10 ms after each read
    return b.slice(0, size);
  }
  /** [L] struct logitech_g300_F0_report: profile in bits 4-7, DPI level in bits 1-3. */
  async #status() {
    const b = await this.#get(STATUS_ID, STATUS_SIZE), profile = b[1] >> 4;
    if (!PROFILE_IDS[profile]) throw new Error('The mouse reported a profile this page doesn’t know');
    return { profile, dpi: (b[1] >> 1) & 7 };
  }
  async #readAll(progress = () => {}) {
    const out = [];
    for (const id of PROFILE_IDS) { progress('profile', out.length, PROFILE_IDS.length); out.push(new Profile(await this.#get(id, PROFILE_SIZE))); }
    return out;
  }
  /** The only way anything is ever sent. */
  async #send(id, payload) { await this.#limit(this.hid.sendFeatureReport(id, payload)); await nap(this.t.quiet); }
  /** [L] logitech_g300_set_active_profile, [R] f0800000/f0900000/f0a00000. The mouse then uses that profile's starting DPI ([L], same function). */
  async #select(slot) {
    await this.#send(STATUS_ID, Uint8Array.of(0x80 | (slot << 4), 0, 0));
    if ((await this.#status()).profile !== slot) throw new Error(`The mouse didn’t switch to profile ${slot + 1}`);
  }

  readAll(progress = () => {}) {
    return this.#run(async () => { progress('status'); const status = await this.#status(); return { status, profiles: await this.#readAll(progress) }; });
  }

  /** expected = what we last read, so changes made by other software are never overwritten silently. */
  save(profile, expected, progress = () => {}) {
    profile = profile.clone(); // later edits on the page can't change what is being written
    return this.#run(async () => {
      const slot = profile.slot, issues = profile.problems();
      if (issues.length) throw new Error(issues[0]);
      progress('Checking the mouse', .05);
      const live = await this.#readAll();
      if (!live[slot].equals(expected)) throw new Error('This profile changed on the mouse since it was read. Reconnect to load it again.');
      if (live[slot].equals(profile)) return;
      const spare = live.findIndex((p, i) => i !== slot && !p.problems().length);
      const moved = (await this.#status()).profile === slot;
      if (moved && spare < 0) throw new Error('No other profile is safe to switch to while saving.');
      try {
        if (moved) {
          progress(`Switching to profile ${spare + 1} while saving`, .15);
          await this.#select(spare);
        }
        progress(`Writing profile ${slot + 1}`, .4);
        // [L] logitech_g300_write_profile: the whole report in one go. WebHID takes the ID separately.
        await this.#send(PROFILE_IDS[slot], profile.bytes.slice(1));
        progress('Checking what was written', .7);
        const after = await this.#readAll();
        after.forEach((p, i) => { if (!p.equals(i === slot ? profile : live[i])) throw new Error(`Profile ${i + 1} doesn’t match after writing`); });
        if (moved) {
          progress(`Switching back to profile ${slot + 1}`, .85);
          await this.#select(slot);
        }
      } catch (e) { this.#broken = e.message; throw e; }
    });
  }
}

const hasReport = (cs, id) => (cs ?? []).some(c => (c.featureReports ?? []).some(r => r.reportId === id) || hasReport(c.children, id));

export const devices = [{
  id: 'g300', name: 'G300 / G300s', model: 'g300',
  tested: false,
  // No usagePage: no public source gives this mouse's report descriptor, and a wrong guess would hide it from the list.
  filters: [{ vendorId: VENDOR_ID, productId: PRODUCT_ID }],
  // [L] logitech_g300_test_hidraw picks the interface the same way: the one that declares report F0.
  matches: hid => hid.vendorId === VENDOR_ID && hid.productId === PRODUCT_ID && hasReport(hid.collections, STATUS_ID),
  profiles: 3, // [L] PROFILE_MAX + 1
  layers: ['normal'],
  buttons: BUTTONS,
  functions: FUNCTIONS,
  dpi: { min: DPI_MIN, max: DPI_MAX, step: STEP, levels: LEVELS, shift: true, canSwitchOff: false },
  rates: [1000, 500, 250, 125],
  lights: [{ id: 'color', name: 'Colour', palette: PALETTE }],
  notes: [
    'Saving hasn’t been tried on a real G300 yet.',
    'The light has eight fixed colours, and black turns it off.',
    'All four DPI levels are always on. To use fewer, give several the same value.',
    'The G300 has no G-Shift layer and can’t store macros, only one key with modifiers.',
  ],
  driver: (hid, timing) => new G300(hid, timing),
  simulate: () => new SimulatedG300(),
  parse: text => new Profile(fromHex(text)),
}];
