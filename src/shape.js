// The G600 as a few flat faces with a narrow bevel on every edge, in flat colours. Millimetres: x points to the ring-finger side, y up, z to the back.
// The proportions were measured from a real mouse; everything else is kept as simple as possible.
import * as THREE from '../vendor/three.js';
import { build, round, lerp } from './models/kit.js';

export const RIDGE = -.3; // the line between left and right click

// The mouse has a top half and a bottom half with a dark, slightly recessed band between them, which widens around the thumb keys.
// Six slices from front to back. Each: middle of the band on the thumb side, thumb-side top edge, finger groove of G1, ridge, finger groove of G2, seam before the ring-finger panel, a point on that panel (it makes the scoop at the front of G-Shift), the panel's outer edge, middle of the band on the ring-finger side.
const halfway = (a, b) => a.map((v, k) => (v + b[k]) / 2);
const plain = ([a, b, ridge, seam, c, d]) => [a, b, halfway(b, ridge), ridge, halfway(ridge, seam), seam, c, d], full = s => s.length === 9 ? s : [...s.slice(0, 6), halfway(s[5], s[6]), ...s.slice(6)];
const SLICES = [
  [[-27, 12.5, -48.3], [-26, 20.6, -49.3], [-14.5, 17, -53], [RIDGE, 19.4, -57.4], [12.5, 16.4, -54.2], [23.8, 15, -51.2], [27.6, 15.4, -45], [33.8, 14, -42.4], [34.6, 7.8, -41.2]],
  [[-33.3, 14.8, -30], [-31.3, 31.2, -31], [-14.5, 30, -32.5], [RIDGE, 33.6, -32], [12, 28.8, -32], [24.6, 25, -32], [36.4, 22.4, -29.5], [37.5, 11, -29]],
  [[-34, 15.5, -14], [-32, 38.3, -14], [-14, 38.6, -14], [RIDGE, 41.2, -12], [12.5, 37, -12], [25, 32.6, -11], [37.2, 29.3, -9], [38.2, 12.5, -10]],
  plain([[-32.8, 16, 26], [-30.3, 39.5, 26], [RIDGE, 42.6, 25], [21.5, 35, 25], [31, 30.2, 25], [32.3, 13.5, 25]]),
  plain([[-26.2, 16.4, 41], [-22.4, 33, 40.6], [-.6, 38, 40.5], [18, 30, 39], [27.4, 22.4, 38.2], [29.6, 14.8, 38.5]]),
  plain([[-21.2, 16.2, 49.5], [-17.8, 28, 49.4], [-.6, 32, 49.6], [17, 25.8, 46.4], [24.2, 21, 45], [26.6, 14.6, 45]]),
].map(full);
// The back is cut off flat, with a sharp edge all around: from above it is nearly straight with a corner at either end, and it slopes in towards the bottom.
const CUT = { bends: [-9, 10], at: [[-20, 55.2], [-9, 57.2], [10, 53.6], [25, 48.6]], slope: .54, height: 14 };
const cutZ = (x, y) => { const p = CUT.at; let i = 0; while (i < p.length - 2 && x > p[i + 1][0]) i++; const [a, b] = [p[i], p[i + 1]]; return lerp(a[1], b[1], (x - a[0]) / (b[0] - a[0])) + CUT.slope * (y - CUT.height); };
const onCut = ([x, y]) => [x, y, cutZ(x, y)];
const EDGE = full(plain([[-17.4, 15.8], [-15.2, 19.4], [RIDGE, 22.4], [12, 21], [22, 17.8], [24.2, 14.5]].map(onCut)));
// The front: the click buttons end in a flat lip which hangs LIP above these points; below it is a dark, recessed wall down to the bottom.
const LIP = 1.4, NOSE = [[-23, 13.8, -50.6], [-14.5, 12.6, -53.4], [RIDGE, 14.6, -57.2], [12.5, 11.8, -54.2], [23.4, 10, -51.2], [27.2, 9.2, -45.4], [33, 7.8, -42.9]];
// The outline of the flat bottom: the corners below each slice, then what lies between them at the front.
const FOOT = {
  left: [[-24.5, .7, -46.3], [-33.8, .7, -29], [-35.4, .7, -14], [-34.3, .7, 23], [-24.8, .7, 38], [-21, .7, 44], onCut([-16.8, 6])], right: [[30.2, .7, -40.6], [36.2, .7, -28], [37.2, .7, -9], [31, .7, 22], [27.6, .7, 35], [24.6, .7, 40.5], onCut([22.6, 6])],
  nose: [[-22.5, .7, -46.9], [-14.5, .7, -49.4], [RIDGE, .7, -52.8], [12, .7, -50.2], [22, .7, -47], [25.6, .7, -44.6], [28.6, .7, -42]],
};
// Where the band starts and ends on the thumb side: [z, height].
const BAND = { top: [[-52, 13.9], [-32, 17.2], [-27.5, 20.5], [-22.8, 28], [-18.6, 32.8], [-12, 35.7], [16, 35.7], [22.6, 32.8], [26.8, 28], [31.4, 21.8], [36, 19.2], [57, 17.2]], bottom: [[-52, 11.1], [-32, 14], [-27.2, 13], [-22.8, 9.8], [-18.6, 6], [-12, 3.2], [16, 3.2], [22.6, 6], [26.8, 9.8], [31, 13.8], [36, 15.2], [57, 14.6]] };

