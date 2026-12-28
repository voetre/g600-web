// The G300 and G300s: a small, symmetrical mouse with low wings at the back and every button on top. Proportions from product photos, scaled to 113 x 72 x 39 mm.
import { build, loft, patch, wheel } from './kit.js';

// Slices from front to back, only the right half; the left is its mirror image. Points: flat bottom, edge of the coloured base (the wing tip), middle of the grip, top of the grip, edge of the top plate, then three points across the plate; the last two make the notch for the cord.
const S = (z, ...half) => { const right = half.map(([x, y, at = z]) => [x, y, at]); return [...right.map(([x, y, at]) => [-x, y, at]), ...right.reverse()]; };
const body = loft([
  S(0, [21.5, 0, -44], [25.2, 7.4, -49.4], [25.8, 9, -49.8], [25.4, 11.6, -51], [22.4, 13, -54], [15, 13.8, -56.3], [7, 14, -56.5], [3.6, 18.6, -47.8]),
  S(-40, [24.5, 0], [27.8, 4], [29, 10], [29.6, 16.4], [27.4, 20], [17, 22.6], [8, 23.4], [3.6, 23.6]),
  S(-19, [26, 0], [28.6, 3], [29.4, 13], [30.4, 23], [27.2, 27.4], [17, 31.2], [8, 32.6], [3.6, 33]),
  S(0, [28, 0], [30.6, 3.4], [28, 14], [28.2, 27.6], [23.8, 32.4], [15, 36], [8, 37.2], [3.6, 37.4]),
  S(18, [33, 0], [36, 4], [27.4, 14], [23.4, 28.8], [18.6, 34.4], [12.5, 37.2], [7, 38.4], [3.6, 38.6]),
  S(30, [29, 0], [32.4, 5.8], [26.2, 14.4], [21, 26.6], [15, 32], [10.6, 34.4], [6.4, 35.5], [3.4, 35.7]),
  S(41, [21.5, 0], [25, 8], [22.6, 13], [18, 21.4], [12.4, 27.2], [9.4, 29], [6, 29.8], [3.2, 30]),
  S(50, [18, 0, 43.4], [20.6, 9, 46.6], [19.2, 12, 47.4], [15.8, 17, 48.8], [11.8, 20.2], [8.8, 21.3], [5.8, 21.8], [3, 21.9]),
  S(0, [15, 0, 44.5], [17.6, 9.2, 49], [17, 10.2, 49.4], [14.6, 11.2, 51.2], [11.4, 11.9, 53.2], [8.4, 12.3, 54.8], [5.6, 12.5, 55.9], [2.8, 12.5, 56.6]),
]);
const p = o => patch(body.at, o), sheet = o => p(o).geometry, CORE = [0, 14, 0], last = body.columns - 1;
const mirror = o => ({ ...o, from: o.to.map(([z, x]) => [z, -x]), to: o.from.map(([z, x]) => [z, -x]) });

// The front and back below the top edge: a dark lip, then the coloured base sloping in to the flat bottom.
const strip = (a, b) => build(a.slice(0, -1).map((v, i) => [v, a[i + 1], b[i + 1], b[i]]), CORE);
const under = (row, sign, reach) => { const edge = row.slice(1, last), mid = edge.map(([x, y, z]) => [x * .985, Math.min(y, 8.6), z - sign * .8]), foot = mid.map(([x, , z]) => [x * .86, .05, z - sign * reach]); foot[0] = row[0]; foot[foot.length - 1] = row[last]; return [strip(edge, mid), strip(mid, foot), strip(foot, foot.map(([x]) => [x, .9, row[0][2]]))]; };
const [front, back] = [under(body.grid[0], -1, 6), under(body.grid.at(-1), 1, 3.7)];

