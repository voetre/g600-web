// The G900 Chaos Spectrum and the G903: the same symmetrical body, with main buttons that float above it. 130 x 67 x 40 mm (published); the rest was measured from photos.
import { loft, patch, wheel, build, lerp } from './kit.js';

const mirror = half => [...half, ...half.map(([x, y, z]) => [-x, y, z]).reverse()], other = side => side.map(slice => slice.map(([x, y, z]) => [-x, y, z]));
/** Quads between two lines with the same number of points. */
const strip = (a, b) => build(a.slice(1).map((p, i) => [a[i], p, b[i + 1], b[i]]), [0, 14, 0]);
/** A plate with its own thickness, for the floating main buttons. `top(x, z)` is its upper face; from and to are [z, x] tables, as in patch. */
function slab(top, { z: [z0, z1], from, to, thick, bevel = .7 }) {
  const at = (line, z) => { let i = 0; while (i < line.length - 2 && z > line[i + 1][0]) i++; const [a, b] = [line[i], line[i + 1]]; return lerp(a[1], b[1], Math.min(1, Math.max(0, (z - a[0]) / (b[0] - a[0])))); };
  const n = Math.ceil((z1 - z0) / 2), rows = [...new Set([...Array(n + 1)].map((_, i) => lerp(z0, z1, i / n)).concat([...from, ...to].map(p => p[0]).filter(v => v > z0 && v < z1)))].sort((a, b) => a - b), last = rows.length - 1, K = 8;
  const spot = (i, j, inset, drop) => { const z = Math.min(z1 - inset, Math.max(z0 + inset, rows[j])), l = at(from, z) + inset, r = Math.max(l, at(to, z) - inset), x = lerp(l, r, i / K); return [x, top(x, z) - drop, z]; };
  const ring = (inset, drop) => [...Array(K).keys()].map(i => spot(i, 0, inset, drop)).concat([...Array(last).keys()].map(j => spot(K, j, inset, drop)), [...Array(K).keys()].map(i => spot(K - i, last, inset, drop)), [...Array(last).keys()].map(j => spot(0, last - j, inset, drop)));
  const faces = [], levels = [ring(bevel, 0), ring(0, bevel), ring(.5, thick)];
  for (let k = 0; k < 2; k++) levels[k].forEach((p, i) => { const m = (i + 1) % levels[k].length; faces.push([p, levels[k][m], levels[k + 1][m], levels[k + 1][i]]); });
  const flat = (inset, drop) => { for (let j = 0; j < last; j++) for (let i = 0; i < K; i++) faces.push([spot(i, j, inset, drop), spot(i + 1, j, inset, drop), spot(i + 1, j + 1, inset, drop)], [spot(i, j, inset, drop), spot(i + 1, j + 1, inset, drop), spot(i, j + 1, inset, drop)]); };
  flat(bevel, 0); flat(.5, thick); return build(faces, [0, 14, 0]);
}

// The back shell: its rim is highest at the back, and it reaches forward under the side buttons to the grey wedges. Half slices: rim, widest, below the side buttons, shoulder, and two points on top.
const EDGE = [[-27.5, 1, -3], [-28.6, 7, -4], [-28.9, 21, -21], [-26.5, 32, 1], [-12, 37.4, -1], [-4.8, 38.8, 9.8]];
const shell = loft([EDGE,
  [[-29.5, 1, 8], [-31, 9, 8], [-30, 21, 8], [-27, 33, 8], [-16, 38, 8], [-5, 39.4, 13]],
  [[-31, 1.5, 22], [-33.5, 9, 22], [-31.6, 22, 22], [-27.5, 32.8, 22], [-16, 38.4, 22], [-5, 40, 21]],
  [[-30.8, 6, 36], [-32.6, 9, 36], [-30.6, 20, 36], [-26, 30, 35], [-15, 35.4, 35], [-5, 37.4, 35]],
  [[-25.6, 9, 50], [-27, 11, 50.5], [-25.5, 18.4, 50], [-21.5, 25.4, 49], [-12.5, 29.4, 49], [-4.5, 31, 49]],
  [[-17.2, 10.6, 60], [-18, 12, 60.6], [-17, 16, 60], [-14.5, 19.2, 58.8], [-9, 21.4, 58.6], [-3.5, 22.2, 58.6]],
  [[-7.4, 11.4, 64.6], [-7.6, 12.2, 65], [-7.2, 13.6, 64.7], [-6.2, 14.6, 64.2], [-4, 15.3, 64], [-2, 15.6, 64]]].map(mirror));
