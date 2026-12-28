import { MODIFIERS, KEYS, KEY_BY_CODE, MOD_BY_CODE, describe, hex, toHex } from './protocol.js';
import { DEVICES, FILTERS, udevCommand, deviceFor, saveBackup, loadBackup } from './devices/index.js';
import { createPicture } from './picture-view.js';

const $ = id => document.getElementById(id);
const el = (tag, props = {}, ...kids) => { const e = document.createElement(tag); for (const [k, v] of Object.entries(props)) k in e ? e[k] = v : e.setAttribute(k, v); e.append(...kids); return e; };
const store = { get(k) { try { return JSON.parse(localStorage.getItem('g600.' + k)); } catch { return null; } }, set(k, v) { try { localStorage.setItem('g600.' + k, JSON.stringify(v)); } catch { /* private mode */ } } };

let dev = DEVICES[0], mouse = null, demo = false, onMouse = [], edits = [], active = 0, slot = 0, layer = 'normal', sel = 8, busy = false, connecting = false, stopCapture = null, tab = 'buttons', want = {}, lightAt = 0;
/** Remembered for each kind of mouse. The G600's names have no prefix, so what earlier versions stored still counts. */
const mine = k => dev.id === 'g600' ? k : `${dev.id}.${k}`;
const at = i => dev.buttons[i].index, say = (p, v) => p.describe?.(v) ?? describe(v, dev.functions);
/** The colour a profile is known by. */
const mainLight = dev => dev.lights.find(l => !l.layer), colorOf = p => mainLight(dev) ? p.getLight(mainLight(dev).id).color : '#3d9cff';
/** Runs a change and shows the reason if the mouse can't store it. */
const change = fn => { try { fn(); } catch (e) { notice(e.message); } render(); };
const cur = () => edits[slot];
const dirtySlots = () => edits.flatMap((p, i) => p.equals(onMouse[i]) ? [] : [i]);
const same = (a, b) => a.code === b.code && a.mods === b.mods && a.key === b.key;

function notice(text, { good = false, action, run } = {}) {
  $('notice').hidden = !text; $('notice').className = good ? 'good' : ''; $('notice').firstElementChild.textContent = text || '';
  $('noticeAct').hidden = !action; $('noticeAct').textContent = action || ''; $('noticeAct').onclick = run ?? null;
}
$('noticeX').onclick = () => notice('');
function status(text) { $('status').textContent = text; }

// ---- the mouse itself: a 3D model or still pictures, both driven by the same data
let view = null, viewKind = null, loading = null;
function mouseData(p) {
  const main = mainLight(dev), held = layer === 'shift' && dev.lights.find(l => l.layer === 'shift'), light = held ? p.getLight(held.id) : main ? p.getLight(main.id) : {}, effect = !held && main?.effects?.[light.effect] || '';
  return { sel, led: visible(light.color ?? '#3d9cff'), effect: /breath/i.test(effect) ? 1 : /cycle/i.test(effect) ? 2 : 0, duration: light.duration || 4,
    buttons: dev.buttons.map(b => { const v = p.getButton(layer, b.index); return { id: b.id, name: b.name, text: say(p, v), dirty: !same(v, onMouse[slot].getButton(layer, b.index)) }; }) };
}
const pickButton = i => { sel = i; render(); };
const lightness = c => [1, 3, 5].reduce((s, i, n) => s + parseInt(c.slice(i, i + 2), 16) * [.3, .59, .11][n], 0);
/** Very dark LED colours are lightened on screen so labels stay readable. */
const visible = c => { const l = lightness(c); if (l >= 90) return c; const k = (90 - l) / (255 - l); return '#' + toHex([1, 3, 5].map(i => { const v = parseInt(c.slice(i, i + 2), 16); return Math.round(v + (255 - v) * k); })); };
function showMouse(p) {
  const want = store.get('view') === 'picture' ? 'picture' : '3d';
  for (const b of $('views').children) b.setAttribute('aria-pressed', b.dataset.view === want);
  $('turn').hidden = want !== '3d';
  if (viewKind === want) { view?.update(mouseData(p)); return; }
  view?.dispose(); view = null; viewKind = want; $('tip').hidden = true; $('mouse').className = want === '3d' ? 'model' : ''; $('mouse').replaceChildren();
  const job = loading = {}, { model, buttons } = dev, stale = () => job !== loading || viewKind !== want;
  if (want === 'picture') {
    import(`./pictures/${model}.js`).then(m => { if (stale()) return; view = createPicture($('mouse'), { model, zones: m.ZONES, buttons, onSelect: pickButton }); view.update(mouseData(cur())); }).catch(e => { console.error(e); if (!stale()) $('mouse').textContent = 'The pictures couldn’t be loaded.'; });
    return;
  }
  $('mouse').textContent = 'Loading the 3D model…';
  Promise.all([import('./model3d.js'), import(`./models/${model}.js`)]).then(([m, shape]) => {
    if (stale()) return;
    $('mouse').replaceChildren(); view = m.createModel($('mouse'), { model: shape.default, buttons, onSelect: pickButton, onHover: tip }); view.update(mouseData(cur()));
  }).catch(e => { console.error(e); if (stale()) return; store.set('view', 'picture'); if (mouse) render(); notice('This browser can’t show the 3D model, so you’re seeing the 2D view instead.'); });
}
function tip(i, e) {
  const t = $('tip'); t.hidden = i < 0; if (i < 0) return;
  const b = dev.buttons[i]; t.textContent = `${b.id}${b.name === b.id ? '' : ' ' + b.name}: ${say(cur(), cur().getButton(layer, b.index))}`;
  const r = t.parentElement.getBoundingClientRect(); t.style.left = `${Math.min(e.clientX - r.left + 14, r.width - t.offsetWidth - 8)}px`; t.style.top = `${e.clientY - r.top + 18}px`;
}
const svg = (tag, attrs = {}, ...kids) => { const e = document.createElementNS('http://www.w3.org/2000/svg', tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); e.append(...kids); return e; };
for (const b of $('views').children) b.onclick = () => { store.set('view', b.dataset.view); render(); };
for (const b of $('turn').querySelectorAll('button')) b.onclick = () => view?.setView?.(b.dataset.turn);

