// Logitech's HID++ 1.0 gaming mice over their USB cable: G9, G9x, G500, G500s, G700, G700s.
// None of this was tried on a real mouse here. Every wire fact names its source:
//   [LR]   libratbag (MIT), src/hidpp10.c, hidpp10.h and data/devices/logitech-g*.device
//   [CV]   github.com/cvuchener/g500, doc/ (notes by an owner of a G500 and G500s; facts only)
//   [CV2]  github.com/cvuchener/hidpp, src/libhidpp/hidpp10 (second implementation; facts only)
//   [#n]   libratbag issue or pull request n. #1316 (G500) and #979 (G700) hold full traffic logs of real mice.
import { Hidpp10 } from './hidpp10-driver.js';
import { SimulatedHidpp10 } from './hidpp10-sim.js';
import { Profile, functionsFor } from './hidpp10-profile.js';

export const VENDOR_ID = 0x046d;
export const USAGE_PAGE = 0xff00; // [CV] reports.md: short reports are usage ff00:0001, long ones ff00:0002

const list = rows => rows.map(([index, name, zone]) => ({ index, id: `G${index + 1}`, name, zone }));
const TOP = [[0, 'Left click', 'left'], [1, 'Right click', 'right'], [2, 'Wheel click', 'wheel']];
// Order: [CV] profile/g500.md. Slots 10-12 exist in the profile but have no button behind them.
const G500_BUTTONS = list([...TOP, [3, 'Thumb button, back', 'back'], [4, 'Thumb button, front', 'forward'], [5, 'Thumb button, middle', 'thumb'],
  [6, 'Wheel tilt left', 'tiltL'], [7, 'Wheel tilt right', 'tiltR'], [8, 'DPI up button', 'dpiUp'], [9, 'DPI down button', 'dpiDown']]);
// The G9 has the same order with slot 5 dead: [#62] and Piper's G9 drawing, which Piper also uses for the G9x.
const G9_BUTTONS = G500_BUTTONS.filter(b => b.index !== 5).map(b => ({ ...b, name: b.name.replace('Thumb button, front', 'Thumb button, forward') }));
// Order: [CV] profile/g700s.md.
const G700_BUTTONS = list([...TOP, ...[4, 5, 6, 7, 8, 9, 10, 11].map(n => [n - 1, `G${n}`, `g${n}`]), [11, 'Wheel tilt left', 'tiltL'], [12, 'Wheel tilt right', 'tiltR']]);

// Byte positions in the profile page.
// size: bytes the profile itself uses. mode: bytes per DPI level. axes: byte positions of X (and Y) inside a level, with their width.
const G500 = { size: 78, slots: 13, color: 0, modes: 4, mode: 6, axes: [0, 2], wide: true, leds: 4, def: 35, rate: 38, buttons: 39 }; // [LR] struct _hidpp10_profile_500, [CV] profile/g500.md
const G700 = { size: 74, slots: 13, color: null, modes: 0, mode: 4, axes: [0, 1], leds: 2, def: 20, rate: 24, buttons: 35 };         // [LR] struct _hidpp10_profile_700, [CV] profile/g700s.md
const G9 = { size: 56, slots: 10, color: 0, modes: 4, mode: 3, axes: [0], leds: 1, def: 19, rate: 22, buttons: 23 };                 // [LR] struct _hidpp10_profile_9, [CV] profile/g9.md

// Stored DPI numbers. S9500 sensor: 17 units are 400 DPI, top value 0xf3; S9808: 50 DPI a unit, top value 0xa4 ([CV] resolution.md, [CV2] Sensor.cpp).
// [#1316] and [#979] confirm the first: real mice hold 0x11, 0x22, 0x44 for 400, 800, 1600.
// (libratbag's file for the first G9x says 50 DPI a unit; its file for the second G9x, [CV2] and [#37] all say 17 per 400, as here.)
const S9500 = { min: 200, max: 5700, step: 25, top: 0xf3, toDpi: r => Math.min(5700, Math.round(r * 400 / 17 / 25) * 25), toRaw: v => Math.round(v * 17 / 400) };
const S9808 = { min: 200, max: 8200, step: 50, top: 0xa4, toDpi: r => r * 50, toRaw: v => v / 50 };
// 0x80 + DPI / 200, from [CV] profile/g9.md (written by a G9 owner), [CV2] and libratbag's list until 2017. Today's libratbag list lost its leading 0, so it is one step off.
const S6090 = { min: 200, max: 3200, step: 200, low: 0x81, top: 0x90, toDpi: r => (r & 0x7f) * 200, toRaw: v => 0x80 | v / 200 };

