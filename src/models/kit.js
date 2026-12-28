// Tools for making a boxy, flat-coloured mouse out of a few points. Millimetres: x to the right (the thumb is on the left, at negative x), y up, z to the back.
import * as THREE from '../../vendor/three.js';

export const lerp = (a, b, t) => a + (b - a) * t;
const V = p => new THREE.Vector3(...p);

/** Flat faces (lists of corners) as one geometry. `inside` is a point within the solid, or a function giving one for each face. */
export function build(faces, inside, uv) {
  const pos = [], nor = [], tex = [], at = typeof inside === 'function' ? inside : () => inside;
  for (const [f, face] of faces.entries()) {
    const mid = V(at(f));
    const p = face.map(V), n = new THREE.Vector3(), c = new THREE.Vector3();
    p.forEach((a, i) => { const b = p[(i + 1) % p.length]; n.x += (a.y - b.y) * (a.z + b.z); n.y += (a.z - b.z) * (a.x + b.x); n.z += (a.x - b.x) * (a.y + b.y); c.addScaledVector(a, 1 / p.length); });
    if (n.length() < 1e-4) continue; n.normalize(); const back = n.dot(c.sub(mid)) < 0; if (back) n.negate();
    for (let i = 1; i < face.length - 1; i++) for (const k of back ? [0, i + 1, i] : [0, i, i + 1]) { pos.push(...face[k]); nor.push(n.x, n.y, n.z); if (uv) tex.push(...uv(...face[k])); }
  }
  const g = new THREE.BufferGeometry(), set = (name, list, size) => g.setAttribute(name, new THREE.BufferAttribute(new Float32Array(list), size));
  set('position', pos, 3); set('normal', nor, 3); if (uv) set('uv', tex, 2); return g;
}
/** Cuts every corner of a line of points, `size` millimetres to either side; the second point can have its own size. */
export function round(line, size, second = size) {
  const toward = (a, b, size) => { const l = Math.hypot(...a.map((v, k) => v - b[k])), t = l ? Math.min(size / l, .36) : 0; return a.map((v, k) => lerp(v, b[k], t)); }, n = line.length;
  return line.flatMap((p, i) => i === 0 || i === n - 1 ? [p] : [line[i - 1], line[i + 1]].map(q => toward(p, q, i === 1 ? second : size)));
}

const flip = g => g[0].map((_, j) => g.map(row => row[j]));
const table = line => z => { let i = 0; while (i < line.length - 2 && z > line[i + 1][0]) i++; const a = line[i], b = line[i + 1] ?? a; return b[0] === a[0] ? a[1] : lerp(a[1], b[1], Math.min(1, Math.max(0, (z - a[0]) / (b[0] - a[0])))); };

/**
 * The body, from slices ordered front to back. Every slice has the same number of points, going from the bottom edge on the thumb side, up and over the top, to the bottom edge on the right.
 * Give each edge you want to see its own point; every edge gets a narrow bevel: `across` within a slice, `along` between slices. The first and last slices are closed with a flat face and stay sharp.
 */
export function loft(slices, { across = 1.8, along = 2.6 } = {}) {
  const grid = flip(flip(slices).map(line => round(line, along))).map(line => round(line, across)), columns = grid[0].length, core = [0, 14, 0];
  const cells = (from = 0, to = columns - 1) => grid.slice(0, -1).flatMap((row, i) => row.slice(from, to).map((p, j) => [p, row[from + j + 1], grid[i + 1][from + j + 1], grid[i + 1][from + j]]));
  const tris = cells().flatMap(f => [[f[0], f[1], f[2]], [f[0], f[2], f[3]]]), ends = [grid[0], grid.at(-1)];
  const bottom = grid.slice(0, -1).map((row, i) => [row[0], row.at(-1), grid[i + 1].at(-1), grid[i + 1][0]].map(([x, y, z]) => [x, y + .9, z]));
  /** Where the surface is. on 'top': the height at x = v; on 'left' or 'right': the x at height v. */
  const at = (on, z, v) => {
    const [k, w, sign] = on === 'top' ? [0, 1, 1] : [1, 0, on === 'left' ? -1 : 1]; let best = 0, off = Infinity;
    for (const [a, b, c] of tris) {
      const d = (b[2] - c[2]) * (a[k] - c[k]) + (c[k] - b[k]) * (a[2] - c[2]); if (Math.abs(d) < 1e-6) continue;
      const s = ((b[2] - c[2]) * (v - c[k]) + (c[k] - b[k]) * (z - c[2])) / d, t = ((c[2] - a[2]) * (v - c[k]) + (a[k] - c[k]) * (z - c[2])) / d, out = Math.max(1e-6, -s, -t, s + t - 1), y = s * a[w] + t * b[w] + (1 - s - t) * c[w];
      if (on !== 'top' && Math.sign(y) !== sign && out <= 1e-6) continue;
      if (out < off || (out === off && y * sign > best * sign)) { off = out; best = y; }
    }
    return best;
  };
  return {
    grid, columns, at,
    /** The skin between two columns of the bevelled grid (all of it by default), for parts in different colours. */
    skin: (from, to) => build(cells(from, to), core),
    front: build([ends[0]], core), back: build([ends[1]], core), bottom: build(bottom, core),
    /** The outline of the flat bottom, for the plate and the glide feet. */
    foot: { z: [ends[0][0][2] + 4, ends[1][0][2] - 4], at: z => [0, grid[0].length - 1].map(c => table(grid.map(r => [r[c][2], r[c][0]]))(z)) },
    patch: options => patch(at, options),
  };
}

