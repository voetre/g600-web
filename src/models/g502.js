// G502 Proteus Core and Proteus Spectrum. 132 x 75 x 40 mm (published), outlines measured from product pictures. x = 0 is the wheel, so the thumb rest reaches further out than the right side.
import * as THREE from '../../vendor/three.js';
import { build, loft, patch, wheel, lerp } from './kit.js';

// ---- shared with g402.js
/** Flat faces, each with its own normal, as one geometry. */
const mesh = list => { const pos = [], nor = []; for (const [f, n, back] of list) for (let i = 1; i < f.length - 1; i++) for (const k of back ? [0, i + 1, i] : [0, i, i + 1]) { pos.push(...f[k]); nor.push(...n); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(nor), 3)); return g; };
const facing = (f, from) => { const n = [0, 0, 0], c = [0, 0, 0]; f.forEach((a, i) => { const b = f[(i + 1) % f.length]; n[0] += (a[1] - b[1]) * (a[2] + b[2]); n[1] += (a[2] - b[2]) * (a[0] + b[0]); n[2] += (a[0] - b[0]) * (a[1] + b[1]); a.forEach((v, k) => { c[k] += v / f.length; }); }); const l = Math.hypot(...n), s = n.reduce((t, v, k) => t + v * (c[k] - from[k]), 0) < 0 ? -1 : 1; return l < 1e-5 ? null : [n.map(v => v * s / l), s < 0]; };
const SEEN = { top: [0, 2, (n, x) => n[1] > .05], left: [2, 1, (n, x) => x < -6], right: [2, 1, (n, x) => x > 6], back: [0, 1, n => n[2] > 0] };
/** Cuts a face along the outline of a panel (corners of a convex shape, seen from one side): the part inside it, and what is left. */
function cut(face, [, view, shape], n) {
  const [a, b, seen] = SEEN[view]; if (!seen(n, face[0][0])) return [null, [face]];
  const area = shape.reduce((s, p, i) => { const q = shape[(i + 1) % shape.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0) < 0 ? -1 : 1, rest = []; let inside = face;
  for (let i = 0; i < shape.length && inside.length; i++) {
    const p = shape[i], q = shape[(i + 1) % shape.length], side = v => area * ((q[0] - p[0]) * (v[b] - p[1]) - (q[1] - p[1]) * (v[a] - p[0])), half = s => inside.flatMap((v, k) => { const w = inside[(k + 1) % inside.length], d = side(v) * s, e = side(w) * s; return [...(d >= 0 ? [v] : []), ...(d * e < 0 ? [v.map((c, m) => lerp(c, w[m], d / (d - e)))] : [])]; });
    const out = half(-1); if (out.length > 2) rest.push(out); inside = half(1);
  }
  return inside.length > 2 ? [inside, rest] : [null, [face]];
}
/** Colours the body: base(segment, z, x) gives the colour of a face, `panels` ([colour, view, corners]) are cut out of it; the first one wins. */
export function paint(faces, panels) {
  const by = new Map(), add = (color, f, ...n) => { if (!by.has(color)) by.set(color, []); by.get(color).push([f, ...n]); };
  for (const [face, color, from = [0, 14, 0], plain] of faces) { const side = facing(face, from), n = side?.[0]; if (!n) continue; let left = [face]; if (!plain) for (const p of panels) left = left.flatMap(f => { const [i, r] = cut(f, p, n); if (i) add(p[0], i, ...side); return r; }); for (const f of left) add(color, f, ...side); }
  return [...by].map(([color, list]) => [mesh(list), color]);
}
/** A line of the given width along some corners, as panels. */
export const line = (color, view, corners, width = 1) => corners.slice(1).map((q, i) => { const p = corners[i], l = Math.hypot(q[0] - p[0], q[1] - p[1]), u = (q[0] - p[0]) / l * width / 2, v = (q[1] - p[1]) / l * width / 2; return [color, view, [[p[0] - v - u, p[1] + u - v], [q[0] - v + u, q[1] + u + v], [q[0] + v + u, q[1] - u + v], [p[0] + v - u, p[1] - u - v]]]; });
/** The body from lengthwise lines ([x, y] or [x, y, z] at each of the `stations`). `lip` is the range of lines that end in the overhanging front of the click buttons; `base` is the front edge of the flat bottom. */
export function hull(stations, lines, { lip, thick = 4, base, color, under, along = 2.6, across = 1.8, first = 3 }) {
  const body = loft(stations.map((z, i) => lines.map(l => [l[i][0], l[i][1], l[i][2] ?? z])), { along, across }), { grid } = body, last = grid[0].length - 1, faces = [];
  grid.slice(0, -1).forEach((row, i) => row.slice(0, -1).forEach((p, j) => { const q = row[j + 1], r = grid[i + 1][j + 1], s = grid[i + 1][j], z = (p[2] + s[2]) / 2, c = color(j / 2, z); faces.push([[p, q, r], c, [0, 14, z]], [[p, r, s], c, [0, 14, z]]); }));
  const end = grid.at(-1), mid = end.reduce((m, p) => m.map((v, k) => v + p[k] / end.length), [0, 0, 0]); end.forEach((p, i) => faces.push([[mid, p, end[(i + 1) % end.length]], color(Math.min(i, last - 1) / 2, mid[2])]));
  const top = grid[0].slice(lip[0] * 2 - 1, lip[1] * 2 + 1), low = top.map(([x, y, z], i) => i === 0 ? grid[0][0] : i === top.length - 1 ? grid[0][last] : [x, y - thick, z + .8]), deep = low.map(([x, y, z], i) => i === 0 || i === low.length - 1 ? low[i] : [x, y + .6, z + 5]);
  const edge = [grid[first][0], ...base, grid[first][last]], at = t => { const k = Math.min(edge.length - 2, Math.floor(t * (edge.length - 1))), u = t * (edge.length - 1) - k; return edge[k].map((v, m) => lerp(v, edge[k + 1][m], u)); }, foot = low.map((_, i) => at(i / (low.length - 1)));
  const inner = [0, 14, 0], up = [0, 60, 0];
  for (let i = 0; i < top.length - 1; i++) faces.push([[top[i], top[i + 1], low[i + 1], low[i]], color(lip[0], -99), inner], [[low[i], low[i + 1], deep[i + 1], deep[i]], under, up, true], [[deep[i], deep[i + 1], foot[i + 1], foot[i]], under, [0, 30, 0], true]);
  for (const c of [0, last]) faces.push([grid.slice(0, first + 1).map(r => r[c]), under, up, true]);
  faces.push([[...foot], under, up, true], ...grid.slice(first, -1).map((r, i) => [[r[0], r[last], grid[first + i + 1][last], grid[first + i + 1][0]], under, up, true]));
  return { ...body, faces };
}

/** A key standing out from the edge of the click button, from the corners of its face: seen from the top. `low` is how far its walls go down. */
export function wing(face, u, v, low = 5) {
  const xs = face.map(c => c[0]), zs = face.map(c => c[2]), [x0, x1, z0, z1] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)], size = [x1 - x0, z1 - z0];
  const foot = face.map(([x, y, z]) => [x + (x1 - x) * .14, y - low, z]), mid = face.reduce((m, c) => m.map((a, k) => a + c[k] / face.length), [0, -low / 2, 0]);
  const walls = face.map((a, i) => { const k = (i + 1) % face.length; return [foot[i], foot[k], face[k], a]; }), geometry = build([...walls, face], mid, (x, y, z) => [(x - x0) / size[0], 1 - (z - z0) / size[1]]);
  const count = geometry.attributes.position.count, top = 3 * (face.length - 2); geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(count * 3).map((_, i) => i < (count - top) * 3 ? .55 : 1.5), 3));
  geometry.attributes.uv.array.fill(0, 0, (count - top) * 2); // no part of the name on the walls
  return { geometry, size, solid: true, side: true, view: 'top', top: false, short: true, c: [u, v, 6], rim: face };
}

