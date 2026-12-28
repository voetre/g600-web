// The simple view: two still pictures with a real, focusable button over each mouse button.
import { splitLabel } from './protocol.js';
const NS = 'http://www.w3.org/2000/svg';
const S = (tag, at = {}, ...kids) => { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(at)) e.setAttribute(k, v); e.append(...kids); return e; };
/** Labels go beside the picture, split left and right in the order the buttons sit, so their lines don't cross. The G600's order was picked by hand. */
function callouts(outlines, W, H) {
  if (outlines.b0) return { left: ['wheel', 'b3', 'b0', 'b7'], right: ['b4', 'b1', 'b5', 'b6'], rows: () => [150, 270, 390, 510] };
  const spots = Object.entries(outlines).map(([z, pts]) => ({ z, at: middle(pts) })).sort((a, b) => a.at[0] - b.at[0]), half = Math.ceil(spots.length / 2), down = (a, b) => a.at[1] - b.at[1];
  return { left: spots.slice(0, half).sort(down).map(s => s.z), right: spots.slice(half).sort(down).map(s => s.z), rows: n => { const gap = Math.min(120, (H - 160) / Math.max(1, n - 1)); return [...Array(n).keys()].map(i => 130 + i * gap); } };
}
const middle = p => [0, 1].map(k => (Math.min(...p.map(q => q[k])) + Math.max(...p.map(q => q[k]))) / 2);

export function createPicture(host, { model, zones: ZONES, buttons: all, onSelect }) {
  const root = document.createElement('div'); root.className = 'pictures'; const items = [];
  const picture = (name, label) => {
    const { W, H, outlines } = ZONES[name], used = Object.entries(outlines).filter(([zone]) => all.some(b => b.zone === zone)); if (!used.length) return;
    const pad = name === 'side' && Boolean(outlines.b8), own = callouts(outlines, W, H), order = used.map(([z, pts]) => [z, middle(pts)[0]]).sort((a, b) => a[1] - b[1]).map(x => x[0]), svg = S('svg', { viewBox: `0 0 ${W} ${H}`, role: 'group', 'aria-label': label });
    const img = S('image', { href: `img/${model}-${name}.webp`, width: W, height: H }); svg.append(img); root.append(svg);
    for (const [zone, pts] of used) {
      const i = all.findIndex(b => b.zone === zone), g = S('g', { class: 'zone', tabindex: 0, role: 'button' }), title = S('title'); g.append(title);
      const pick = () => onSelect(i); g.addEventListener('click', pick); g.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(); } });
      const [x, y] = middle(pts), points = pts.map(p => p.join()).join(' '), shape = S('polygon', { points }), edge = S('polygon', { class: 'edge', points }), id = S('text', { class: 'id' }), lines = S('g', { class: 'does' }), dot = S('circle', { class: 'dot', r: 6 });
      const tilt = name === 'top' && /tilt (left|right)/.exec(all[i].name)?.[1]; let at;
      if (pad) { if ([8, 10, 17, 19].includes(i)) at = { x: x + (i < 12 ? 9 : -9), y: y + (i % 3 === 2 ? -3 : 6), w: 84 }; else at = { x, y, w: 92 }; dot.setAttribute('cx', x + 36); dot.setAttribute('cy', y - 28); }
      else if (name === 'side') { // a row of labels underneath
        const tx = W / 2 + (order.indexOf(zone) - (order.length - 1) / 2) * 184, ty = H - 46;
        g.append(S('rect', { class: 'tag', x: tx - 86, y: ty - 34, width: 172, height: 68, rx: 8 }), S('polyline', { class: 'lead', points: `${tx},${ty - 34} ${tx},${ty - 54} ${x},${y}` }), S('circle', { class: 'pin', cx: x, cy: y, r: 4 }));
        at = { x: tx, y: ty, w: 156 }; dot.setAttribute('cx', tx + 72); dot.setAttribute('cy', ty - 20);
      } else {
        const lft = own.left.includes(zone), list = lft ? own.left : own.right, row = own.rows(list.length)[list.indexOf(zone)], ex = lft ? 178 : W - 178;
        g.append(S('rect', { class: 'tag', x: lft ? 8 : W - 180, y: row - 34, width: 172, height: 68, rx: 8 }), S('polyline', { class: 'lead', points: `${ex},${row} ${lft ? ex + 24 : ex - 24},${row} ${tilt ? (lft ? Math.min : Math.max)(...pts.map(p => p[0])) : x},${y}` }));
        if (tilt) { // the wheel's left and right clicks have nothing to see on the mouse itself, so draw them as buttons
          const s = tilt === 'left' ? 1 : -1, h = Math.min(...[0, 1].map(k => Math.max(...pts.map(p => p[k])) - Math.min(...pts.map(p => p[k])))) * .24;
          g.append(S('polygon', { class: 'tilt', points }), S('polyline', { class: 'arrow', points: `${x + s * h * .6},${y - h * 1.2} ${x - s * h * .6},${y} ${x + s * h * .6},${y + h * 1.2}` }));
        } else g.append(S('circle', { class: 'pin', cx: x, cy: y, r: 4 }));
        at = { x: lft ? 94 : W - 94, y: row, w: 156 }; dot.setAttribute('cx', lft ? 166 : W - 22); dot.setAttribute('cy', row - 20);
      }
      g.append(shape, edge, id, lines, dot); svg.append(g); items[i] = { g, title, id, lines, at, side: pad };
    }
  };
  picture('side', 'Thumb pad'); picture('top', 'Top of the mouse'); host.append(root);
  return {
    update({ buttons, sel }) {
      buttons.forEach((b, i) => {
        if (!items[i]) return;
        const { g, title, id, lines, at, side } = items[i], rows = side ? splitLabel(b.text) : [b.text], step = 20;
        g.classList.toggle('dirty', b.dirty); g.classList.toggle('none', b.text === 'Unassigned'); g.setAttribute('aria-pressed', i === sel);
        g.setAttribute('aria-label', `${b.id}, ${b.name}: ${b.text}`); title.textContent = `${b.name}: ${b.text}`;
        const y0 = at.y - (rows.length - 1) * step / 2 - 5; id.textContent = b.id; id.setAttribute('x', at.x); id.setAttribute('y', y0);
        lines.replaceChildren(...rows.map((t, n) => { const e = S('text', { x: at.x, y: y0 + 22 + n * step }); e.textContent = t; return e; }));
        for (const e of lines.children) if (e.getComputedTextLength() > at.w) { e.setAttribute('textLength', at.w); e.setAttribute('lengthAdjust', 'spacingAndGlyphs'); }
      });
    },
    dispose() { root.remove(); },
  };
}