// ---- the body
const first = SLICES[0];
let grid = [[first[0], ...NOSE, first.at(-1)], ...SLICES, EDGE];
const flip = g => g[0].map((_, j) => g.map(row => row[j]));
grid = flip(flip(grid).map(line => round(line, 2.6, .5))).map(line => round(line, 1.8));
grid[grid.length - 1] = grid.at(-1).map(onCut);
const wide = grid[0].length, SEAM = 9; // the column where the ring-finger panel starts
const cells = (from, to, rows = grid) => rows.slice(0, -1).flatMap((row, i) => row.slice(from, to).map((p, j) => [p, row[from + j + 1], rows[i + 1][from + j + 1], rows[i + 1][from + j]]));
const CORE = [0, 16, 0], loop = (a, b) => a.map((p, i) => { const k = (i + 1) % a.length; return [p, a[k], b[k], b[i]]; });
const upper = cells(0, wide - 1), mix = (a, b, t) => a.map((v, k) => lerp(v, b[k], t));
const along = (line, z) => { let i = 0; while (i < line.length - 2 && z > line[i + 1][0]) i++; const [a, b] = [line[i], line[i + 1]]; return lerp(a[1], b[1], Math.min(1, Math.max(0, (z - a[0]) / (b[0] - a[0])))); };
// Upright lines around the body. Each: `mid` in the band, `top` on the edge above it, `foot` below, and the heights where the band starts and ends.
const line = (mid, top, foot, side) => ({ mid, top, foot, side, high: mid[1] + 1.4, low: mid[1] - 1.4 });
const rows = grid.slice(1), foot = side => round([side[0], ...side], 2.6), end = (row, near, corners, side) => { const f = round([corners[0], ...side, corners[1]], 1.8); return row.map((p, c) => line(p, near[Math.min(wide - 2, Math.max(1, c))], f[c], c < SEAM ? 'shell' : 'panel')); };
const [footLeft, footRight] = [foot(FOOT.left), foot(FOOT.right)];
let thumbSide = rows.map((row, i) => line(row[0], row[1], footLeft[i + 1], 'shell'));
thumbSide = thumbSide.slice(0, -1).flatMap((a, i) => { // extra lines where the band bends
  const b = thumbSide[i + 1], [z0, z1] = [a.mid[2], b.mid[2]], bends = [...new Set([...BAND.top, ...BAND.bottom].map(p => p[0]))].filter(z => z > z0 + .01 && z < z1 - .01).sort((p, q) => p - q);
  return [a, ...bends.map(z => { const t = (z - z0) / (z1 - z0); return line(mix(a.mid, b.mid, t), mix(a.top, b.top, t), mix(a.foot, b.foot, t), 'shell'); })];
}).concat(thumbSide.at(-1));
for (const l of thumbSide) { l.high = along(BAND.top, l.mid[2]); l.low = along(BAND.bottom, l.mid[2]); }
const front = end(grid[0], grid[1], [FOOT.left[0], FOOT.right[0]], FOOT.nose), ringSide = rows.map((row, i) => line(row[wide - 1], row[wide - 2], footRight[i + 1], 'panel'));
thumbSide.at(-1).cut = ringSide.at(-1).cut = true;
for (const l of front) { l.high = l.mid[1] + LIP; l.low = l.foot[1] + .2; l.deep = 2.4; l.ledge = .2; }
const around = [...thumbSide, ...ringSide.reverse(), ...front.reverse()];
const spot = ({ mid, top, foot }, y) => y > mid[1] ? mix(mid, top, (y - mid[1]) / (top[1] - mid[1])) : mix(mid, foot, (mid[1] - y) / (mid[1] - foot[1]));
const RECESS = 1.3, sink = ([x, y, z], { deep = RECESS, cut }) => { if (cut) return onCut([x - Math.sign(x) * deep, y]); const nx = x / 1156, nz = z / 3364, l = Math.hypot(nx, nz); return [x - nx / l * deep, y, z - nz / l * deep]; };
const floor = (p, l) => sink(p, { ...l, deep: l.ledge ?? RECESS });
const parts = { shell: cells(1, SEAM, rows), panel: cells(SEAM, wide - 2, rows), lower: [], band: [], end: [] };
around.forEach((a, i) => {
  const b = around[(i + 1) % around.length]; if (a.cut && b.cut) return; // the cut-off back is made below
  const [ah, bh, al, bl] = [spot(a, a.high), spot(b, b.high), spot(a, a.low), spot(b, b.low)];
  parts[a.side === 'panel' && b.side === 'panel' ? 'panel' : 'shell'].push([a.top, b.top, bh, ah]); parts.lower.push([al, bl, b.foot, a.foot]);
  parts.band.push([ah, bh, sink(bh, b), sink(ah, a)], [sink(ah, a), sink(bh, b), sink(b.mid, b), sink(a.mid, a)], [sink(a.mid, a), sink(b.mid, b), floor(bl, b), floor(al, a)], [floor(al, a), floor(bl, b), bl, al]);
});
{ // the flat back: its outline, divided where it bends
  const side = l => { const h = spot(l, l.high), w = spot(l, l.low); return [l.top, h, sink(h, l), sink(w, l), w, l.foot]; }, [left, right] = [thumbSide.at(-1), ringSide[0]];
  const outline = [...grid.at(-1).slice(1, -1), ...side(right).slice(1), ...side(left).slice(1).reverse()];
  const keep = (points, x, sign) => points.flatMap((p, i) => { const q = points[(i + 1) % points.length], a = (p[0] - x) * sign, b = (q[0] - x) * sign; return [...(a >= 0 ? [p] : []), ...(a * b < 0 ? [mix(p, q, a / (a - b))] : [])]; });
  const [x0, x1] = CUT.bends;
  for (const piece of [keep(outline, x0, -1), keep(keep(outline, x0, 1), x1, -1), keep(outline, x1, 1)]) { const mid = onCut(piece.reduce((s, p) => s.map((v, k) => v + p[k] / piece.length), [0, 0, 0])), flat = piece.map(onCut); flat.forEach((p, i) => parts.end.push([mid, p, flat[(i + 1) % flat.length]])); }
}
const under = around.filter(l => !l.cut).map(l => l.foot), heel = [thumbSide.at(-2).foot, ringSide[1].foot]; // the bottom rises a little before the back
{ const xs = [0, ...CUT.bends, 1], [l, h] = [thumbSide.at(-1).foot, ringSide[0].foot], low = xs.map((x, i) => i === 0 ? heel[0] : i === 3 ? heel[1] : mix(...heel, (x - heel[0][0]) / (heel[1][0] - heel[0][0]))), high = xs.map((x, i) => i === 0 ? l : i === 3 ? h : onCut([x, l[1]]));
  for (let i = 0; i < 3; i++) parts.lower.push([low[i], low[i + 1], high[i + 1], high[i]]); }