// ---- rendering
function render() {
  if (!mouse) return;
  const p = cur();
  document.documentElement.style.setProperty('--led', visible(colorOf(p)));
  $('slotName').textContent = `Profile ${slot + 1}`;
  ring.forEach(({ g, arc, label }, i) => {
    const notes = [i === active && 'in use', !edits[i].equals(onMouse[i]) && 'unsaved'].filter(Boolean);
    arc.style.stroke = visible(colorOf(edits[i])); g.setAttribute('aria-pressed', i === slot); g.classList.toggle('dirty', notes.includes('unsaved')); g.setAttribute('aria-label', [`Profile ${i + 1}`, ...notes].join(', ')); label.textContent = i + 1;
  });
  $('slotNote').textContent = [slot === active ? 'In use on the mouse' : 'Stored on the mouse', !p.equals(onMouse[slot]) && 'unsaved changes'].filter(Boolean).join(', ');
  $('notes').replaceChildren(...[...(p.readOnly ? [] : p.problems().map(t => t + ' Fix this before saving.')), ...p.notes()].map(t => el('p', {}, t)));
  for (const b of $('layers').querySelectorAll('button')) b.setAttribute('aria-pressed', b.dataset.layer === layer);
  $('layers').hidden = dev.layers.length < 2; $('layers').className = layer; $('layerHint').textContent = layer === 'shift' ? 'What each button does while you hold G-Shift' : '';
  for (const b of $('tabs').children) { b.setAttribute('aria-current', b.dataset.tab === tab); if (b.dataset.tab === 'lighting') b.hidden = !dev.lights.length; }
  for (const id of ['inspect', 'pointer', 'lighting']) { $(id).hidden = $(id).dataset.tab !== tab; $(id).inert = Boolean(p.readOnly); }
  showMouse(p);
  renderInspector(p); renderSettings(p); renderBar();
}
function renderBar() {
  const d = dirtySlots(), blocked = d.some(i => edits[i].problems().length);
  if (!busy) status(d.length ? `Unsaved changes in profile ${d.map(i => i + 1).join(', ')}` : 'Everything here matches the mouse');
  $('save').disabled = busy || !d.length || blocked; $('discard').disabled = busy || !d.length;
  $('saveBar').hidden = !busy; $('editor').inert = busy; $('tools').inert = busy; $('change').disabled = busy;
}
const setBtn = v => change(() => cur().setButton(layer, at(sel), v));

