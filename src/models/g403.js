// Logitech G403 / G703, about 124 x 68 x 43 mm. The outline was measured from product photos.
// This file also holds three small helpers which gpro.js and g303.js use: crease, nose and key.
import * as THREE from '../../vendor/three.js';
import { build, lerp, loft, patch, wheel } from './kit.js';

const mix = (a, b, t) => a.map((v, k) => lerp(v, b[k], t)), CORE = [0, 14, 0];
/** A narrow strip along one lengthwise edge of the body (a panel line or a light): `edge` counts the points of a slice, `a` to `b` is which part of its bevel to cover, `rows` which part of its length (0 to 1). */
export function crease(body, edge, [a, b] = [.3, .7], [from, to] = [0, 1], lift = .22) {
  const last = body.grid.length - 1, line = t => body.grid.slice(Math.round(from * last), Math.round(to * last) + 1).map(row => { const p = mix(row[2 * edge - 1], row[2 * edge], t), d = Math.hypot(p[0], p[1] - 14); return [p[0] * (1 + lift / d), p[1] + (p[1] - 14) * lift / d, p[2]]; });
  const [p, q] = [line(a), line(b)]; return build(p.slice(0, -1).flatMap((v, i) => [[v, q[i], q[i + 1]], [v, q[i + 1], p[i + 1]]]), CORE);
}
/** The front: the click buttons end in a lip `lip` high, split by a gap of `gap` to either side. Below it a dark slit, then the chin, set back by `deep`. `edges`: the points of the first slice between which the buttons lie. */
export function nose(body, [first, last], { lip = 3, gap = 5, deep = 2, slit = 1.8 } = {}) {
  const row = body.grid[0], [c0, c1] = [2 * first, 2 * last - 1]; let top = row.slice(c0, c1 + 1);
  for (const x of [-gap, gap]) { const i = top.findIndex((p, k) => k && top[k - 1][0] < x && p[0] >= x); if (i > 0 && top[i][0] > x) top = top.toSpliced(i, 0, mix(top[i - 1], top[i], (x - top[i - 1][0]) / (top[i][0] - top[i - 1][0]))); }
  const n = top.length - 1, [a, b] = [top[0], top[n]], sides = [row.slice(0, c0 + 1), row.slice(c1).reverse()], share = p => (p[0] - a[0]) / (b[0] - a[0]);
  const side = (line, y) => { let i = 0; while (i < line.length - 2 && y > line[i + 1][1]) i++; const [p, q] = [line[i], line[i + 1]]; return mix(p, q, Math.max(0, (y - p[1]) / (q[1] - p[1]))); };
  // A line across the chin at a given height for every point: it starts and ends on the sides of the body and bulges forward like the lip.
  const across = (y, back) => { const [l, r] = [side(sides[0], y[0]), side(sides[1], y[n])]; return top.map((p, i) => { const t = share(p); return [lerp(l[0], r[0], t), i % n ? y[i] : (i ? r : l)[1], lerp(l[2], r[2], t) + (p[2] - lerp(a[2], b[2], t)) * .88 + (i % n ? back : 0)]; }); };
  const level = y => top.map(() => y), low = top.map(([x, y, z]) => [x, y - lip, z + .4]), under = across(low.map(p => p[1]), deep), chin = across(low.map(p => p[1] - slit), deep), [h1, h2] = [row[1][1], row[2][1]];
  const floor = across(level(row[0][1]), deep * .4), cells = (p, q, keep = () => true) => p.slice(0, -1).flatMap((v, i) => keep(i) ? [[v, p[i + 1], q[i + 1]], [v, q[i + 1], q[i]]] : []), inGap = i => Math.abs(top[i][0] + top[i + 1][0]) < 2 * gap - .01, at = [0, 8, -20];
  return {
    lip: build(cells(top, low, i => !inGap(i)), CORE), gap: build(cells(top, low, inGap), CORE), slit: build([...cells(low, under), ...cells(under, chin), [a, low[0], under[0]], [b, low[n], under[n]], floor], at),
    chin: build([chin, across(level(h2), deep * .7), across(level(h1), deep * .4), floor].flatMap((p, i, rows) => i ? cells(rows[i - 1], p) : []), at),
  };
}
/** A button with any outline: corners as [z, height] on 'left', [x, z] on 'top'. It stands out by `raise` (a number, or one for every corner), with walls that slope in by `slope`. `text`: the height of a short label in millimetres. */
export function key(at, corners, { on = 'left', raise = 1.6, slope = .7, sink = 1.4, label, short, text } = {}) {
  const n = corners.length, mid = [0, 1].map(k => corners.reduce((s, p) => s + p[k], 0) / n), high = corners.map((_, i) => raise[i] ?? raise);
  const small = corners.map((p, i) => { const inward = ([a, b]) => { const d = [b[1] - a[1], a[0] - b[0]], l = Math.hypot(...d), s = d[0] * (mid[0] - a[0]) + d[1] * (mid[1] - a[1]) < 0 ? -1 : 1; return d.map(v => v / l * s); }, u = inward([corners.at(i - 1), p]), v = inward([p, corners[(i + 1) % n]]), k = slope / Math.max(.5, 1 + u[0] * v[0] + u[1] * v[1]); return p.map((q, j) => q + (u[j] + v[j]) * k); });
  const put = ([a, b], h) => on === 'left' ? [at('left', a, b) - h, b, a] : [a, at('top', b, a) + h, b];
  const low = corners.map(p => put(p, -sink)), face = small.map((p, i) => put(p, high[i])), walls = low.map((p, i) => { const k = (i + 1) % n; return [p, low[k], face[k], face[i]]; });
  const lo = [0, 1].map(k => Math.min(...corners.map(p => p[k]))), size = [0, 1].map(k => Math.max(...corners.map(p => p[k])) - lo[k]), flat = (a, b) => [(a - lo[0]) / size[0], on === 'left' ? (b - lo[1]) / size[1] : 1 - (b - lo[1]) / size[1]];
  const centre = face.reduce((s, p) => s.map((v, k) => v + p[k] / n), [0, 0, 0]), top = face.map((p, i) => [centre, p, face[(i + 1) % n]]);
  const geometry = build([...walls, ...top], put(mid, -sink - 1), (x, y, z) => on === 'left' ? flat(z, y) : flat(x, z)), count = geometry.attributes.position.count;
  geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(count * 3).map((_, i) => i < (count - 3 * n) * 3 ? .55 : 1.5), 3)); // the walls are darker than the face
  geometry.attributes.uv.array.fill(.01, 0, (count - 3 * n) * 2); // no label on the walls
  const unit = text ? text / .59 : Math.min(size[0], size[1] * 1.15);
  return { geometry, size, solid: true, side: on === 'left', view: on === 'left' ? 'thumb' : 'top', top: false, short: short ?? unit < 8, c: [...(label ?? flat(...mid)), unit], rim: corners.map((p, i) => put(p, high[i] * .6)), face: small.map(p => flat(...p)) };
}

