// The G700 and the G700s: a right-handed mouse with a wide thumb rest. 129 x 84 x 47 mm (Logitech's specification); the rest was measured from photos.
import { loft, patch, wheel, build, lerp } from './kit.js';

const RIDGE = 2; // the wheel sits a little right of the middle
// Slices from front to back: the rim at the front, then the line where the smooth top begins, and so on.
// Points: foot, widest point on the thumb side, the hollow above the thumb rest, shoulder, left seam, finger groove, ridge, right finger, right seam, right side, its widest point, foot.
const SLICES = [
  [[-22, 1, -56], [-25.4, 9.6, -59], [-25.4, 12, -59.6], [-25, 13.4, -60], [-23.4, 14.6, -61.4], [-9.5, 16, -64.4], [RIDGE, 16.2, -60], [9.5, 15.2, -62.4], [21.4, 13, -57], [24.8, 11.6, -55], [25.2, 9.4, -54.4], [22, 1, -52]],
  [[-23.6, 1, -53], [-28, 10.4, -55.4], [-28.2, 14.4, -56], [-27.4, 17, -56.4], [-24.6, 18.4, -57.4], [-10.4, 19.4, -60.6], [RIDGE, 20.6, -55], [8.8, 18.8, -58.8], [22, 15.6, -53.4], [25.8, 12.6, -51.6], [26.4, 9.4, -51], [22.8, 1, -49]],
  [[-27.6, 1, -46], [-32.6, 11, -46.4], [-32.6, 18, -46.6], [-31.6, 23.4, -47], [-28.6, 26.4, -47.4], [-12, 26.2, -47.6], [RIDGE, 26.8, -47], [13.4, 24.4, -47], [24.8, 19.4, -46], [28.4, 14.8, -45], [29.2, 9, -45], [25.2, 1, -44]],
  [[-31, 1, -34], [-35.4, 10.6, -34], [-35, 21.4, -34], [-34, 28.8, -34], [-31.4, 33, -34], [-13, 33.2, -34], [RIDGE, 33.6, -34], [15, 30.8, -34], [27.4, 24.6, -34], [30.4, 17, -34], [31.2, 9, -34], [27.2, 1, -34]],
  [[-31.4, 1, -18], [-35.6, 9, -18], [-34.2, 23, -18], [-32.8, 34, -18], [-30, 39, -18], [-13, 40.2, -18], [RIDGE, 40.2, -18], [16, 37.2, -18], [28, 30, -18], [31, 19.4, -18], [32, 9, -18], [28, 1, -18]],
  [[-35, 1, 0], [-39.6, 6.4, 0], [-33, 20.6, 0], [-30.6, 36, 0], [-24.6, 42, 0], [-11, 44.4, 0], [RIDGE, 44.6, 0], [15, 41.6, 0], [26.8, 34, 0], [31.6, 21, 0], [34, 9, 0], [30, 1, 0]],
  [[-37.6, 1, 18], [-45, 6, 18], [-30.4, 18.6, 19], [-26, 34.6, 19], [-15.6, 42.4, 19], [-7, 44.7, 19], [RIDGE, 45, 19], [15, 41.8, 19], [25.2, 34.8, 19], [32.4, 21, 19], [39.2, 8.6, 19], [33.4, 1, 18]],
  [[-33.6, 1, 34], [-40, 6, 34], [-27.6, 16, 36], [-20.4, 28.6, 36.6], [-9.6, 36.8, 37], [-3, 38.6, 37], [RIDGE, 38.8, 36], [15, 35.6, 36], [25.8, 28.8, 34], [34, 17.6, 33], [42.4, 8, 32], [35, 1, 31]],
  [[-24.6, 1, 46], [-28.8, 5.6, 46.6], [-22, 13.8, 48.6], [-16.6, 22.4, 49.6], [-9.6, 28.6, 50], [-3, 30.8, 50.6], [4, 31.2, 51], [16, 28.2, 49.4], [28, 21.8, 45.6], [34.4, 12.8, 43.6], [37, 7, 43], [32, 1, 41]],
  [[-13.6, 1.4, 54], [-17.4, 5.4, 55.4], [-15.4, 9.6, 56.6], [-13.4, 14, 57.2], [-10.4, 17.2, 57.8], [-3, 20.2, 59], [7, 20.6, 59.8], [18, 18.6, 57.8], [26.4, 13.6, 54.2], [29.6, 8.6, 52.8], [31, 5.6, 52], [26.6, 1.4, 49.6]],
  [[-3, 2, 60.4], [-4.6, 4.6, 62.2], [-4, 6.4, 62.5], [-3, 7.8, 62.8], [-1, 9, 63.2], [3, 9.8, 63.9], [8.4, 10, 64.4], [14, 9.6, 63.5], [18, 8.2, 62.3], [19.4, 6.6, 61.7], [20, 4.6, 61.2], [17.6, 2, 59.4]],
];
const body = loft(SLICES, { across: 1.6 }), { grid, at } = body, W = grid[0].length - 1, R = grid.length - 1, c0 = 8, c1 = 15; // c0 and c1: the columns where the smooth top starts and ends
/** The skin between two rows and two columns of the bevelled grid. */
const piece = (r0, r1, a, b) => build(grid.slice(r0, r1).flatMap((row, i) => row.slice(a, b).map((p, j) => [p, row[a + j + 1], grid[r0 + i + 1][a + j + 1], grid[r0 + i + 1][a + j]])), [0, 14, 0]);
/** Quads between two lines with the same number of points. */
const strip = (a, b) => build(a.slice(1).map((p, i) => [a[i], p, b[i + 1], b[i]]), [0, 14, 0]);
/** A thin dark panel line, `width` wide, lying along one line of points towards the next one. */
const seam = (line, next, width) => { const up = ([x, y, z]) => [x + Math.sign(x) * .12, y + .22, z]; return strip(line.map(up), line.map((p, i) => { const q = next[i], l = Math.hypot(...p.map((v, k) => v - q[k])); return up(p.map((v, k) => lerp(v, q[k], Math.min(1, width / l)))); })); };
const column = (c, from = 2) => grid.slice(from).map(row => row[c]), cut = row => row.slice(c0, c1 + 1);

