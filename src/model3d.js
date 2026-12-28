// A mouse in 3D: a simple, boxy model in flat colours. The shapes are in models/.
import * as THREE from '../vendor/three.js';
import { splitLabel } from './protocol.js';

const { OrbitControls, RoomEnvironment } = THREE;

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
function grid(nu, nv, fn) {
  const pos = new Float32Array((nu + 1) * (nv + 1) * 3), idx = [], p = new THREE.Vector3();
  for (let i = 0, k = 0; i <= nu; i++) for (let j = 0; j <= nv; j++, k++) { fn(i / nu, j / nv, p); p.toArray(pos, k * 3); if (i < nu && j < nv) idx.push(k, k + nv + 1, k + 1, k + 1, k + nv + 1, k + nv + 2); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
}

/** The base: a glossy plate, two glide feet, a name plate and the sensor. */
function underside({ foot, plate: name, sensor, plateAt = name === 'G600' ? -17 : sensor - 20 }) {
  const g = new THREE.Group();
  const base = (t, k, out) => { const z = foot.z[0] + (foot.z[1] - foot.z[0]) * clamp(t), [l, r] = foot.at(z); return out.set(l + (r - l) * k, 0, z); }; // t from front to back, k from left to right
  const plate = (t0, t1, k, y, color, roughness) => g.add(new THREE.Mesh(grid(24, 6, (i, j, p) => { // a thin raised sheet with a softened rim
    const a = clamp((i * 24 - 1) / 22), b = clamp((j * 6 - 1) / 4), rim = i === 0 || j === 0 || i === 1 || j === 1; base(t0 + (t1 - t0) * a, .5 - (b - .5) * k, p); p.y = rim ? y + .4 : y;
  }), new THREE.MeshStandardMaterial({ color, roughness })));
  plate(.09, .93, .86, .45, 0x0d0e10, .28); plate(.11, .22, .81, .2, 0x16181a, .5); plate(.7, .86, .8, .2, 0x16181a, .5);
  const cv = document.createElement('canvas'); cv.width = 1024; cv.height = 288; const c = cv.getContext('2d');
  c.fillStyle = '#24272a'; c.fillRect(0, 0, 1024, 288); c.strokeStyle = '#08090a'; c.lineWidth = 14; c.strokeRect(0, 0, 1024, 288);
  c.strokeStyle = '#c4c8ca'; c.lineWidth = 15; c.lineJoin = 'round'; const w = 62, h = 96, y = 96; let x = 352; // plain squared lettering, drawn here
  if (name !== 'G600') { c.fillStyle = '#c4c8ca'; c.font = '600 130px system-ui, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(name, 512, 150, 900); } else { c.beginPath(); c.moveTo(x + w, y); c.lineTo(x, y); c.lineTo(x, y + h); c.lineTo(x + w, y + h); c.lineTo(x + w, y + h * .5); c.lineTo(x + w * .45, y + h * .5); x += 88;
  c.moveTo(x + w * .8, y); c.lineTo(x, y + h * .5); c.lineTo(x, y + h); c.lineTo(x + w, y + h); c.lineTo(x + w, y + h * .45); c.lineTo(x + 6, y + h * .45); x += 88; for (let k = 0; k < 2; k++, x += 88) c.rect(x, y, w, h); c.stroke(); }
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  const face = (geo, mat, px, py, pz) => { const m = new THREE.Mesh(geo, mat); m.matrixAutoUpdate = false; m.matrix.makeBasis(new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, 0, -1), new THREE.Vector3(0, -1, 0)).setPosition(px, py, pz); g.add(m); };
  face(new THREE.PlaneGeometry(48, 13.5), new THREE.MeshStandardMaterial({ map: tex, roughness: .8 }), 0, .38, plateAt);
  face(new THREE.PlaneGeometry(6.4, 9.4), new THREE.MeshStandardMaterial({ color: 0x232629, roughness: .3 }), 1, .38, sensor); face(new THREE.PlaneGeometry(5, 8), new THREE.MeshStandardMaterial({ color: 0x020203, roughness: .15 }), 1, .34, sensor);
  for (const [z, color] of [[sensor - 1.9, 0x5a2d78], [sensor + 2, 0x24282c]]) { const m = new THREE.Mesh(new THREE.SphereGeometry(1.6, 10, 6), new THREE.MeshStandardMaterial({ color, roughness: .08, metalness: .3 })); m.position.set(1, 1.2, z); g.add(m); }
  return g;
}

