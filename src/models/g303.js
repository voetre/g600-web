// Logitech G302 / G303, about 115 x 65 x 37 mm: a diamond from above, with a thin top shell over dark sides. The outline was measured from product photos.
import { build, loft, patch, wheel } from './kit.js';
import { crease, key, nose } from './g403.js';

// Slices from front to back, symmetric. Each: foot, side, edge of the top shell, shoulder, crown.
const both = half => [...half, ...half.toReversed().map(([x, y, z]) => [-x, y, z])];
const body = loft([
  [[-17.6, 0, -46], [-20.6, 3.6, -47], [-18.4, 11.8, -51.2], [-11.6, 14, -55.4], [-4.6, 15, -57.6]],
  [[-21.6, 0, -43], [-24.4, 4, -44], [-23.4, 15.6, -46], [-15, 18.8, -46], [-5, 20, -46]],
  [[-26.4, 0, -24], [-29.4, 4.2, -24], [-28.9, 22.4, -24], [-18.8, 25.8, -24], [-6, 27, -24]],
  [[-29, 0, -3], [-32.2, 4.4, -3], [-31.7, 29, -3], [-20, 32.6, -3], [-6.5, 33.8, -3]],
  [[-29, 0, 11], [-32.5, 4.6, 11], [-32, 31, 11], [-20, 35.2, 11], [-6.5, 36.6, 11]],
  [[-24.6, 0, 26], [-28.4, 5, 26], [-27.9, 30.6, 26], [-17.4, 35.4, 26], [-6, 37, 26]],
  [[-16.4, 0, 42], [-20.8, 6, 43], [-20.3, 26, 43], [-13, 30.4, 43], [-5, 32.4, 43]],
  [[-11.4, .4, 49.6], [-15.4, 7.8, 53], [-15, 18.6, 53.8], [-10, 21.6, 54], [-4, 23, 54]],
  [[-10.4, 1.4, 50.6], [-13.4, 7.8, 55], [-13.2, 12.8, 56.6], [-9.4, 14, 57.3], [-4, 14.6, 57.6]],
].map(both));
const p = o => patch(body.at, o), front = nose(body, [2, 7], { gap: 4.7, lip: 2.4, deep: 2.6 }), SHELL = 0x303338, GRIP = 0x33363a, GLOSS = 0x101113, LINE = 0x060607, CELL = 0x4a5359;
const seam = side => { const a = [[-22.6, 4.8], [-6.2, 30.9]], b = [[-21.6, 4.6], [-7, 30.9], [-6.2, 30.9]], m = l => l.map(([z, x]) => [z, side * x]); return [p({ z: [-22.6, -6.2], from: m(side < 0 ? a : b), to: m(side < 0 ? b : a), lift: .3 }).geometry, LINE]; };
// The lit honeycomb at the back of either side: rows of small hexagons, lying on the side.
const cells = on => { const faces = [], sign = on === 'left' ? -1 : 1; for (let row = 0; row < 6; row++) for (let i = 0; i < 11; i++) {
  const y = 6.4 + row * 3.3, z = 17.4 + i * 3.7 + row % 2 * 1.85, end = 50 - Math.max(0, y - 14) * .55, start = 17.6 + Math.abs(y - 12) ** 2 * -.02 + 2.6; if (z < start || z > end) continue;
  faces.push([...Array(6).keys()].map(k => { const a = (k + .5) * Math.PI / 3, zz = z + 1.35 * Math.cos(a), yy = y + 1.35 * Math.sin(a); return [body.at(on, zz, yy) + sign * .25, yy, zz]; })); }
  return build(faces, [0, 14, 20]); };
const grip = on => p({ on, z: [-47, 18], from: [[-47, 9], [-44.6, 2.6], [11, 2.6], [15.4, 6], [18, 11.6]], to: [[-47, 9.6], [-43, 13.6], [-20, 18.8], [-3, 22.6], [9, 23], [14.4, 19.8], [18, 13.6]], lift: .5 }).geometry;
export default {
  plate: 'G303', sensor: 5, foot: body.foot, target: [0, 17, 0],
  parts: [
    [body.skin(3, 14), SHELL], [body.skin(0, 3), GLOSS], [body.skin(14, 17), GLOSS], [body.back, SHELL], [body.bottom, 0x121315],
    [front.lip, SHELL], [front.gap, LINE], [front.slit, 0x08090a], [front.chin, GRIP],
    [crease(body, 2, [.1, .5]), LINE], [crease(body, 7, [.5, .9]), LINE], seam(-1), seam(1), ...['left', 'right'].flatMap(on => [[grip(on), GRIP], [cells(on), CELL]]),
    [p({ z: [-57.2, 15.2], from: [[-57.2, -4.7], [11.6, -4.7], [14.2, -3.4], [15.2, -1.6]], to: [[-57.2, 4.7], [11.6, 4.7], [14.2, 3.4], [15.2, 1.6]], lift: .3 }).geometry, GLOSS],
    [p({ z: [-42.4, -22.8], from: [[0, -4]], to: [[0, 4]], lift: .42 }).geometry, LINE],
  ],
  wheel: wheel(body.at, { y: 18.4, z: -32.6, width: 6.2, slot: { half: 4.3 } }),
  zones: {
    left: p({ z: [-56.8, -7.2], from: [[-56.8, -6.4], [-55, -11.6], [-51, -16.4], [-46, -20.9], [-24, -27.6], [-7.2, -30]], to: [[-56.8, -5.2], [-23.6, -5.2], [-7.2, -29.8]] }),
    right: p({ z: [-56.8, -7.2], from: [[-56.8, 5.2], [-23.6, 5.2], [-7.2, 29.8]], to: [[-56.8, 6.4], [-55, 11.6], [-51, 16.4], [-46, 20.9], [-24, 27.6], [-7.2, 30]] }),
    dpi: key(body.at, [[-2.6, -16], [2.6, -16], [2.6, -1.6], [-2.6, -1.6]], { on: 'top', raise: [1, 1, 3, 3], slope: .6 }),
    forward: key(body.at, [[-19, 19.4], [-19.6, 22.8], [-2.2, 27.6], [-1.8, 23.4]], { raise: 1.7, slope: .5, short: true, text: 3 }), back: key(body.at, [[.6, 23.6], [.4, 28.4], [18.6, 30], [16, 22.6]], { raise: 1.7, slope: .5, short: true, text: 3 }),
  },
};
