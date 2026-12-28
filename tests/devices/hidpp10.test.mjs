import test from 'node:test'; import assert from 'node:assert/strict';
import { devices } from '../../src/devices/hidpp10.js'; import { Profile, crc, crcOk, seal } from '../../src/devices/hidpp10-profile.js';
import { sampleMemory } from '../../src/devices/hidpp10-sim.js'; import { browserJournal, Hidpp10 } from '../../src/devices/hidpp10-driver.js'; import { fromHex, toHex } from '../../src/protocol.js';
const fast = { settle: 0, timeout: 60, drain: 10 }, by = id => devices.find(d => d.id === id), specOf = d => d.simulate().spec;
const rig = async (d, o) => { const sim = d.simulate(o), m = d.driver(sim, fast); await m.open(); return { d, sim, m, ...(await m.readAll()) }; };
const edit = (d, p) => { const q = p.clone(); q.setButton('normal', d.buttons.at(-1).index, { mods: 1, key: 4 }); q.rate = 250; return q; };
const again = async ({ d, sim }) => { sim.replug(); sim.on = () => {}; const m = d.driver(sim, fast); await m.open(); return { m, ...(await m.readAll()) }; };
const wrote = sim => sim.log.filter(l => l[2] === 0x82 && l[3] === 0xa0).length;

// Pages of real mice, from the traffic logs users posted in libratbag issues #1316 (G500) and #979 (G700). Only the unnamed, factory-like ones.
const real = (head, zerosTo, sum) => { const b = new Uint8Array(512).fill(0xff); b.fill(0, 0, zerosTo); b.set(fromHex(head.replace(/\s/g, ''))); b.set(sum, 510); return b; };
const REAL_G500 = real(`ff000080 001100112211 002200222212 004400442222 006700671222 00cc00cc1221 01021010 01
  810100 810200 810400 810800 811000 812000 830100 830200 830400 830800 8f0000 8f0000 8f0000 4c47533032`, 0x1f7, [0xd1, 0x02]);
const REAL_G700 = real(`11112211 22222212 33332222 44441222 88881221 02 800110 02 012c025864ffbc000931
  810100 810200 810400 810800 811000 8fffff 814000 830300 830800 830400 831100 830100 830200 4c47533032 500072006f00660069006c006500200033`, 0x1f3, [0x3e, 0x68]);
