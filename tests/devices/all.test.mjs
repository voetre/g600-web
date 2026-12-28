// Rules every mouse has to meet, whoever wrote its driver. Uses the simulators only.
import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs';
import { DEVICES, deviceFor, saveBackup, loadBackup } from '../../src/devices/index.js';
const fast = { settle: 0, quiet: 130, poll: 5 }, root = new URL('../../', import.meta.url);

test('IDs are unique', () => {
  assert.equal(new Set(DEVICES.map(d => d.id)).size, DEVICES.length);
  const usb = DEVICES.flatMap(d => [...new Set(d.filters.map(f => `${f.vendorId}:${f.productId}`))]); assert.equal(new Set(usb).size, usb.length);
});
for (const d of DEVICES) test(d.name, async t => {
  await t.test('description', async () => {
    assert.ok(fs.existsSync(new URL(`src/models/${d.model}.js`, root)), 'has a model');
    const { default: shape } = await import(`../../src/models/${d.model}.js`), zones = [...Object.keys(shape.zones), 'wheel'];
    for (const b of d.buttons) assert.ok(zones.includes(b.zone), `${b.id} has no place on the model (${b.zone})`);
    for (const list of [d.buttons.map(b => b.index), d.buttons.map(b => b.zone), d.buttons.map(b => b.id), d.functions.map(f => f.code)]) assert.equal(new Set(list).size, list.length);
    assert.ok(d.functions.every(f => Number.isInteger(f.code) && f.code > 0));
    for (const shot of ['top', 'side', 'home']) assert.ok(fs.existsSync(new URL(`img/${d.model}-${shot}.webp`, root)), `${shot} picture`);
    assert.ok(fs.existsSync(new URL(`src/pictures/${d.model}.js`, root)));
  });
  const hid = d.simulate(); assert.equal(deviceFor(hid)?.id, d.id);
  const m = d.driver(hid, fast); await m.open(); const { status, profiles } = await m.readAll();
  assert.ok(profiles.length >= 1 && profiles.length <= d.profiles && status.profile < profiles.length);
  await t.test('every setting shown can be read, and backups come back the same', () => {
    for (const p of profiles) {
      for (const layer of d.layers) for (const b of d.buttons) { const v = p.getButton(layer, b.index); assert.ok([v.code, v.mods, v.key].every(Number.isInteger)); const q = p.clone(); q.setButton(layer, b.index, v); assert.ok(q.equals(p), `rewriting ${b.id} unchanged alters the profile`); }
      for (const l of d.lights) assert.ok(p.getLight(l.id));
      assert.ok(d.rates.includes(p.rate)); assert.equal(p.dpi.length, d.dpi.levels); assert.ok(p.equals(d.parse(p.toHex())));
    }
    assert.ok(loadBackup(d, saveBackup(d, profiles), profiles).every((p, i) => p.equals(profiles[i])));
    const other = DEVICES.find(x => x !== d); if (other) assert.throws(() => loadBackup(other, saveBackup(d, profiles), profiles), /backup is for/);
  });
  await t.test('a change is saved, and nothing else moves', async () => {
    const i = status.profile, next = profiles[i].clone(), b = d.buttons.at(-1).index; next.setButton('normal', b, { mods: 2, key: 9 }); next.setDpi(next.defaultDpi, d.dpi.max);
    let last = 0; await m.save(next, profiles[i], (text, part) => { assert.ok(part >= last && part <= 1); last = part; });
    const after = await m.readAll(); after.profiles.forEach((p, n) => assert.ok(p.equals(n === i ? next : profiles[n]), `profile ${n + 1}`)); assert.equal(after.status.profile, i);
    await assert.rejects(m.save(profiles[i].clone(), profiles[i]), undefined, 'must refuse when the mouse no longer holds what was read');
  });
  await m.close();
});
