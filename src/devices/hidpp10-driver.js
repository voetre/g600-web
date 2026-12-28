// Talking to HID++ 1.0 mice. Source names in brackets are explained in hidpp10.js.
//
// Saving replaces a whole flash page: the page is erased, then copied in from RAM in two halves, because RAM holds
// only 400 bytes ([CV] memory.md). Between the erase and the first copy the profile is blank. So, in this order:
//   1. The new page goes to RAM and is read back from there before anything is erased.
//   2. The mouse is put on its factory profile first, as [LR] hidpp10_set_profile and LGS do. A G700 is said to remember that
//      across a power cut ([#282]), so it would restart on working settings rather than on the blank page.
//   3. The old and new pages are written to a journal before the erase. If anything fails after it, the old page is put back
//      at once. If the mouse was unplugged, the next connection finds the journal, checks that the page looks like exactly
//      that interrupted save, and puts the old page back.
import { sameBytes, toHex, fromHex } from '../protocol.js';
import { Profile, PAGE_SIZE, crcOk } from './hidpp10-profile.js';

const nap = ms => new Promise(r => setTimeout(r, ms));
const SHORT = 0x10, LONG = 0x11, SIZE = { [SHORT]: 6, [LONG]: 19 }; // [LR] hidpp-generic.h, without the report ID
const WIRED = 0x00; // device index over the cable: [LR] HIDPP_WIRED_DEVICE_IDX; the G500 and G700s logs in [#1316] and [#1425] echo 0
const SET = 0x80, GET = 0x81, SET_LONG = 0x82, GET_LONG = 0x83, ERROR = 0x8f; // [LR] hidpp-generic.h
const PROFILE = 0x0f, MEMORY = 0xa0, SEQUENCE = 0xa1, READ = 0xa2; // registers: [LR] __CMD_PROFILE, __CMD_GENERIC_MEMORY_MANAGEMENT, __CMD_HOT_CONTROL, __CMD_READ_MEMORY
const BY_INDEX = 0x00, BY_ADDRESS = 0x01, FACTORY = 0xff; // [LR] PROFILE_TYPE_*
const UPLOAD = 0x92, UPLOAD_MORE = 0x93, UPLOADED = 0x50; // [LR] HOT_WRITE, HOT_CONTINUE, HOT_NOTIFICATION
const RAM = 0, DIRECTORY = 1, HALF = PAGE_SIZE / 2;
// Pages 2-16 are the writable ones on a G500, 17 and up may be read-only or missing ([CV] memory.md).
const FIRST_PAGE = 2, LAST_PAGE = 16;
// [CV] hidpp10.md, error messages; [LR] HIDPP10_ERR_*
const ERRORS = { 1: 'unknown command', 2: 'unknown register', 3: 'value refused', 4: 'connection failed', 7: 'busy', 8: 'unknown device', 9: 'not reachable', 10: 'not available now', 11: 'parameter refused', 12: 'wrong PIN' };
// Macro commands: [LR] hidpp10.h HIDPP10_MACRO_*, hidpp10_onboard_profiles_macro_next
const isMacroStart = op => op <= 0x03 || (op >= 0x20 && op <= 0x24) || (op >= 0x40 && op <= 0x45) || op === 0x60 || op === 0x61 || (op >= 0x80 && op < 0xff);

/** One unfinished save per kind of mouse, kept in the browser so that it survives a reload. */
const KEY = 'hidpp10.unfinished.', memory = new Map();
export const browserJournal = {
  get(id) { if (memory.has(id)) return memory.get(id); try { return JSON.parse(globalThis.localStorage?.getItem(KEY + id) ?? 'null'); } catch { return null; } },
  set(id, v) { memory.set(id, v); try { globalThis.localStorage?.setItem(KEY + id, JSON.stringify(v)); } catch { /* memory still has it */ } },
  delete(id) { memory.delete(id); try { globalThis.localStorage?.removeItem(KEY + id); } catch { /* nothing stored */ } },
};
/** Erasing sets bits and writing clears them ([CV] a0-memop.md), so a page caught in between holds a superset of the bits of one version. */
const between = (live, version) => live.every((b, i) => (b & version[i]) === version[i]);

