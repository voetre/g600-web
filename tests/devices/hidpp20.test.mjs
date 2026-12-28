// HID++ 2.0 mice, against a strict simulator. The byte rows marked "recorded" come from real mice (see src/devices/hidpp20-profile.js).
import test from 'node:test'; import assert from 'node:assert/strict';
import { devices, Hidpp20Mouse } from '../../src/devices/hidpp20.js';
import { crc16, crcOk, withCrc, Hidpp20Profile } from '../../src/devices/hidpp20-profile.js';
import { SimulatedHidpp20 } from '../../src/devices/hidpp20-sim.js';
import { fromHex, toHex, sameBytes } from '../../src/protocol.js';

const get = id => devices.find(d => d.id === id), fast = { timeout: 60 };
const DESC = { g402: [1, 1, 1, 8, 3, 1024], g502s: [2, 3, 3, 11, 16, 256], g900: [3, 5, 1, 12, 16, 256], g203: [2, 1, 1, 6, 7, 256] };
const sim = (id, more) => new SimulatedHidpp20({ productId: get(id).productId, name: id, desc: DESC[id], lights: get(id).lights, ...more });
async function connect(id, more) { const hid = sim(id, more), m = new Hidpp20Mouse(hid, get(id), fast); await m.open(); return { hid, m, d: get(id), ...(await m.readAll()) }; }
const fnAt = (d, name) => d.functions.find(f => f.name === name).code;
const writes = hid => hid.log.filter(([f, fn]) => f && [1, 3, 6, 7, 8, 12].includes(fn));

test('checksum and layout against recorded data', () => {
  // The G900's list of profiles (libratbag #1847) and the G402's (#471)
  const dir = (head, size) => { const b = new Uint8Array(size).fill(255); b.set(fromHex(head)); return b; };
  assert.equal(crc16(dir('0001000000020100000300000004000000050000ffff0000', 256).subarray(0, 254)), 0xe5da);
  assert.equal(crc16(dir('000101000002000000030000ffff0000', 256).subarray(0, 254)), 0x03bc);
  assert.equal(crc16(new TextEncoder().encode('123456789')), 0x29b1); // the standard check value
  // G900 profile 2, recorded: volume keys on the DPI buttons, solid logo, macros on the right side
  const b = new Uint8Array(256).fill(255);
  b.set(fromHex('0102009001dc05d007800c0000')); b.set(fromHex('8001000180010002800100048001000880010010' + '0004000000050000' + '800300ea800300e9' + '9001ffff9002ffff900affff'), 32);
  b.set(fromHex('500072006f00660069006c006500200032'), 160); b.fill(0, 177, 208); b.fill(0, 208, 252); b[208] = b[230] = 1; b.set([0x61, 0xd7], 254);
  assert.ok(crcOk(b));
  const p = new Hidpp20Profile(b, { device: get('g900'), slot: 1, sector: 2, format: 3, buttons: 12, shift: true, enabled: true, rom: false }), say = i => p.describe(p.getButton('normal', i));
  assert.deepEqual([0, 5, 7, 8, 9, 10, 11].map(say), ['Left click', 'Macro (kept as it is)', 'Volume down', 'Volume up', 'Scroll left', 'Scroll right', 'Cycle profiles']);
  assert.deepEqual(p.dpi, [400, 1500, 2000, 3200, 0]); assert.equal(p.defaultDpi, 2); assert.equal(p.rate, 1000);
  assert.deepEqual(p.getLight('logo'), { effect: 1, color: '#000000' }); assert.equal(p.getLight('side').effect, 0); assert.deepEqual(p.problems(), []);
});