// The dark body everything sits on. It shows in the gap below the main buttons, and below the rim at the back.
const base = loft([[-63, 9, 12.5, 7], [-57, 15.5, 16.6, 11], [-46, 22, 24, 16], [-20, 25, 26, 25.6], [0, 26, 27.5, 29], [22, 29, 30.5, 26], [38, 26, 29, 12], [50, 18.5, 22, 11], [58, 9, 12, 11.5]].map(([z, foot, wide, h]) => mirror([[-foot, .3, z], [-wide, Math.min(8, h * .7), z], [-wide + 1, h, z], [-10, h + 4.6, z]])));
// The metal-grey wedges at the front. Slices: the tip, the corner, and the slanted line where the shell begins. Points: from the bottom, up the outside, over the edge.
const WEDGE = [[[-17, .9, -57], [-18.6, 5, -62], [-19.2, 8, -61.4], [-16.6, 6.4, -58], [-16, .9, -55]], [[-25.5, .9, -44], [-28.8, 8.6, -50], [-28.2, 14.4, -51.5], [-25, 13.6, -48.6], [-24.4, .9, -44]], [[-27.6, .9, -2.4], [-28.8, 7, -3.4], [-28.9, 23.4, -24.4], [-26.4, 23.8, -24], [-26, .9, -3]]];
const wedges = [WEDGE, other(WEDGE)].map(side => loft(side, { across: .7, along: .8 }));
// The glossy middle strip, which carries the wheel and the small buttons.
const spine = loft([[-64.5, 6.4, 15], [-50, 7.3, 24.6], [-24, 8.9, 34.4], [-14, 9.6, 37.2], [-2, 7, 38.6], [5, 4.4, 37.6]].map(([z, w, h]) => mirror([[-w - .4, h - 9, z], [-w, h - 1.6, z], [-w + 1.8, h, z]])), { across: .5, along: 1.6 });
// The surfaces the main buttons and the side buttons lie in; these are not drawn themselves.
const deck = loft([[-66, 14.6, 15.8, 16.4], [-50, 20.4, 23.8, 25], [-39, 24.6, 29.4, 31], [-28, 27.2, 32.8, 34.6], [-14, 29.8, 35.2, 36.8], [4, 31.2, 36, 37]].map(([z, a, b, c]) => mirror([[-33, 0, z], [-32, a, z], [-20, b, z], [-8, c, z]])), { across: 1, along: .4 });
const flank = loft([[-30, 27.6, 25.4], [3, 30.2, 27.4], [30, 31.4, 27.6]].map(([z, a, b]) => mirror([[-a, 0, z], [-a, 20, z], [-b, 32, z], [-10, 40, z]])), { across: .3 });

const OUT = [[-63.5, 9.5], [-52, 24.2], [-41, 30], [-36, 30.3], [-10, 29.4], [-.2, 25.8]], IN = [[-63.5, 7.6], [-50, 8.3], [-24, 9.9], [-14, 11.4], [-2.6, 11.4], [-.2, 25.8]], neg = line => line.map(([z, x]) => [z, -x]);
const top = (x, z) => deck.at('top', z, x), HALF = { left: { from: neg(OUT), to: neg(IN) }, right: { from: IN, to: OUT } };
const inset = (line, d) => line.map(([z, x]) => [z, x + d]), click = side => { const { from, to } = HALF[side]; return deck.patch({ z: [-62.6, -1.6], from: inset(from, 1), to: inset(to, -1), columns: 10, lift: .3, labelY: .56 }); };
const gap = o => patch(o.over ?? shell.at, { lift: .2, columns: 1, ...o }).geometry;
const grooves = ['left', 'right'].flatMap(on => [...[-15, -12, -9, -6, -3, 0, 3.4].map((z, i) => [z, 19.4 + i * .35, 8.5 + i * .4, 5.2]), [7.5, 22, 11, 5.2], [12, 23.6, 13, 5.5], [18, 25, 14, 6], [25, 27, 15, 7], [32.5, 27, 13, 9]].map(([z, y, run, low]) => gap({ on, z: [z, z + run], from: [[z, y], [z + run, low]], to: [[z, y + 1.3], [z + run, low + 1.3]], lift: .12 })));
const fins = [-1, 1].flatMap(s => [15, 18.4, 21.8].map(x => gap({ over: deck.at, z: [-7, -1.8], from: [[-7, s * x - .5], [-1.8, s * (x + .4) - .7]], to: [[-7, s * x - .2], [-1.8, s * (x + .4) + .7]], lift: .15 })));
const key = o => spine.patch({ raise: 1.9, slope: .5, ...o }), small = (zone, u, v, size = 4.6) => ({ ...zone, c: [u, v, size] }); // a label that is smaller than the kit would make it, to fit these slanted keys
const side = on => ({
  front: small(flank.patch({ on, z: [-24.6, 2.6], from: [[-24.6, 22.4], [-17, 18.8], [2.6, 21.2]], to: [[-24.6, 23], [2.6, 29.6]], raise: 2 }), on === 'left' ? .75 : .25, .49, 9.6),
  rear: small(flank.patch({ on, z: [3.8, 27], from: [[3.8, 21.3], [20.5, 24], [27, 30.6]], to: [[3.8, 29.9], [27, 31.6]], raise: 2 }), on === 'left' ? .4 : .6, .54, 10.4),
}), L = side('left'), R = side('right');