const ICONS = { key: 'M6 12h20v11H6zM10 12l2-4h8l2 4M11 17h10', fn: 'M16 5a7 7 0 0 1 7 7v8a7 7 0 0 1-14 0v-8a7 7 0 0 1 7-7zM16 5v7M9 13h14', none: 'M16 6a10 10 0 1 0 .01 0zM9 9l14 14' };
function renderInspector(p) {
  stopCapture?.();
  const v = p.getButton(layer, at(sel)), B = dev.buttons[sel], box = $('inspect'), here = `${slot}${layer}${sel}`, isFn = dev.functions.some(f => f.code === v.code);
  // The category column can be ahead of the stored value: choosing Mouse function changes nothing until a function is picked.
  if (want.at !== here || want.kind === 'none' || (want.kind === 'key' && v.code)) want = {};
  const kind = want.kind ? want.kind : v.code ? 'fn' : v.key || v.mods ? 'key' : 'none';
  const open = k => { want = { at: here, kind: k }; if (k === 'none' || (k === 'key' && v.code)) setBtn({}); else render(); $('inspect').querySelector(`[data-kind=${k}]`)?.focus(); };
  const cats = el('div', { className: 'cats' }, ...[['key', 'Keystroke'], ['fn', 'Mouse function'], ['none', 'Unassigned']].map(([k, name]) => {
    const b = el('button', { onclick: () => open(k) }, svg('svg', { viewBox: '0 0 32 32', 'aria-hidden': 'true' }, svg('path', { d: ICONS[k] })), name); b.dataset.kind = k; b.setAttribute('aria-pressed', k === kind); return b;
  }));
  const kids = [];
  if (kind === 'fn') {
    const list = dev.functions.map(f => [f.code, f.name]); if (v.code && !isFn) list.push([v.code, say(p, v)]);
    kids.push(el('fieldset', { className: 'radios' }, el('legend', {}, 'Button functions'), ...list.map(([code, name]) => { const c = el('input', { type: 'radio', name: 'fn', checked: v.code === code, onchange: () => { setBtn(isFn || code !== v.code ? { code } : v); $('inspect').querySelector('input:checked')?.focus(); } }); return el('label', {}, c, name); })));
  } else if (kind === 'key') {
    const cap = el('button', { id: 'capture', onclick: () => capture(cap) }, 'Press the keys to record');
    const keySel = el('select', { onchange: () => setBtn({ mods: v.mods, key: Number(keySel.value) }) }, el('option', { value: 0 }, 'No key (modifiers only)'), ...KEYS.map(k => el('option', { value: k.usage }, k.name)));
    if (v.key && !KEYS.some(k => k.usage === v.key)) keySel.append(el('option', { value: v.key }, `Key 0x${hex(v.key)}`));
    keySel.value = v.key;
    const mods = el('div', { className: 'mods' }, ...MODIFIERS.map(m => { const c = el('input', { type: 'checkbox', checked: Boolean(v.mods & m.bit), onchange: () => setBtn({ mods: v.mods ^ m.bit, key: v.key }) }); return el('label', {}, c, m.name); }));
    kids.push(el('p', { className: 'now' }, v.key || v.mods ? say(p, v) : 'Nothing yet'), cap, el('label', { className: 'field' }, el('span', {}, 'Key'), keySel), el('div', { className: 'field' }, el('span', {}, 'Held with it'), mods), el('p', { className: 'hint' }, 'Key names follow a US keyboard layout. Keys marked * may not work on Windows. The mouse stores one key plus modifiers, so longer macros aren’t possible here.'));
  } else kids.push(el('p', { className: 'hint' }, 'This button does nothing when pressed.'));
  const old = onMouse[slot].getButton(layer, at(sel));
  if (!same(v, old)) kids.push(el('button', { onclick: () => { want = {}; setBtn(old); } }, `Undo (was ${say(onMouse[slot], old)})`));
  box.replaceChildren(el('h2', {}, `${B.id}${B.name === B.id ? '' : ' – ' + B.name}`), el('p', { className: 'where' }, layer === 'shift' ? 'While holding G-Shift' : `Normal, profile ${slot + 1}`), el('div', { className: 'editor' }, cats, el('div', { className: 'pane' }, ...kids)));
}

function capture(btn) {
  if (stopCapture) return stopCapture();
  let mods = 0; btn.classList.add('on'); btn.textContent = 'Listening… click to cancel';
  const down = e => {
    e.preventDefault(); e.stopPropagation(); if (e.repeat) return;
    const m = MOD_BY_CODE.get(e.code); if (m) { mods |= m; return; }
    const k = KEY_BY_CODE.get(e.code); if (!k) { btn.textContent = 'That key isn’t supported. Try another'; return; }
    const held = mods; stopCapture(); setBtn({ mods: held, key: k.usage });
  };
  const up = e => { e.preventDefault(); e.stopPropagation(); if (MOD_BY_CODE.has(e.code) && mods) { const held = mods; stopCapture(); setBtn({ mods: held, key: 0 }); } };
  const blur = () => stopCapture?.();
  addEventListener('keydown', down, true); addEventListener('keyup', up, true); addEventListener('blur', blur);
  stopCapture = () => { removeEventListener('keydown', down, true); removeEventListener('keyup', up, true); removeEventListener('blur', blur); btn.classList.remove('on'); btn.textContent = 'Press the keys to record'; stopCapture = null; };
}

