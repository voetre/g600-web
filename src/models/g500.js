// The G500 and G500s: a right-handed mouse with a deep thumb scoop, three thumb buttons, and rubber sides around a matt top plate. Proportions from product photos, scaled to 129.7 x 76 x 44 mm.
import { build, loft, patch, wheel } from './kit.js';

const SEAM = 2.3; // the line between left and right click; the wheel is on it
// Slices from front to back. Points: flat bottom, widest edge low down, middle of the thumb scoop, the edge the thumb buttons sit on, edge of the top plate, three points across the plate, then the same down the right side.
const S = (z, ...points) => points.map(([x, y, at = z]) => [x, y, at]);
const body = loft([
  S(0, [-19.3, 0, -52], [-22.4, 7, -56.4], [-22, 9.6, -57], [-20, 11.6, -58.4], [-16.4, 12.8, -60.6], [-8, 13.6, -63.6], [1.6, 13.8, -64.9], [11, 13.6, -64.2], [19, 12.6, -61.2], [23, 11.4, -58.4], [25.4, 9.4, -56.6], [26, 7, -56], [22.4, 0, -51.6]),
  S(0, [-22, 0, -51], [-25.2, 6, -53.2], [-25.4, 11, -54], [-23.6, 15.4, -55.2], [-18.6, 18.4, -56.6], [-9, 20.4, -60], [1.8, 21, -61.6], [12, 20.2, -60.4], [21.4, 17.8, -56.6], [26.6, 14.6, -54.4], [28.6, 10.6, -53.4], [28.6, 6, -52.8], [25, 0, -50.6]),
  S(-43, [-26.5, 0], [-29.6, 5], [-30, 12.4], [-29.8, 19.6], [-26.4, 25], [-13, 31], [2, 32.8], [16, 31.4], [28.6, 26.4], [32.6, 20], [33.4, 12], [33, 5], [30, 0]),
  S(-27, [-29, 0], [-32, 4.5], [-31.6, 13.6], [-32.2, 23.4], [-28, 29.6], [-14, 36.6], [2, 38.8], [17, 37], [31.4, 30.4], [35.8, 22], [35.6, 12], [35, 5], [32, 0]),
  S(-8, [-31.4, 0], [-34.8, 3.6], [-29.6, 13.4], [-31.6, 27], [-26.9, 34.6], [-13.6, 41], [2, 42.8], [16, 41], [30.8, 33], [35.2, 23.4], [34.6, 12], [35.2, 4.5], [32, 0]),
  S(9, [-35, 0], [-38.4, 3.6], [-28.2, 12.6], [-28.6, 28.8], [-23.6, 36.6], [-11.8, 42.4], [2, 44], [14.6, 42.2], [27.6, 34], [33.2, 23.4], [34.2, 12], [36, 4.6], [33, 0]),
  S(26, [-32, 0], [-36, 4], [-26.6, 12.4], [-24.4, 26.6], [-17.8, 35.4], [-8, 40.4], [1.6, 41.6], [12.6, 39.8], [24.8, 31.4], [32.2, 21.4], [35.2, 12], [37.6, 5], [34, 0]),
  S(41, [-26, 0], [-29.4, 5], [-25, 11.6], [-22, 21], [-15.6, 29.4], [-7.4, 33], [2, 34], [11.8, 32.4], [25.2, 21.4], [30.4, 14], [32.8, 9.4], [33.4, 6], [30, 0]),
  S(51, [-18.4, 0], [-21.8, 6], [-21.6, 7.4], [-21, 9.4], [-19.2, 12.4], [-10, 22.8], [2, 26], [13, 22.6], [23.2, 11.6], [25.4, 9], [26.4, 7.4], [26.6, 6], [22.6, 0]),
  S(0, [-11.5, 0, 53], [-13.4, 7, 58.8], [-13, 7.6, 59.1], [-12.2, 8.2, 59.7], [-10.6, 9, 60.7], [-5.6, 9.6, 63.2], [2, 9.8, 64.8], [9.4, 9.6, 63.2], [14.6, 9, 60.6], [16.4, 8.2, 59.4], [17.4, 7.6, 58.7], [17.8, 7, 58.4], [15.3, 0, 53]),
]);
const p = o => patch(body.at, o), sheet = o => p(o).geometry, CORE = [0, 14, 0], last = body.columns - 1, { grid } = body;
/** Part of the skin: some rows (front to back) and columns (left to right). */
const skin = (r0, r1, c0, c1) => build(grid.slice(r0, r1).flatMap((row, i) => row.slice(c0, c1).map((v, j) => [v, row[c0 + j + 1], grid[r0 + i + 1][c0 + j + 1], grid[r0 + i + 1][c0 + j]])), CORE);
// The front and back, below the edge: a wall sloping in to the flat bottom.
const strip = (a, b) => build(a.slice(0, -1).map((v, i) => [v, a[i + 1], b[i + 1], b[i]]), CORE);
const under = (row, sign, reach) => { const edge = row.slice(1, last), foot = edge.map(([x, , z]) => [x * .86, .05, z - sign * reach]); foot[0] = row[0]; foot[foot.length - 1] = row[last]; return [strip(edge, foot), strip(foot, foot.map(([x]) => [x, .9, row[0][2]]))]; };
const [front, back] = [under(grid[0], -1, 4.5), under(grid.at(-1), 1, 6)];
// The plate starts behind the first strip and keeps the whole width at the back; the rubber sides run out to nothing there.
const PLATE_L = 8, PLATE_R = last - 8, FRONT = 2, RUBBER = 0x1d2023, PLATE = 0x33363a, BLACK = 0x040405;