const p = o => patch(at, o), dark = 0x040405, gap = o => p({ lift: .3, columns: 2, ...o }).geometry;
// The wall below the rim at the front, set back a little, with the opening for the cable.
const rim = grid[0], chin = rim.map(([x, y, z], i) => i === 0 || i === W ? [x, y, z] : [x * .88, .9, z + 3.4]), wall = t => rim.map((q, i) => q.map((v, k) => lerp(v, chin[i][k], t)));
const onWall = (x, y) => { const i = Math.max(0, rim.findLastIndex((q, i) => i < W && q[0] <= x)), t = (x - rim[i][0]) / (rim[i + 1][0] - rim[i][0]), [a, b] = [rim, chin].map(l => l[i].map((v, k) => lerp(v, l[i + 1][k], t))); return [x, y, lerp(b[2], a[2], (y - b[1]) / (a[1] - b[1])) - .25]; };
const across = [-5.6, -3, 0, 3, 5.6], port = strip(across.map(x => onWall(RIDGE + x, 1)), across.map(x => onWall(RIDGE + x, 8.6)));
// The front edge of the smooth top, as [z, x] tables for the two main buttons: out from its foremost point, and in to the ridge.
const edge = cut(grid[2]).map(([x, , z]) => [z + 1.5, x]), front = side => { const e = edge.filter(([, x]) => side * (x - RIDGE) > 1.5).sort((a, b) => a[0] - b[0]), tip = e[0]; return { tip, out: e.filter(q => side * (q[1] - tip[1]) > .5).map(([z, x]) => [z, x - side * 1.4]) }; }, [fl, fr] = [front(-1), front(1)];

/** A key whose face is tilted: `tilt(z, v)` is added to its height. */
const key = ({ tilt = () => 0, text = 5, ...o }) => { const s = o.on === 'left' ? -1 : 1, z = patch((on, zz, v) => at(on, zz, v) + s * tilt(zz, v), { raise: 2, slope: .7, short: true, ...o }); return { ...z, c: [z.c[0], z.c[1], text] }; };
const step = (z, k) => zz => (zz - z) * k;
const g10 = key({ z: [-47.4, -39.4], from: [[-47.4, -29.2], [-39.4, -31]], to: [[-47.4, -22.4], [-39.4, -24.2]], tilt: step(-43.4, .14) });
const g9 = key({ z: [-37.8, -29.6], from: [[-37.8, -31.4], [-29.6, -31.4]], to: [[-37.8, -24.4], [-29.6, -24.4]], tilt: step(-33.7, .14) });
const g8 = key({ z: [-28, -19.4], from: [[-28, -31.2], [-19.4, -30.4]], to: [[-28, -24.2], [-19.4, -22]], tilt: step(-23.7, .14) });
const mode = key({ z: [-18.8, -12.1], from: [[-18.8, RIDGE - 4.1], [-12.1, RIDGE - 3]], to: [[-18.8, RIDGE + 4.1], [-12.1, RIDGE + 3]], tilt: step(-15.4, -.16) });
const g11 = key({ z: [-11.1, -4], from: [[-11.1, RIDGE - 3], [-4, RIDGE - 4]], to: [[-11.1, RIDGE + 3], [-4, RIDGE + 4]], tilt: step(-7.6, .12), text: 4.6 });
// The four thumb buttons: two pairs in a row, the upper ones leaning outwards at the top and the lower ones at the bottom.
const thumb = o => key({ on: 'left', raise: 2.3, slope: .6, text: 5.4, ...o }), upper = (z, y) => (y - 31) * .12, lower = (z, y) => (23.5 - y) * .1;