const UNPLUG = 'If the mouse is unplugged in the middle of a save, its profile can be blank until you reconnect to this page, which then puts the old one back. Until then the pointer may be slow and buttons may not work.';
const MACROS = 'Macros made with Logitech Gaming Software are kept, but can’t be made or edited here.';
const CABLE = 'Works over the USB cable only, not through the wireless receiver.';
const NO_COLOR = 'The lights on this mouse have a fixed colour.'; // [#37]: colour is stored but the LEDs cannot show it. [CV] profile/g500.md says the same.
const ONE = 'This mouse uses a single profile.'; // [#282], and Logitech's own specification quoted in [#24]

/**
 * home: the page a one-profile mouse always starts from, whatever the profile list says ([#282]: page 2 on the G500, 5 on the G500s).
 * locked: the starting DPI level and which levels are on can't be changed, see G9 below.
 */
const SPECS = [
  { id: 'g9', name: 'G9', model: 'g9', pids: [0xc048], fmt: G9, sensor: S6090, profiles: 5, buttons: G9_BUTTONS, locked: true,
    // Sources disagree on whether the G9 counts its starting level from 0 ([LR], [CV2]) or 1 ([CV] profile/g9.md).
    notes: ['The starting DPI level, and which levels are on, can’t be changed on this mouse: public documentation disagrees on how they are stored.'] },
  { id: 'g9x', name: 'G9x', model: 'g9', pids: [0xc066, 0xc249], fmt: G500, sensor: S9500, profiles: 5, buttons: G9_BUTTONS, notes: [] },
  { id: 'g500', name: 'G500', model: 'g500', pids: [0xc068], fmt: G500, sensor: S9500, profiles: 1, home: 2, buttons: G500_BUTTONS, noLight: true, notes: [ONE, NO_COLOR] },
  { id: 'g500s', name: 'G500s', model: 'g500', pids: [0xc24e], fmt: G500, sensor: S9808, profiles: 1, home: 5, buttons: G500_BUTTONS, noLight: true, notes: [ONE, NO_COLOR] },
  { id: 'g700', name: 'G700', model: 'g700', pids: [0xc06b], fmt: G700, sensor: S9500, profiles: 5, buttons: G700_BUTTONS, g700: true, notes: [CABLE] },
  { id: 'g700s', name: 'G700s', model: 'g700', pids: [0xc07c], fmt: G700, sensor: S9808, profiles: 5, buttons: G700_BUTTONS, g700: true, notes: [CABLE] },
];

/** The interface that carries both HID++ report sizes. Chrome joins the collections of one USB interface into one HIDDevice. */
function matches(spec, hid) {
  if (hid.vendorId !== VENDOR_ID || !spec.pids.includes(hid.productId)) return false;
  const ours = (hid.collections ?? []).filter(c => c.usagePage === USAGE_PAGE); if (!ours.length) return false;
  const ids = ours.flatMap(c => (c.outputReports ?? []).map(r => r.reportId));
  return !ids.length || (ids.includes(0x10) && ids.includes(0x11));
}

export const devices = SPECS.map(spec => {
  spec.functions = functionsFor(spec);
  const { min, max, step } = spec.sensor;
  return {
    id: spec.id, name: spec.name, model: spec.model, tested: false,
    filters: spec.pids.map(productId => ({ vendorId: VENDOR_ID, productId, usagePage: USAGE_PAGE })),
    matches: hid => matches(spec, hid),
    profiles: spec.profiles, layers: ['normal'], buttons: spec.buttons, functions: spec.functions,
    dpi: { min, max, step, levels: 5, shift: false, ...(spec.locked && { canSwitchOff: false }) },
    rates: [1000, 500, 250, 125], // stored as milliseconds between reports, [CV] commands/64-usbrate.md
    lights: spec.fmt.color === null || spec.noLight ? [] : [{ id: 'color', name: 'Colour' }],
    notes: [...spec.notes, MACROS, UNPLUG],
    driver: (hid, timing) => new Hidpp10(spec, hid, timing),
    simulate: options => new SimulatedHidpp10(spec, options),
    parse: hexString => Profile.parse(spec, hexString),
  };
});