const EDGE = [[-59, -10.4], [-57.8, -15.4], [-55, -19.2], [-50, -22.4], [-45.4, -24.4], [-45.2, -20.4], [-34, -20.2], [-22.6, -20.4], [-22, -22.6], [-6, -21.6], [5.6, -18.8]];
const RIGHT = [[-59, 14.4], [-57.8, 18], [-55, 22], [-50, 25], [-43, 27.4], [-27, 30], [-8, 29.4], [5.6, 26.8]];
const around = side => [[-59, side * .9], [-46.4, side * .9], [-46.2, side * 5.2], [-22.6, side * 5.2], [-22.4, side * .9], [-17.6, side * .9], [-17.4, side * 3.6], [-6.8, side * 3.6], [-6.6, side * .9]].map(([z, x]) => [z, x + SEAM]); // around the wheel and the button behind it
const small = (zone, u, v, size) => ({ ...zone, c: [u, v, size] }); // where the name goes on a key, and how big
const key = o => p({ on: 'left', raise: 2.6, slope: .8, short: true, ...o });
const seam = (z, x, half = .45) => sheet({ z, from: x.map(([a, b]) => [a, b - half]), to: x.map(([a, b]) => [a, b + half]), lift: .3, columns: 2 });

export default {
  plate: 'G500', sensor: -32, plateAt: 4, foot: { z: [-52, 54], at: body.foot.at }, target: [0, 19, 0], keyColor: 0x24272a,
  parts: [
    [skin(0, FRONT, 0, last), RUBBER], [skin(FRONT, grid.length - 1, 0, PLATE_L), RUBBER], [skin(FRONT, grid.length - 1, PLATE_L, PLATE_R), PLATE], [skin(FRONT, grid.length - 1, PLATE_R, last), RUBBER],
    [body.bottom, 0x121315], [front[0], RUBBER], [front[1], 0x121315], [back[0], 0x1d2023], [back[1], 0x121315],
    [seam([-60.4, 5.6], [[0, SEAM]]), BLACK],
    [sheet({ z: [-45.6, -23], from: [[0, SEAM - 4.7]], to: [[0, SEAM + 4.7]], lift: .35 }), BLACK],
    [sheet({ z: [-17, -7.2], from: [[0, SEAM - 3.2]], to: [[0, SEAM + 3.2]], lift: .35 }), BLACK], [p({ z: [-16.4, -7.8], from: [[0, SEAM - 2.6]], to: [[0, SEAM + 2.6]], raise: 1.8 }).geometry, 0x1f2225],
    // the shiny black panel behind the DPI buttons, wider at the back
    [sheet({ z: [-45, 33], from: [[-45, -28], [-27, -29.4], [-8, -28], [9, -24.6], [26, -18.8], [33, -16.6]], to: [[-45, -21.8], [-34, -20.8], [-23, -21.4], [-22, -23.4], [-6, -22.4], [6, -19.6], [11, -13.4], [26, -11], [30, -11.6], [33, -15]], lift: .35 }), 0x0b0c0e],
    [sheet({ on: 'left', z: [-25, 14], from: [[-25, 26], [-15.6, 25.4], [-13.6, 23.4], [-3, 24.4], [-1, 27], [14, 29]], to: [[-25, 27.4], [-19, 33.6], [-4, 34.6], [9, 34.2], [14, 30]], lift: .35 }), BLACK],
  ],
  wheel: wheel(body.at, { x: SEAM, y: 28.6, z: -34.2, radius: 11.5, width: 7, slot: { z: [-45.6, -23], half: 4.7 } }),
  zones: {
    left: p({ z: [-59, 5.6], from: EDGE, to: around(-1), columns: 10 }), right: p({ z: [-59, 5.6], from: around(1), to: RIGHT, columns: 10 }),
    tiltL: p({ z: [-37.4, -31], from: [[0, SEAM - 9.8]], to: [[0, SEAM - 5.6]], arrow: '‹', columns: 2, lift: .55 }), tiltR: p({ z: [-37.4, -31], from: [[0, SEAM + 5.6]], to: [[0, SEAM + 9.8]], arrow: '›', columns: 2, lift: .55 }),
    forward: small(key({ z: [-23.4, -5.9], from: [[-23.4, 27.4], [-14.6, 28.4], [-14, 30.8], [-5.9, 31.4]], to: [[-23.4, 28], [-18.6, 32.6], [-5.9, 33.6]] }), .4, .56, 4.2),
    thumb: key({ z: [-13.4, -2], from: [[-13.4, 27.4], [-12, 24.8], [-3.6, 25.4], [-2, 28.4]], to: [[-13.4, 29.8], [-2, 30.6]] }),
    back: small(key({ z: [-5.3, 12.6], from: [[-5.3, 31.6], [-1.6, 31.4], [-1, 28.8], [12.6, 30]], to: [[-5.3, 33.6], [8.6, 33.4], [12.6, 30.6]] }), .6, .46, 4.6),
    dpiUp: small(p({ z: [-44.4, -34.8], from: [[-44.4, -27], [-34.8, -28.6]], to: [[-44.4, -23.2], [-41, -21.4], [-34.8, -21.2]], raise: 1.8, short: true }), .56, .45, 4.6),
    dpiDown: small(p({ z: [-34, -22.8], from: [[-34, -28.6], [-22.8, -28.8]], to: [[-34, -21.2], [-26, -21.4], [-22.8, -23.6]], raise: 1.8, short: true }), .56, .56, 4.6),
  },
};
