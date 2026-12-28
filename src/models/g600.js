// The G600, whose shape is described in ../shape.js, in the form the viewers use.
import { body, zones, footprint, wheelRim, RIDGE } from '../shape.js';
const named = Object.fromEntries(zones.flatMap((z, i) => z ? [[`b${i}`, { ...z, view: i >= 8 ? 'thumb' : i === 5 ? 'ring' : 'top', arrow: i === 3 ? '‹' : i === 4 ? '›' : undefined, labelY: i === 5 ? .4 : .62 }]] : []));
export default {
  plate: 'G600', sensor: 7, foot: footprint, target: [1, 19, -1], keyColor: 0x2a2d30, padGlow: [-62, 22, 0],
  parts: [[body.shell, 0x2c2f33], [body.panel, 0x24272a], [body.lower, 0x2c2f33], [body.band, 0x0a0b0c], [body.base, 0x121315], [body.end, 0x101214], ...body.gaps.map(g => [g, 0x040405])],
  wheel: { position: [RIDGE, 26, -32.8], radius: 11.5, width: 6.4, rim: wheelRim }, zones: named,
};
