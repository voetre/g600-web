# **[logi.voetre.com](https://logi.voetre.com/)**

# Logitech G Onboard Editor

Edit the profiles stored in a Logitech G mouse from a web page: buttons, G-Shift layer, DPI, lighting and polling rate.
It's a static site with no build step. Nothing leaves the browser.

- **Browser:** Chrome, Edge or another Chromium browser on a computer (needs WebHID, over HTTPS or localhost).
- **Firefox:** has no WebHID of its own. It needs the third-party [WebHID add-on](https://addons.mozilla.org/en-US/firefox/addon/webhid/) plus its [helper program](https://github.com/OpenPolyfill/WebHID/blob/main/docs/INSTALLATION.md). Not yet tested with a real G600.
- **Run locally:** `npm start`, then open http://127.0.0.1:8600
- **Tests:** `npm test` (uses a simulated mouse)
- **GitHub Pages:** serve the repository root.

## Mice

| Mouse | Tried on a real one |
|---|---|
| G600 | yes |
| G300 / G300s | no |
| G302, G303, G402, G403, G403 Wireless, G502 Proteus Core, G502 Proteus Spectrum, G703, G900, G903, G Pro (wired), G203 / G102 | no |
| G9, G9x, G500, G500s, G700, G700s | no |

All of them connect over a USB cable; wireless receivers aren't supported. Support for every mouse but the G600 was written from public documentation and recordings, and tested only against simulators. **Treat it as experimental.** The page says so too, and what each mouse can't do is listed under "About support for this mouse".

Not supported: G602 (wireless only), G100s, G400 and G400s (no documented way to store profiles), and keyboards and headsets.

To add a mouse, see [docs/DEVICES.md](docs/DEVICES.md).

The page for each mouse (such as `g600/`), the mouse list on the start page, `sitemap.xml` and `robots.txt` are generated from the app's data. After changing a mouse, run `node tools/pages.mjs`.

## The two views
- **3D** (`src/model3d.js`): simple, boxy models in flat colours, written as short lists of points in `src/models/` (the G600's is in `src/shape.js`) and drawn with [Three.js](https://threejs.org) (MIT, bundled in `vendor/three.js`), loaded only when used.
- **2D** (`src/picture-view.js`): still images with click zones, for slower computers, keyboards and screen readers. It takes over if 3D isn't available.

The images are rendered from the 3D models, so no Logitech artwork is used. After changing a model, run `node tools/render.mjs <model>`.
To rebuild the bundle: `npm i three@0.188.0 esbuild`, then `npx esbuild tools/three-entry.js --bundle --minify --format=esm --legal-comments=inline --outfile=vendor/three.js`.

## Linux permission
Run the command shown on the page under "Mouse not listed, or it won't open on Linux?", then replug the mouse. It creates `/etc/udev/rules.d/70-logitech-g.rules`; delete that file to undo it.

## How it avoids corrupting profiles
For every mouse, the page does one thing at a time, checks that the mouse still holds what was read, writes only the changed profile, reads it back, and stops at the first mismatch. If a save is cut off, reconnecting in the same browser lets it put the profile right (all but the G300, G300s and G600, which can be restored from a backup).

For the G600, other projects found that a request sent while the G600 is saving can corrupt the stored profile, even when an immediate read-back looks right. This editor:
1. never writes the profile in use (it switches away first, then back);
2. sends one thing at a time, then stays silent for a second and waits for the idle flag;
3. refuses to save a profile with no left click or a disabled starting DPI;
4. stops all writing after any mismatch;
5. checks the profiles again after you replug the mouse.

Don't run Piper or other mouse software at the same time. Use at your own risk; not affiliated with Logitech.

The profile layouts come from [libratbag](https://github.com/libratbag/libratbag) (MIT) and recordings posted in its issues, with facts checked against [hidpp](https://github.com/cvuchener/hidpp), [RatSlap](https://github.com/krayon/ratslap) and [Solaar](https://github.com/pwr-Solaar/Solaar). Save-timing findings come from [device-hub](https://github.com/ka2iba/device-hub) and [OpenLogi](https://github.com/AprilNEA/OpenLogi/pull/2605).

## Licence
Copyright © 2026 voetre. Licensed under the [GNU General Public License, version 3](LICENSE) (GPL-3.0-only): you can use, change and share it, but versions you share must be open source under the same licence. It comes with no warranty.

Included or built on, under the MIT licence: Three.js ([notice](vendor/three-LICENSE.txt)) and libratbag ([notice](vendor/libratbag-LICENSE.txt)).
