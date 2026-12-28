import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs';
import * as P from '../src/protocol.js'; import { G600 } from '../src/device.js'; import { SimulatedG600, sampleProfiles } from '../src/simulator.js';
const fast = { settle: 0, quiet: 40, poll: 5, timeout: 200 };
const rig = async o => { const sim = new SimulatedG600(o), g = new G600(sim, fast); await g.open(); return { sim, g, ...(await g.readAll()) }; };

test('setters touch only their own bytes', () => {
  const noise = Uint8Array.from({ length: 154 }, (_, i) => (i * 37 + 11) & 255); noise[0] = 0xf4;
  const diff = f => { const p = new P.Profile(noise); f(p); return [...p.bytes].flatMap((v, i) => v === noise[i] ? [] : [i]); };
  assert.deepEqual(diff(p => p.color = '#000001'), [1, 2, 3]);
  assert.deepEqual(diff(p => p.shiftColor = '#000001'), [91, 92, 93]);
  assert.deepEqual(diff(p => p.setDpi(3, 200)), [17]);
  assert.deepEqual(diff(p => p.rate = 125), [11]);
  assert.deepEqual(diff(p => p.setButton('normal', 19, { code: 0, mods: 1, key: 2 })), [88, 89, 90]);
  assert.deepEqual(diff(p => p.setButton('shift', 19, { code: 0, mods: 1, key: 2 })), [151, 152, 153]);
});
test('DPI limits and 1-based default', () => {
  const p = sampleProfiles()[0]; for (const v of [150, 8250, 225, NaN]) assert.throws(() => p.setDpi(0, v));
  p.setDpi(0, 8200); assert.equal(p.bytes[14], 0xa4); p.defaultDpi = 3; assert.equal(p.bytes[13], 4);
});
test('descriptions, including unknown codes and lone modifiers', () => {
  assert.equal(P.describe({ code: 0, mods: 3, key: 0x68 }), 'Ctrl + Shift + F13');
  assert.equal(P.describe({ code: 0, mods: 0x14, key: 0 }), 'Alt + Right Ctrl');
  assert.equal(P.describe({ code: 0x16, mods: 0, key: 0 }), 'Unknown (0x16)');
  assert.equal(P.describe({ code: 0, mods: 0, key: 0 }), 'Unassigned');
});
test('key tables have no duplicates', () => { for (const f of ['usage', 'code', 'name']) assert.equal(new Set(P.KEYS.map(k => k[f])).size, P.KEYS.length); assert.equal(P.KEY_BY_CODE.get('F24').usage, 0x73); assert.equal(P.KEY_BY_CODE.get('Digit0').usage, 0x27); });
test('backup round trip and bad files', () => {
  const ps = sampleProfiles(), back = P.readBackup(P.makeBackup(ps)); back.forEach((p, i) => assert.ok(p.equals(ps[i])));
  for (const bad of ['', '{}', 'null', JSON.stringify({ format: 'g600-backup', version: 1, profiles: ['zz', '', ''] }), P.makeBackup([ps[1], ps[0], ps[2]])]) assert.throws(() => P.readBackup(bad));
});
test('unsafe profiles are detected', () => {
  const p = sampleProfiles()[0]; assert.deepEqual(p.problems(), []); p.setButton('normal', 0, {}); assert.match(p.problems()[0], /left click/);
  const q = sampleProfiles()[0]; q.setDpi(q.defaultDpi, 0); assert.match(q.problems()[0], /DPI/);
});
test('saving an inactive profile sends one write and nothing else', async () => {
  const { sim, g, profiles } = await rig(); const p = profiles[2].clone(); p.color = '#123456'; await g.save(p, profiles[2]);
  assert.equal(sim.log.length, 1); assert.equal(sim.log[0][0], 0xf5); assert.ok(!sim.corrupted); assert.deepEqual(sim.mem[2], p.bytes);
});
test('saving the active profile moves away first, returns, and applies DPI', async () => {
  const { sim, g, profiles } = await rig(); const p = profiles[0].clone(); p.defaultDpi = 2; await g.save(p, profiles[0]);
  assert.ok(!sim.wroteActive && !sim.corrupted); assert.deepEqual(sim.log.map(l => l[0]), [0xf0, 0xf3, 0xf0, 0xf0]); assert.equal(sim.active, 0); assert.equal(sim.dpi, 2);
});
test('an unchanged profile is not written', async () => { const { sim, g, profiles } = await rig(); await g.save(profiles[1].clone(), profiles[1]); assert.equal(sim.log.length, 0); });
test('refuses unsafe profiles and outside changes', async () => {
  const { sim, g, profiles } = await rig(); const bad = profiles[1].clone(); bad.setButton('normal', 0, {}); await assert.rejects(g.save(bad, profiles[1]), /left click/);
  const p = profiles[1].clone(); p.color = '#000000'; sim.mem[1][1] ^= 1; await assert.rejects(g.save(p, profiles[1]), /changed on the mouse/); assert.equal(sim.log.length, 0);
});
test('a stuck mouse gets no write', async () => { const { sim, g, profiles } = await rig(); sim.busyUntil = Date.now() + 5000; const p = profiles[1].clone(); p.color = '#000000'; await assert.rejects(g.save(p, profiles[1]), /busy/); assert.equal(sim.log.length, 0); });
test('a mismatch stops all further writes', async () => {
  const { sim, g, profiles } = await rig(); const send = sim.sendFeatureReport.bind(sim); sim.sendFeatureReport = async (i, d) => { await send(i, d); if (i === 0xf4) sim.mem[1][20] ^= 1; };
  const p = profiles[1].clone(); p.color = '#000000'; await assert.rejects(g.save(p, profiles[1]), /doesn’t match/); const n = sim.log.length; await assert.rejects(g.activate(2), /paused/); assert.equal(sim.log.length, n);
});
test('the simulator really does punish impatience', async () => { const sim = new SimulatedG600(); const g = new G600(sim, { ...fast, quiet: 0 }); await g.open(); const { profiles } = await g.readAll(); const p = profiles[1].clone(); p.color = '#010203'; await assert.rejects(g.save(p, profiles[1])); assert.ok(sim.corrupted); });
test('replies without the report ID also work', async () => {
  const sim = new SimulatedG600(); const get = sim.receiveFeatureReport.bind(sim); sim.receiveFeatureReport = async id => new DataView((await get(id)).buffer.slice(1));
  sim.mem[1][1] = 0xf4; // first data byte equal to the ID must not confuse it
  const g = new G600(sim, fast); await g.open(); const { profiles } = await g.readAll(); assert.deepEqual(profiles[1].bytes, sim.mem[1]);
});
test('two saves at once are queued', async () => { const { sim, g, profiles } = await rig(); const a = profiles[1].clone(), b = profiles[2].clone(); a.color = b.color = '#0a0b0c'; await Promise.all([g.save(a, profiles[1]), g.save(b, profiles[2])]); assert.ok(!sim.corrupted); assert.deepEqual(sim.mem[2], b.bytes); });
test('real mouse backup parses', { skip: !process.env.G600_BACKUP }, () => { for (const [i, r] of ['f3', 'f4', 'f5'].entries()) { const p = new P.Profile(new Uint8Array(fs.readFileSync(`${process.env.G600_BACKUP}/profile_${r}.bin`))); assert.equal(p.slot, i); assert.deepEqual(p.problems(), []); assert.deepEqual(p.dpi, [3200, 1200, 2000, 3600]); console.log(r, p.color, p.rate, p.dpiShift, P.BUTTONS.map(b => b.id + '=' + P.describe(p.getButton('normal', b.index))).join(', '), p.notes()); } });
test('reading reports each step in order and sends nothing', async () => {
  const sim = new SimulatedG600(), g = new G600(sim, { settle: 5, quiet: 5, poll: 1 }), steps = [], step = (n, v) => steps.push(n + (v ?? ''));
  await g.open(step); await g.readAll(step);
  assert.deepEqual(steps, ['open', 'settle5', 'status', 'profile0', 'profile1', 'profile2']); assert.equal(sim.log.length, 0);
});
test('saving reports rising progress', async () => { const { g, profiles } = await rig(); const p = profiles[0].clone(), parts = []; p.color = '#0a0b0c'; await g.save(p, profiles[0], (t, part) => parts.push(part)); assert.ok(parts.length >= 5 && parts.every((x, i) => x > 0 && x < 1 && (!i || x > parts[i - 1]))); });