for (const d of devices) test(`${d.name}: every setting survives, and only its own bytes change`, async () => {
  const hid = d.simulate(); assert.deepEqual(devices.filter(x => x.matches(hid)), [d]);
  const m = d.driver(hid, fast); await m.open(); const { status, profiles } = await m.readAll(), was = profiles[status.profile], p = was.clone();
  assert.equal(status.mode, 'onboard'); assert.ok(p.equals(d.parse(p.toHex())));
  p.setButton('normal', d.buttons.at(-1).index, { mods: 3, key: 4 }); p.setButton('shift', 0, { code: fnAt(d, 'Mute') }); p.setDpi(4, d.dpi.min + d.dpi.step); p.defaultDpi = 4; p.rate = 500;
  for (const l of d.lights) p.setLight(l.id, { effect: 2, color: '#123456', duration: 5, brightness: 40 });
  await m.save(p, was); const after = await m.readAll(); assert.ok(after.profiles[status.profile].equals(p)); assert.equal(hid.dpi, 4);
  const allowed = new Set([0, 1, 11, 12]); for (let i = 0; i < 4; i++) { allowed.add(32 + 4 * d.buttons.at(-1).index + i); allowed.add(96 + i); } if (d.lights.length) for (let i = 208; i < 252; i++) allowed.add(i);
  const n = p.bytes.length, image = p.image(); image.forEach((v, i) => { if (v !== was.bytes[i]) assert.ok(allowed.has(i) || i >= n - 2, `byte ${i}`); }); assert.ok(crcOk(image));
  const sectors = new Set(hid.log.filter(([f, fn]) => f && fn === 6).map(([, , a, b]) => a << 8 | b)); assert.deepEqual([...sectors], [status.profile + 1]);
});

test('light bytes', async () => {
  const { profiles: [p] } = await connect('g502s'), at = o => toHex(p.bytes.subarray(o, o + 11));
  p.setLight('side', { effect: 3, duration: 8, brightness: 100 }); assert.equal(at(219), '0300000000001f40000000'); assert.equal(at(241), at(219)); // recorded
  p.setLight('side', { brightness: 0 }); assert.equal(p.getLight('side').brightness, 1);
  p.setLight('side', { color: '#1c97bf' }); assert.equal(at(219), '011c97bf00000000000000'); // recorded
  p.setLight('logo', { effect: 2, color: '#00dcff', duration: 8, brightness: 100 }); assert.equal(at(208), '0a00dcff1f400000000000'); // recorded
  p.setLight('logo', { effect: 0 }); assert.equal(at(208), '00'.repeat(11)); assert.throws(() => p.setLight('logo', { effect: 9 })); assert.throws(() => p.setLight('x', {}));
  p.bytes[208] = 4; assert.equal(p.getLight('logo').effect, -1); assert.match(p.notes().join(), /lighting effect/);
  const g = (await connect('g203')).profiles[0]; g.setLight('color', { effect: 1, color: '#ff0000' }); for (const o of [208, 219, 230, 241]) assert.equal(toHex(g.bytes.subarray(o, o + 4)), '01ff0000');
});

test('buttons: unassigned, unknown values and macros', async () => {
  const { hid, m, d } = await connect('g502s'), s = hid.mem.get(1); s.set([0, 4, 0, 0x10], 32 + 20); s.set([0x90, 0x05, 0xff, 0], 32 + 24); s.set([0x90, 0x0d, 0, 2], 32 + 28); s.set([0, 0, 0, 0], 32 + 32); hid.mem.set(1, withCrc(s));
  const { profiles } = await m.readAll(), was = profiles[0], p = was.clone(), macro = p.getButton('normal', 5);
  assert.equal(p.describe(macro), 'Macro (kept as it is)'); assert.equal(p.describe(p.getButton('normal', 6)), 'Cycle DPI'); assert.equal(p.describe(p.getButton('normal', 7)), 'Switch to a set profile'); assert.ok(p.getButton('normal', 8).code > 0);
  for (let i = 0; i < 11; i++) p.setButton('normal', i, p.getButton('normal', i)); assert.ok(sameBytes(p.bytes, was.bytes));
  p.setButton('normal', 5, {}); assert.equal(toHex(p.bytes.subarray(52, 56)), '8000ffff'); p.setButton('normal', 5, macro); assert.ok(p.equals(was), 'undo brings the macro back');
  p.setButton('shift', 5, { key: 4 }); p.setButton('shift', 5, {}); assert.ok(p.equals(was));
  p.setButton('normal', 5, { code: fnAt(d, 'G-Shift (hold)') }); await m.save(p, was); assert.ok((await m.readAll()).profiles[0].equals(p));
  await assert.rejects(m.save(was.clone(), p), /macro that is no longer/); // as when loading an old backup
  assert.throws(() => p.setButton('normal', 0, { code: 123 })); assert.throws(() => p.setButton('normal', 11, {})); assert.throws(() => p.setButton('normal', 1, { key: 256 }));
});