// Slices from front to back. Each: foot, widest line, edge of the rubber side, shoulder, crown on the thumb side; then the same mirrored on the right.
const body = loft([
  [[-23, 0, -50.4], [-28, 4, -50.4], [-27.6, 13.6, -53.6], [-20, 16.6, -57.4], [-6, 18.6, -61.6], [7, 18.4, -61.6], [19, 16.4, -57.2], [26, 13.2, -53.2], [26.5, 4, -50], [21.8, 0, -50]],
  [[-29.4, 0, -43], [-32.8, 4.2, -43], [-30.4, 23.4, -44], [-20.5, 27, -44], [-7, 28.8, -44], [7, 28.6, -44], [19.5, 26.4, -44], [28.6, 22.4, -44], [31.8, 4.2, -43], [28.4, 0, -43]],
  [[-29, 0, -27], [-32.3, 4.4, -27], [-28.8, 30.8, -27], [-19, 35.2, -27], [-7, 37, -27], [7, 36.6, -27], [18.5, 34, -27], [28, 28.8, -27], [32.4, 4.4, -27], [29.2, 0, -27]],
  [[-28.4, 0, -8], [-31.7, 4.6, -8], [-26.8, 34, -7], [-17.5, 40.2, -8], [-6.5, 42.2, -8], [6.5, 41.8, -8], [17, 38.6, -8], [25.6, 32.4, -7], [31.8, 4.6, -8], [28.4, 0, -8]],
  [[-29.2, 0, 11], [-32.8, 5.2, 11], [-24.6, 34.6, 11], [-16, 40.8, 11], [-6, 43, 11], [5.5, 42.4, 11], [13.5, 39.6, 11], [20, 34.6, 11], [30.8, 5.2, 11], [27.2, 0, 11]],
  [[-30.4, 0, 27], [-35, 6.6, 28], [-23.4, 31.6, 27], [-15.6, 36.6, 27], [-6, 38.8, 27], [5, 38.2, 27], [12, 35.8, 27], [17.8, 31.6, 27], [29.6, 6.6, 28], [25.4, 0, 27]],
  [[-26, 0, 42], [-32.6, 8.6, 43], [-30.4, 11.6, 44], [-19, 24, 43], [-6.5, 30, 43], [4, 29.6, 43], [14.5, 23.6, 43], [24.2, 11.6, 44], [26.2, 8.6, 43], [21, 0, 42]],
  [[-15, 0, 51], [-22.6, 8, 55], [-21.8, 10, 55], [-14.5, 15.4, 54.4], [-5.5, 19, 54.4], [3, 18.8, 54.4], [11, 15.4, 54.4], [17, 10, 55], [17.8, 8, 55], [11, 0, 51]],
  [[-9, 1.4, 56], [-12, 7.8, 60.6], [-11.6, 8.8, 60.8], [-8, 9.1, 61.3], [-4.5, 9.3, 61.7], [1.5, 9.3, 61.7], [5, 9.1, 61.3], [8, 8.8, 60.8], [8.4, 7.8, 60.6], [6, 1.4, 56]],
]);
const p = o => patch(body.at, o), front = nose(body, [2, 7], { gap: 5.4 }), SHELL = 0x2f3236, RUBBER = 0x232528, GLOSS = 0x121315, LINE = 0x060607;
const thumb = [[-29, 21.6], [-25.8, 29.6], [-4.6, 32.4], [-1.2, 22.8]], rear = [[-.2, 22.8], [-3.5, 32.5], [14.5, 33], [23.2, 30.2], [16.6, 24.4]];
export default {
  plate: 'G403', sensor: 3, foot: body.foot, target: [0, 19, 0],
  parts: [
    [body.skin(3, 14), SHELL], [body.skin(0, 3), RUBBER], [body.skin(14, 17), RUBBER], [body.back, RUBBER], [body.bottom, 0x121315],
    [front.lip, SHELL], [front.gap, LINE], [front.slit, 0x08090a], [front.chin, RUBBER],
    [crease(body, 2), LINE], [crease(body, 7), LINE],
    [key(body.at, [[-30.2, 20.9], [-26.6, 30.3], [-4, 33.2], [14.8, 33.7], [24.6, 30.4], [17, 23.6], [-.8, 22]], { raise: .3, slope: 0 }).geometry, LINE],
    [p({ z: [-61, -7.4], from: [[-61, -5.4], [-15, -5.4], [-10, -4.4], [-7.4, -2]], to: [[-61, 5.8], [-15, 5.8], [-10, 4.8], [-7.4, 2.4]], lift: .3 }).geometry, GLOSS],
    [p({ z: [-48, -25], from: [[0, -4.6]], to: [[0, 5]], lift: .42 }).geometry, LINE],
    [p({ z: [-16.5, -6.8], from: [[-16.5, -5.6], [-6.8, -26.7]], to: [[-15.6, -5.4], [-7.4, -24.2], [-6.8, -26]], lift: .3 }).geometry, LINE],
    [p({ z: [-16.5, -6.8], from: [[-15.6, 5.8], [-7.4, 23], [-6.8, 24.8]], to: [[-16.5, 6], [-6.8, 25.6]], lift: .3 }).geometry, LINE],
  ],
  wheel: wheel(body.at, { x: .2, y: 24.6, z: -36.4, width: 6.6, slot: { half: 4.9 } }),
  zones: {
    left: p({ z: [-60.8, -7.6], from: [[-60.8, -9], [-57, -20], [-53, -26.4], [-48, -28.6], [-27, -27.4], [-7.6, -25.4]], to: [[-60.8, -6], [-17, -6], [-7.6, -25]] }),
    right: p({ z: [-60.8, -7.6], from: [[-60.8, 6.4], [-17, 6.4], [-7.6, 23.8]], to: [[-60.8, 9], [-57, 19], [-53, 24.8], [-48, 26.8], [-27, 26.6], [-7.6, 24.2]] }),
    dpi: key(body.at, [[-2.6, -19.6], [3, -19.6], [3, -12.6], [1.6, -10], [-1.2, -10], [-2.6, -12.6]], { on: 'top', raise: 1.3, slope: .5 }),
    forward: key(body.at, thumb), back: key(body.at, rear),
  },
};
