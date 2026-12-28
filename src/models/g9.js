// The G9 and G9x with the wide grip: a short, wide mouse. The grip is a shell that wraps around the button block from the back. Proportions from product photos, scaled to 110 x 80.5 x 39.5 mm.
import { build, loft, patch, wheel } from './kit.js';

// Slices from front to back. Points: flat bottom, the ledge under the thumb, the hollow above it, the side below the crest, the crest, edge of the button block, two points across it, then down the right side.
const S = (z, ...points) => points.map(([x, y, at = z]) => [x, y, at]);
const body = loft([
  S(0, [-23.5, 0, -44], [-26, 4, -47], [-26.4, 10, -47.4], [-26.4, 15.4, -47.4], [-25, 19.4, -48], [-22, 20, -48.8], [.6, 21, -54.6], [14, 20.4, -55], [28.4, 17, -54], [31, 15.8, -53.4], [32.2, 12, -52.8], [32.4, 8, -52.6], [32, 3.6, -52], [28.5, 0, -49]),
  S(-35, [-27.4, 0], [-30.6, 4], [-29, 12], [-28.8, 20], [-26.6, 25.2], [-22.8, 26], [.8, 27.6], [15, 26.8], [30.4, 22.6], [33, 21], [35.4, 16], [36, 9.5], [36.6, 4], [33, 0]),
  S(-13, [-34.6, 0], [-38, 3.8], [-30, 12], [-29.2, 23.4], [-26.8, 30.4], [-23.4, 31.6], [.8, 33.6], [15.4, 32.8], [31, 27.6], [33.8, 25.6], [37, 18.6], [38.4, 11], [39.6, 4.5], [36, 0]),
  S(4, [-36.6, 0], [-40, 3.8], [-30.2, 12], [-29.6, 25], [-26.4, 33], [-23.2, 35], [.4, 37], [15, 35.8], [29.6, 30.6], [33, 27.6], [37.2, 19.6], [38.8, 11.2], [40, 4.5], [36.6, 0]),
  S(20, [-31, 0], [-34.4, 4], [-28.8, 12.4], [-28.8, 24.4], [-25, 33], [-19.6, 37], [-2, 39.5], [13, 37.4], [26, 31.6], [31, 27], [36, 19.2], [37.2, 11], [38, 4.5], [34, 0]),
  S(37, [-24.4, 0], [-27.6, 6], [-27.4, 12], [-26.4, 19.6], [-22.4, 27], [-16.6, 30.8], [-1, 33.4], [12, 31.4], [22, 26.4], [26.6, 21.8], [30.4, 16], [31.2, 10], [31, 5.6], [27, 0]),
  S(0, [-20, 0, 39], [-21.8, 6.4, 45.4], [-21.8, 9.6, 46], [-21, 13, 47], [-17.6, 15.8, 49.4], [-12, 17, 52.4], [-.8, 17.8, 55], [9.4, 17.2, 53.8], [17, 16, 50.8], [21, 14.6, 48.6], [23.6, 12, 46.6], [24.4, 9, 45.8], [24.2, 6.2, 45.2], [22.3, 0, 38.6]),
]);
const p = o => patch(body.at, o), sheet = o => p(o).geometry, CORE = [0, 14, 0], last = body.columns - 1, { grid } = body;
const strip = (a, b) => build(a.slice(0, -1).map((v, i) => [v, a[i + 1], b[i + 1], b[i]]), CORE);
const SHELL = 0x24272a, BLOCK = 0x34373b, UNDER = 0x101214, BLACK = 0x040405;

// The front is an upright wall under the lip of the buttons. At the back the shell overhangs the dark cover of the weight tray, which is set in between two short legs of the shell.
const wall = (row, sign, lip, reach) => { const edge = row.slice(1, last), mid = edge.map(([x, y, z]) => [x * .97, Math.min(y, Math.max(3, y - lip)), z - sign * 1.8]), foot = mid.map(([x, , z]) => [x * .95, .05, z - sign * reach]); foot[0] = row[0]; foot[foot.length - 1] = row[last]; return [strip(edge, mid), strip(mid, foot), strip(foot, foot.map(([x]) => [x, .9, row[0][2]]))]; };
const [front, back] = [wall(grid[0], -1, 3, 1.4), wall(grid.at(-1), 1, 2.6, 5)];

