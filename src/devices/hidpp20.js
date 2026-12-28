// Logitech's HID++ 2.0 gaming mice over their USB cable: G302, G303, G402, G403, G502 (Proteus), G703, G900, G903, G Pro, G203/G102.
// They keep whole profiles in numbered memory sectors, reached through feature 0x8100. The profile layout is in hidpp20-profile.js.
// Sources: [LR] libratbag (MIT) src/hidpp20.c; [LOG] raw traffic from real mice in libratbag issues (numbers in hidpp20-profile.js).
import { VENDOR_ID, hex, sameBytes } from '../protocol.js';
import { Hidpp20Profile, parseProfile, be16, crcOk, isBlank, FORMATS, SECTOR_SIZES, MAX_BUTTONS, FUNCTIONS, BATTERY, EFFECTS } from './hidpp20-profile.js';
import { SimulatedHidpp20 } from './hidpp20-sim.js';

// [LR] hidpp-generic.h: report 0x10 carries 7 bytes and 0x11 carries 20, ID included. Every function here also answers to the long
// form ([LR] hidpp20_request_command_allow_error; a G402 does in #664), so only that is sent. This matters on Windows, where the two
// report types can appear as two separate devices.
const SHORT = 0x10, LONG = 0x11, PAYLOAD = 19;
const DEVICE_INDEX = 0xff;  // [LR] hidpp20drv_probe: the mouse itself when it is on a cable
const SW_ID = 0x0a;         // any non-zero number, sent back in replies. libratbag uses 8 and the Linux kernel 1
const ROOT = 0x00, ONBOARD_PROFILES = 0x8100;
// [LR] CMD_ONBOARD_PROFILES_*, upper half of the address byte
const FN = { describe: 0, setMode: 1, getMode: 2, setProfile: 3, getProfile: 4, read: 5, writeStart: 6, write: 7, writeEnd: 8, setDpi: 12 };
const ONBOARD = 1, HOST = 2;                      // [LR] HIDPP20_ONBOARD_MODE, HIDPP20_HOST_MODE
const DIRECTORY = 0x0000, ROM = 0x0100, CHUNK = 16; // [LR] HIDPP20_USER_PROFILES_G402, HIDPP20_ROM_PROFILES_G402
const ERRORS = { 1: 'unknown error', 2: 'invalid value', 3: 'out of range', 4: 'hardware error', 5: 'internal error', 6: 'unknown feature', 7: 'unknown function', 8: 'busy', 9: 'not supported' }; // [LR] HIDPP20_ERR_*
const u16 = v => [v >> 8, v & 255];

export class Hidpp20Mouse {
  #queue = Promise.resolve();
  #broken = null;
  #pending = null;
  #feature = 0;
  #onReport = e => this.#receive(e);
  constructor(hid, device, timing = {}) { this.hid = hid; this.device = device; this.t = { timeout: 3000, ...timing }; }

