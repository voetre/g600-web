# Adding a mouse

A mouse needs two things: a **device** (what it can do and how to talk to it) in `src/devices/`, and a **model** (what it looks like) in `src/models/`. They only meet through button *zone* names.

## Device: `src/devices/<family>.js`
Plain ES modules, no dependencies, no DOM. Export `devices`, a list of:

```js
{
  id: 'g502', name: 'G502 Proteus Core', model: 'g502',
  tested: false,                 // true only when saving was checked on a real mouse
  filters: [{ vendorId, productId, usagePage, usage? }],  // for navigator.hid.requestDevice
  matches: hid => boolean,       // is this HIDDevice the right interface of this mouse?
  profiles: 3,                   // most profiles it can hold (the driver may return fewer)
  layers: ['normal', 'shift'],   // or ['normal'] when it has no G-Shift
  buttons: [{ index: 0, id: 'G1', name: 'Left click', zone: 'left' }, ...], // index = position in the stored profile
  functions: [{ code: 1, name: 'Left click' }, ...], // code: any whole number above 0, unique, the family's own choice
  dpi: { min, max, step, levels, shift: true|false, canSwitchOff?: false }, // canSwitchOff: false when levels can't be turned off
  rates: [1000, 500, 250, 125],
  lights: [{ id: 'color', name: 'Colour', layer?: 'shift', palette?: ['#ff0000', ...], effects?: ['Solid', ...], duration?: { min, max, unit: 'seconds' }, brightness?: true }], // [] when it has none
  notes: ['One plain sentence per limitation the user should know.'],
  driver: (hid, timing) => Driver,
  simulate: () => hid,           // a pretend HIDDevice, strict about anything the real one would reject
  parse: hexString => Profile,   // for backups; throws a readable Error when it is not this mouse's data
}
```
**Driver**: `open(progress)`, `readAll(progress)` → `{ status: { profile }, profiles }`, `save(profile, expected, progress)`, `close()`. `profile` in status is the index of the one in use. See `src/device.js` for the reference.
- `open` reports `progress('open')`, then `progress('settle', ms)` when it waits. `readAll` reports `progress('status')`, then `progress('profile', i, count)` before each one.
- `save` reports `progress(text, part)` with part rising from 0 to 1.

**Profile**: wraps the raw stored bytes; every setter changes only its own bytes so unknown fields survive.
`slot`, `clone()`, `equals(other)`, `toHex()`, `getButton(layer, index)` → `{ code, mods, key }`, `setButton(layer, index, { code?, mods?, key? })`, `dpi` (array, 0 = level off), `setDpi(i, v)`, `defaultDpi` (0-based, get/set), `dpiShift` (get/set, only if `dpi.shift`), `rate` (get/set), `getLight(id)` → `{ color, effect, duration, brightness }` (whatever applies), `setLight(id, { ...changes })`, `problems()` (blocks saving), `notes()`.
A button stores either `code` (a function) or `mods` + `key` (USB HID modifier bits + keyboard usage, as in `src/protocol.js`). Anything stored that this page can't edit (a macro, say) must come back as a code named by `device.functions`-style text through the optional `profile.describe(value)`, and be written back untouched unless the user replaces it.

### Safety rules (not optional)
1. One operation at a time (queue), wrapped in `navigator.locks` when it exists, as in `src/device.js`.
2. Before writing: check the profile's `problems()`, read the mouse again and compare with `expected`. If they differ, stop without writing.
3. Write only what changed. Read it back and compare. On any mismatch stop all further writes until the page reconnects.
4. Never send a firmware, reset-to-factory, unlock or pairing command. Never write to a memory area that wasn't first read and understood. Honour the format/version fields; refuse unknown versions with a clear message.
5. Every wait has a timeout. An error from the mouse is reported, never retried blindly.
6. Every wire format fact needs a source, named in a comment (file and function in libratbag, or a public document).

Optional on a profile: `readOnly` (shown but locked; `notes()` says why) and `dpiShiftLevel` (get/set, for mice whose DPI shift points to a level; -1 for none). Optional in status: `mode: 'host'` when other software is in control.

Tests: `tests/devices/<family>.test.mjs`, run with `node --test`, using the simulator.

## Zones per model
| model | mice | zones |
|---|---|---|
| g600 | G600 | (its own) |
| g300 | G300, G300s | left right wheel g4 g5 g6 g7 g8 g9 |
| g303 | G302, G303 | left right wheel back forward dpi |
| g402 | G402 | left right wheel back forward dpiUp dpiDown sniper |
| g502 | G502 Proteus Core, Proteus Spectrum | left right wheel tiltL tiltR back forward sniper dpiUp dpiDown g9 |
| g403 | G403, G703 | left right wheel back forward dpi |
| g900 | G900, G903 | left right wheel tiltL tiltR back forward rback rforward dpiUp dpiDown |
| gpro | G Pro, G203, G102 | left right wheel back forward dpi |
| g500 | G500, G500s | left right wheel tiltL tiltR forward thumb back dpiUp dpiDown |
| g700 | G700, G700s | left right wheel tiltL tiltR g4 g5 g6 g7 g8 g9 g10 g11 |
| g9 | G9, G9x | left right wheel tiltL tiltR back forward dpiUp dpiDown |

## Model: `src/models/<model>.js`
`export default { plate, sensor, foot, target, parts, wheel, zones, keyColor?, padGlow?, plateAt? }`. `src/models/kit.js` documents the tools (`loft`, `patch`, `wheel`), and `g403.js` is a short example.
- Millimetres. x to the right, y up, z to the back. The mouse faces negative z, with the thumb on the left (negative x). Centre it on z = 0, base at y = 0.
- `parts`: `[geometry, colour]` pairs, flat matt colours only. `zones`: exactly the names in the table above; the wheel is separate. `plate`: the model name shown underneath. `sensor`: the sensor's z. `plateAt` (optional): the name's z, 20 in front of the sensor when left out.
- Style: simple, boxy geometry with a few deliberate edges and narrow bevels. Not smooth, not faceted like a mosaic, no textures. The mouse should be recognisable from its outline, its button shapes and its panel lines.
- No Logitech logo, G logo, or copied artwork.
- `node tools/render.mjs <model> <folder>` draws every side for checking.