test('nothing is written when it shouldn’t be', async () => {
  const { hid, m, d, profiles: [was] } = await connect('g402'), broken = was.clone(), good = was.clone(); good.rate = 250;
  broken.setButton('normal', 0, {}); await assert.rejects(m.save(broken, was), /left click/);
  const off = was.clone(); off.setDpi(off.defaultDpi, 0); await assert.rejects(m.save(off, was), /starting DPI/);
  await assert.rejects(m.save(good, good), /changed on the mouse/); await m.save(was.clone(), was); assert.equal(writes(hid).length, 0);
  assert.throws(() => was.clone().setDpi(0, 500), /steps of 80/); assert.throws(() => d.parse('00')); assert.throws(() => get('g900').parse(was.toHex()), /another mouse/);
  const hurt = was.toHex().split(''); hurt[200] = hurt[200] === '0' ? '1' : '0'; assert.throws(() => d.parse(hurt.join('')), /damaged/);
});

test('empty and damaged profiles are read-only', async () => {
  const { hid, m, profiles } = await connect('g502s', { empty: [1] }); assert.deepEqual(profiles.map(p => p.readOnly), [false, true, false]);
  assert.equal(profiles[1].info.sector, 0x102); assert.ok(profiles[1].equals(get('g502s').parse(profiles[1].toHex()))); assert.match(profiles[2].notes().join(), /switched off/);
  const p = profiles[1].clone(); p.rate = 125; await assert.rejects(m.save(p, profiles[1]), /built-in settings/);
  hid.mem.get(1)[40] ^= 1; const q = profiles[0].clone(); q.rate = 125; await assert.rejects(m.save(q, profiles[0]), /empty or damaged/); assert.equal(writes(hid).length, 0);
  hid.mem.get(0)[2] ^= 1; const r = await m.readAll(); assert.ok(r.profiles.every(x => x.readOnly)); // the list itself is damaged
  const g900 = await connect('g900', { empty: [3] }); assert.equal(g900.profiles[3].info.sector, 0x101); // fewer built-in profiles than slots
  const lists = await connect('g502s'), dir = lists.hid.mem.get(0).slice(); dir.set([1, 1, 1, 0, 0, 2, 1, 0, 0, 2, 1, 0]); lists.hid.mem.set(0, withCrc(dir)); // points into the built-in area, then one sector twice
  assert.deepEqual((await lists.m.readAll()).profiles.map(x => x.readOnly), [true, false, true]);
});

test('which profile is in use, and software control', async () => {
  const { hid, m } = await connect('g900', { enabled: [1] }); hid.current = [0, 2]; hid.mode = 2;
  const { status, profiles } = await m.readAll(); assert.deepEqual(status, { profile: 1, mode: 'host' }); assert.equal(hid.mode, 2, 'reading doesn’t change it');
  const p = profiles[0].clone(), said = []; p.rate = 500; await m.save(p, profiles[0], (text, part) => said.push([text, part]));
  assert.equal(hid.mode, 1); assert.match(said.map(s => s[0]).join(), /software control/); assert.ok(said.every(([, v], i) => !i || v >= said[i - 1][1]));
  assert.deepEqual(hid.current, [0, 2]); assert.ok(!hid.log.some(([f, fn]) => f && fn === 3), 'another profile stays in use');
});

test('unknown versions are refused', async () => {
  for (const [at, value, why] of [[0, 2, /memory layout 2/], [1, 5, /profile format 5/], [1, 1, /lighting in profile format 1/], [2, 3, /macro format 3/], [5, 4, /4 buttons/], [5, 17, /17 buttons/], [7, 2, /sector size 512/], [6, 1, /add up/]]) {
    const { hid, m } = await connect('g502s'); hid.desc[at] = value; await assert.rejects(m.readAll(), why); assert.equal(writes(hid).length, 0);
  }
  const { hid, m } = await connect('g402'); hid.mode = 0; await assert.rejects(m.readAll(), /unknown mode/);
  const none = sim('g402'), send = none.sendReport.bind(none); none.sendReport = (id, data) => { if (data[1] === 0 && data[3] === 0x81) data[3] = 0x82; return send(id, data); };
  await assert.rejects(new Hidpp20Mouse(none, get('g402'), fast).open(), /no onboard profiles/);
});

