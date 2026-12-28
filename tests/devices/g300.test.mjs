import test from 'node:test'; import assert from 'node:assert/strict';
import { devices, Profile } from '../../src/devices/g300.js'; import { SimulatedG300, sampleProfiles } from '../../src/devices/g300-sim.js';
const [dev] = devices, fast = { settle: 0, quiet: 40, gap: 0, timeout: 200 };
const rig = async o => { const sim = new SimulatedG300(o), g = dev.driver(sim, fast); await g.open(); return { sim, g, ...(await g.readAll()) }; };
const sample = i => new Profile(sampleProfiles()[i]);
const recolour = (p, color = '#ff0000') => { const c = p.clone(); c.setLight('color', { color }); return c; };

test('device entry follows the contract', () => {
  assert.deepEqual(dev.buttons.map(b => b.zone), ['left', 'right', 'wheel', 'g4', 'g5', 'g6', 'g7', 'g8', 'g9']);
  assert.ok(dev.buttons.every((b, i) => b.index === i));
  assert.equal(new Set(dev.functions.map(f => f.code)).size, dev.functions.length);
  assert.ok(dev.functions.every(f => f.code > 0)); assert.equal(dev.tested, false);
  assert.deepEqual(dev.lights[0].palette, ['#000000', '#ff0000', '#00ff00', '#ffff00', '#0000ff', '#ff00ff', '#00ffff', '#ffffff']);
});
test('only the interface with the settings reports matches', () => {
  const sim = dev.simulate(); assert.ok(dev.matches(sim));
  assert.ok(!dev.matches({ vendorId: 0x046d, productId: 0xc246, collections: [{ usagePage: 1, usage: 2, children: [], featureReports: [] }] }));
  assert.ok(!dev.matches({ ...sim, productId: 0xc24a }));
  assert.ok(dev.matches({ ...sim, collections: [{ usagePage: 1, children: sim.collections }] }));
});
test('decodes a profile captured from a real G300s', () => { // RatSlap, G300s_USB_sniffing.txt, "USBMON SAMPLE" padded to its stated 35 bytes
  const p = dev.parse('f5000384040404400100000200000300000400000500000001080001190d0000000000');
  assert.equal(p.slot, 2); assert.equal(p.getLight('color').color, '#000000'); assert.equal(p.rate, 500);
  assert.deepEqual(p.dpi, [1000, 1000, 1000, 1000]); assert.equal(p.defaultDpi, 0); assert.equal(p.dpiShift, 0);
  assert.deepEqual(dev.buttons.map(b => p.describe(p.getButton('normal', b.index))),
    ['Left click', 'Right click', 'Middle click', 'Back', 'Forward', 'Ctrl + E', 'Ctrl + V', 'Next profile', 'Unassigned']);
  assert.deepEqual(p.problems(), []);
});
test('setters touch only their own bits', () => {
  const noise = Uint8Array.from({ length: 35 }, (_, i) => (i * 37 + 11) & 255); noise[0] = 0xf4; noise[1] = 0xf8; noise[3] = 0x83; noise[4] = noise[5] = noise[6] = 0x01; noise[7] = 0xf5;
  const diff = f => { const p = new Profile(noise); f(p); return [...p.bytes].flatMap((v, i) => v === noise[i] ? [] : [[i, v]]); };
  assert.deepEqual(diff(p => p.setLight('color', { color: '#FFFF00' })), [[1, 0xfb]]);
  assert.deepEqual(diff(p => p.rate = 125), [[2, 1]]);
  assert.deepEqual(diff(p => p.setDpi(0, 2500)), [[3, 0x8a]]);
  assert.deepEqual(diff(p => p.setDpi(3, 250 * 2)), [[6, 2]]);
  assert.deepEqual(diff(p => p.defaultDpi = 2), [[3, 3], [5, 0x81]]);
  assert.deepEqual(diff(p => p.dpiShift = 500), [[7, 0xb2]]);
  assert.deepEqual(diff(p => p.dpiShift = 0), []);
  assert.deepEqual(diff(p => p.setButton('normal', 8, { mods: 1, key: 2 })), [[32, 0], [33, 1], [34, 2]]);
});
test('rates, colours and DPI round trip; bad values are refused', () => {
  const p = sample(1);
  for (const r of dev.rates) { p.rate = r; assert.equal(p.rate, r); }
  for (const color of dev.lights[0].palette) { p.setLight('color', { color }); assert.equal(p.getLight('color').color, color); }
  for (let v = 250; v <= 2500; v += 250) { p.setDpi(0, v); p.dpiShift = v; assert.equal(p.dpi[0], v); assert.equal(p.dpiShift, v); }
  p.dpiShift = 0; assert.equal(p.dpiShift, 0);
  for (const v of [0, 100, 300, 2750, NaN]) assert.throws(() => p.setDpi(0, v));
  for (const f of [() => p.rate = 333, () => p.setLight('color', { color: '#123456' }), () => p.setLight('x', {}), () => p.defaultDpi = 4, () => p.setButton('shift', 0, {}), () => p.setButton('normal', 9, {}), () => p.setButton('normal', 5, { code: 0x17 })]) assert.throws(f);
  for (const h of ['', 'zz', 'f3', 'f2' + '00'.repeat(34), 'f3' + '00'.repeat(153)]) assert.throws(() => dev.parse(h));
  assert.ok(dev.parse(p.toHex()).equals(p));
});
test('unknown button values are named, kept, and can be put back', async () => {
  const mem = sampleProfiles(); mem[1].set([0x42, 7, 9], 8 + 5 * 3);
  const { sim, g, profiles } = await rig({ profiles: mem }), old = profiles[1].getButton('normal', 5);
  assert.equal(profiles[1].describe(old), 'Unknown (0x42)');
  const p = recolour(profiles[1]); p.setButton('normal', 5, { code: 1 }); const q = p.clone(); q.setButton('normal', 5, old);
  await g.save(q, profiles[1]); assert.deepEqual([...sim.mem[1].slice(23, 26)], [0x42, 7, 9]);
});
test('unsafe or unfamiliar profiles block saving', () => {
  const bad = f => { const b = sampleProfiles()[0]; f(b); return new Profile(b).problems().join(); };
  assert.match(bad(b => b[8] = 0), /left click/); assert.match(bad(b => b[4] &= 0x7f), /starting DPI/); assert.match(bad(b => b[3] |= 0x80), /starting DPI/);
  assert.match(bad(b => b[4] = 0x80), /no value/); assert.match(bad(b => b[3] = 11), /range/); assert.match(bad(b => b[7] = 12), /range/); assert.match(bad(b => b[2] = 9), /polling rate/);
  for (const i of [0, 1, 2]) assert.deepEqual(sample(i).problems(), []);
});
test('reading sends nothing and reports each step', async () => {
  const sim = dev.simulate(), g = dev.driver(sim, { ...fast, settle: 5 }), steps = [], step = (...a) => steps.push(a.join(' '));
  await g.open(step); const { status, profiles } = await g.readAll(step);
  assert.deepEqual(steps, ['open', 'settle 5', 'status', 'profile 0 3', 'profile 1 3', 'profile 2 3']);
  assert.equal(status.profile, 0); assert.equal(profiles.length, 3); assert.equal(sim.log.length, 0);
});
test('replies without the report ID also work', async () => { const { sim, profiles } = await rig({ withId: false }); profiles.forEach((p, i) => assert.deepEqual(p.bytes, sim.mem[i])); });
test('saving an inactive profile sends one write and nothing else', async () => {
  const { sim, g, profiles } = await rig(), p = recolour(profiles[2]); await g.save(p, profiles[2]);
  assert.deepEqual(sim.log, [[...p.bytes]]); assert.deepEqual(sim.mem[2], p.bytes); assert.ok(!sim.corrupted);
});
test('saving the active profile moves away, returns, and rises in progress', async () => {
  const { sim, g, profiles } = await rig(), p = recolour(profiles[0]), parts = []; p.defaultDpi = 2;
  await g.save(p, profiles[0], (t, x) => parts.push(x));
  assert.ok(!sim.wroteActive && !sim.corrupted); assert.equal(sim.active, 0); assert.equal(sim.level, 2);
  assert.deepEqual(sim.log, [[0xf0, 0x90, 0, 0], [...p.bytes], [0xf0, 0x80, 0, 0]]);
  assert.ok(parts.length >= 5 && parts.every((x, i) => x > 0 && x < 1 && (!i || x > parts[i - 1])));
});
test('nothing is written when unchanged, unsafe, changed elsewhere, or with no safe spare', async () => {
  const { sim, g, profiles } = await rig(); await g.save(profiles[1].clone(), profiles[1]);
  const bad = profiles[1].clone(); bad.setButton('normal', 0, {}); await assert.rejects(g.save(bad, profiles[1]), /left click/);
  sim.mem[1][1] ^= 1; await assert.rejects(g.save(recolour(profiles[1]), profiles[1]), /changed on the mouse/);
  sim.mem[1][8] = sim.mem[2][8] = 0; await assert.rejects(g.save(recolour(profiles[0]), profiles[0]), /No other profile/);
  assert.equal(sim.log.length, 0);
});
test('a mismatch, a refused write or a failed switch stops all further traffic', async () => {
  for (const [slot, id, after] of [[1, 0xf4, s => { s.mem[1][20] ^= 1; }], [1, 0xf4, s => { s.mem[2][20] ^= 1; }], [1, 0xf4, () => { throw new Error('stall'); }], [0, 0xf0, s => { s.active = 0; }]]) {
    const { sim, g, profiles } = await rig(), send = sim.sendFeatureReport.bind(sim);
    sim.sendFeatureReport = async (i, d) => { await send(i, d); if (i === id) after(sim); };
    await assert.rejects(g.save(recolour(profiles[slot]), profiles[slot])); const n = sim.log.length; assert.equal(n, 1);
    await assert.rejects(g.save(recolour(profiles[2]), profiles[2]), /paused/); assert.equal(sim.log.length, n);
  }
});
test('a mouse that never answers times out and gets nothing more', async () => {
  const { sim, g, profiles } = await rig(); sim.receiveFeatureReport = () => new Promise(() => {});
  await assert.rejects(g.save(recolour(profiles[1]), profiles[1]), /in time/); await assert.rejects(g.readAll(), /paused/); assert.equal(sim.log.length, 0);
});
test('two saves at once are queued', async () => {
  const { sim, g, profiles } = await rig(), a = recolour(profiles[1]), b = recolour(profiles[2]);
  await Promise.all([g.save(a, profiles[1]), g.save(b, profiles[2])]); assert.ok(!sim.corrupted); assert.deepEqual(sim.mem[1], a.bytes); assert.deepEqual(sim.mem[2], b.bytes);
});
test('the simulator punishes impatience and refuses unknown commands', async () => {
  const sim = dev.simulate(), g = dev.driver(sim, { ...fast, quiet: 0 }); await g.open(); const { profiles } = await g.readAll();
  await assert.rejects(g.save(recolour(profiles[1]), profiles[1])); assert.ok(sim.corrupted);
  for (const [id, d] of [[0xf1, [0]], [0xf2, [0x4f]], [0xf0, [0xb0, 0, 0]], [0xf0, [0x80]], [0xf4, [0]]]) await assert.rejects(sim.sendFeatureReport(id, Uint8Array.from(d)), /stall/);
});