const lip = mirror(EDGE.slice(3)), mode = key({ z: [-25.4, -17.6], from: [[-25, -4.2]], to: [[-25, 4.2]] });
export default {
  plate: 'G900', sensor: 1, foot: base.foot, target: [0, 18, 0], keyColor: 0x15171a,
  parts: [[shell.skin(), 0x2d3034], [shell.back, 0x2d3034], [strip(lip, lip.map(([x, y, z]) => [x, y - 9, z + 1.5])), 0x17191b], [base.skin(), 0x101113], [base.front, 0x1a1c1f], [build([[[-4.2, 2.4], [4.2, 2.4], [4.2, 4.6], [3.2, 5.6], [-3.2, 5.6], [-4.2, 4.6]].map(([x, y]) => [x, y, -63.2])], [0, 14, 0]), 0x030304], [base.bottom, 0x121315], [base.back, 0x101113],
    ...wedges.flatMap(w => [[w.skin(), 0x4c525b], [w.front, 0x4c525b]]), [spine.skin(), 0x1c1e21], [spine.bottom, 0x0c0d0e], [spine.front, 0x0c0d0e], [spine.back, 0x0c0d0e], [mode.geometry, 0x15171a],
    ...['left', 'right'].map(s => [slab(top, { z: [-63.5, -.6], ...HALF[s], thick: 2.6 }), 0x2f3136]),
    [gap({ over: spine.at, z: [-63.8, -51.5], from: [[0, -3]], to: [[0, 3]] }), 0x26282b], [gap({ over: spine.at, z: [-50, -27.8], from: [[0, -4.3]], to: [[0, 4.3]] }), 0x040405],
    ...[-3.4, 0, 3.4].map(x => [gap({ over: spine.at, z: [-3.6, 2.8], from: [[-3.6, x - .6], [2.8, x * .72 - .5]], to: [[-3.6, x + .6], [2.8, x * .72 + .5]] }), 0x5d656c]),
    ...grooves.map(g => [g, 0x151618]), ...fins.map(g => [g, 0x0b0c0d])],
  wheel: wheel(spine.at, { y: 25.6, z: -39, width: 6.6, slot: { z: [-50, -27.8], half: 4.4 } }),
  zones: {
    left: click('left'), right: click('right'),
    tiltL: deck.patch({ z: [-42.4, -36], from: [[0, -13.6]], to: [[0, -9.4]], lift: .5, arrow: '‹' }), tiltR: deck.patch({ z: [-42.4, -36], from: [[0, 9.4]], to: [[0, 13.6]], lift: .5, arrow: '›' }),
    dpiUp: small(key({ z: [-15.4, -5.2], from: [[-15.4, .4], [-5.2, 1.4]], to: [[-15.4, 6.9], [-5.2, 4.8]] }), .48, .62), dpiDown: small(key({ z: [-15.4, -5.2], from: [[-15.4, -6.9], [-5.2, -4.8]], to: [[-15.4, -.4], [-5.2, -1.4]] }), .52, .62),
    forward: L.front, back: L.rear, rforward: R.front, rback: R.rear,
  },
};