export const body = { ...Object.fromEntries(Object.entries(parts).map(([name, faces]) => [name, build(faces, CORE)])), base: build([under], CORE) };

/** Where the flat bottom starts and ends at a given z. */
const track = (line, z) => { let i = 0; while (i < line.length - 2 && z > line[i + 1][2]) i++; const a = line[i], b = line[i + 1], t = b[2] - a[2] ? (z - a[2]) / (b[2] - a[2]) : 0; return lerp(a[0], b[0], t); };
export const footprint = { z: [-47, 41.5], at: z => [track(footLeft.slice(1), z), track(footRight.slice(1), z)] };

/** The x of one of the lengthwise edges at a given z. */
const LINES = { 1: 2, 3: SEAM, 4: SEAM + 4 }, across = (row, x) => { let i = 0; while (i < row.length - 2 && x > row[i + 1][0]) i++; const [a, b] = [row[i], row[i + 1]]; return mix(a, b, Math.min(1, Math.max(0, (x - a[0]) / (b[0] - a[0])))); }, lipZ = x => across(grid[2].slice(1, -1), x)[2] + .15, edge = (j, z) => track(grid.slice(2, -2).map(row => row[LINES[j]]), z);
/** The height of the upper faces at x, z. */
const tris = upper.flatMap(f => [[f[0], f[1], f[2]], [f[0], f[2], f[3]]]);
function height(x, z) {
  let best = 0, off = Infinity;
  for (const [a, b, c] of tris) {
    const d = (b[2] - c[2]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[2] - c[2]); if (Math.abs(d) < 1e-6) continue;
    const u = ((b[2] - c[2]) * (x - c[0]) + (c[0] - b[0]) * (z - c[2])) / d, v = ((c[2] - a[2]) * (x - c[0]) + (a[0] - c[0]) * (z - c[2])) / d, out = Math.max(1e-6, -u, -v, u + v - 1), y = u * a[1] + v * b[1] + (1 - u - v) * c[1];
    if (out < off || (out === off && y > best)) { off = out; best = y; }
  }
  return best;
}
/** A thin sheet lying on top of the mouse: rows of z, each from left(z) to right(z). */
function sheet(rows, left, right, columns, lift) {
  const z0 = rows[0], z1 = rows.at(-1), point = (i, j) => { const u = i / columns, x = lerp(left(rows[j]), right(rows[j]), u), z = Math.max(rows[j], lipZ(x)); return [x, height(x, z) + lift, z]; };
  const faces = []; for (let j = 0; j < rows.length - 1; j++) for (let i = 0; i < columns; i++) { const a = point(i, j), b = point(i + 1, j), c = point(i + 1, j + 1), d = point(i, j + 1); faces.push([a, b, c], [a, c, d]); }
  const m = rows.length - 1, across = [...Array(columns + 1).keys()], down = [...rows.keys()];
  const rim = [...across.map(i => point(i, 0)), ...down.map(j => point(columns, j)), ...across.map(i => point(columns - i, m)), ...down.map(j => point(0, m - j))];
  const xs = rows.flatMap(z => [left(z), right(z)]), wide = Math.max(...xs) - Math.min(...xs), span = z => right(z) - left(z);
  return { size: [wide, z1 - z0], rim, geometry: build(faces, [0, -500, 0], (x, y, z) => [(x - left(z)) / span(z), 1 - (z - z0) / (z1 - z0)]) };
}
const steps = (a, b, n, ...extra) => [...Array(n + 1)].map((_, i) => lerp(a, b, i / n)).concat(extra).sort((p, q) => p - q), at = x => () => x;
const slim = z => z > -45 && z < -3; // beside the wheel and the two top buttons
body.gaps = [
  sheet(steps(-57.5, 2, 42), at(RIDGE - .7), at(RIDGE + .7), 2, .3), sheet(steps(-52, 16, 47), z => edge(3, z) - 1.5, z => edge(3, z), 1, .3),
  sheet(steps(-44, -24, 14), at(RIDGE - 5), at(RIDGE + 5), 4, .34), sheet(steps(-21, -4, 12), at(RIDGE - 4.7), at(RIDGE + 4.7), 4, .34),
].map(s => s.geometry);
for (const [x0, x1] of [[RIDGE - .7, RIDGE + .7], [edge(3, -60) - 1.5, edge(3, -60)]]) { // the gaps carry on down the lip
  const down = x => { const [m, a, b] = [0, 1, 2].map(k => across(grid[k], x)), low = mix(m, a, LIP / (a[1] - m[1])); return [low, a, b].map(([, y, z]) => [x, y + .15, z - .25]); }, [p, q] = [down(x0), down(x1)];
  body.gaps.push(build([[p[0], q[0], q[1], p[1]], [p[1], q[1], q[2], p[2]]], CORE));
}