test('failures stop everything', async () => {
  const change = r => { const p = r.profiles[0].clone(); p.rate = 250; return p; };
  let r = await connect('g502s'); r.hid.silent = true; await assert.rejects(r.m.readAll(), /didn’t answer/); r.hid.silent = false; await assert.rejects(r.m.readAll(), /earlier failure/);
  r = await connect('g502s'); r.hid.corrupt = b => { b[50] ^= 1; }; await assert.rejects(r.m.save(change(r), r.profiles[0]), /doesn’t match/); await assert.rejects(r.m.save(change(r), r.profiles[0]), /Unplug/);
  r = await connect('g502s'); r.hid.refuse = (f, fn) => f && fn === 7; await assert.rejects(r.m.save(change(r), r.profiles[0]), /internal error/); assert.equal(r.hid.log.filter(([f, fn]) => f && fn === 7).length, 1, 'no retry'); await assert.rejects(r.m.readAll(), /earlier failure/);
  r = await connect('g502s'); r.hid.refuse = (f, fn) => f && fn === 5; await assert.rejects(r.m.readAll(), /refused/); r.hid.refuse = null; await r.m.readAll(); // a refused read is harmless
  r = await connect('g502s'); r.hid.silent = true; const waiting = r.m.readAll(); await new Promise(f => setTimeout(f, 5)); await r.m.close(); await assert.rejects(waiting, /closed/);
});

test('other traffic is ignored, and calls wait their turn', async () => {
  const { hid, m, profiles } = await connect('g502s'); hid.noise = true;
  const p = profiles[0].clone(); p.rate = 250; const [, r] = await Promise.all([m.save(p, profiles[0]), m.readAll()]); assert.ok(r.profiles[0].equals(p));
});

for (const id of ['g402', 'g502s', 'g900']) test(`${id}: a save cut short can be repaired`, async () => {
  const { hid, m, d, status, profiles: [was] } = await connect(id), p = was.clone(); p.rate = 250; p.setButton('normal', 3, { key: 4 });
  const stored = { original: was.toHex(), written: p.toHex() }, before = new Map([...hid.mem].map(([k, v]) => [k, v.slice()]));
  hid.cutAfter = id === 'g402' ? 32 : 8; await assert.rejects(m.save(p, was), /disconnected/); await assert.rejects(m.repair(p), /Unplug/); await m.close();
  for (const which of ['written', 'original']) {
    if (which === 'original') hid.mem.get(1)[60] ^= 1;
    const again = new Hidpp20Mouse(hid, d, fast); await again.open(); const r = await again.readAll(), bad = r.profiles[0]; assert.equal(r.status.profile, status.profile);
    assert.ok(bad.damaged && bad.readOnly && r.profiles.slice(1).every(x => !x.damaged)); assert.equal(bad.notes().length, 1); assert.match(bad.notes()[0], /damaged/); assert.ok(d.parse(bad.toHex()).damaged);
    await assert.rejects(again.repair(bad), /built-in settings/); hid.log = [];
    const good = d.parse(stored[which]), parts = []; await assert.rejects(again.save(good, bad), /empty or damaged/); assert.equal(writes(hid).length, 0);
    await again.repair(good, (text, part) => parts.push(part)); assert.ok(parts.every((v, i) => !i || v >= parts[i - 1]) && parts.at(-1) === 1);
    for (const [k, v] of hid.mem) assert.ok(sameBytes(v, k === 1 ? good.image() : before.get(k)), `sector ${k}`);
    assert.deepEqual([...new Set(hid.log.filter(([f, fn]) => f && fn === 6).map(x => x[3]))], [1]);
    const after = await again.readAll(); assert.ok(after.profiles[0].equals(good) && !after.profiles[0].damaged); await assert.rejects(again.repair(good), /isn’t damaged/); await again.close();
  }
});

