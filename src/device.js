// All traffic to the mouse goes through this file.
// Known hazard: a request sent while the mouse is saving a profile can corrupt it, and an immediate
// read-back may still look right. So: one operation at a time, never write the active profile,
// stay silent for a second after each write, then wait for the idle flag.
import { VENDOR_ID, PRODUCT_ID, USAGE_PAGE, STATUS_ID, PROFILE_IDS, PROFILE_SIZE, Profile, parseStatus, sameBytes } from './protocol.js';

export const FILTERS = [{ vendorId: VENDOR_ID, productId: PRODUCT_ID, usagePage: USAGE_PAGE }];
export const isConfigInterface = d => d.vendorId === VENDOR_ID && d.productId === PRODUCT_ID && d.collections.some(c => c.usagePage === USAGE_PAGE);
const nap = ms => new Promise(r => setTimeout(r, ms));

export class G600 {
  #queue = Promise.resolve();
  #broken = null;
  constructor(hid, timing = {}) {
    this.hid = hid;
    this.t = { settle: 2000, quiet: 1000, poll: 100, timeout: 4000, ...timing };
  }
  async open(progress = () => {}) { progress('open'); if (!this.hid.opened) await this.hid.open(); progress('settle', this.t.settle); await nap(this.t.settle); }
  async close() { if (this.hid.opened) await this.hid.close(); }

  #run(job) {
    const locked = () => {
      if (this.#broken) throw new Error(`Writing is paused after an earlier failure (${this.#broken}). Unplug the mouse, plug it back in and reconnect.`);
      return globalThis.navigator?.locks ? navigator.locks.request('g600-device', job) : job();
    };
    const p = this.#queue.then(locked);
    this.#queue = p.catch(() => {});
    return p;
  }

  async #get(id, size) {
    const v = await this.hid.receiveFeatureReport(id);
    let b = new Uint8Array(v.buffer, v.byteOffset, v.byteLength);
    if (b.length === size - 1) b = Uint8Array.of(id, ...b); // some WebHID implementations leave the ID out
    if (b.length < size || b[0] !== id) throw new Error(`Unexpected reply to report ${id.toString(16)}`);
    return b.slice(0, size);
  }
  async #idle() {
    const end = Date.now() + this.t.timeout;
    for (;;) {
      const s = parseStatus(await this.#get(STATUS_ID, 4));
      if (s.idle) return s;
      if (Date.now() > end) throw new Error('The mouse stayed busy');
      await nap(this.t.poll);
    }
  }
  /** The only way anything is ever sent. */
  async #send(id, payload) {
    await this.#idle();
    await this.hid.sendFeatureReport(id, payload);
    await nap(this.t.quiet);
    return this.#idle();
  }
  async #select(slot) {
    const s = await this.#send(STATUS_ID, Uint8Array.of(0x80 | (slot << 4), 0, 0));
    if (s.profile !== slot) throw new Error(`The mouse didn’t switch to profile ${slot + 1}`);
  }
  #setDpi(level) { return this.#send(STATUS_ID, Uint8Array.of(0x40 | (level << 1), 0, 0)); }
  async #readAll(progress = () => {}) { const out = []; for (const id of PROFILE_IDS) { progress('profile', out.length); out.push(new Profile(await this.#get(id, PROFILE_SIZE))); } return out; }

  readAll(progress = () => {}) { return this.#run(async () => { progress('status'); const status = await this.#idle(); return { status, profiles: await this.#readAll(progress) }; }); }

  activate(slot) {
    return this.#run(async () => {
      const p = new Profile(await this.#get(PROFILE_IDS[slot], PROFILE_SIZE));
      if (p.problems().length) throw new Error(`Profile ${slot + 1} isn’t safe to switch to: ${p.problems()[0]}`);
      await this.#select(slot);
      await this.#setDpi(p.defaultDpi);
    });
  }

  /** expected = what we last read, so changes made by other software are never overwritten silently. progress(text, part done from 0 to 1). */
  save(profile, expected, progress = () => {}) {
    return this.#run(async () => {
      const slot = profile.slot, issues = profile.problems();
      if (issues.length) throw new Error(issues[0]);
      progress('Checking the mouse', .05);
      const { profile: active } = await this.#idle();
      const live = await this.#readAll();
      if (!live[slot].equals(expected)) throw new Error('This profile changed on the mouse since it was read. Reconnect to load it again.');
      if (live[slot].equals(profile)) return;
      let moved = false;
      if (active === slot) {
        const spare = live.findIndex((p, i) => i !== slot && !p.problems().length);
        if (spare < 0) throw new Error('No other profile is safe to switch to while saving.');
        progress(`Switching to profile ${spare + 1} while saving`, .15);
        await this.#select(spare);
        moved = true;
      }
      try {
        progress(`Writing profile ${slot + 1}`, .4);
        await this.#send(PROFILE_IDS[slot], profile.bytes.slice(1));
        progress('Checking what was written', .7);
        const after = await this.#readAll();
        after.forEach((p, i) => { if (!sameBytes(p.bytes, (i === slot ? profile : live[i]).bytes)) throw new Error(`Profile ${i + 1} doesn’t match after writing`); });
        if (moved) {
          progress(`Switching back to profile ${slot + 1}`, .8);
          await this.#select(slot);
          await this.#setDpi(profile.defaultDpi);
        }
      } catch (e) { this.#broken = e.message; throw e; }
    });
  }
}