test('checksum agrees with pages from real mice', () => {
  assert.ok(crcOk(REAL_G500)); assert.ok(crcOk(REAL_G700));
  const dir = new Uint8Array(512).fill(0xff); dir.set([2, 0, 1]); assert.equal(crc(dir.subarray(0, 510)), 0xc437);
});
test('real pages are read as their owners’ tools showed them', () => {
  const g5 = by('g500'), p = new Profile(specOf(g5), 0, REAL_G500); assert.deepEqual(p.problems(), []); assert.deepEqual(p.dpi, [400, 800, 1600, 2425, 4800]); assert.equal(p.defaultDpi, 2); assert.equal(p.rate, 1000);
  assert.deepEqual(g5.buttons.map(b => p.describe(p.getButton('normal', b.index))), ['Left click', 'Right click', 'Middle click', 'Back', 'Forward', 'Mouse button 6', 'Scroll left', 'Scroll right', 'DPI up', 'DPI down']);
  const g7 = by('g700'), q = new Profile(specOf(g7), 2, REAL_G700); assert.deepEqual(q.problems(), []); assert.deepEqual(q.dpi, [400, 800, 1200, 1600, 3200]); assert.equal(q.rate, 500);
  assert.equal(q.describe(q.getButton('normal', 7)), 'Show battery level'); assert.equal(q.describe(q.getButton('normal', 10)), 'Cycle profiles up'); assert.deepEqual(q.getButton('normal', 5), { code: 0, mods: 0, key: 0 });
  q.setButton('normal', 5, { code: 0 }); assert.deepEqual([...q.page], [...REAL_G700], 'an unchanged button keeps its odd bytes');
});
test('setters touch only their own bytes', () => {
  const at = (id, f) => { const d = by(id), page = sampleMemory(specOf(d))[specOf(d).home ?? 2], p = new Profile(specOf(d), 0, page); f(p); return [...p.bytes].flatMap((v, i) => v === page[i] ? [] : [i]); };
  assert.deepEqual(at('g500', p => p.setDpi(4, 5700)), [29, 31]); assert.deepEqual(at('g700', p => p.setDpi(1, 5700)), [4, 5]); assert.deepEqual(at('g9', p => p.setDpi(4, 1000)), [16]);
  assert.deepEqual(at('g500', p => p.defaultDpi = 3), [35]); assert.deepEqual(at('g700', p => p.defaultDpi = 3), [20]);
  assert.deepEqual(at('g500', p => p.rate = 125), [38]); assert.deepEqual(at('g700', p => p.rate = 125), [24]); assert.deepEqual(at('g9', p => p.rate = 125), [22]);
  assert.deepEqual(at('g9x', p => p.setLight('color', { color: '#010203' })), [0, 1, 2]); assert.deepEqual(at('g9', p => p.setButton('normal', 9, { mods: 1, key: 9 })), [50, 51, 52]);
  assert.deepEqual(at('g700', p => p.setButton('normal', 12, { mods: 7, key: 9 })), [71, 72, 73]);
});
test('DPI numbers', () => {
  for (const d of devices) { const p = new Profile(specOf(d), 0, sampleMemory(specOf(d))[specOf(d).home ?? 2]); for (let v = d.dpi.min; v <= d.dpi.max; v += d.dpi.step) { p.setDpi(0, v); assert.equal(p.dpi[0], v, `${d.name} ${v}`); } for (const v of [d.dpi.min - 1, d.dpi.max + d.dpi.step, 201, NaN]) assert.throws(() => p.setDpi(0, v)); }
  const p = new Profile(specOf(by('g500')), 0, REAL_G500); p.bytes.set([0, 0xf3, 0, 0xf3], 4); assert.equal(p.dpi[0], 5700); p.setDpi(0, 5700); assert.equal(p.bytes[5], 0xf3); assert.deepEqual(p.problems(), []);
  const q = new Profile(specOf(by('g9')), 0, sampleMemory(specOf(by('g9')))[2]); q.setDpi(0, 200); assert.equal(q.bytes[4], 0x81); q.setDpi(0, 3200); assert.equal(q.bytes[4], 0x90);
});
test('switching levels off and on', () => {
  const p = new Profile(specOf(by('g500')), 0, REAL_G500); p.setDpi(4, 0); assert.deepEqual([...p.bytes.subarray(28, 34)], [0, 0, 0, 0, 0, 0]); assert.deepEqual(p.problems(), []); p.setDpi(4, 4800); assert.deepEqual([...p.page], [...REAL_G500]);
  p.setDpi(1, 0); assert.match(p.problems()[0], /in order/); const q = new Profile(specOf(by('g9')), 0, sampleMemory(specOf(by('g9')))[2]); q.defaultDpi = 0; assert.match(q.problems()[0], /can’t be changed/);
});
test('unusable or unknown contents block saving', () => {
  const bad = (f, re) => { const p = new Profile(specOf(by('g700')), 0, REAL_G700); f(p); assert.match(p.problems().join(' '), re); };
  bad(p => p.setButton('normal', 0, { mods: 0, key: 4 }), /left click/); bad(p => { p.bytes[24] = 0xfa; }, /polling/); bad(p => { p.bytes[1] = 0; }, /out of range/); bad(p => { p.bytes[0] = 0xf4; }, /out of range/); bad(p => { p.bytes[38] = 0x90; }, /doesn’t know/); bad(p => { p.bytes[38] = 0; }, /doesn’t know/); bad(p => { p.defaultDpi = 4; p.setDpi(4, 0); }, /switched off/);
  assert.match(new Profile(specOf(by('g500')), 0, new Uint8Array(512).fill(0xff)).problems().join(' '), /checksum/);
  assert.throws(() => new Profile(specOf(by('g700')), 0, REAL_G700).setButton('normal', 3, { code: 0x070300 }), /Bad button/);
});
test('backups', () => {
  const p = new Profile(specOf(by('g500')), 0, REAL_G500), h = p.toHex(); assert.ok(by('g500').parse(h).equals(p));
  assert.throws(() => by('g500s').parse(h), /Not a G500s/); assert.throws(() => by('g500').parse(h.slice(0, 40) + 'ee' + h.slice(42)), /checksum/); assert.throws(() => by('g500').parse('zz')); assert.throws(() => by('g500').parse(''));
});
test('only the interface with both report sizes is ours', () => {
  const d = by('g500'), sim = d.simulate(); assert.ok(d.matches(sim)); assert.ok(!by('g500s').matches(sim)); sim.collections.pop(); assert.ok(!d.matches(sim)); assert.ok(by('g9x').matches(by('g9x').simulate({ pid: 0xc249 })));
});