const clampDpi = v => { const { min, max, step } = dev.dpi; return Math.min(max, Math.max(min, min + Math.round(((Number(v) || min) - min) / step) * step)); };
function dpiRow(label, lead, value, set) {
  const { min, max, step } = dev.dpi, range = el('input', { type: 'range', min, max, step, value: value || min, disabled: !value }), num = el('input', { type: 'number', min, max, step, value: value || '', disabled: !value });
  range.setAttribute('aria-label', `${label} slider`); num.setAttribute('aria-label', `${label} value`);
  range.oninput = () => { num.value = range.value; }; range.onchange = () => change(() => set(clampDpi(range.value))); num.onchange = () => change(() => set(clampDpi(num.value)));
  return el('div', { className: label === 'DPI shift' ? 'lv shift' : 'lv' }, lead, range, num);
}
function renderSettings(p) {
  const rows = p.dpi.map((v, i) => {
    const on = el('input', { type: 'checkbox', checked: Boolean(v), disabled: p.defaultDpi === i && Boolean(v), onchange: () => change(() => p.setDpi(i, on.checked ? clampDpi(800) : 0)) }); on.setAttribute('aria-label', `Use DPI level ${i + 1}`);
    return dpiRow(`DPI level ${i + 1}`, el('label', {}, ...(dev.dpi.canSwitchOff === false ? [] : [on]), `Level ${i + 1}`), v, x => p.setDpi(i, x));
  });
  const start = el('select', { onchange: () => change(() => { p.defaultDpi = Number(start.value); }) }, ...p.dpi.flatMap((v, i) => v ? [el('option', { value: i }, `Level ${i + 1} (${v})`)] : [])); start.value = p.defaultDpi;
  if (dev.dpi.shift) { const sh = el('input', { type: 'checkbox', checked: Boolean(p.dpiShift), onchange: () => change(() => { p.dpiShift = sh.checked ? clampDpi(400) : 0; }) }); rows.push(dpiRow('DPI shift', el('label', {}, sh, 'Shift'), p.dpiShift, x => { p.dpiShift = x; })); }
  if (p.dpiShiftLevel !== undefined) { // these mice remember which level to shift to, not a DPI of its own
    const to = el('select', { onchange: () => change(() => { p.dpiShiftLevel = Number(to.value); }) }, ...(p.dpiShiftLevel < 0 ? [el('option', { value: -1 }, 'None')] : []), ...p.dpi.flatMap((v, i) => v ? [el('option', { value: i }, `Level ${i + 1} (${v})`)] : [])); to.value = p.dpiShiftLevel;
    rows.push(el('label', { className: 'field' }, el('span', {}, 'Level while holding DPI shift'), to));
  }
  $('dpi').replaceChildren(...rows, el('label', { className: 'field' }, el('span', {}, 'Starting level'), start));

  renderLight(p);
  $('rate').replaceChildren(...dev.rates.map(hz => el('label', {}, el('input', { type: 'radio', name: 'rate', checked: p.rate === hz, onchange: () => { change(() => { p.rate = hz; }); $('rate').querySelector('input:checked')?.focus(); } }), `${hz}`)));
}
const SWATCHES = ['#ffffff', '#fff7a0', '#ffff00', '#ffd400', '#ffa030', '#ff7060', '#ff5fa8', '#ff40c0', '#ff00ff', '#ff0080', '#ff0000', '#00ffff', '#00ff90', '#00ff00', '#30d000', '#00a040', '#009090', '#0070c0', '#0040ff', '#0000ff', '#4000c0', '#000000'];
const rgb = c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16));
const hueOf = c => { const [r, g, b] = rgb(c), max = Math.max(r, g, b), d = max - Math.min(r, g, b); return !d ? 0 : 60 * (max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4); };
const fromHue = h => '#' + toHex([5, 3, 1].map(n => { const k = (n + h / 60) % 6; return Math.round(255 * (1 - Math.max(0, Math.min(k, 4 - k, 1)))); }));
function renderLight(p) {
  const all = dev.lights.filter(l => (l.layer ?? 'normal') === (dev.lights.some(x => x.layer === layer) ? layer : 'normal')); if (!all.length) return;
  const L = all[lightAt] ?? all[0], now = p.getLight(L.id), put = v => p.setLight(L.id, v), wheel = el('div', { className: 'wheel' }, el('i'), el('b')), sliders = [];
  const show = () => { // while dragging, only what depends on the colour is refreshed
    const c = p.getLight(L.id).color; wheel.lastChild.style.background = c; wheel.firstChild.style.transform = `rotate(${hueOf(c)}deg)`; picker.value = c;
    rgb(c).forEach((v, i) => { sliders[i].value = v; sliders[i].nextSibling.textContent = v; });
    document.documentElement.style.setProperty('--led', visible(colorOf(p))); view?.update(mouseData(p)); };
  const set = color => { put({ color }); show(); };
  const turn = e => { const b = wheel.getBoundingClientRect(); set(fromHue((Math.atan2(e.clientX - b.x - b.width / 2, b.y + b.height / 2 - e.clientY) * 180 / Math.PI + 360) % 360)); };
  wheel.onpointerdown = e => { e.preventDefault(); wheel.setPointerCapture(e.pointerId); turn(e); wheel.onpointermove = turn; }; wheel.onpointerup = wheel.onpointercancel = () => { wheel.onpointermove = null; render(); };
  const picker = el('input', { type: 'color', oninput: () => set(picker.value), onchange: render }); picker.setAttribute('aria-label', 'Exact colour');
  const rows = ['Red', 'Green', 'Blue'].map((n, i) => { const s = el('input', { type: 'range', min: 0, max: 255, oninput: () => { const c = rgb(p.getLight(L.id).color); c[i] = Number(s.value); set('#' + toHex(c)); }, onchange: () => render() }); s.setAttribute('aria-label', n); sliders.push(s); return el('div', { className: 'rgb ' + n.toLowerCase() }, el('i'), s, el('output')); });
  const swatches = el('div', { className: 'swatches' }, ...(L.palette ?? SWATCHES).map(c => { const b = el('button', { onclick: () => change(() => put({ color: c })) }); b.setAttribute('aria-pressed', c === now.color); b.style.background = c; b.setAttribute('aria-label', `Colour ${c}`); return b; }));
  const eff = L.effects && el('fieldset', { className: 'radios across' }, el('legend', {}, 'Lighting effect'), ...L.effects.map((n, i) => el('label', {}, el('input', { type: 'radio', name: 'effect', checked: now.effect === i, onchange: () => { change(() => put({ effect: i, ...(L.duration && i && !now.duration ? { duration: 4 } : {}) })); $('light').querySelector('[name=effect]:checked')?.focus(); } }), n)));
  const kids = [el('h3', {}, L.name)], moves = L.effects ? !/^(solid|off)$/i.test(L.effects[now.effect] ?? '') : true;
  if (all.length > 1) kids.unshift(el('div', { className: 'seg' }, ...all.map((l, i) => { const b = el('button', { onclick: () => { lightAt = i; render(); } }, l.name); b.setAttribute('aria-pressed', l === L); return b; })));
  if (now.color) kids.push(...(L.palette ? [] : [el('div', { className: 'mix' }, wheel, el('div', {}, ...rows, el('label', { className: 'exact' }, 'Exact colour', picker)))]), swatches);
  if (eff) kids.push(eff);
  const slide = (name, value, min, max, set) => { const d = el('input', { type: 'range', min, max, value, onchange: () => change(() => set(Number(d.value))) }); kids.push(el('label', { className: 'field' }, el('span', {}, name), d)); };
  if (L.duration && moves) slide(`Cycle length: ${now.duration} ${L.duration.unit}`, now.duration || L.duration.min, L.duration.min, L.duration.max, duration => put({ duration }));
  if (L.brightness && now.brightness !== undefined) slide(`Brightness: ${now.brightness}%`, now.brightness, 0, 100, brightness => put({ brightness }));
  $('light').replaceChildren(...kids);
  if (now.color) { wheel.lastChild.style.background = now.color; wheel.firstChild.style.transform = `rotate(${hueOf(now.color)}deg)`; picker.value = now.color; rgb(now.color).forEach((v, i) => { sliders[i].value = v; sliders[i].nextSibling.textContent = v; }); }
}
// The ring that picks a profile, with one part for each, in that profile's own colour.
let ring = [];
function buildRing(n) {
  const share = 360 / n, spot = (deg, r) => [60 + r * Math.sin(deg * Math.PI / 180), 60 - r * Math.cos(deg * Math.PI / 180)].map(v => v.toFixed(2)).join(' ');
  ring = [...Array(n).keys()].map(i => {
    const a = i * share + 4, b = a + share - 8, mid = i * share + share / 2, d = n === 1 ? 'M60 19A41 41 0 1 1 59.900 19' : `M${spot(a, 41)}A41 41 0 0 1 ${spot(b, 41)}`, [x, y] = spot(mid, 41).split(' '), [cx, cy] = spot(mid, 55).split(' ');
    const arc = svg('path', { class: 'arc', d }), label = svg('text', { x, y: Number(y) + 5 }), g = svg('g', { role: 'button', tabindex: 0 }, svg('path', { class: 'halo', d }), arc, label, svg('circle', { class: 'dot', cx, cy, r: 4 }));
    const go = () => { slot = i; render(); }; g.addEventListener('click', go); g.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); } });
    return { g, arc, label };
  });
  $('profiles').replaceChildren(el('span', {}, 'Select profile'), svg('svg', { viewBox: '0 0 120 120' }, ...ring.map(x => x.g)), el('small', { id: 'slotNote' }));
}
for (const b of $('tabs').children) b.onclick = () => { const was = tab; tab = b.dataset.tab; render(); if ((was === 'buttons') !== (tab === 'buttons')) view?.setView?.(tab === 'buttons' ? 'thumb' : 'home'); };
for (const b of $('layers').querySelectorAll('button')) b.onclick = () => { layer = b.dataset.layer; render(); };
$('layers').querySelector('i').onclick = () => { layer = layer === 'shift' ? 'normal' : 'shift'; render(); };