export const text = (zone, size) => { zone.c[2] = size; return zone; }; // how large the button's name is

// ---- the G502
const SHELL = 0x2c2f33, RUBBER = 0x1d1f22, GLOSS = 0x090a0b, GAP = 0x040405, SILVER = 0x505357;
const Z = [-53, -46, -31, -10, -2, 14, 27, 36, 47, 57, 62.5];
const body = hull(Z, [
  /* 0 bottom, thumb side */ [[-20, 9.4, -52.4], [-23, 5.5], [-27, .9], [-31.5, .9], [-38, .9], [-39, .9], [-38, .9], [-24, .9], [-19, .9], [-13, .9], [-9, 1.6, 61.5]],
  /* 1 thumb rest, below  */ [[-21, 10, -52.7], [-25, 7], [-30, 2.5], [-33.5, 2.5], [-41.3, 2], [-42.3, 2], [-42, 2], [-27.5, 3], [-23.5, 3.5], [-16.5, 4], [-10.5, 4, 62.2]],
  /* 2 thumb rest, above  */ [[-21.7, 11, -53], [-26.5, 10], [-31, 10], [-33.5, 10], [-41, 6.5], [-42.1, 6.5], [-41.5, 6.5], [-29, 8.5], [-25, 9], [-18, 9], [-11.5, 7.5, 63]],
  /* 3 waist              */ [[-22.1, 12, -53.2], [-27, 14], [-30.5, 17], [-30.5, 17], [-31, 17], [-31, 17], [-31.3, 16.5], [-28.3, 16.5], [-24, 16.8], [-17, 15], [-11.5, 10, 63.2]],
  /* 4 below the click    */ [[-22.5, 14, -53.6], [-27.4, 18.5], [-32.5, 25], [-32, 28.5], [-30.5, 30], [-29, 30.5], [-28, 28.5], [-25.5, 26.5], [-21, 22.8], [-14.5, 17.3], [-10.5, 11.6, 63.3]],
  /* 5 edge of the click  */ [[-22, 15.4, -53.5], [-24.5, 21.5], [-25, 29.5], [-24.5, 35], [-23.5, 37.2], [-22, 37.3], [-21, 34.8], [-19, 31.6], [-16, 26.4], [-11, 19.4], [-9, 12.6, 63.5]],
  /* 6                    */ [[-14, 14.6, -58.6], [-15, 22.6], [-15.5, 30], [-15, 36.2], [-14, 39.2], [-13, 40.1], [-13, 38], [-12, 34.9], [-10, 29.4], [-8, 21.2], [-6, 13.2, 64.4]],
  /* 7 channel, top left  */ [[-6.2, 14.8, -62.7], [-6.4, 24], [-7.2, 31], [-6.8, 37.6], [-5.6, 40.3], [-5, 41.2], [-5, 39.5], [-5, 36.4], [-4, 30.8], [-3, 22.6], [-3, 13.7, 65.2]],
  /* 8 channel, floor     */ [[-5.4, 12.5, -53.5], [-5.6, 21.5], [-6.4, 28.8], [-6, 35.6], [-4.6, 39.8], [-3, 41.3], [-3, 39.7], [-3, 36.6], [-2, 31], [-1.5, 22.8], [-1.5, 13.7, 65.4]],
  /* 9                    */ [[5.2, 12.5, -53.5], [6, 21.3], [7, 28.6], [7, 35.4], [6, 39.6], [4, 41.3], [4, 39.7], [4, 36.6], [4, 31], [3, 22.8], [3, 13.7, 65.6]],
  /* 10 channel, right    */ [[6, 14.2, -65.6], [6.8, 23.8], [7.8, 30.8], [7.8, 37.2], [7, 40], [6, 41.1], [6, 39.4], [6, 36.3], [6, 30.6], [5, 22.4], [5, 13.6, 65.6]],
  /* 11                   */ [[15, 12.6, -60.5], [16.5, 20.4], [17.5, 27.6], [17.5, 34], [17.5, 36.8], [18, 37.7], [18, 36.4], [17, 33.6], [14, 28.6], [11, 21], [8, 13, 64.8]],
  /* 12 seam of the grip  */ [[23, 9.6, -53.4], [25, 14.4], [26.3, 20.8], [26.3, 27], [26.3, 29.6], [27.2, 30.2], [27.5, 29.4], [26, 27], [22.4, 23], [16.7, 17], [10.6, 12, 63.5]],
  /* 13 grip              */ [[23.7, 7.6, -53.2], [27.3, 9], [30, 10], [30.6, 11], [31, 12], [31.7, 12], [32.4, 12], [31, 12], [27.6, 11.5], [20.5, 9.5], [12, 8, 63]],
  /* 14 bottom, right     */ [[23, 6.4, -52.6], [25.3, 4], [28, .9], [29.5, .9], [30, .9], [30.5, .9], [30, .9], [27.6, .9], [23, .9], [16, .9], [10, 1.6, 61.5]],
], { lip: [5, 12], base: [[-14, .9, -42], [18, .9, -42]], under: 0x0e0f11, color: (s, z) => s > 7 && s < 9 ? (z < 0 ? GLOSS : SHELL) : s < 4 || s >= 12.4 ? RUBBER : SHELL });
const p = o => patch(body.at, o);