const TOP = .9; // how far the button block stands out of the shell's cut-out
// The slanted back edge of the block: [z, x].
const SLANT = [[-1, 30.6], [6.5, 18.6], [11.4, 5.4], [14.2, -9.4]];
const block = [
  { z: [-51.2, -10.4], from: [[-51.2, -10.6], [-47.6, -21.8], [-35, -22.2], [-13, -22.8], [-10.4, -22.8]], to: [[0, .5]] }, // left button
  { z: [-53.2, 14.2], from: [[-53.2, 1.5], [-3, 1.5], [5.4, 1.5], [5.6, -22.8], [12, -23], [14.2, -20]], to: [[-53.2, 26], [-52, 28.6], [-35, 30.2], [-13, 30.9], ...SLANT] }, // the rest, with the right button
];
const small = (zone, u, v, size) => ({ ...zone, c: [u, v, size] }); // where the name goes on a key, and how big
const tiltSheet = (x0, x1, arrow) => p({ z: [-33.4, -27], from: [[0, x0]], to: [[0, x1]], arrow, columns: 2, lift: TOP + .3 });

export default {
  plate: 'G9', sensor: 2, foot: { z: [-47, 44], at: body.foot.at }, target: [0, 17, 0], keyColor: 0x24272a,
  parts: [
    [body.skin(), SHELL], [body.bottom, 0x121315], [front[0], SHELL], [front[1], UNDER], [front[2], 0x121315], [back[0], SHELL], [back[1], UNDER], [back[2], 0x121315],
    [sheet({ z: [-53.4, 15.4], from: [[-53.4, -1], [-51.6, -11], [-47.8, -22.8], [-35, -23.6], [-13, -24.2], [4, -24.2], [13, -24.2], [15.4, -20.6]], to: [[-53.4, 26.4], [-52.4, 29.4], [-35, 31.3], [-13, 32], [-.4, 31.8], [7.6, 19], [12.6, 5.6], [15.4, -9.4]], lift: .3, columns: 10 }), BLACK],
    ...block.map(o => [sheet({ ...o, raise: TOP, slope: .5, columns: 8 }), BLOCK]),
    [sheet({ z: [-2.4, 5], from: [[0, -22.6]], to: [[-2.4, 1], [2.4, 1], [5, -1.4]], raise: .7, slope: .3 }), 0x08090a], // the shiny panel with the DPI lights
    [sheet({ z: [-39.6, -20.6], from: [[0, 1.9]], to: [[0, 10.7]], lift: TOP + .15 }), BLACK],
    [sheet({ on: 'left', z: [-15.4, 20], from: [[-15.4, 24], [-12.4, 21.2], [0, 22.6], [17.4, 23], [20, 27]], to: [[-15.4, 26.6], [0, 29.4], [20, 30.6]], lift: .35 }), BLACK],
  ],
  wheel: wheel(body.at, { x: 6.3, y: 22.4, z: -30, radius: 11, width: 6.6, slot: { z: [-39.6, -20.6], half: 4.4 } }),
  zones: {
    left: p({ z: [-50.8, -10.8], from: [[-50.8, -10.6], [-47.2, -21.2], [-35, -21.6], [-10.8, -22.2]], to: [[0, 0]], lift: TOP + .25 }),
    right: p({ z: [-52.8, 11], from: [[-52.8, 2.1], [-40.4, 2.1], [-40.2, 11.2], [-20, 11.2], [-19.8, 2.1], [11, 2.1]], to: [[-52.8, 25.8], [-51.6, 28], [-35, 29.6], [-13, 30.3], [-1.4, 30], [6, 18], [11, 5]], lift: TOP + .25 }),
    tiltL: tiltSheet(-4.8, -.6, '‹'), tiltR: tiltSheet(11.6, 15.8, '›'),
    back: p({ on: 'left', z: [.2, 18.6], from: [[.2, 23.4], [16.6, 24], [18.6, 27.4]], to: [[.2, 28.6], [18.6, 29.8]], raise: 1.7, short: true }),
    forward: small(p({ on: 'left', z: [-14.2, -.4], from: [[-14.2, 24.6], [-12, 22.2], [-.4, 23.4]], to: [[-14.2, 26], [-.4, 28.6]], raise: 1.7, short: true }), .56, .44, 4.6),
    dpiUp: p({ z: [-9.8, -3], from: [[0, -10.4]], to: [[0, 1]], raise: 1.7, short: true }), dpiDown: p({ z: [-9.8, -3], from: [[0, -22.6]], to: [[0, -11]], raise: 1.7, short: true }),
  },
};
