// Writes the page for each mouse, the mouse list on the start page, sitemap.xml and robots.txt from the app's own data.
// Run `node tools/pages.mjs` after changing a mouse. `npm test` fails if the files are out of date.
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { DEVICES, udevCommand } from '../src/devices/index.js';
export const SITE = 'https://logi.voetre.com/', ROOT = fileURLToPath(new URL('../', import.meta.url));
/** One page per main mouse: address, name, the entries it covers, and what makes it different. */
export const PAGES = [
  { slug: 'g600', name: 'G600', ids: ['g600'], about: 'The G600 is the MMO mouse with twelve buttons under the thumb. A third main button, under the ring finger, works as G-Shift: hold it and every other button does a second job, so one profile can hold two full sets of bindings.' },
  { slug: 'g502', name: 'G502', ids: ['g502', 'g502s'], about: 'This covers the wired G502 Proteus Core and G502 Proteus Spectrum. Both have a tilting wheel, two DPI buttons by the left click and a thumb rest button that is handy as a DPI shift or G-Shift. The later G502 Hero and G502 Lightspeed are different mice inside and aren’t supported.' },
  { slug: 'g203', name: 'G203 / G102', ids: ['g203'], about: 'The G203 and G102 Prodigy are the same small six-button mouse sold under two names. They keep one profile, so what you save here is what the mouse uses everywhere. The newer G203 Lightsync is a different mouse inside and isn’t supported.' },
  { slug: 'g-pro', name: 'G Pro (wired)', ids: ['gpro'], about: 'This is the original wired G Pro. The later Hero version, the G Pro Wireless and the G Pro X Superlight aren’t supported. It keeps one profile with two thumb buttons and a DPI button behind the wheel.' },
  { slug: 'g403', name: 'G403 and G703', ids: ['g403', 'g403w', 'g703'], about: 'The G403 Prodigy, G403 Wireless and G703 Lightspeed share one shape and the same six buttons. The wired G403 keeps one profile, and the two wireless ones keep five. The later Hero versions aren’t supported.' },
  { slug: 'g303', name: 'G303 and G302', ids: ['g303', 'g302'], about: 'The G303 Daedalus Apex and G302 Daedalus Prime share one diamond-shaped body with six buttons. The G303 goes up to 12,000 DPI and its lighting can be changed here; the G302 goes up to 4,000 and its lights can’t.' },
  { slug: 'g402', name: 'G402', ids: ['g402'], about: 'The G402 Hyperion Fury has a thumb rest button and two DPI buttons beside the left click. The thumb rest button can be set to G-Shift, which gives every other button a second job.' },
  { slug: 'g900', name: 'G900 and G903', ids: ['g900', 'g903'], about: 'The G900 Chaos Spectrum and G903 Lightspeed suit either hand, with a pair of side buttons on both sides. The left and right pairs can be set separately, and so can both wheel tilts. The later G903 Hero isn’t supported.' },
  { slug: 'g700', name: 'G700 and G700s', ids: ['g700', 'g700s'], about: 'The G700 and G700s have thirteen buttons: four under the thumb, three beside the left click, one behind the wheel and both wheel tilts among them. Plug in the USB cable to edit them; your settings then work over wireless too.', wireless: true },
  { slug: 'g500', name: 'G500 and G500s', ids: ['g500', 'g500s'], about: 'The G500 and G500s have three thumb buttons, a tilting wheel and two DPI buttons by the left click. Up to five DPI levels can be stored in the mouse.' },
  { slug: 'g9', name: 'G9 and G9x', ids: ['g9', 'g9x'], about: 'The G9 and G9x are the compact mice with swappable grips. They keep five profiles, each with its own colour, so you can tell which one is in use.' },
  { slug: 'g300', name: 'G300 and G300s', ids: ['g300'], about: 'The G300 and G300s suit either hand and have nine buttons, with two on each side and two in the middle. Each of the three profiles has its own light colour.' },
];
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'), num = n => n.toLocaleString('en-US');
const and = a => a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a.at(-1)}`, devices = p => p.ids.map(id => DEVICES.find(d => d.id === id));
const same = (ds, f) => new Set(ds.map(f)).size === 1;
const ROWS = [
  ['Buttons you can set', d => String(d.buttons.length)], ['Profiles stored', d => String(d.profiles)],
  ['G-Shift layer', d => d.layers.length > 1 ? 'Yes' : 'No'], ['DPI', d => `${num(d.dpi.min)} to ${num(d.dpi.max)}, up to ${d.dpi.levels} levels`],
  ['Polling rate', d => `${and([...d.rates].sort((a, b) => a - b).map(num))} Hz`], ['Lighting you can change', d => d.lights.length ? and(d.lights.map((l, i) => i ? l.name.replace(/^Colour while/, 'a second one while').replace(/^[A-Z](?=[a-z])/, c => c.toLowerCase()) : l.name)) : 'None'],
];
const table = ds => ds.length > 1 && !ROWS.every(([, f]) => same(ds, f))
  ? `<table><thead><tr><th scope="col">Setting</th>${ds.map(d => `<th scope="col">${esc(d.name)}</th>`).join('')}</tr></thead><tbody>${ROWS.map(([t, f]) => `<tr><th scope="row">${t}</th>${ds.map(d => `<td>${esc(f(d))}</td>`).join('')}</tr>`).join('')}</tbody></table>`
  : `<table><tbody>${ROWS.map(([t, f]) => `<tr><th scope="row">${t}</th><td>${esc(f(ds[0]))}</td></tr>`).join('')}</tbody></table>`;
/** Shared by the pages and the start page, so both are described the same way. */
export const head = ({ title, description, path, image, up }) => `<meta name="description" content="${esc(description)}">
<title>${esc(title)}</title>
<link rel="canonical" href="${SITE}${path}">
<meta property="og:type" content="website"><meta property="og:site_name" content="Logitech G Onboard Editor">
<meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${SITE}${path}"><meta property="og:image" content="${SITE}img/share-${image}.jpg">
<meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="${up}favicon.svg" type="image/svg+xml">`;
export function page(p) {
  const ds = devices(p), d = ds[0], many = ds.length > 1, tested = ds.every(x => x.tested), can = ['buttons', ...(ds.some(x => x.layers.length > 1) ? ['G-Shift'] : []), 'DPI', 'polling rate', ...(ds.some(x => x.lights.length) ? ['lighting'] : [])];
  const title = `Logitech ${p.name}: change buttons and DPI in your browser, Linux too`, description = `Remap the Logitech ${p.name} and save it to the mouse: ${and(can)}. Free, runs in Chrome or Edge, works on Linux, no G HUB needed.`;
  const notes = [...new Set(ds.flatMap(x => x.notes))].filter(n => !/^No recording|^Saving hasn’t/.test(n)).map(n => { const who = ds.filter(x => x.notes.includes(n)); return who.length < ds.length ? `${and(who.map(x => x.name))}: ${n[0].toLowerCase()}${n.slice(1)}` : n; });
  const named = d.buttons.map(b => b.id === b.name ? b.id : `${b.id}: ${b.name.toLowerCase().replace('dpi', 'DPI')}`);
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'self'; img-src 'self'; base-uri 'none'; form-action 'none'">
${head({ title, description, path: `${p.slug}/`, image: p.slug, up: '../' })}
<link rel="stylesheet" href="../style.css">
</head>
<body>
<header><a class="home" href="../">Logitech G <b>Onboard Editor</b></a></header>
<main class="doc">
  <div class="top">
    <div>
      <h1>Change Logitech ${esc(p.name)} buttons, DPI and profiles in your browser</h1>
      <p>${esc(p.about)}</p>
      <p>This free page edits the profiles stored inside the mouse. There’s nothing to install and no G HUB or account needed. Once saved, your settings work on any computer you plug the mouse into.</p>
      <div class="row"><a class="btn go" href="../?mouse=${d.id}">Open the editor</a></div>
      ${tested ? `<p class="status good">Tried on a real ${esc(p.name)}.</p>` : `<p class="status"><b>Experimental:</b> support for ${many ? 'these mice' : 'this mouse'} was built from public documentation and tested on a simulator, not on a real one yet. Download a backup before your first save.</p>`}
    </div>
    <img src="../img/${d.model}-home.webp" width="1100" height="760" alt="Simple 3D drawing of the ${esc(p.name)}">
  </div>
  <h2>What you can change</h2>
  ${table(ds)}
  <p>A button can be a key with Ctrl, Shift, Alt or Super held, a mouse click, a DPI or profile change, or nothing at all.</p>
  <h2>${esc(p.name)} button names</h2>
  <ul class="names">${named.map(n => `<li>${esc(n)}</li>`).join('')}</ul>
  <h2>How to set it up</h2>
  <ol>
    <li>Plug the mouse in with its USB cable and close other mouse software, such as G HUB or Piper.</li>
    <li>Open <a href="../?mouse=${d.id}">the editor</a> in Chrome, Edge or another Chromium browser on a computer, and choose Connect mouse.</li>
    <li>Click a button on the picture, choose what it does, then choose Save to mouse.</li>
  </ol>
  <p>No mouse to hand? The editor can also show a pretend ${esc(d.name)} to try.</p>
  <h2>Using the ${esc(p.name)} on Linux</h2>
  <p>If the browser can’t open the mouse, Linux needs to give it permission. Paste this into a terminal, then unplug the mouse and plug it back in:</p>
  <pre class="cmd" tabindex="0">${esc(udevCommand())}</pre>
  <p>It asks for your password because it adds one system file, <code>/etc/udev/rules.d/70-logitech-g.rules</code>. Delete that file to undo it.</p>
${notes.length ? `  <h2>Good to know</h2>\n  <ul>${notes.map(n => `<li>${esc(n)}</li>`).join('')}</ul>\n` : `  <h2>Good to know</h2>\n  <ul><li>Each button stores one key plus held keys, so longer macros aren’t possible.</li><li>After saving, unplug the mouse and plug it back in. The page then checks that everything was stored properly.</li></ul>\n`}  <h2>Other mice</h2>
  <ul class="mice">${PAGES.filter(o => o !== p).map(o => `<li><a href="../${o.slug}/">Logitech ${esc(o.name)}</a></li>`).join('')}</ul>
  <p class="hint">Free and <a href="https://github.com/voetre/g600-web">open source</a>. Not affiliated with Logitech.</p>
</main>
</body>
</html>
`;
}
export const list = () => `<ul class="mice">${PAGES.map(p => `<li><a href="${p.slug}/">Logitech ${esc(p.name)}</a></li>`).join('')}</ul>`;
/** Every generated file, by path. */
export function files() {
  const out = Object.fromEntries(PAGES.map(p => [`${p.slug}/index.html`, page(p)]));
  out['index.html'] = fs.readFileSync(`${ROOT}index.html`, 'utf8').replace(/<!--mice-->[\s\S]*?<!--\/mice-->/, `<!--mice-->${list()}<!--/mice-->`);
  out['sitemap.xml'] = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${['', ...PAGES.map(p => `${p.slug}/`)].map(u => `  <url><loc>${SITE}${u}</loc></url>`).join('\n')}\n</urlset>\n`;
  out['robots.txt'] = `User-agent: *\nAllow: /\n\nSitemap: ${SITE}sitemap.xml\n`;
  return out;
}
if (process.argv[1] === fileURLToPath(import.meta.url)) for (const [f, text] of Object.entries(files())) { fs.mkdirSync(new URL('./', new URL(`../${f}`, import.meta.url)), { recursive: true }); fs.writeFileSync(ROOT + f, text); console.log(f); }