for (const d of devices) test(`${d.name}: saving`, async t => {
  await t.test('reads without changing anything', async () => { const { sim, profiles } = await rig(d); assert.equal(profiles.length, d.profiles); assert.ok(profiles.every(p => !p.problems().length)); assert.ok(sim.log.every(l => l[2] === 0x81 || l[2] === 0x83)); assert.deepEqual(sim.faults, []); });
  await t.test('writes one page and leaves the rest', async () => {
    const { sim, m, profiles } = await rig(d), before = sim.mem.map(p => p.slice()), slot = d.profiles - 1, p = edit(d, profiles[slot]); await m.save(p, profiles[slot]);
    const page = d.profiles > 1 ? 6 : specOf(d).home; assert.deepEqual(sim.mem[page], p.page); assert.ok(crcOk(sim.mem[page])); before.forEach((b, i) => i && i !== page && assert.deepEqual(sim.mem[i], b, `page ${i}`));
    assert.equal(wrote(sim), 3); assert.equal(sim.active, 0); assert.deepEqual(sim.faults, []); assert.equal(sim.journal.get(d.id), undefined);
    const after = await again({ d, sim }); assert.ok(after.profiles[slot].equals(p)); assert.equal(after.status.profile, 0);
  });
});
test('packets match the log of a real save', async () => { // [#1316], first and last packet and the flash commands
  const d = by('g500'), mem = sampleMemory(specOf(d)); mem[2] = REAL_G500; const { sim, m, profiles } = await rig(d, { mem: mem.map(p => p.slice()) }), p = profiles[0].clone(); p.rate = 125; await m.save(p, profiles[0]);
  const sent = sim.log.filter(l => l[2] >= 0x80 && l[2] !== 0x81 && l[2] !== 0x83).map(l => toHex(l)); assert.equal(sent[0], '1000800fff0000'); assert.equal(sent[1], '100080a1010000');
  assert.equal(sent[2], '110092000100000000010000' + '00ff000080001100'); assert.equal(sent[3], '11009301112211002200222212004400' + '44222200'); assert.equal(sent.filter(s => /^11009[23]/.test(s)).length, 34);
  assert.deepEqual(sent.filter(s => s.startsWith('110082a0')), ['110082a002000000000002000000000000000000', '110082a003000000000002000000010000000000', '110082a003000000000002800000010000000000']); assert.equal(sent.at(-1), '1000800f000000');
});
test('nothing is written when nothing changed, or when it isn’t safe', async () => {
  const { sim, m, d, profiles } = await rig(by('g700')); await m.save(profiles[1].clone(), profiles[1]); const p = edit(d, profiles[1]);
  const bad = p.clone(); bad.setButton('normal', 0, {}); await assert.rejects(m.save(bad, profiles[1]), /left click/);
  const other = sim.mem[3].slice(); other[80] ^= 1; sim.mem[3] = seal(other); await assert.rejects(m.save(p, profiles[1]), /changed on the mouse/);
  assert.equal(wrote(sim), 0); assert.ok(sim.log.every(l => l[2] === 0x81 || l[2] === 0x83));
});
test('a macro button is described, kept and can move, and stale macros are refused', async () => {
  const { sim, m, profiles } = await rig(by('g700')), v = profiles[0].getButton('normal', 7); assert.equal(profiles[0].describe(v), 'Macro (page 7, 0)');
  const p = profiles[0].clone(); p.setButton('normal', 4, v); await m.save(p, profiles[0]); assert.deepEqual([...sim.mem[2].subarray(47, 50)], [7, 0, 0]);
  const q = p.clone(); q.bytes.set([9, 0, 0], 47); await assert.rejects(m.save(q, p), /macro/); assert.equal(wrote(sim), 3);
});
test('a mouse with an unknown layout is not touched', async () => {
  const d = by('g9x'), broken = async f => { const mem = sampleMemory(specOf(d)); f(mem); return assert.rejects(rig(d, { mem }), /list of profiles/); };
  await broken(m => m[1].fill(0xff)); await broken(m => { m[1][1] = 4; m[1] = seal(m[1]); }); await broken(m => { m[1][0] = 0x11; m[1] = seal(m[1]); }); await broken(m => { m[1][3] = 2; m[1] = seal(m[1]); });
  const mem = sampleMemory(specOf(d)); mem[4][20] ^= 1; const { m, profiles, sim } = await rig(d, { mem }), p = edit(d, profiles[2]); await assert.rejects(m.save(p, profiles[2]), /checksum/); assert.equal(wrote(sim), 0);
});
test('a G500s uses page 5 wherever the list puts it, and one without it is refused', async () => {
  const d = by('g500s'), mem = sampleMemory(specOf(d)); mem[1].set([6, 0, 1, 5, 0, 1], 0); mem[1] = seal(mem[1]); const { sim, m, profiles, status } = await rig(d, { mem }); assert.equal(status.profile, 0);
  const p = edit(d, profiles[0]); await m.save(p, profiles[0]); assert.deepEqual(sim.mem[5], p.page); assert.equal(sim.active, 1); assert.deepEqual(sim.faults, []);
  const none = sampleMemory(specOf(d)); none[1][0] = 2; none[1] = seal(none[1]); await assert.rejects(rig(d, { mem: none }), /list of profiles/);
});
test('factory settings are reported, and saving switches the profile on', async () => {
  const d = by('g700'), sim = d.simulate(); sim.active = 'factory'; sim.saved = 'factory'; const m = d.driver(sim, fast); await m.open(); const { status, profiles } = await m.readAll();
  assert.ok(status.factory); assert.match(profiles[0].notes()[0], /factory/); await m.save(edit(d, profiles[3]), profiles[3]); assert.equal(sim.active, 3);
});