/** Leaves out points of a closed 2D outline that are doubled or lie on a straight line. */
const thin = points => { const p = points.filter((a, i) => { const b = points[(i + 1) % points.length]; return Math.hypot(a[0] - b[0], a[1] - b[1]) > 1; });
  return p.filter((b, i) => { const a = p.at(i - 1), c = p[(i + 1) % p.length], l = Math.hypot(c[0] - a[0], c[1] - a[1]); return l < 1 || Math.abs((c[0] - a[0]) * (b[1] - a[1]) - (c[1] - a[1]) * (b[0] - a[0])) / l > .12; }); };

/** A closed line through some corners, as evenly spaced points with slightly rounded corners. */
function evenly(corners, gap = .7) {
  const p = corners.filter((a, i) => { const b = corners[(i + 1) % corners.length]; return Math.hypot(...a.map((v, k) => v - b[k])) > .15; }).map(v => new THREE.Vector3(...v));
  let out = p.flatMap((a, i) => { const b = p[(i + 1) % p.length], n = Math.max(1, Math.round(a.distanceTo(b) / gap)); return [...Array(n)].map((_, k) => a.clone().lerp(b, k / n)); });
  for (let n = 0; n < 2; n++) out = out.map((a, i) => a.clone().multiplyScalar(2).add(out.at(i - 1)).add(out[(i + 1) % out.length]).multiplyScalar(.25));
  return out;
}
const GLOW = '#35e6e0', HALO = [[.3, 1, 0xd4fffd], [.62, .5, GLOW], [1.05, .26, GLOW], [1.6, .16, GLOW], [2.3, .1, GLOW], [3.2, .06, GLOW]]; // [radius in mm, strength, colour], a bright line inside ever fainter ones
const VIEWS = { under: [0, -240, -40], thumb: [-222, 56, 16], top: [-14, 240, 74], ring: [190, 150, 6], home: [-150, 135, -165] };