  open(progress = () => {}) {
    return this.#run(async () => {
      progress('open');
      if (!this.hid.opened) await this.hid.open();
      this.hid.addEventListener('inputreport', this.#onReport);
      let major; // [LR] hidpp20_root_get_protocol_version
      try { major = (await this.#ask(ROOT, 1))[0]; } catch (e) { if (e.oldProtocol) throw new Error('this mouse speaks an older protocol than expected'); throw e; }
      if (major < 2) throw new Error('this mouse speaks an older protocol than expected');
      this.#feature = (await this.#ask(ROOT, 0, u16(ONBOARD_PROFILES)))[0]; // [LR] hidpp_root_get_feature: 0 = not there
      if (!this.#feature) throw new Error('this mouse has no onboard profiles');
    });
  }
  async close() {
    this.hid.removeEventListener('inputreport', this.#onReport);
    this.#pending?.reject(new Error('the connection was closed'));
    if (this.hid.opened) await this.hid.close();
  }

  #run(job) {
    const locked = () => {
      if (this.#broken) throw new Error(`Stopped after an earlier failure (${this.#broken}). Unplug the mouse, plug it back in and reconnect.`);
      return globalThis.navigator?.locks ? navigator.locks.request('hidpp20-device', job) : job();
    };
    const p = this.#queue.then(locked);
    this.#queue = p.catch(() => {});
    return p;
  }

  // ---- one request, one reply
  #receive({ reportId, data }) {
    const want = this.#pending; if (!want || (reportId !== SHORT && reportId !== LONG)) return;
    const b = new Uint8Array(data.buffer, data.byteOffset, data.byteLength), [index, feature, address] = b;
    if (index !== DEVICE_INDEX && index !== 0) return; // a cabled mouse answers as ff in every [LOG]; [LR] also names 0
    if (feature === want.feature && address === want.address) return want.resolve(b.slice(3));
    // [LR] hidpp20_request_command_allow_error: ff = a 2.0 error, 8f = a 1.0 error, then the request's own feature and address, then the code
    if ((feature === 0xff || feature === 0x8f) && address === want.feature && b[3] === want.address) {
      const e = new Error(`the mouse refused a request (${feature === 0xff && ERRORS[b[4]] || `error ${b[4]}`})`); e.oldProtocol = feature === 0x8f; want.reject(e);
    }
  }
  /** The only way anything is ever sent. */
  async #ask(feature, fn, params = []) {
    const address = fn << 4 | SW_ID, message = new Uint8Array(PAYLOAD); message.set([DEVICE_INDEX, feature, address, ...params]);
    let timer;
    const reply = new Promise((resolve, reject) => {
      this.#pending = { feature, address, resolve, reject };
      // A late reply could be mistaken for the next one, so nothing more is sent after a timeout.
      timer = setTimeout(() => { this.#broken = 'the mouse didn’t answer'; reject(new Error('the mouse didn’t answer')); }, this.t.timeout);
    });
    reply.catch(() => {});
    try { await this.hid.sendReport(LONG, message); return await reply; } finally { clearTimeout(timer); this.#pending = null; }
  }
  #profiles(fn, params) { return this.#ask(this.#feature, fn, params); }

  // ---- memory
  /** [LR] hidpp20_onboard_profiles_read_sector: the last read starts at size - 16, as the mouse refuses to read past the end. */
  async #readSector(sector, size) {
    const out = new Uint8Array(size);
    for (let at = 0; at < size; at += CHUNK) {
      const from = Math.min(at, size - CHUNK), got = await this.#profiles(FN.read, [...u16(sector), ...u16(from)]);
      if (got.length < CHUNK) throw new Error('the mouse sent a short reply');
      out.set(got.subarray(0, CHUNK), from);
    }
    return out;
  }
  /** [LR] hidpp20_onboard_profiles_write_sector. The last block is filled up with ff. */
  async #writeSector(sector, bytes, progress) {
    await this.#profiles(FN.writeStart, [...u16(sector), ...u16(0), ...u16(bytes.length)]);
    for (let at = 0; at < bytes.length; at += CHUNK) {
      const block = new Uint8Array(CHUNK).fill(0xff); block.set(bytes.subarray(at, at + CHUNK));
      await this.#profiles(FN.write, block); progress(at / bytes.length);
    }
    await this.#profiles(FN.writeEnd);
  }

  /** What the mouse says about its memory. [LR] struct hidpp20_onboard_profiles_info */
  async #describe() {
    const d = await this.#profiles(FN.describe), [memory, format, macro, count, romCount, buttons, sectors] = d, size = be16(d, 7), layout = d[9];
    const unknown = memory !== 1 ? `memory layout ${memory}` : !FORMATS.includes(format) ? `profile format ${format}` : macro !== 1 ? `macro format ${macro}` // [LR] hidpp20_onboard_profiles_validate
      : !SECTOR_SIZES.includes(size) ? `sector size ${size}` : this.device.lights.length && format < 2 ? `lighting in profile format ${format}` : ''; // format 1 has no lights: cvuchener/hidpp ProfileFormat.cpp
    if (unknown) throw new Error(`this mouse uses a ${unknown} that this page doesn’t know, so it is left alone`);
    if (buttons <= Math.max(...this.device.buttons.map(b => b.index)) || buttons > MAX_BUTTONS) throw new Error(`the mouse reports ${buttons} buttons, which doesn’t fit a ${this.device.name}`);
    if (!count || count > 16 || sectors <= count) throw new Error('the mouse describes its memory in a way that doesn’t add up');
    const mode = (await this.#profiles(FN.getMode))[0]; if (mode !== ONBOARD && mode !== HOST) throw new Error(`the mouse is in an unknown mode (${mode})`);
    return { format, count, romCount, buttons, sectors, size, shift: (layout & 3) === 2, mode }; // [LR] has_g_shift
  }
  /** [LR] hidpp20_onboard_profiles_initialize: four bytes per profile (sector, enabled, 0), ended by ffff. Null when the directory isn't valid. */
  async #directory(d) {
    const b = await this.#readSector(DIRECTORY, d.size), entries = []; if (!crcOk(b)) return { bytes: b, entries };
    for (let i = 0; i < d.count && be16(b, i * 4) !== 0xffff; i++) entries.push({ sector: be16(b, i * 4), enabled: b[i * 4 + 2] !== 0 });
    // An entry that points outside the user sectors, or two that share one, can't be trusted.
    return { bytes: b, entries: entries.map((e, i) => e.sector > 0 && e.sector < d.sectors && entries.findIndex(x => x.sector === e.sector) === i ? e : null) };
  }
  async #profile(d, dir, slot) {
    const entry = dir.entries[slot], info = { device: this.device, slot, format: d.format, buttons: d.buttons, shift: d.shift };
    let damaged = false;
    if (entry) { const b = await this.#readSector(entry.sector, d.size); if (crcOk(b)) return new Hidpp20Profile(b, { ...info, ...entry, rom: false }); damaged = !isBlank(b); }
    // [LR] the same fallback: the built-in profile with this number, or the first one. Its checksum isn't filled in.
    const sector = ROM + (slot < d.romCount ? slot + 1 : 1);
    return new Hidpp20Profile(await this.#readSector(sector, d.size), { ...info, sector, enabled: false, rom: true, damaged });
  }
  /** The reply is the sector of the profile in use: 0002 while only profile 2 is enabled ([LOG] #1847). */
  async #current(profiles) {
    const [kind, page] = await this.#profiles(FN.getProfile), at = kind === 0 ? profiles.findIndex(p => p.info.sector === page) : -1;
    return at >= 0 ? at : page >= 1 && page <= profiles.length ? page - 1 : 0;
  }

  readAll(progress = () => {}) {
    return this.#run(async () => {
      progress('status');
      const d = await this.#describe(), dir = await this.#directory(d), profiles = [];
      for (let i = 0; i < d.count; i++) { progress('profile', i, d.count); profiles.push(await this.#profile(d, dir, i)); }
      return { status: { profile: await this.#current(profiles), mode: d.mode === HOST ? 'host' : 'onboard' }, profiles };
    });
  }

  /** expected = what was last read, so changes made by other software are never overwritten silently. */
  save(profile, expected, progress = () => {}) {
    return this.#run(async () => {
      const issues = profile.problems(), n = profile.slot + 1; if (issues.length) throw new Error(issues[0]);
      progress('Checking the mouse', .02);
      const d = await this.#describe(), dir = await this.#directory(d), live = await this.#profile(d, dir, profile.slot);
      if (live.readOnly) throw new Error(`Profile ${n} is empty or damaged on the mouse, so it can’t be saved from here`);
      if (!live.equals(expected)) throw new Error('This profile changed on the mouse since it was read. Reconnect to load it again.');
      this.#mustFit(profile, live.info.sector, d);
      if (live.equals(profile)) return;
      const have = new Set(live.macros()); if (profile.macros().some(m => !have.has(m))) throw new Error('This profile uses a macro that is no longer on the mouse. Choose something else for that button.');
      await this.#store(profile, d, dir, progress);
    });
  }

  /**
   * Puts back a profile whose write was cut short, leaving a wrong checksum. `profile` must be a stored profile known to be good, such as one
   * from device.parse(). Everything that marks a repairable profile is read from the mouse again here; blank sectors are refused.
   */
  repair(profile, progress = () => {}) {
    return this.#run(async () => {
      const n = profile.slot + 1, issues = profile.problems(); if (issues.length) throw new Error(issues[0]);
      progress('Checking the mouse', .02);
      const d = await this.#describe(), dir = await this.#directory(d), entry = dir.entries[profile.slot];
      if (!entry) throw new Error(`The mouse no longer lists profile ${n}, so it can’t be repaired from here`);
      this.#mustFit(profile, entry.sector, d);
      const now = await this.#readSector(entry.sector, d.size);
      if (crcOk(now)) throw new Error(`Profile ${n} isn’t damaged. Reconnect to load it again.`);
      if (isBlank(now)) throw new Error(`Profile ${n} is empty on the mouse, so it can’t be repaired from here`);
      if (!sameBytes(now, await this.#readSector(entry.sector, d.size))) throw new Error('The mouse’s memory didn’t read the same twice. Reconnect and try again.');
      if (!profile.macrosFit(d.sectors)) throw new Error('This profile uses a macro that can’t be on this mouse'); // the damaged copy can't vouch for them
      await this.#store(profile, d, dir, progress);
    });
  }

  #mustFit(profile, sector, d) {
    const i = profile.info;
    if (i.rom || i.device !== this.device || i.sector !== sector || i.format !== d.format || i.buttons !== d.buttons || i.shift !== d.shift || profile.bytes.length !== d.size) throw new Error('This profile doesn’t fit the mouse’s memory');
  }
  /** The only place that writes. The caller has checked the profile and its sector. */
  async #store(profile, d, dir, progress) {
    const n = profile.slot + 1, { sector } = profile.info, image = profile.image(), inUse = (await this.#profiles(FN.getProfile)).subarray(0, 2);
    try {
      if (d.mode === HOST) { // in this mode the mouse ignores its own profiles and refuses changes to them (libratbag #907, #1286)
        progress('Switching the mouse from software control to its own memory', .1);
        await this.#profiles(FN.setMode, [ONBOARD]);
        if ((await this.#profiles(FN.getMode))[0] !== ONBOARD) throw new Error('the mouse didn’t switch to its own memory');
      }
      progress(`Writing profile ${n}`, .15);
      await this.#writeSector(sector, image, part => progress(`Writing profile ${n}`, .15 + part * .45));
      progress('Checking what was written', .65);
      if (!sameBytes(await this.#readSector(sector, d.size), image)) throw new Error(`profile ${n} doesn’t match after writing`);
      if (!sameBytes((await this.#directory(d)).bytes, dir.bytes)) throw new Error('the list of profiles changed while writing');
      if (be16(inUse, 0) === sector) { // [LR] hidpp20_onboard_profiles_set_current_profile and _set_current_dpi_index: load the new version
        progress(`Starting profile ${n}`, .9);
        await this.#profiles(FN.setProfile, u16(sector));
        await this.#profiles(FN.setDpi, [profile.defaultDpi]);
      }
      progress('Done', 1);
    } catch (e) { this.#broken ??= e.message; throw e; }
  }
}

// ---- the mice
// Button order: 0-4 are left, right, wheel, back, forward in every [LOG]; the rest is noted per mouse. Zone names are in docs/DEVICES.md.
const Z = {
  left: 'Left click', right: 'Right click', wheel: 'Wheel click', back: 'Back button', forward: 'Forward button', dpi: 'DPI button', sniper: 'Thumb rest button',
  dpiUp: 'DPI up button', dpiDown: 'DPI down button', g9: 'Button behind the wheel', tiltL: 'Wheel tilt left', tiltR: 'Wheel tilt right', rback: 'Right side, back', rforward: 'Right side, forward',
};
const five = ['left', 'right', 'wheel', 'back', 'forward'];
const light = (id, name, ...slots) => ({ id, name, slots, effects: EFFECTS, duration: { min: 1, max: 20, unit: 'seconds' }, brightness: true });
const twoLights = side => [light('logo', 'Logo', 0), light('side', side, 1)]; // [CV] LogoEffect, SideEffect
const COMMON = [
  'It has to be plugged in with its USB cable.',
  'Macros made in Logitech’s software are kept but can’t be edited here.',
  'A profile that was never set up in Logitech’s software is shown but can’t be changed.',
];
/** `desc` is what the simulator reports, in the order of [LR] struct hidpp20_onboard_profiles_info: format, profiles, built-in profiles, buttons, sectors, sector size. */
function mouse(productId, id, name, model, zones, dpi, { profiles = 1, lights = [], notes = [], battery = false, desc }) {
  const device = {
    id, name, model, productId, tested: false, profiles, layers: ['normal', 'shift'], rates: [1000, 500, 250, 125], // [LOG] 0x8060 lists 1, 2, 4 and 8 ms
    filters: [{ vendorId: VENDOR_ID, productId, usagePage: 0xff00 }],
    // [LR] hidpp_get_supported_report_types: a vendor usage page that carries the report. Only the one with long reports is of use.
    // Page ff00 comes from the report descriptor of a G502 X (gist.github.com/patte/34f0d73f30aa0d2f78d67c594f464259); assumed the same here.
    matches: hid => hid.vendorId === VENDOR_ID && hid.productId === productId && hid.collections.some(c => c.usagePage >> 8 === 0xff && c.outputReports?.some(r => r.reportId === LONG) && c.inputReports?.some(r => r.reportId === LONG)),
    buttons: zones.map((zone, index) => ({ index, id: `G${index + 1}`, name: Z[zone], zone })),
    functions: battery ? [...FUNCTIONS, BATTERY] : FUNCTIONS,
    dpi: { ...dpi, levels: 5, shift: false }, lights, notes: [...COMMON, ...notes],
    driver: (hid, timing) => new Hidpp20Mouse(hid, device, timing), simulate: () => new SimulatedHidpp20({ productId, name, desc, lights }), parse: text => parseProfile(device, text),
  };
  return device;
}
const sensor = (min, max, step) => ({ min, max, step });
const small = sensor(240, 4000, 80);      // Logitech's range for the G402. Its sensor reports 252-4032 in steps of 84 ([LOG] #664, G302: #106), but stores 400, 800, 1600...
const pmw3366 = sensor(50, 12000, 50);    // [LOG] #975, #1798, #1847, #1193. The G303, G403, G703 and G Pro have the same sensor
const g502 = [...five, 'sniper', 'dpiDown', 'dpiUp', 'g9', 'tiltR', 'tiltL']; // [LOG] #975, built-in bindings: 07 04 03 0a 02 01. Tilt right really is first
const g900 = [...five, 'rback', 'rforward', 'dpiDown', 'dpiUp', 'tiltL', 'tiltR']; // [LOG] #1847, built-in bindings: 08 10 04 03 01 02, and 0a for the 12th
const six = [...five, 'dpi'];             // [LOG] #1121 G203; libratbag/piper logitech-g303.svg, logitech-g403.svg, logitech-g-pro.svg
const g900Notes = ['The profile button underneath keeps its setting but can’t be changed here.'], unseen = 'No recording from this exact mouse was available, so it is more likely than others to be refused.';

export const devices = [
  mouse(0xc07f, 'g302', 'G302 Daedalus Prime', 'g303', six, small, { notes: ['Its lights can’t be changed here.', unseen], desc: [1, 1, 1, 6, 3, 1024] }),
  mouse(0xc080, 'g303', 'G303 Daedalus Apex', 'g303', six, pmw3366, { lights: twoLights('Sides'), notes: [unseen], desc: [2, 1, 1, 6, 7, 256] }),
  mouse(0xc07e, 'g402', 'G402 Hyperion Fury', 'g402', [...five, 'sniper', 'dpiDown', 'dpiUp'], small, { notes: ['Its lights can’t be changed here.'], desc: [1, 1, 1, 8, 3, 1024] }),
  mouse(0xc083, 'g403', 'G403 Prodigy', 'g403', six, pmw3366, { lights: twoLights('Wheel'), notes: [unseen], desc: [2, 1, 1, 6, 7, 256] }),
  mouse(0xc082, 'g403w', 'G403 Wireless', 'g403', six, pmw3366, { profiles: 5, lights: twoLights('Wheel'), battery: true, notes: [unseen], desc: [3, 1, 1, 6, 16, 256] }),
  mouse(0xc07d, 'g502', 'G502 Proteus Core', 'g502', g502, pmw3366, { profiles: 3, notes: ['Its lights can’t be changed here.'], desc: [1, 3, 3, 11, 16, 256] }),
  mouse(0xc332, 'g502s', 'G502 Proteus Spectrum', 'g502', g502, pmw3366, { profiles: 3, lights: twoLights('DPI lights'), desc: [2, 3, 3, 11, 16, 256] }),
  mouse(0xc087, 'g703', 'G703 Lightspeed', 'g403', six, pmw3366, { profiles: 5, lights: twoLights('Wheel'), battery: true, notes: [unseen], desc: [3, 1, 1, 6, 16, 256] }),
  mouse(0xc081, 'g900', 'G900 Chaos Spectrum', 'g900', g900, pmw3366, { profiles: 5, lights: twoLights('DPI lights'), battery: true, notes: g900Notes, desc: [3, 5, 1, 12, 16, 256] }),
  mouse(0xc086, 'g903', 'G903 Lightspeed', 'g900', g900, pmw3366, { profiles: 5, lights: twoLights('DPI lights'), battery: true, notes: g900Notes, desc: [3, 5, 1, 12, 16, 256] }),
  // These two show one colour all over but store two; a real G203 names only the second ([LOG] #1121), so both are set.
  mouse(0xc085, 'gpro', 'G Pro (wired)', 'gpro', six, pmw3366, { lights: [light('color', 'Colour', 0, 1)], notes: [unseen], desc: [2, 1, 1, 6, 7, 256] }),
  mouse(0xc084, 'g203', 'G203 / G102 Prodigy', 'gpro', six, sensor(200, 8000, 50), { lights: [light('color', 'Colour', 0, 1)], desc: [2, 1, 1, 6, 7, 256] }), // [LOG] #1121
];