const parts = paint(body.faces, [
  [GLOSS, 'left', [[33.5, 0], [38.5, 8.5], [46, 9.5], [80, 4], [80, 0]]], // the scoop between the thumb rest and the back
  // the glossy band behind the click buttons
  [GLOSS, 'top', [[-4.6, -.4], [-23, 7.4], [-30, 16], [-7.7, 10]]], [GLOSS, 'top', [[-4.7, -.4], [7.6, -4], [7.6, 2.4], [-7.8, 10]]], [GLOSS, 'top', [[7.5, -4], [26.3, .4], [26.3, 6.2], [7.5, 2.4]]],
  // it carries on along the grips: down the right side, and over the back
  ...line(GLOSS, 'right', [[3, 29.9], [14, 30.4], [29, 29.4]], 2), [GLOSS, 'right', [[27.5, 30.2], [32, 30.2], [47.5, 0], [42, 0]]], [SHELL, 'right', [[32, 34], [80, 34], [80, 0], [47.5, 0], [32, 30.2]]],
  [SILVER, 'left', [[-18, 28.4], [4, 35.9], [8.6, 35.6], [11.5, 30.2]]],
  ...line(GLOSS, 'top', [[-29, 14], [-25.6, 27.5], [-17, 34.5], [-4.6, 41.4]], 1.7), [GLOSS, 'top', [[-5, 40.6], [3.4, 44], [3.8, 80], [-2.4, 80]]], [GLOSS, 'back', [[-2.4, 0], [3.8, 0], [3.8, 14], [-2.4, 14]]],
  [RUBBER, 'top', [[-60, 27.5], [-25.6, 27.5], [-17, 34.5], [-60, 34.5]]], [RUBBER, 'top', [[-60, 34.5], [-17, 34.5], [-4.6, 41.4], [-60, 41.4]]], [RUBBER, 'top', [[-60, 41.4], [-4.6, 41.4], [-2.4, 80], [-60, 80]]],
  // the front of the thumb side is hard plastic; the lower edge of the thumb rest is glossy
  [SHELL, 'left', [[-80, 0], [-26, 0], [-31, 40], [-80, 40]]], [GLOSS, 'left', [[-11, 0], [35, 0], [35, 3.2], [-11, 3.2]]],
  ...line(GAP, 'top', [[23.6, -60], [25.6, -46], [26.4, -31], [26.4, 1]], 1),
]);
parts.push([p({ z: [-17.4, -10.8], from: [[-17.4, -2.9], [-10.8, -2.5]], to: [[0, 4.9]], raise: 3 }).geometry, 0x303337]); // the wheel-mode button: mechanical, so not a zone

