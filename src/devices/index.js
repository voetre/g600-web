// Every mouse this page knows, and backups for all of them.
import { devices as g600 } from './g600.js';
import { devices as g300 } from './g300.js';
import { devices as hidpp20 } from './hidpp20.js';
import { devices as hidpp10 } from './hidpp10.js';
import { makeBackup, readBackup } from '../protocol.js';

export const DEVICES = [...g600, ...g300, ...hidpp20, ...hidpp10];
export const deviceFor = hid => DEVICES.find(d => d.matches(hid));
/** The browser's device list is limited to these. */
export const FILTERS = DEVICES.flatMap(d => d.filters);

/** The G600 keeps its first format, so older backups still load. */
export const saveBackup = (device, profiles, date = new Date()) => device.id === 'g600' ? makeBackup(profiles, date)
  : JSON.stringify({ format: 'mouse-backup', version: 1, device: device.id, created: date.toISOString(), profiles: profiles.map(p => p.toHex()) }, null, 2);
export function loadBackup(device, text, current) {
  let d; try { d = JSON.parse(text); } catch { throw new Error('That file isn’t a mouse backup'); }
  const from = d?.format === 'g600-backup' ? 'g600' : d?.format === 'mouse-backup' && d.version === 1 ? d.device : null;
  if (!from) throw new Error('That file isn’t a mouse backup');
  if (from !== device.id) throw new Error(`That backup is for the ${DEVICES.find(x => x.id === from)?.name ?? 'wrong mouse'}, not the ${device.name}`);
  if (from === 'g600') return readBackup(text);
  if (!Array.isArray(d.profiles) || d.profiles.length !== current.length) throw new Error(`That backup doesn’t hold the same number of profiles as this mouse`);
  const out = d.profiles.map(h => device.parse(h));
  if (out.some((p, i) => p.slot !== current[i].slot)) throw new Error('The profiles in that backup are out of order');
  return out;
}

/** One line for a Linux terminal that lets the person at the computer reach these mice. */
export const udevCommand = () => `echo 'SUBSYSTEM=="hidraw", ATTRS{idVendor}=="046d", ATTRS{idProduct}=="${[...new Set(FILTERS.map(f => f.productId.toString(16).padStart(4, '0')))].join('|')}", TAG+="uaccess"' | sudo tee /etc/udev/rules.d/70-logitech-g.rules && sudo udevadm control --reload-rules && sudo udevadm trigger --subsystem-match=hidraw`;