const SHELL = 0x141618, PLATE = 0x2f3337, GRIP = 0x2a2e32, BASE = 0x17566f, BLACK = 0x040405;
// The big matt plate, as two halves: [z, outer edge]. It follows the curve of the front and the notch, and gets narrower towards the back.
const EDGE = [[-55.4, -17], [-54.4, -20.4], [-52, -23.4], [-47, -26], [-40, -26.7], [-19, -26.5], [0, -23.2], [18, -18], [30, -14.4], [41, -11.4], [44, -9]], NOTCH = [[-55.4, -7.8], [-47.4, -4.6], [-46.4, -.35]];
const plate = { z: [-55.4, 44], from: EDGE, to: NOTCH, raise: .55, slope: .35, columns: 8 };
// Left and right click end where the split ends; their outer edge goes around the two keys on the rim.
const click = { z: [-55, 7], lift: .75, columns: 10, from: [[-55, -17.2], [-54.2, -20], [-52, -22.8], [-46.8, -25.2], [-46.6, -22.8], [-38.4, -17.8], [-34, -19.8], [-32, -19.8], [-20.5, -19.8], [-15.4, -25.4], [-15.2, -25.6], [0, -22.4], [7, -20.6]], to: [[-55, -8.4], [-47, -5.2], [-46, -1], [-42.2, -1], [-42, -5.4], [-23.8, -5.4], [-23.6, -1], [-21.6, -1], [-21.4, -4.9], [-4, -4.9], [-3.8, -1]] };
const g5 = { z: [-46, -34.2], from: [[-46, -26.6], [-34.2, -27.4]], to: [[-46, -24], [-38.4, -19.4], [-34.2, -21.4]], raise: 2.3, slope: .8, short: true, label: [.47, .36] };
const g4 = { z: [-33.4, -16], from: [[-33.4, -27.4], [-16, -27]], to: [[-33.4, -21.2], [-20.6, -21.2], [-16, -25.8]], raise: 2.3, slope: .8, short: true, label: [.5, .62] };
const small = zone => ({ ...zone, c: [zone.c[0], zone.c[1], 5.3] }); // a smaller name, so that it stays on the face of the key
const rim = { z: [-46.9, -15.2], from: [[0, -27]], to: [[-46.9, -23.8], [-38.4, -18.5], [-34, -20.4], [-20.4, -20.3], [-15.2, -25.6]], lift: .75 }; // the dark gap around the keys on the rim
const grip = on => sheet({ on, z: [-46, 35], from: [[-46, 9.5], [-34, 5], [-16, 4], [6, 4.8], [24, 6.4], [31, 9.6], [35, 15]], to: [[-46, 12], [-34, 18], [-19, 22], [0, 26.4], [18, 27.6], [28, 25.6], [33, 21.6], [35, 18]], lift: .6 });
const light = on => sheet({ on, z: [-9, 35], from: [[-9, 23.6], [0, 24.6], [18, 25.6], [27, 23.2], [31.4, 19], [35, 14.8]], to: [[-9, 24.4], [0, 26.6], [18, 27.8], [28, 25.8], [33, 21.8], [35, 18]], lift: .9 });

export default {
  plate: 'G300', sensor: 12, foot: { z: [-45, 45], at: body.foot.at }, target: [0, 17, 0], keyColor: 0x24272a,
  parts: [
    [body.skin(0, 2), BASE], [body.skin(2, last - 2), SHELL], [body.skin(last - 2, last), BASE], [body.bottom, 0x121315],
    [front[0], SHELL], [front[1], BASE], [front[2], 0x121315], [back[0], SHELL], [back[1], BASE], [back[2], 0x121315],
    [sheet(plate), PLATE], [sheet(mirror(plate)), PLATE], [grip('left'), GRIP], [grip('right'), GRIP], [light('left'), 0x2f86ad], [light('right'), 0x2f86ad],
    [sheet({ z: [7, 43.6], from: [[0, -1.2]], to: [[0, 1.2]], lift: .8, columns: 1 }), PLATE], // behind the split the plate is one piece
    ...[rim, mirror(rim)].map(o => [sheet(o), BLACK]),
    [sheet({ z: [-47, 7], from: [[0, -.45]], to: [[0, .45]], lift: .7 }), BLACK],
    [sheet({ z: [-41.6, -24.2], from: [[-41.6, -2.6], [-38.6, -4.9], [-27.2, -4.9], [-24.2, -2.6]], to: [[-41.6, 2.6], [-38.6, 4.9], [-27.2, 4.9], [-24.2, 2.6]], lift: .8 }), BLACK],
    [sheet({ z: [-21.2, -4.2], from: [[0, -4.7]], to: [[0, 4.7]], lift: .8 }), BLACK],
  ],
  wheel: wheel(body.at, { y: 20.6, z: -33, radius: 9.6, width: 6.2, slot: { z: [-41.6, -24.2], half: 4.9 } }),
  zones: {
    left: p(click), right: p(mirror(click)),
    g4: small(p(g4)), g5: small(p(g5)), g6: small(p(mirror(g4))), g7: small(p(mirror({ ...g5, label: [.53, .36] }))),
    g8: p({ z: [-13.2, -4.8], from: [[-13.2, -4.1], [-4.8, -3.6]], to: [[-13.2, 4.1], [-4.8, 3.6]], raise: 3, slope: .8, short: true }), g9: p({ z: [-20.6, -14], from: [[0, -4]], to: [[0, 4]], raise: 2.3, slope: .7, short: true }),
  },
};