// ---- connection
/** The bar follows the real steps. Waiting for the mouse to settle is a known time, so the bar moves steadily through it. */
const loader = {
  show(title) { $('loadTitle').textContent = title; $('loadList').replaceChildren(...['Open', 'Wait'].map(t => el('li', {}, t))); $('start').hidden = true; $('load').hidden = false; $('loadSlow').hidden = true; this.to(0); clearTimeout(this.slow); this.slow = setTimeout(() => { $('loadSlow').hidden = false; }, 8000); },
  to(part, ms = 180) { const i = $('loadBar').firstElementChild; i.style.transitionDuration = `${part ? ms : 0}ms`; i.offsetWidth; i.style.width = `${part * 100}%`; if (!part) i.offsetWidth; /* empty it now, or the next step slides back from the last load */ $('loadBar').setAttribute('aria-valuenow', Math.round(part * 100)); },
  mark(n) { [...$('loadList').children].forEach((li, i) => { li.className = i < n ? 'done' : i === n ? 'now' : ''; }); },
  step(name, value, count = dev.profiles) {
    if (name === 'profile') while ($('loadList').children.length < 2 + count) $('loadList').append(el('li', {}, `Profile ${$('loadList').children.length - 1}`));
    const text = { open: 'Opening the connection…', settle: 'Waiting for the mouse to be ready…', status: 'Checking that the mouse is idle…', profile: `Reading profile ${value + 1} of ${count}…` }[name];
    $('loadStep').textContent = text; if (name === 'open') { this.to(.06); this.mark(0); } else if (name === 'settle') { this.to(.6, value); this.mark(1); } else if (name === 'status') this.to(.64); else { this.to(.66 + (value + 1) / count * .3); this.mark(2 + value); }
  },
  async finish(profiles) { profiles.forEach((p, i) => $('loadList').children[2 + i]?.style.setProperty('--c', visible(colorOf(p)))); this.mark(2 + profiles.length); this.to(1); $('loadStep').textContent = 'Done'; await new Promise(r => setTimeout(r, 450)); },
  hide() { clearTimeout(this.slow); $('load').hidden = true; },
};
const firefox = /Firefox\//.test(navigator.userAgent) && !/Android|Mobile/.test(navigator.userAgent);
function conn(text, bad = false) { $('conn').textContent = text; $('conn').classList.toggle('bad', bad); }
const idle = () => navigator.hid ? conn('Not connected') : conn('Can’t connect to a mouse in this browser', true);
async function attach(hid, isDemo = false, device = deviceFor(hid)) {
  if (connecting || mouse || !device) return;
  dev = device; picture(dev.model); connecting = true; conn('Reading the mouse…'); $('connect').disabled = $('demo').disabled = true; loader.show(isDemo ? `Loading a simulated ${dev.name}` : `Loading your ${dev.name}`);
  const m = dev.driver(hid, isDemo ? { settle: 900, quiet: 300 } : {});
  try {
    const step = (...a) => loader.step(...a); await m.open(step); const r = await m.readAll(step); await loader.finish(r.profiles);
    if (!m.hid.opened) throw new Error('it was unplugged');
    mouse = m; demo = isDemo; onMouse = r.profiles; edits = onMouse.map(p => p.clone()); active = slot = Math.max(0, Math.min(r.status.profile, edits.length - 1)); layer = 'normal'; sel = dev.id === 'g600' ? 8 : Math.max(0, dev.buttons.findIndex(b => b.zone === 'back' || b.zone === 'g4')); lightAt = 0; want = {}; if (tab === 'lighting' && !dev.lights.length) tab = 'buttons';
    buildRing(edits.length); $('deviceName').textContent = dev.name; $('about').hidden = dev.tested && !dev.notes.length; $('aboutList').replaceChildren(...[...(dev.tested ? [] : [`Support for the ${dev.name} is experimental: it was built from public documentation and hasn’t been tried on a real one.`]), ...dev.notes].map(t => el('li', {}, t)));
    if (!demo && !store.get(mine('original'))) store.set(mine('original'), saveBackup(dev, onMouse));
    if (r.status.mode === 'host') notice('Other software is controlling this mouse right now, so it isn’t using its stored profiles. Saving from here switches it back to them.');
    conn(demo ? `Simulated ${dev.name}. ${navigator.hid ? 'Nothing real is changed.' : 'This browser can’t connect to a real one.'}` : `${dev.name} connected`);
    loader.hide(); for (const id of ['editor', 'bar', 'tools', 'change']) $(id).hidden = false;
    render(); if (!demo) checkAfterReplug();
  } catch (e) {
    await m.close().catch(() => {}); loader.hide(); $('start').hidden = false; idle();
    notice(`Couldn’t read the mouse: ${e.message}. Close other mouse software, then try again. On Linux, check the permission steps below.`);
  } finally { connecting = false; $('connect').disabled = !navigator.hid; $('demo').disabled = false; }
}
/** Back to the start page, whatever the reason. */
function toStart() {
  stopCapture?.(); mouse = null; busy = false; view?.dispose(); view = viewKind = loading = null; $('leave').close(); $('first').close();
  $('start').hidden = false; for (const id of ['editor', 'bar', 'tools', 'change']) $(id).hidden = true; $('deviceName').textContent = 'Logitech G'; idle(); $('pick').value = dev.id;
}
async function changeMouse() { if (!mouse || busy) return; const m = mouse; toStart(); notice(''); $('connect').disabled = $('demo').disabled = true; await m.close().catch(() => {}); $('connect').disabled = !navigator.hid; $('demo').disabled = false; (navigator.hid ? $('connect') : $('pick')).focus(); }
$('change').onclick = () => { if (dirtySlots().length) $('leave').showModal(); else changeMouse(); };
$('leaveNo').onclick = () => $('leave').close(); $('leaveGo').onclick = changeMouse;
function detach() {
  if (!mouse) return; const lost = dirtySlots().length && !busy, cut = busy && !demo; toStart();
  notice(cut ? 'The mouse was unplugged while saving. Plug it back in and connect again in this same browser, so the page can check the profile and repair it if needed.' : lost ? 'The mouse was unplugged. Unsaved changes were dropped.' : 'The mouse was unplugged. Plug it back in to continue.');
}
async function repair(profile) {
  if (busy) return; const m = mouse; busy = true; notice(''); renderBar();
  try {
    await m.repair(profile, (t, part) => { status(`${t}… keep the mouse still and plugged in`); $('saveBar').firstElementChild.style.width = `${part * 100}%`; });
    const r = await m.readAll(); if (mouse !== m) return;
    onMouse = r.profiles; edits = onMouse.map(p => p.clone()); store.set(mine('written'), null);
    notice('Repaired. Unplug the mouse and plug it back in so it starts using the profile again.', { good: true });
  } catch (e) { if (mouse === m) notice(`The repair stopped: ${e.message}`); }
  finally { if (mouse === m) { busy = false; render(); } }
}
/** A read-back straight after writing can look fine when the stored copy isn't. Only a power cycle proves it. */
function checkAfterReplug() {
  const w = store.get(mine('written')), hurt = onMouse.findIndex(p => p.damaged); if (!w || (!w.replugged && hurt < 0)) return;
  let want; try { want = w.profiles.map(h => dev.parse(h)); if (want.length !== onMouse.length) throw 0; } catch { store.set(mine('written'), null); return; }
  if (hurt >= 0 && mouse.repair && !want[hurt].readOnly) { slot = hurt; render(); notice(`Profile ${hurt + 1} was left incomplete by an interrupted save. This browser still has what was being saved.`, { action: 'Repair it', run: () => repair(want[hurt]) }); return; }
  const bad = want.flatMap((p, i) => p.equals(onMouse[i]) ? [] : [i]);
  if (!bad.length) { store.set(mine('written'), null); notice('Confirmed: your saved profiles survived unplugging.', { good: true }); return; }
  notice(`Profile ${bad.map(i => i + 1).join(', ')} doesn’t match what was last saved. It may have been damaged, or changed by other software.`, { action: 'Load the saved version', run: () => { for (const i of bad) edits[i] = want[i].clone(); slot = bad[0]; store.set(mine('written'), null); notice('Loaded. Check it, then choose Save to mouse.'); render(); } });
}
$('connect').onclick = async () => {
  try { const d = (await navigator.hid.requestDevice({ filters: FILTERS })).find(deviceFor); if (d) { notice(''); await attach(d); } }
  catch (e) { notice(`Couldn’t connect: ${e.message}${firefox ? '. In Firefox, the WebHID add-on also needs its helper program installed and running.' : ''}`); }
};
/** The start and loading pages show the mouse in question. */
const picture = model => { for (const id of ['startPic', 'loadPic']) $(id).src = `img/${model}-home.webp`; };
$('pick').replaceChildren(...DEVICES.map(d => el('option', { value: d.id }, d.name))); $('pick').onchange = () => picture(DEVICES.find(d => d.id === $('pick').value).model);
$('demo').onclick = () => { const d = DEVICES.find(d => d.id === $('pick').value); notice(''); attach(d.simulate(), true, d); };
$('udev').textContent = udevCommand();
if (location.hash === '#linux') $('linux').open = true; addEventListener('hashchange', () => { if (location.hash === '#linux') $('linux').open = true; });
{ const id = new URLSearchParams(location.search).get('mouse'); if (DEVICES.some(d => d.id === id)) { $('pick').value = id; $('pick').onchange(); } } // the mouse pages link here with ?mouse=
$('copyUdev').onclick = async () => {
  try { await navigator.clipboard.writeText($('udev').textContent); $('copied').textContent = 'Copied'; }
  catch { getSelection().selectAllChildren($('udev')); $('copied').textContent = 'Couldn’t copy it for you. It’s selected, so press Ctrl+C.'; }
};
if (navigator.hid) {
  navigator.hid.addEventListener('disconnect', e => { if (mouse && !demo && e.device === mouse.hid) { const w = store.get(mine('written')); if (w) store.set(mine('written'), { ...w, replugged: true }); detach(); } });
  navigator.hid.addEventListener('connect', e => { if (deviceFor(e.device)) attach(e.device); });
  navigator.hid.getDevices().then(ds => { const d = ds.find(deviceFor); if (d) attach(d); });
} else {
  $('connect').disabled = true; $('connectRow').hidden = true; $('pickLabel').textContent = 'You can still try it with a pretend mouse:'; idle();
  $('cant').hidden = $(firefox ? 'firefox' : 'unsupported').hidden = false;
}
$('reload').onclick = () => location.reload();