export default {
  plate: 'G502', sensor: 4, foot: { z: [-41, 60], at: z => { const f = body.foot.at(Math.max(z, -31)), t = Math.max(0, (-31 - z) / 11); return [lerp(Math.max(f[0], -33), -14, t), lerp(f[1], 18, t)]; } }, target: [-4, 18, 0],
  parts, wheel: wheel(body.at, { x: 1, y: 25.2, z: -32.7, radius: 11.7, width: 8 }),
  zones: {
    left: p({ z: [-61.6, 6.4], from: [[-61.6, -8.4], [-53, -20.6], [-46, -22.2], [2, -22.2], [6.4, -21]], to: [[-61.6, -7], [-31, -8], [-1.4, -7.4], [6.4, -20.4]], columns: 10, labelY: .6 }),
    right: p({ z: [-64, -.4], from: [[-64, 7], [-31, 8.6], [-4.8, 8.6], [-.4, 24.4]], to: [[-64, 7.6], [-59.5, 15.6], [-53, 22.4], [-46, 24.4], [-31, 25.4], [-.4, 25.4]], columns: 10, labelY: .6 }),
    g9: p({ z: [-8.4, .2], from: [[-8.4, -2.6], [.2, -1.6]], to: [[-8.4, 5], [.2, 4.2]], raise: 2.6 }),
    tiltL: p({ z: [-36, -29.4], from: [[0, -13]], to: [[0, -8.8]], lift: .55, columns: 2, arrow: '‹' }), tiltR: p({ z: [-36, -29.4], from: [[0, 9.6]], to: [[0, 13.8]], lift: .55, columns: 2, arrow: '›' }),
    dpiUp: text(wing([[-22.6, 17.8, -52.6], [-24.2, 32, -30.6], [-33.4, 27.6, -30.6], [-29, 21.4, -42.5]], .55, .19), 4.4),
    dpiDown: text(wing([[-24.2, 32, -29.5], [-23.5, 38.6, 1], [-25.4, 37.9, 1], [-33.4, 26.8, -29.5]], .5, .82), 5.4),
    forward: text(p({ on: 'left', z: [-17.5, 7.4], from: [[-17.5, 23.5], [-13, 19.5], [7.4, 21.8]], to: [[-17.5, 25], [7.4, 27.6]], raise: 3.4, label: [.47, .47] }), 7.2),
    back: text(p({ on: 'left', z: [8.4, 28], from: [[8.4, 23.4], [10, 22.2], [28, 25.6]], to: [[8.4, 27.8], [28, 27.4]], raise: 3.2, label: [.4, .5], short: true }), 5),
    sniper: text(p({ on: 'left', z: [-28, -3], from: [[-28, 17], [-12, 6.6], [-3, 6.2]], to: [[-28, 18], [-15, 19], [-3, 7]], raise: 2.4, label: [.47, .58], short: true }), 6.4),
  },
};