/**
 * A piece lying on the body: a button, a dark panel or a gap. It runs along z between two edges given as [z, position] tables; position is x on 'top' and height on 'left' and 'right'.
 * raise 0 (the default) makes a thin sheet, `lift` above the surface: right for the big click buttons, seams and panels. raise > 0 makes a solid key that stands out by that much, with walls sloping in by `slope`.
 * Use the result's `geometry` as a part, or the whole result as a zone.
 *   view: which camera shows it: 'top', 'thumb' or 'ring'. arrow: '‹' or '›' for a tiny tilt button. short: only the button's name fits on it, not what it does (worked out from the size when left out).
 *   label: [u, v] from 0 to 1, where the text goes on a solid key; labelY: the same for a sheet, from its front edge.
 */
export function patch(at, { on = 'top', z, from, to, lift = .45, raise = 0, slope = .6, columns = 6, view = on === 'top' ? 'top' : on === 'left' ? 'thumb' : 'ring', arrow, short, label = [.5, .5], labelY }) {
  const [z0, z1] = z, lo = table(from), hi = table(to), solid = raise > 0, sign = on === 'left' ? -1 : 1;
  const n = Math.max(2, Math.ceil((z1 - z0) / 1.6)), rows = [...new Set([...Array(n + 1)].map((_, i) => lerp(z0, z1, i / n)).concat([...from, ...to].map(p => p[0]).filter(v => v > z0 && v < z1)))].sort((a, b) => a - b);
  const put = (v, zz, h) => { const w = at(on, zz, v); return on === 'top' ? [v, w + h, zz] : [w + sign * h, v, zz]; };
  const spot = (i, j, inset, h) => { const zz = Math.min(z1 - inset, Math.max(z0 + inset, rows[j])); return put(lerp(lo(zz) + inset, hi(zz) - inset, i / columns), zz, h); };
  const last = rows.length - 1, faces = [], ring = (inset, h) => [...Array(columns).keys()].map(i => spot(i, 0, inset, h)).concat([...Array(last).keys()].map(j => spot(columns, j, inset, h)), [...Array(columns).keys()].map(i => spot(columns - i, last, inset, h)), [...Array(last).keys()].map(j => spot(0, last - j, inset, h)));
  const inset = solid ? slope : 0, height = solid ? raise : lift;
  if (solid) { const a = ring(0, -1.2), b = ring(inset, height); a.forEach((p, i) => { const k = (i + 1) % a.length; faces.push([p, a[k], b[k], b[i]]); }); }
  const walls = faces.length;
  for (let j = 0; j < last; j++) for (let i = 0; i < columns; i++) { const a = spot(i, j, inset, height), b = spot(i + 1, j, inset, height), c = spot(i + 1, j + 1, inset, height), d = spot(i, j + 1, inset, height); faces.push([a, b, c], [a, c, d]); }
  const ends = rows.flatMap(v => [lo(v), hi(v)]), [v0, v1] = [Math.min(...ends), Math.max(...ends)], size = on === 'top' ? [v1 - v0, z1 - z0] : [z1 - z0, v1 - v0];
  const uv = (x, y, zz) => on === 'top' ? [(x - v0) / size[0], 1 - (zz - z0) / size[1]] : [on === 'left' ? (zz - z0) / size[0] : 1 - (zz - z0) / size[0], (y - v0) / size[1]];
  const middle = put((lo((z0 + z1) / 2) + hi((z0 + z1) / 2)) / 2, (z0 + z1) / 2, -1.2), far = on === 'top' ? [0, -500, 0] : [-sign * 500, 0, 0];
  const geometry = build(faces, f => f < walls ? middle : far, uv);
  if (solid) { // the walls are darker than the face
    const p = geometry.attributes.position.count, top = (faces.length - walls) * 3; let skip = 0; // degenerate faces are left out by build(), so count from the end
    for (let f = walls; f < faces.length; f++) { const [a, b, c] = faces[f].map(V); if (b.sub(a).cross(c.sub(a)).length() < 1e-4) skip += 3; }
    geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(p * 3).map((_, i) => i < (p - top + skip) * 3 ? .55 : 1.5), 3));
  }
  const unit = Math.min(size[0], size[1] * 1.15);
  return { geometry, size, solid, side: solid, view, arrow, top: Boolean(arrow), short: short ?? unit < 8, c: [label[0], label[1], unit], labelY, rim: ring(inset / 2, solid ? raise * .6 : lift + .1) };
}
/** The wheel: a drum, plus the slot around it as the outline that glows. */
export const wheel = (at, { x = 0, y, z, radius = 11.5, width = 6.4, slot }) => ({ position: [x, y, z], radius, width, rim: patch(at, { z: slot?.z ?? [z - 11, z + 11], from: [[z, x - (slot?.half ?? width / 2 + 1.8)]], to: [[z, x + (slot?.half ?? width / 2 + 1.8)]], lift: .5 }).rim });