// ---- the risky moments ----
const steps = [['erase', 1, 'half'], ['erase', 1, 'unplug'], ['copy', 1, 'unplug'], ['copy', 1, 'half'], ['upload', 18, 'unplug'], ['upload', 25, 'unplug'], ['copy', 2, 'unplug'], ['copy', 2, 'half']];
for (const id of ['g500', 'g700']) test(`${id}: unplugged after the erase began, the old profile comes back on the next connection`, async () => {
  for (const [step, n, how] of steps) {
    const r = await rig(by(id)), { sim, m, d, profiles } = r, before = sim.mem.map(p => p.slice()), p = edit(d, profiles[0]); sim.steps = {}; sim.on = (s, c) => s === step && c === n ? how : undefined;
    await assert.rejects(m.save(p, profiles[0]), /Plug it back in and connect/); assert.ok(sim.journal.get(d.id));
    if (id === 'g700') { sim.replug(); assert.equal(sim.running, null, 'the G700 restarts on factory settings, not on the blank page'); }
    const after = await again(r); before.forEach((b, i) => i && assert.deepEqual(sim.mem[i], b, `${step} ${n} ${how}: page ${i}`));
    if (step !== 'erase' || how === 'half') assert.match(after.profiles[0].notes()[0], /interrupted/); assert.equal(sim.journal.get(d.id), undefined); assert.deepEqual(sim.faults, []);
    await after.m.save(p, after.profiles[0]); assert.deepEqual(sim.mem[2], p.page);
  }
});
test('unplugged a second time while the old profile is being put back', async () => {
  const r = await rig(by('g500')), { sim, m, d, profiles } = r, old = sim.mem[2].slice(); sim.on = s => s === 'copy' ? 'half' : undefined; await assert.rejects(m.save(edit(d, profiles[0]), profiles[0]));
  sim.replug(); const m2 = d.driver(sim, fast); await m2.open(); await assert.rejects(m2.readAll(), /interrupted/); await assert.rejects(m2.readAll(), /paused/);
  await again(r); assert.deepEqual(sim.mem[2], old);
});
test('unplugged before the erase, nothing changes', async () => {
  for (const [step, n] of [['upload', 1], ['upload', 9], ['set', 1]]) { const r = await rig(by('g700')), { sim, m, d, profiles } = r, old = sim.mem[2].slice(); sim.steps = {}; sim.on = (s, c) => s === step && c === n ? 'unplug' : undefined; await assert.rejects(m.save(edit(d, profiles[0]), profiles[0]), /No profile was damaged/); assert.equal(sim.journal.get(d.id), undefined); await again(r); assert.deepEqual(sim.mem[2], old); }
});
test('refusals and silence after the erase: the old profile is put back at once and writing stops', async () => {
  for (const how of ['error', 'silent']) for (const [step, n] of [['erase', 1], ['copy', 1], ['upload', 20], ['copy', 2]]) {
    const { sim, m, d, profiles } = await rig(by('g9x')), before = sim.mem.map(p => p.slice()); sim.steps = {}; sim.on = (s, c) => s === step && c === n ? how : undefined;
    await assert.rejects(m.save(edit(d, profiles[1]), profiles[1]), /earlier contents were put back/); before.forEach((b, i) => i && assert.deepEqual(sim.mem[i], b, `${how} ${step} ${n}`)); assert.equal(sim.active, 0); assert.equal(sim.journal.get(d.id), undefined);
    const n0 = sim.log.length; await assert.rejects(m.save(edit(d, profiles[1]), profiles[1]), /paused/); assert.equal(sim.log.length, n0);
  }
});
test('a page that went in wrong is noticed and undone', async () => {
  const { sim, m, d, profiles } = await rig(by('g700')), old = sim.mem[2].slice(); sim.steps = {}; sim.on = (s, c) => { if (s === 'copy' && c === 2) sim.mem[2][40] &= 0xfe; };
  sim.mem[2][40]; const p = edit(d, profiles[0]); p.setButton('normal', 1, { mods: 0xff, key: 0xff }); await assert.rejects(m.save(p, profiles[0]), /doesn’t match after writing.*put back/); assert.deepEqual(sim.mem[2], old);
});
test('data that arrives wrong in RAM never reaches the erase', async () => {
  const { sim, m, d, profiles } = await rig(by('g500')); sim.steps = {}; sim.on = (s, c) => { if (s === 'upload' && c === 17) sim.mem[0][9] ^= 4; };
  await assert.rejects(m.save(edit(d, profiles[0]), profiles[0]), /didn’t arrive.*No profile was damaged/); assert.equal(wrote(sim), 0);
});
test('a journal for something else leaves the mouse alone', async () => {
  const d = by('g500'), { sim } = await rig(d), old = toHex(sim.mem[2]); const next = sim.mem[2].slice(); next[38] = 8; sim.journal.set(d.id, { page: 2, active: 0, old, next: toHex(seal(next)) });
  const other = sim.mem[2].slice(); other[20] = 0x30; other[60] = 0; sim.mem[2] = seal(other); const { profiles } = await again({ d, sim }); assert.equal(wrote(sim), 0); assert.deepEqual(profiles[0].notes(), profiles[0].notes().filter(n => !/interrupted/.test(n))); assert.equal(sim.journal.get(d.id), undefined);
});
test('the browser journal survives a reload and copes without storage', () => {
  const kept = new Map(); globalThis.localStorage = { getItem: k => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, v), removeItem: k => kept.delete(k) };
  try { browserJournal.set('x', { page: 2 }); assert.equal(JSON.parse(kept.get('hidpp10.unfinished.x')).page, 2); browserJournal.delete('x'); assert.equal(kept.size, 0); kept.set('hidpp10.unfinished.y', '{"page":3}'); assert.deepEqual(browserJournal.get('y'), { page: 3 }); } finally { delete globalThis.localStorage; }
  browserJournal.set('x', { page: 4 }); assert.deepEqual(browserJournal.get('x'), { page: 4 }); browserJournal.delete('x'); assert.equal(browserJournal.get('x'), null);
});
test('a late answer is not taken for the next one', async () => {
  const d = by('g500'), sim = d.simulate(); let slow = true; const m = new Hidpp10(sim.spec, sim, { settle: 0, timeout: 20, drain: 60 }); await m.open(); sim.on = s => { sim.delay = s === 'read' && slow ? 40 : 0; if (s === 'read') slow = false; };
  await assert.rejects(m.readAll(), /in time/); const { profiles } = await m.readAll(); assert.deepEqual(profiles[0].page, sim.mem[2]);
});
test('two saves at once are queued, and progress rises', async () => {
  const { sim, m, d, profiles } = await rig(by('g700')), a = edit(d, profiles[1]), b = edit(d, profiles[2]), parts = []; await Promise.all([m.save(a, profiles[1], (t, part) => parts.push(part)), m.save(b, profiles[2])]);
  assert.deepEqual(sim.mem[3], a.page); assert.deepEqual(sim.mem[4], b.page); assert.deepEqual(sim.faults, []); assert.ok(parts.length > 5 && parts.every((x, i) => x > 0 && x < 1 && (!i || x > parts[i - 1])));
});