/** model: one of models/*.js. buttons: the device's buttons, whose `zone` names a zone of that model. */
export function createModel(host, { model, buttons, onSelect, onHover = () => {} }) {
  const TARGET = new THREE.Vector3(...model.target), zones = buttons.map(b => model.zones[b.zone] ?? null), wheelAt = buttons.findIndex(b => b.zone === 'wheel'), { wheel } = model;
  const viewFor = i => zones[i]?.view ?? 'top';
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true }); // throws when WebGL is missing
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.15;
  const canvas = renderer.domElement; canvas.tabIndex = 0; canvas.setAttribute('role', 'application');
  canvas.setAttribute('aria-label', '3D mouse. Use the left and right arrow keys to choose a button, or switch to the 2D view.'); host.append(canvas);

  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(30, 1, 10, 1200), pm = new THREE.PMREMGenerator(renderer);
  const envMap = pm.fromScene(new RoomEnvironment(), .04).texture; scene.environment = envMap; scene.environmentIntensity = .3; pm.dispose();
  const sun = new THREE.DirectionalLight(0xffffff, 3.2); sun.position.set(-90, 160, -110); const rim = new THREE.DirectionalLight(0xdfe9ff, 1); rim.position.set(120, 70, 150);
  const glow = new THREE.PointLight(0xffffff, 900, 90); glow.position.set(...model.padGlow ?? [0, 0, 0]); const below = new THREE.DirectionalLight(0xffffff, 1.8); below.position.set(40, -160, -60); scene.add(sun, rim, glow, below);

  const plain = color => new THREE.MeshStandardMaterial({ color, roughness: 1, metalness: 0, side: 2 }), solid = (geometry, color) => { const m = new THREE.Mesh(geometry, plain(color)); scene.add(m); return m; };
  const block = model.parts.map(([geometry, color]) => solid(geometry, color));
  scene.add(underside(model));

  const w = solid(new THREE.CylinderGeometry(wheel.radius, wheel.radius, wheel.width, 14), 0x1a1c1e); w.material.flatShading = true; w.geometry.rotateZ(Math.PI / 2); w.position.set(...wheel.position); w.rotation.x = .2;

  // ---- buttons
  const parts = zones.map((z, i) => { if (!z) return null;
    const mm = z.size, px = z.solid ? 22 : 13, cv = document.createElement('canvas');
    cv.width = Math.round(mm[0] * px); cv.height = Math.round(mm[1] * px);
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
    const mat = z.solid ? new THREE.MeshStandardMaterial({ color: model.keyColor ?? 0x2a2d30, roughness: 1, emissive: 0xffffff, emissiveMap: tex, vertexColors: !!z.geometry.attributes.color }) : new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
    const mesh = new THREE.Mesh(z.geometry, mat); mesh.userData.i = i; mesh.renderOrder = z.top ? 3 : 2; scene.add(mesh); return { ...z, i, mesh, mat, tex, cv };
  }).filter(Boolean);
  w.userData.i = wheelAt; const pick = [...parts.map(p => p.mesh), w, ...block];

  // ---- the glowing outlines: a strong one around the selected button, a softer one around the button under the pointer
  const rims = zones.map(z => z?.rim); if (wheelAt >= 0) rims[wheelAt] = wheel.rim; const tubes = [];
  const tubesFor = i => tubes[i] ??= (() => { const p = evenly(rims[i]), path = new THREE.CatmullRomCurve3(p, true), size = zones[i]?.top ? .45 : zones[i]?.solid && Math.min(...zones[i].size) < 9 ? .7 : 1; return HALO.map(([r]) => new THREE.TubeGeometry(path, p.length, r * size, 8, true)); })();
  const halo = power => HALO.map(([, strength, color], k) => { const m = new THREE.Mesh(undefined, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: strength * power, blending: 2, depthWrite: false, toneMapped: false })); m.renderOrder = 5 + k; m.visible = false; scene.add(m); return m; }); // blending 2: added to what is behind it
  const chosen = halo(.68), pointed = halo(.34), outline = (meshes, i) => meshes.forEach((m, k) => { m.visible = i >= 0 && labels; if (m.visible) m.geometry = tubesFor(i)[k]; });

  let data = null, hover = -1, labels = true;
  function fit(c, text, max, size, weight) { let s = size; do c.font = `${weight} ${s}px system-ui, sans-serif`; while (c.measureText(text).width > max && (s -= 2) > size * .5); if (c.measureText(text).width > max) { while (text.length > 2 && c.measureText(text + '…').width > max) text = text.slice(0, -1); text += '…'; } return text; }
  function paint(p) {
    const { cv, i } = p, c = cv.getContext('2d'), b = data?.buttons[i], on = data?.sel === i, hot = hover === i, W = cv.width, H = cv.height; c.clearRect(0, 0, W, H);
    if (p.solid) { c.fillStyle = '#000'; c.fillRect(0, 0, W, H); }
    if (labels && b) {
      const led = data.led;
      if (p.top) { c.fillStyle = '#56626a'; c.fillRect(0, 0, W, H); c.strokeStyle = '#8d9ba3'; c.lineWidth = 5; c.strokeRect(2.5, 2.5, W - 5, H - 5); } // the wheel-tilt arrows need to look like buttons
      if (on || hot) { c.globalAlpha = p.solid ? (on ? .16 : .08) : (on ? .12 : .06); c.fillStyle = GLOW; if (p.face) { c.globalAlpha *= .45; c.fillRect(0, 0, W, H); c.globalAlpha /= .45; c.beginPath(); p.face.forEach(([u, v]) => c.lineTo(u * W, (1 - v) * H)); c.fill(); } else c.fillRect(0, 0, W, H); c.globalAlpha = 1; }
      c.textAlign = 'center'; c.textBaseline = 'middle';
      if (p.top) { c.fillStyle = b.dirty ? '#f0b44c' : on || hot ? '#fff' : '#e6ebee'; c.font = `700 ${H * .85}px system-ui`; c.fillText(p.arrow, W / 2, H * .46); }
      else if (p.short) { c.fillStyle = on ? '#fff' : led; fit(c, b.id, W * .86, Math.min(H * .62, p.c[2] * 13), 700); c.fillText(b.id, W * p.c[0], H * (1 - p.c[1])); if (b.dirty) { c.fillStyle = '#f0b44c'; c.beginPath(); c.arc(W * .85, H * .2, Math.min(W, H) * .1, 0, 7); c.fill(); } }
      else {
        const unit = p.side ? p.c[2] * 22 : H, X = W * p.c[0], s = p.solid ? unit * (p.side ? .25 : .36) : 40, y = p.side ? H * (1 - p.c[1]) - unit * (splitLabel(b.text).length > 1 ? .22 : .15) : p.solid ? H * (splitLabel(b.text).length > 1 ? .26 : .33) : H * (p.labelY ?? .62), gap = p.solid ? unit * (p.side ? .27 : .36) : 44, room = p.side ? unit * .66 : W * .84;
        c.fillStyle = on ? '#fff' : led; let t = fit(c, b.id, room, s, 700); c.fillText(t, X, y);
        c.fillStyle = b.text === 'Unassigned' ? '#8b9298' : '#f1f3f4'; const rows = p.solid ? splitLabel(b.text) : [b.text];
        rows.forEach((line, n) => { t = fit(c, line, room, s * (rows.length > 1 ? .7 : .84), 500); c.fillText(t, X, y + gap * (rows.length > 1 ? .8 + n * .66 : 1)); });
        if (b.dirty) { c.fillStyle = '#f0b44c'; c.beginPath(); p.side ? c.arc(X + unit * .3, y - unit * .12, unit * .055, 0, 7) : c.arc(W * .87, H * (p.solid ? .17 : .12), p.solid ? H * .065 : 9, 0, 7); c.fill(); }
      }
    }
    p.tex.needsUpdate = true;
  }
  const paintAll = () => { parts.forEach(paint); w.material.emissive.set(data && (data.sel === wheelAt || hover === wheelAt) && labels ? GLOW : 0); w.material.emissiveIntensity = data?.sel === wheelAt ? .12 : .06; outline(chosen, data?.sel ?? -1); outline(pointed, hover === data?.sel ? -1 : hover); };

  // ---- camera and drawing
  const controls = new OrbitControls(camera, canvas); controls.target.copy(TARGET); controls.enablePan = false; controls.enableZoom = false; controls.minPolarAngle = .12; controls.maxPolarAngle = Math.PI - .12; controls.rotateSpeed = .8;
  canvas.style.touchAction = 'pan-y';
  const calm = matchMedia('(prefers-reduced-motion: reduce)'); let queued = 0, fly = null, dead = false, zoom = 1;
  // Seen from above the mouse is taller than it is from the side, so the camera backs off as it rises.
  let near = 0, far = 0; for (const [g] of model.parts) { const p = g.attributes.position; for (let i = 0; i < p.count; i++) { near = Math.min(near, p.getZ(i)); far = Math.max(far, p.getZ(i)); } } const reach = Math.max(1, (far - near) / 118); // longer mice are seen from further away
  const radius = phi => 196 * reach * zoom * (1 + .3 * Math.abs(Math.cos(phi)) ** 1.6);
  const place = v => { const s = new THREE.Spherical().setFromVector3(new THREE.Vector3(...v)); s.radius = radius(s.phi); return new THREE.Vector3().setFromSpherical(s).add(TARGET); };
  const keepDistance = () => { const s = new THREE.Spherical().setFromVector3(camera.position.clone().sub(TARGET)); s.radius = radius(s.phi); camera.position.setFromSpherical(s).add(TARGET); };
  function setView(name, jump) { const to = new THREE.Spherical().setFromVector3(place(VIEWS[name]).sub(TARGET)); if (jump || calm.matches) { camera.position.setFromSpherical(to).add(TARGET); controls.update(); draw(); return; }
    const from = new THREE.Spherical().setFromVector3(camera.position.clone().sub(TARGET)); let d = to.theta - from.theta; d -= Math.round(d / (2 * Math.PI)) * 2 * Math.PI; fly = { from, to, d, at: performance.now() }; draw(); }
  function frame(now) {
    queued = 0; if (dead) return; let again = false;
    if (fly) { const k = clamp((now - fly.at) / 600), e = 1 - (1 - k) ** 3, s = new THREE.Spherical(fly.from.radius + (fly.to.radius - fly.from.radius) * e, fly.from.phi + (fly.to.phi - fly.from.phi) * e, fly.from.theta + fly.d * e); camera.position.setFromSpherical(s).add(TARGET); camera.lookAt(TARGET); if (k < 1) again = true; else { fly = null; controls.update(); } }
    if (data) { // preview of the lighting effect
      let k = 1; const c = new THREE.Color(data.led); if (data.effect && !calm.matches) { const ph = now / 1000 / Math.max(data.duration, 1); if (data.effect === 1) k = .3 + .7 * (.5 + .5 * Math.cos(ph * 2 * Math.PI)); else c.setHSL(ph % 1, 1, .55); again = true; }
      glow.color.copy(c); glow.intensity = labels && model.padGlow ? 900 * k : 0; for (const p of parts) if (p.solid) p.mat.emissiveIntensity = .55 + .75 * k;
    }
    below.visible = camera.position.y <= 2; renderer.render(scene, camera); if (again) draw();
  }
  function draw() { if (!queued && !dead) queued = requestAnimationFrame(frame); }
  function resize() { const W = host.clientWidth, H = host.clientHeight; if (!W || !H) return; renderer.setSize(W, H, false); camera.aspect = W / H; const z = Math.max(1, 1.42 / camera.aspect); zoom = z; keepDistance(); camera.updateProjectionMatrix(); draw(); }
  const ro = new ResizeObserver(resize); setView(zones.some(z => z?.view === 'thumb') ? 'thumb' : 'home', true); resize(); ro.observe(host); controls.addEventListener('change', () => { if (!fly) keepDistance(); draw(); }); controls.addEventListener('start', () => { fly = null; });

  // ---- pointing
  const ray = new THREE.Raycaster(), at = new THREE.Vector2(); let down = null;
  const hit = e => { const r = canvas.getBoundingClientRect(); at.set((e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2); ray.setFromCamera(at, camera); return ray.intersectObjects(pick, false).sort((a, b) => a.distance - b.distance)[0]?.object.userData.i ?? -1; };
  const setHover = (i, e) => { if (i !== hover) { hover = i; canvas.style.cursor = i < 0 ? 'grab' : 'pointer'; paintAll(); draw(); } onHover(i, e); };
  canvas.addEventListener('pointerdown', e => { down = [e.clientX, e.clientY]; });
  canvas.addEventListener('pointermove', e => { if (e.buttons) { onHover(-1, e); return; } setHover(hit(e), e); });
  canvas.addEventListener('pointerleave', e => setHover(-1, e));
  canvas.addEventListener('pointerup', e => { if (down && Math.hypot(e.clientX - down[0], e.clientY - down[1]) < 5 && e.button === 0) { const i = hit(e); if (i >= 0) onSelect(i); } down = null; });
  canvas.addEventListener('keydown', e => { const s = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]; if (!s || !data) return; e.preventDefault(); const i = (data.sel + s + buttons.length) % buttons.length; onSelect(i); setView(viewFor(i)); });

  return {
    update(d) { data = d; paintAll(); draw(); }, setView,
    dispose() { dead = true; cancelAnimationFrame(queued); ro.disconnect(); controls.dispose(); scene.traverse(o => { o.geometry?.dispose(); o.material?.map?.dispose(); o.material?.dispose(); }); parts.forEach(p => p.tex.dispose()); tubes.flat().forEach(g => g?.dispose()); envMap.dispose(); renderer.dispose(); canvas.remove(); },
    /** Used by tools/render-picture.html to make the picture view: an image plus each button's outline in it. */
    snapshot(position, target, W, H, fov, up) {
      labels = false; below.visible = false; paintAll(); const cam = new THREE.PerspectiveCamera(fov, W / H, 10, 3000); cam.position.set(...position); cam.up.set(...(up ?? [0, position[0] ? 1 : 0, position[0] ? 0 : -1])); cam.lookAt(new THREE.Vector3(...target)); cam.updateMatrixWorld();
      parts.forEach(p => { if (!p.solid) p.mesh.visible = false; }); glow.intensity = 0; renderer.setPixelRatio(1); renderer.setSize(W, H, false); renderer.render(scene, cam); const image = canvas.toDataURL('image/webp', .92);
      const proj = v => { v.project(cam); return [Math.round((v.x + 1) / 2 * W * 10) / 10, Math.round((1 - v.y) / 2 * H * 10) / 10]; }, outlines = {};
      rims.forEach((rim, i) => { if (rim) outlines[buttons[i].zone] = thin(rim.map(v => proj(new THREE.Vector3(...v)))); });
      labels = true; parts.forEach(p => { p.mesh.visible = true; }); renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); resize(); paintAll(); return { image, outlines, W, H };
    },
  };
}
