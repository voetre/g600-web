// Logitech G Pro (wired), G203 and G102, about 117 x 62 x 38 mm: an egg cut to a flat chevron at the front. The outline was measured from product photos.
import { build, loft, patch, wheel } from './kit.js';
import { crease, key, nose } from './g403.js';

// Slices from front to back, symmetric. Each: foot, widest line, lower edge of the click button (further back: the light strip), shoulder, crown.
const both = half => [...half, ...half.toReversed().map(([x, y, z]) => [-x, y, z])];
const body = loft([
  [[-20.6, 0, -46], [-26, 4.6, -46.6], [-25.4, 12.4, -48.6], [-16, 15.8, -52.8], [-5, 18.6, -57.8]],
  [[-25.2, 0, -36.6], [-29, 5.6, -37], [-27, 16.8, -38], [-17.6, 24.2, -38], [-6, 27.4, -38]],
  [[-26.8, 0, -20], [-30.4, 6.2, -20], [-28.7, 20.8, -20], [-19.2, 30.4, -20], [-6.6, 33.8, -20]],
  [[-27.4, 0, -2], [-31.1, 6.8, -2], [-29.8, 23.6, -2], [-20, 34.4, -2], [-7, 37.6, -2]],
  [[-27, 0, 14], [-31, 7.2, 14], [-29.8, 22.4, 14], [-19.6, 34.2, 14], [-7, 38.2, 14]],
  [[-23.6, 0, 30.4], [-28.2, 7.8, 31], [-27.4, 18.8, 31], [-17.6, 29.8, 31], [-6.4, 33.8, 31]],
  [[-16.6, 0, 43], [-22, 8.4, 45.6], [-21.5, 17.6, 46], [-13.8, 25, 46], [-5, 28, 46]],
  [[-10, .4, 50.6], [-14.6, 8.8, 53.8], [-14.2, 16.2, 54.2], [-9.6, 20.4, 54.4], [-3.8, 22.2, 54.6]],
  [[-5.4, 1.6, 54], [-8.6, 9, 57.4], [-8.4, 15.6, 57.6], [-5.8, 15.9, 58], [-2.4, 16, 58.3]],
].map(both));
const p = o => patch(body.at, o), front = nose(body, [2, 7], { gap: 4.8, lip: 3.2 }), SHELL = 0x2f3236, SIDE = 0x292c30, GLOSS = 0x121315, LINE = 0x060607, LIGHT = 0x7d868c;
const seam = side => { const a = [[-14.6, 5], [-2.4, 29.4]], b = [[-13.7, 4.8], [-3.2, 29.2], [-2.4, 29.4]], m = l => l.map(([z, x]) => [z, side * x]); return [p({ z: [-14.6, -2.4], from: m(side < 0 ? a : b), to: m(side < 0 ? b : a), lift: .3 }).geometry, LINE]; };
const tail = body.grid.at(-1).slice(3, 15); // the light runs around the back
export default {
  plate: 'G PRO', sensor: 5, foot: body.foot, target: [0, 17, 0],
  parts: [
    [body.skin(3, 14), SHELL], [body.skin(0, 3), SIDE], [body.skin(14, 17), SIDE], [body.back, SIDE], [body.bottom, 0x121315],
    [front.lip, SHELL], [front.gap, LINE], [front.slit, 0x08090a], [front.chin, SIDE],
    ...[2, 7].flatMap(edge => [[crease(body, edge, [.3, .7], [0, .42]), LINE], [crease(body, edge, [.2, .75], [.42, 1]), LIGHT]]), seam(-1), seam(1),
    [build(tail.slice(0, -1).map((v, i) => [v, tail[i + 1], ...[tail[i + 1], v].map(([x, y, z]) => [x, y - 1.3, z])].map(([x, y, z]) => [x, y, z + .15])), [0, 14, 0]), LIGHT],
    [p({ z: [-57.4, -7.6], from: [[-57.4, -4.8], [-12, -4.8], [-8.8, -3.4], [-7.6, -1.4]], to: [[-57.4, 4.8], [-12, 4.8], [-8.8, 3.4], [-7.6, 1.4]], lift: .3 }).geometry, GLOSS],
    [p({ z: [-46.6, -26.6], from: [[0, -4.1]], to: [[0, 4.1]], lift: .42 }).geometry, LINE],
  ],
  wheel: wheel(body.at, { y: 21.6, z: -36.6, width: 6.4, slot: { half: 4.4 } }),
  zones: {
    left: p({ z: [-57, -3.4], from: [[-57, -7], [-48, -24.4], [-38, -25.8], [-20, -27.4], [-3.4, -28.4]], to: [[-57, -5.4], [-15.6, -5.4], [-3.4, -28]] }),
    right: p({ z: [-57, -3.4], from: [[-57, 5.4], [-15.6, 5.4], [-3.4, 28]], to: [[-57, 7], [-48, 24.4], [-38, 25.8], [-20, 27.4], [-3.4, 28.4]] }),
    dpi: key(body.at, [[-1.6, -21.2], [1.6, -21.2], [2.8, -19.8], [2.8, -11.4], [1.6, -10], [-1.6, -10], [-2.8, -11.4], [-2.8, -19.8]], { on: 'top', raise: 1.2, slope: .5 }),
    forward: key(body.at, [[-20, 14.6], [-19.6, 19.8], [-4.4, 21.8], [-5, 16.2]], { raise: 1.9, short: true, text: 3.3 }), back: key(body.at, [[-2.6, 16.4], [-2, 21.9], [14.2, 21], [11.4, 15.4]], { raise: 1.9, short: true, text: 3.3 }),
  },
};
