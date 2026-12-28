// The G600 as a device. The format is in ../protocol.js and the traffic in ../device.js.
import { BUTTONS, FUNCTIONS, RATES, EFFECTS, DPI_MIN, DPI_MAX, DPI_STEP, Profile, fromHex } from '../protocol.js';
import { G600, FILTERS, isConfigInterface } from '../device.js';
import { SimulatedG600 } from '../simulator.js';

const light = { effects: EFFECTS, duration: { min: 1, max: 15, unit: 'seconds' } };
export const devices = [{
  id: 'g600', name: 'G600', model: 'g600', tested: true, filters: FILTERS, matches: isConfigInterface,
  profiles: 3, layers: ['normal', 'shift'], functions: FUNCTIONS, rates: RATES,
  buttons: BUTTONS.map(b => ({ ...b, zone: b.index === 2 ? 'wheel' : `b${b.index}` })),
  dpi: { min: DPI_MIN, max: DPI_MAX, step: DPI_STEP, levels: 4, shift: true },
  lights: [{ id: 'color', name: 'Colour', ...light }, { id: 'shift', name: 'Colour while holding G-Shift', layer: 'shift', ...light }],
  notes: [],
  driver: (hid, timing) => new G600(hid, timing), simulate: () => new SimulatedG600({ busyMs: 100 }), parse: h => new Profile(fromHex(h)),
}];
