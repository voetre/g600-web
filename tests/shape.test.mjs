import test from 'node:test';
import assert from 'node:assert/strict';
globalThis.document ??= {};
const T = await import('../vendor/three.js'), { body, zones } = await import('../src/shape.js');

test('no click area is buried in the 3D mouse', () => {
  const mat = new T.MeshBasicMaterial({ side: T.DoubleSide ?? 2 }), solids = [body.shell, body.panel, body.lower, body.band, body.end].map(g => new T.Mesh(g, mat)), ray = new T.Raycaster();
  assert.equal(zones.filter(Boolean).length, 19); // the wheel is the 20th
  zones.forEach((zone, index) => {
    const { position, normal } = zone.geometry.attributes, own = new T.Mesh(zone.geometry, mat); let seen = 0;
    for (let k = 0; k < position.count; k += 3) {
      const n = new T.Vector3().fromBufferAttribute(normal, k); if (zone.side ? n.x > -.7 : n.y < .5) continue;
      const c = new T.Vector3(); for (let j = 0; j < 3; j++) c.addScaledVector(new T.Vector3().fromBufferAttribute(position, k + j), 1 / 3);
      const d = zone.side ? new T.Vector3(1, 0, 0) : new T.Vector3(0, -1, 0); ray.set(c.clone().addScaledVector(d, -60), d);
      assert.equal(ray.intersectObjects([own, ...solids], false)[0]?.object, own, `button ${index + 1}`); seen++;
    }
    assert.ok(seen > 0, `button ${index + 1} has no visible face`);
  });
});