export default {
  plate: 'G700', sensor: -32, plateAt: 4, foot: body.foot, target: [0, 19, 0], keyColor: 0x17191c,
  parts: [
    [piece(0, R, 0, c0), 0x23262a], [piece(0, 2, c0, c1), 0x23262a], [piece(2, R, c0, c1), 0x33363b], [piece(0, R, c1, W), 0x23262a], [body.back, 0x23262a], [body.bottom, 0x121315],
    [strip(rim, wall(.12)), 0x1a1c1f], [strip(wall(.12), chin), 0x131517], [build([chin], [0, 14, 0]), 0x121315], [port, 0x050506],
    [seam(column(c0), column(c0 + 1), 1), dark], [seam(column(c1), column(c1 - 1), 1), dark], [seam(cut(grid[2]), cut(grid[3]), 1.1), dark],
    [mode.geometry, 0x17191c],
    [gap({ z: [-54.6, 2.4], from: [[0, RIDGE - .7]], to: [[0, RIDGE + .7]] }), dark], [gap({ z: [-47.6, -26], from: [[0, RIDGE - 5.2]], to: [[0, RIDGE + 5.2]] }), dark],
    [gap({ z: [-19.8, -3], from: [[-19.8, RIDGE - 4.9], [-11.6, RIDGE - 3.7], [-3, RIDGE - 4.8]], to: [[-19.8, RIDGE + 4.9], [-11.6, RIDGE + 3.7], [-3, RIDGE + 4.8]], lift: .34 }), dark],
    [gap({ z: [-48.6, -18.2], from: [[-48.6, -28.6], [-38, -31], [-18.2, -29.6]], to: [[-48.6, -21.2], [-38, -23.4], [-28.8, -23.4], [-18.2, -20.8]], columns: 5 }), dark],
    [gap({ on: 'left', z: [-19.6, 22.4], from: [[-19.6, 33.4], [-15, 28.6], [-11, 23.2], [1.6, 20], [22.4, 19.6]], to: [[-19.6, 35.6], [1.6, 34.8], [14.6, 33.4], [18.4, 26.8], [22.4, 21]], columns: 5 }), 0x0c0d0f],
    ...[[-29.4, 25], [-26, 24], [-22.6, 23]].map(([z, y]) => [gap({ on: 'left', z: [z, z + 2.2], from: [[0, y]], to: [[z, y + .3], [z + 2.2, y + 2]] }), 0x5d656c]), // the three battery lights
  ],
  wheel: wheel(at, { x: RIDGE, y: 26.6, z: -36.6, width: 7, slot: { z: [-47.6, -26], half: 5.2 } }),
  zones: {
    left: p({ z: [fl.tip[0], -3], from: [[fl.tip[0], fl.tip[1] - .6], ...fl.out, [-49.4, -26.4], [-49, -20.4], [-38, -22.6], [-28.8, -22.6], [-18, -20], [-17.4, -28.4], [-3, -24.2]], to: [[fl.tip[0], fl.tip[1] + .6], [-52, RIDGE - 1.4], [-48.4, RIDGE - 1.4], [-48, RIDGE - 6], [-3, RIDGE - 6]], lift: .5 }),
    right: p({ z: [fr.tip[0], -3], from: [[fr.tip[0], fr.tip[1] - .6], [-52, RIDGE + 1.4], [-48.4, RIDGE + 1.4], [-48, RIDGE + 6], [-3, RIDGE + 6]], to: [[fr.tip[0], fr.tip[1] + .6], ...fr.out, [-34, 25.8], [-3, 25.6]], lift: .5 }),
    tiltL: p({ z: [-39.6, -33.2], from: [[0, RIDGE - 10.8]], to: [[0, RIDGE - 6.6]], lift: .65, arrow: '‹' }), tiltR: p({ z: [-39.6, -33.2], from: [[0, RIDGE + 6.6]], to: [[0, RIDGE + 10.8]], lift: .65, arrow: '›' }),
    g8, g9, g10, g11,
    g7: thumb({ z: [-18.6, 1.2], from: [[-18.6, 33.4], [-14.6, 29.6], [1.2, 27.6]], to: [[-18.6, 34.6], [1.2, 34]], tilt: upper, label: [.57, .52] }), g5: thumb({ z: [-14.2, 1.2], from: [[-14.2, 28.2], [-10.6, 23.8], [1.2, 21]], to: [[-14.2, 28.9], [1.2, 27]], tilt: lower, label: [.6, .5] }),
    g6: thumb({ z: [2.2, 17.4], from: [[2.2, 27.6], [17.4, 26.4]], to: [[2.2, 34], [13.8, 32.6], [17.4, 27.2]], tilt: upper, label: [.44, .5] }), g4: thumb({ z: [2.2, 21.2], from: [[2.2, 21], [21.2, 20.6]], to: [[2.2, 27], [17.4, 25.8], [21.2, 21.4]], tilt: lower, label: [.42, .5] }),
  },
};