test('repairs that are refused write nothing', async () => {
  const start = async more => { const r = await connect('g502s', more), good = r.profiles[0].clone(); r.hid.mem.get(1)[40] ^= 1; return { ...r, good }; };
  const no = async (r, p, why) => { r.hid.log = []; await assert.rejects(r.m.repair(p), why); assert.equal(writes(r.hid).length, 0); };
  let r = await start(); for (const v of [0, 255]) { r.hid.mem.set(1, new Uint8Array(256).fill(v)); const [e] = (await r.m.readAll()).profiles; assert.ok(e.readOnly && !e.damaged); assert.match(e.notes().join(), /^[^.]*never set up[^.]*\.$/); await no(r, r.good, /is empty/); }
  r = await start(); const dir = r.hid.mem.get(0).slice(); r.hid.mem.get(0)[2] ^= 1; await no(r, r.good, /no longer lists/); // damaged list
  dir.set([0, 4], 0); r.hid.mem.set(0, withCrc(dir)); await no(r, r.good, /doesn’t fit/); // the slot now lives elsewhere
  r = await start(); const p = r.good.clone(); p.setButton('normal', 0, {}); await no(r, p, /left click/);
  for (const [at, v] of [[1, 3], [5, 12], [9, 0]]) { r = await start(); r.hid.desc[at] = v; await no(r, r.good, /doesn’t fit/); }
  r = await start(); await no(r, (await connect('g900')).profiles[0], /doesn’t fit/);
  r = await start(); const b = r.good.bytes.slice(); b.set([0, 16, 0, 0], 52); await no(r, new Hidpp20Profile(b, r.good.info), /macro/);
  r = await start(); let odd = 0; const hid = r.hid, send = hid.sendReport.bind(hid); hid.sendReport = (id, x) => { if (x[1] && x[2] >> 4 === 5 && x[4] === 1 && !x[5] && !x[6]) hid.mem.get(1)[1] = ++odd; return send(id, x); }; await no(r, r.good, /same twice/);
  // A failed repair stops everything, as a failed save does
  r = await start(); r.hid.corrupt = x => { x[50] ^= 1; }; await assert.rejects(r.m.repair(r.good), /doesn’t match/); await assert.rejects(r.m.repair(r.good), /Unplug/);
});

test('built-in settings can’t pass for a stored profile', async () => {
  const { d, profiles } = await connect('g502s', { empty: [1] }), text = profiles[1].toHex(), edit = (s, at, v) => s.slice(0, at * 2) + v + s.slice(at * 2 + 2);
  const back = d.parse(text); assert.ok(back.readOnly && !back.damaged && back.problems().length);
  assert.throws(() => d.parse(edit(text, 9, '06')), /makes no sense/); assert.throws(() => d.parse(edit(edit(text, 9, '06'), 10, '00')), /damaged/); assert.throws(() => d.parse(edit(profiles[0].toHex(), 9, '05')), /makes no sense/);
});

test('the simulator is strict', async () => {
  const hid = sim('g402'); let last; hid.addEventListener('inputreport', e => { last = new Uint8Array(e.data.buffer); }); await hid.open();
  const ask = async (fn, ...p) => { const b = new Uint8Array(19); b.set([255, 0x0e, fn << 4 | 1, ...p]); await hid.sendReport(0x11, b); await new Promise(f => setTimeout(f, 3)); return last[1] === 0xff ? last[4] : 0; };
  assert.equal(await ask(5, 0, 3, 0, 0), 2, 'recorded: a G402 refuses sector 3'); assert.equal(await ask(5, 0, 1, 3, 0xf1), 2); assert.equal(await ask(7, 1), 2); assert.equal(await ask(8), 2);
  assert.equal(await ask(6, 1, 1, 0, 0, 4, 0), 2, 'built-in area'); assert.equal(await ask(6, 0, 1, 0, 0, 1, 0), 2, 'wrong size'); assert.equal(await ask(6, 0, 9, 0, 0, 4, 0), 2);
  const before = hid.mem.get(1).slice(); assert.equal(await ask(6, 0, 1, 0, 0, 4, 0), 0); for (let i = 0; i < 64; i++) assert.equal(await ask(7, 9), 0); assert.equal(await ask(7, 9), 2); assert.equal(await ask(8), 4, 'bad checksum');
  assert.equal(await ask(6, 0, 1, 0, 0, 4, 0), 0); assert.equal(await ask(8), 2, 'too short'); assert.equal(await ask(6, 0, 1, 0, 0, 4, 0), 0); assert.equal(await ask(4), 2, 'interrupted'); assert.ok(sameBytes(hid.mem.get(1), before));
  hid.mode = 2; assert.equal(await ask(6, 0, 1, 0, 0, 4, 0), 2); assert.equal(await ask(15), 7); await assert.rejects(hid.sendReport(0x10, new Uint8Array(6))); await assert.rejects(hid.sendReport(0x11, new Uint8Array(5)));
});