// ---- the keys: boxes with sloping sides
/** outline: corners in the key's own plane; place(a, b, h): where that spot is, h millimetres above the surface. */
function box(outline, place, low, high, slope, uv) {
  const n = outline.length, mid = [0, 1].map(k => outline.reduce((s, p) => s + p[k], 0) / n), small = outline.map(p => p.map((v, k) => v - Math.sign(v - mid[k]) * Math.min(slope, Math.abs(v - mid[k]))));
  const a = outline.map(p => place(...p, low)), b = small.map(p => place(...p, high)); return build([...loop(a, b), b], place(...mid, low), uv);
}
const [P, Q] = [SLICES[2][0], SLICES[3][0]], rise = (SLICES[2][1][0] - P[0]) / (SLICES[2][1][1] - P[1]), run = (Q[0] - P[0]) / (Q[2] - P[2]), len = Math.hypot(1, rise, run);
const thumb = (z, y, h) => [P[0] + rise * (y - P[1]) + run * (z - P[2]) - h / len, y + h * rise / len, z + h * run / len]; // the flat thumb side

export const zones = [];
const click = (i, s, more) => { zones[i] = { ...s, side: false, solid: false, top: false, c: [.5, .5, 8.5], ...more }; };
click(0, sheet(steps(-57, 9, 44, -45.1, -44.9, -20, -3.1, -2.9), z => edge(1, Math.max(z, -48)) + 1.2, z => slim(z) ? RIDGE - 5.6 : RIDGE - 1, 12, .45));
click(1, sheet(steps(-57, 9, 44, -45.1, -44.9, -20, -3.1, -2.9), z => slim(z) ? RIDGE + 5.6 : RIDGE + 1, z => edge(3, Math.max(z, -48)) - 1.9, 12, .45));
click(3, sheet(steps(-37, -30.6, 2), at(-11), at(-6.8), 2, .55), { top: true }); click(4, sheet(steps(-37, -30.6, 2), at(6.2), at(10.4), 2, .55), { top: true });
click(5, sheet(steps(-51, 14, 45), z => edge(3, Math.max(z, -47)) + 1, z => edge(4, Math.max(z, -47)) - .6, 8, .45));
for (const [i, z, half] of [[7, -16.75, 3.6], [6, -8.6, 3.7]]) {
  const y = height(RIDGE, z), tilt = (height(RIDGE, z + 2) - height(RIDGE, z - 2)) / 4, w = 3.9;
  const corners = [[-w, -half], [w, -half], [w, half], [-w, half]], put = (a, b, h) => [RIDGE + a, y + tilt * b + h, z + b];
  click(i, { size: [2 * w, 2 * half], rim: corners.map(p => put(...p, 1)), geometry: box(corners, put, -3, 1.7, .5, (px, py, pz) => [(px - RIDGE + w) / (2 * w), 1 - (pz - z + half) / (2 * half)]) }, { solid: true });
}
/** `rim` is the outline a button glows along. This one is for the wheel, which has no other shape here. */
export const wheelRim = sheet(steps(-44, -21.5, 14), at(RIDGE - 5.2), at(RIDGE + 5.2), 4, .5).rim;
// The thumb keys. No two neighbours lie the same way: every column leans against the next one, so a ridge runs down the middle of the block, and the
// top and bottom rows tilt in towards the middle row. Only four shapes are needed, the rest are mirror images. Corners as [across, up] from 0 to 1:
// across from the end of the block to its middle, up from the middle row outwards. `base` is the outline, `face` the tapered top of the key.
const SQUARE = [[0, 0], [1, 0], [1, 1], [0, 1]];
const KEYS = {
  corner: { base: [[0, 0], [.05, .27], [.2, .57], [.45, .83], [.78, 1], [1, 1], [1, 0]], face: [[.1, .19], [.14, .34], [.27, .57], [.48, .76], [.7, .87], [.8, .87], [.94, .08]] },
  end: { base: SQUARE, face: [[.1, .17], [.94, .06], [.94, .94], [.1, .83]] },
  outer: { base: SQUARE, face: [[.09, .05], [.8, .17], [.7, .82], [.11, .87]] },
  middle: { base: SQUARE, face: [[.09, .05], [.8, .11], [.8, .89], [.09, .95]] },
};
const COLUMNS = [[-18.7, -8.5], [-7.2, 1.5], [2.7, 11.4], [12.7, 22.9]], MIDDLE = [15.4, 23.4], HIGH = 1.5, LEAN = .85, DISH = .6;
for (let column = 0; column < 4; column++) for (let row = 0; row < 3; row++) { // row 0 is the bottom one
  const ends = column % 3 === 0, tall = ends ? 9.4 : 10.3, { base, face } = KEYS[row === 1 ? (ends ? 'end' : 'middle') : ends ? 'corner' : 'outer'];
  const [z0, z1] = COLUMNS[column], [y0, y1] = row === 1 ? MIDDLE : row ? [MIDDLE[1] + .45, MIDDLE[1] + .45 + tall] : [MIDDLE[0] - .45 - tall, MIDDLE[0] - .45], w = z1 - z0, h = y1 - y0;
  const spotOn = ([a, b]) => [column < 2 ? z0 + a * w : z1 - a * w, row ? y0 + b * h : y1 - b * h];
  const lift = ([a, b]) => HIGH + (ends ? -1 : 1) * LEAN * (2 * a - 1) + (row === 1 ? 0 : DISH * (2 * b - 1));
  const low = base.map(p => thumb(...spotOn(p), -RECESS - .5)), high = face.map(p => thumb(...spotOn(p), lift(p)));
  const xs = face.map(p => p[0]), [cz, cy] = spotOn([(Math.min(...xs) + Math.max(...xs)) / 2 + (row !== 1 && ends ? .05 : 0), row === 1 ? .5 : ends ? .42 : .48]);
  const uv = (px, py, pz) => [(pz - z0) / w, (py - y0) / h], geometry = build([...loop(low, high), high], thumb((z0 + z1) / 2, (y0 + y1) / 2, -RECESS), uv);
  const count = geometry.attributes.position.count, top = count - 3 * (high.length - 2); // the top face comes last and is lighter than the sides
  geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(count * 3).map((_, i) => i < top * 3 ? .16 : 2.3), 3));
  click(8 + column * 3 + row, { size: [w, h], rim: base.map(p => thumb(...spotOn(p), .5)), geometry, face: high.map(p => uv(...p)) }, { solid: true, side: true, c: [(cz - z0) / w, (cy - y0) / h, ends && row !== 1 ? 7.6 : 8.2] });
}