export class Hidpp10 {
  #queue = Promise.resolve(); #broken = null; #waiting = null; #stale = false; #listen = e => this.#receive(e);
  constructor(spec, hid, timing = {}) {
    this.spec = spec; this.hid = hid; this.journal = hid.journal ?? browserJournal;
    this.t = { settle: 500, timeout: 3000, drain: 500, ...timing };
  }
  async open(progress = () => {}) {
    progress('open'); if (!this.hid.opened) await this.hid.open();
    this.hid.removeEventListener('inputreport', this.#listen); this.hid.addEventListener('inputreport', this.#listen);
    progress('settle', this.t.settle); await nap(this.t.settle);
  }
  async close() { this.hid.removeEventListener('inputreport', this.#listen); if (this.hid.opened) await this.hid.close(); }

  #run(job) {
    const locked = () => {
      if (this.#broken) throw new Error(`Writing is paused after an earlier failure (${this.#broken}). Unplug the mouse, plug it back in and reconnect.`);
      return globalThis.navigator?.locks ? navigator.locks.request('hidpp10-device', job) : job();
    };
    const p = this.#queue.then(locked);
    this.#queue = p.catch(() => {});
    return p;
  }

  // ---- messages ----
  #receive({ reportId, data }) { this.#waiting?.(reportId, new Uint8Array(data.buffer, data.byteOffset, data.byteLength)); }
  /** Sends one report and waits for the reply `pick` accepts. Other traffic (button presses, notices) is ignored. */
  async #ask(id, body, pick) {
    // Read replies don't say which address they answer, so a late one could pass for the next. After a timeout, let the line go quiet.
    if (this.#stale) { await nap(this.t.drain); this.#stale = false; }
    const out = new Uint8Array(SIZE[id]); out.set([WIRED, ...body]);
    let timer;
    try {
      return await new Promise((resolve, reject) => {
        timer = setTimeout(() => { this.#stale = true; reject(new Error('The mouse didn’t answer in time')); }, this.t.timeout);
        this.#waiting = (reportId, b) => {
          if ((reportId !== SHORT && reportId !== LONG) || b[0] !== WIRED) return;
          try { const got = pick(reportId, b); if (got !== undefined) resolve(got); } catch (e) { reject(e); }
        };
        this.hid.sendReport(id, out).catch(reject);
      });
    } finally { clearTimeout(timer); this.#waiting = null; }
  }
  /** Register access. Replies repeat the command and register; errors are 8f, command, register, code ([LR] hidpp10_request_command). */
  #register(id, cmd, reg, params, replyId) {
    return this.#ask(id, [cmd, reg, ...params], (reportId, b) => {
      if (reportId === SHORT && b[1] === ERROR && b[2] === cmd && b[3] === reg) throw new Error(`The mouse refused a command (${ERRORS[b[4]] ?? 'error'} ${b[4]}, register ${reg.toString(16)})`);
      if (reportId === replyId && b[1] === cmd && b[2] === reg) return b.slice(3);
    });
  }
  #get(reg) { return this.#register(SHORT, GET, reg, [], SHORT); }
  #set(reg, params) { return this.#register(SHORT, SET, reg, params, SHORT); }
  /** 16 bytes; offsets go out in 2-byte words ([LR] hidpp10_read_memory). */
  #read16(page, words) { return this.#register(SHORT, GET_LONG, READ, [page, words], LONG); }
  async #read(page, from, size) { const out = new Uint8Array(size); for (let i = 0; i < size; i += 16) out.set(await this.#read16(page, (from + i) / 2), i); return out; }

  /** [LR] CMD_ERASE_MEMORY: fills the page with 0xff. */
  #erase(page) { return this.#register(LONG, SET_LONG, MEMORY, [2, 0, 0, 0, 0, 0, page], SHORT); }
  /** [LR] CMD_WRITE_FLASH: copies `size` bytes from the start of RAM. */
  #copy(page, to, size) { return this.#register(LONG, SET_LONG, MEMORY, [3, 0, RAM, 0, 0, 0, page, to / 2, 0, 0, size >> 8, size & 255], SHORT); }
  /** [LR] hidpp10_send_hot_payload: numbered packets, each acknowledged. The first carries a 9-byte header. */
  async #upload(data) {
    await this.#set(SEQUENCE, [1]);
    for (let sent = 0, n = 0; sent < data.length; n++) {
      const head = n ? [] : [1, RAM, 0, 0, 0, data.length >> 8, data.length & 255, 0, 0], part = data.subarray(sent, sent + 16 - head.length);
      await this.#ask(LONG, [n ? UPLOAD_MORE : UPLOAD, n, ...head, ...part], (reportId, b) => {
        if (b[1] === ERROR && b[2] === (n ? UPLOAD_MORE : UPLOAD)) throw new Error(`The mouse refused data (${ERRORS[b[4]] ?? 'error'} ${b[4]})`);
        if (b[1] !== UPLOADED) return;
        if (b[2] !== 1 || b[3] !== n) throw new Error('The mouse reported a problem receiving data'); // status 1 is success, then the number: [CV] hidpp10.md; same in the log of [#1316]
        return true;
      });
      sent += part.length;
    }
    if (!sameBytes(await this.#read(RAM, 0, data.length), data)) throw new Error('The data didn’t arrive in the mouse correctly');
  }

  // ---- profiles ----
  /** Page 1 lists 3 bytes per profile (page, offset, lights) up to an 0xff; its checksum must be right or the mouse ignores it ([CV] memory.md). */
  async #directory() {
    const raw = await this.#read(DIRECTORY, 0, PAGE_SIZE), all = [];
    if (!crcOk(raw)) throw new Error('its list of profiles is empty or damaged, so it is running factory settings. Save a profile to it once with Logitech Gaming Software');
    for (let i = 0; i < 5 && raw[i * 3] !== 0xff; i++) all.push({ index: i, page: raw[i * 3], offset: raw[i * 3 + 1] });
    const { home, profiles } = this.spec, list = home ? all.filter(e => e.page === home).slice(0, 1) : all.slice(0, profiles);
    // Every known mouse keeps profiles at the start of a page ([LR] hidpp10_set_profile). Anything else is not understood.
    if (!list.length || list.some(e => e.offset || e.page < FIRST_PAGE || e.page > LAST_PAGE) || new Set(list.map(e => e.page)).size !== list.length) throw new Error('its list of profiles is laid out in a way this page doesn’t know');
    return { raw, list };
  }
  /** Position in `list` of the profile in use, or null for the built-in factory one ([LR] hidpp10_get_current_profile). */
  async #active(list) {
    if (this.spec.home) return (await this.#get(PROFILE))[0] === FACTORY ? null : 0; // before its first change a G500s reports 3 here ([#282])
    const [type, a, b] = await this.#get(PROFILE);
    if (type === FACTORY) return null;
    if (type === BY_INDEX) return a < list.length ? a : 0;
    const i = type === BY_ADDRESS ? list.findIndex(e => e.page === a && e.offset === b) : -1;
    if (i < 0) throw new Error('it reports a profile this page doesn’t know');
    return i;
  }
  /** Loads a profile from flash. Reading the register back must agree. */
  async #select(entry) {
    await this.#set(PROFILE, [BY_INDEX, entry.index]);
    const [type, index] = await this.#get(PROFILE); if (type !== BY_INDEX || index !== entry.index) throw new Error('The mouse didn’t load the profile');
  }

  readAll(progress = () => {}) {
    return this.#run(async () => {
      progress('status');
      const { list } = await this.#directory(), restored = await this.#finishInterrupted(list), active = await this.#active(list), profiles = [];
      for (const [i, e] of list.entries()) {
        progress('profile', i, list.length);
        const remarks = [];
        if (restored === e.page) remarks.push('The last save to this profile was interrupted, so its earlier contents were put back.');
        if (active === null) remarks.push('The mouse is running its built-in factory settings, not this profile. Saving a change to a profile switches it on.');
        profiles.push(new Profile(this.spec, i, await this.#read(e.page, 0, PAGE_SIZE), { pid: this.hid.productId, remarks }));
      }
      return { status: { profile: active ?? 0, factory: active === null }, profiles };
    });
  }

  /** Puts the old page back if an earlier save of ours was cut off. Returns its page number. */
  async #finishInterrupted(list) {
    const j = this.journal.get(this.spec.id); if (!j) return;
    let old, next; try { old = fromHex(j.old); next = fromHex(j.next); } catch { /* not ours */ }
    const entry = list.find(e => e.page === j.page);
    if (!entry || old?.length !== PAGE_SIZE || next?.length !== PAGE_SIZE || !crcOk(old) || !crcOk(next)) { this.journal.delete(this.spec.id); return; }
    const live = await this.#read(j.page, 0, PAGE_SIZE);
    // Finished after all, never started, or holding something else (another mouse, other software): leave it alone.
    if (sameBytes(live, next) || sameBytes(live, old) || !(between(live, next) || between(live, old))) { this.journal.delete(this.spec.id); return; }
    try {
      await this.#set(PROFILE, [FACTORY]); await this.#write(j.page, old); this.journal.delete(this.spec.id);
      await this.#select(list[j.active] ?? entry);
    } catch (e) { this.#broken = e.message; throw new Error(`the last save was interrupted and putting the old profile back failed (${e.message}). Unplug the mouse, plug it back in and connect again to retry`); }
    return j.page;
  }

  /** Replaces a flash page and checks it. `erasing` runs after the RAM check, right before the point of no return. */
  async #write(page, bytes, progress = () => {}, erasing = () => {}) {
    await this.#upload(bytes.subarray(0, HALF)); progress(.4); erasing();
    await this.#erase(page); await this.#copy(page, 0, HALF); progress(.55); // the profile itself is in this half
    await this.#upload(bytes.subarray(HALF)); await this.#copy(page, HALF, HALF); progress(.75);
    if (!sameBytes(await this.#read(page, 0, PAGE_SIZE), bytes)) throw new Error('The profile doesn’t match after writing');
  }

  /** expected = what we last read, so changes made by other software are never overwritten silently. */
  save(profile, expected, progress = () => {}) {
    return this.#run(async () => {
      const issues = profile.problems(); if (issues.length) throw new Error(issues[0]);
      if (profile.spec !== this.spec) throw new Error(`That isn’t a ${this.spec.name} profile`);
      progress('Checking the mouse', .05);
      const { list } = await this.#directory(), entry = list[profile.slot]; if (!entry) throw new Error('The mouse no longer has this profile. Reconnect to load it again.');
      const active = await this.#active(list), old = await this.#read(entry.page, 0, PAGE_SIZE), next = profile.page;
      if (expected.slot !== profile.slot || !sameBytes(old, expected.page)) throw new Error('This profile changed on the mouse since it was read. Reconnect to load it again.');
      if (sameBytes(old, next)) return;
      if (!crcOk(old)) throw new Error('This profile’s checksum is wrong, so it won’t be overwritten.');
      await this.#checkMacros(profile, expected);

      let erased = false, stored = false; const n = profile.slot + 1;
      try {
        progress(`Preparing to write profile ${n}`, .15);
        await this.#set(PROFILE, [FACTORY]);
        progress(`Sending profile ${n}`, .25);
        await this.#write(entry.page, next, part => progress(`Writing profile ${n}`, part), () => {
          this.journal.set(this.spec.id, { page: entry.page, active: active ?? profile.slot, old: toHex(old), next: toHex(next) }); erased = true;
        });
        erased = false; stored = true; this.journal.delete(this.spec.id);
        progress('Loading the profile', .9);
        await this.#select(list[active ?? profile.slot]);
      } catch (e) {
        this.#broken = e.message;
        if (stored) throw new Error(`The profile was saved and checked, but the mouse didn’t switch back to it (${e.message}). Unplug the mouse, plug it back in and reconnect.`);
        throw new Error(`${e.message}. ${erased ? await this.#putBack(entry, list[active ?? profile.slot], old) : await this.#leave(list[active ?? profile.slot])}`);
      }
    });
  }
  /** Failed with nothing half-written: go back to the profile that was in use. */
  async #leave(entry) { try { await this.#select(entry); return 'No profile was damaged. Unplug the mouse, plug it back in and reconnect.'; } catch { return 'No profile was damaged, but the mouse may be on factory settings. Unplug it, plug it back in and reconnect.'; } }
  /** Failed after the erase: one attempt to put the old page back while the mouse still answers. */
  async #putBack(entry, active, old) {
    try {
      if (!sameBytes(await this.#read(entry.page, 0, PAGE_SIZE), old)) await this.#write(entry.page, old);
      this.journal.delete(this.spec.id); await this.#select(active);
      return 'The profile’s earlier contents were put back. Unplug the mouse, plug it back in and reconnect.';
    } catch { return 'This profile is now blank or incomplete on the mouse, so it may move slowly or ignore buttons. Plug it back in and connect to it in this browser: the earlier contents will be put back.'; }
  }
  /** A backup may point at macros that have since been replaced. New references must at least lead to a macro. */
  async #checkMacros(profile, expected) {
    const known = new Set(expected.macros().map(m => `${m.page},${m.offset}`));
    for (const { page, offset } of profile.macros()) if (!known.has(`${page},${offset}`)) {
      if (page > LAST_PAGE || offset > 0xf7 || !isMacroStart((await this.#read16(page, offset))[0])) throw new Error('A button uses a macro that is no longer on the mouse. Give that button something else first.');
    }
  }
}