// ---- saving and backups
function download() {
  const url = URL.createObjectURL(new Blob([saveBackup(dev, onMouse)], { type: 'application/json' }));
  el('a', { href: url, download: `${dev.id}-backup-${new Date().toISOString().slice(0, 19).replace(/:/g, '-')}.json` }).click(); setTimeout(() => URL.revokeObjectURL(url), 10000);
}
$('backup').onclick = download; $('restore').onclick = () => $('file').click();
$('file').onchange = async () => {
  const f = $('file').files[0]; $('file').value = ''; if (!f) return;
  try { edits = loadBackup(dev, await f.text(), onMouse); want = {}; render(); notice(dirtySlots().length ? 'Backup loaded. Choose Save to mouse to write it.' : 'That backup already matches the mouse.', { good: true }); } catch (e) { notice(e.message); }
};
$('discard').onclick = () => { want = {}; edits = onMouse.map(p => p.clone()); render(); };
$('save').onclick = () => { if (!demo && !store.get(mine('backedUp'))) { $('firstRisk').hidden = dev.tested; $('firstRisk').textContent = `Saving to a ${dev.name} hasn’t been tried on a real one yet. The page checks every step and stops if anything looks wrong, but a failed save could leave a profile damaged.`; $('first').showModal(); } else save(); };
$('firstNo').onclick = () => $('first').close();
$('firstGo').onclick = () => { download(); store.set(mine('backedUp'), true); $('first').close(); save(); };
async function save() {
  if (busy) return; const m = mouse; busy = true; notice(''); renderBar(); const total = dirtySlots().length; let done = 0; $('saveBar').firstElementChild.style.width = '0';
  try {
    // Leave the profile in use until last, so it is only switched away from once.
    for (const i of dirtySlots().sort((a, b) => (a === active) - (b === active))) {
      if (!demo) store.set(mine('written'), { profiles: onMouse.map((p, n) => (n === i ? edits[i] : p).toHex()), replugged: false });
      await m.save(edits[i], onMouse[i], (t, part) => { status(`${t}… keep the mouse still and plugged in`); $('saveBar').firstElementChild.style.width = `${(done + part) / total * 100}%`; }); done++;
      onMouse[i] = edits[i].clone();
    }
    notice(demo ? 'Saved to the simulated mouse.' : 'Saved. To confirm it was stored properly, unplug the mouse, wait a few seconds and plug it back in. This page will check it.', { good: true });
  } catch (e) { if (mouse === m) notice(`Save stopped: ${e.message}`); }
  finally { if (mouse === m) { busy = false; render(); } }
}
addEventListener('beforeunload', e => { if (mouse && !demo && (busy || dirtySlots().length)) e.preventDefault(); });
