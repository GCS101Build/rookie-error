// The 3D side of the game: the line-up of opponents, and the board when it tips out of flat.
import * as T from './three.js';

const FILES = 'abcdefgh';
const pos = s => [FILES.indexOf(s[0]) - 3.5, 4.5 - +s[1]]; // a1 sits front left
const ease = t => t < .5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
const out = t => 1 - (1 - t) ** 3;
const mixN = (a, b, t) => a + (b - a) * t;

/* ---------- materials: grain and veins are worked out from the shape, so there are no seams ---------- */
const NOISE = `
varying vec3 vObj;
float h3(vec3 p){p=fract(p*.3183+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float n3(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);
return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x),mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x),mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),f.x),f.y),f.z);}
float fbm(vec3 p){float a=.5,s=0.;for(int i=0;i<4;i++){s+=a*n3(p);p=p*2.03+7.1;a*=.5;}return s;}`;
function mat({ a, b, kind, rough = .35, metal = 0, coat = .6, env = 1, sheen }) {
  const m = new T.MeshPhysicalMaterial({ color: '#fff', roughness: rough, metalness: metal, clearcoat: coat, clearcoatRoughness: .16, envMapIntensity: env });
  if (sheen) { m.emissive = new T.Color(sheen); m.emissiveIntensity = 1; }
  const A = new T.Color(a), Bc = new T.Color(b || a);
  m.onBeforeCompile = s => {
    s.uniforms.cA = { value: A }; s.uniforms.cB = { value: Bc };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vObj;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvObj=position;');
    const pat = kind === 'wood' ? 'float w=fbm(vec3(vObj.x*4.+2.,vObj.y*1.2,vObj.z*4.));float f=fbm(vec3(vObj.x*46.,vObj.y*3.,vObj.z*46.));float r=.5+.5*sin(length(vObj.xz+vec2(.42,.13))*62.+w*13.);float k=clamp(r*r*.62+f*.55-.08,0.,1.);'
      : kind === 'marble' ? 'float w=fbm(vObj*3.2);float v=abs(fbm(vObj*2.3+w*1.6)-.47);float k=1.-smoothstep(.0,.075,v)*.85-.15*w;'
        : 'float k=fbm(vObj*2.)*.6;';
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 cA;uniform vec3 cB;' + NOISE)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${pat}\ndiffuseColor.rgb=mix(cA,cB,k);`);
    // a glow at the edges, for the glassy queen
    if (sheen) s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', 'float fr=pow(1.-abs(dot(normalize(vNormal),normalize(vViewPosition))),2.);totalEmissiveRadiance*=.015+fr*.3;');
  };
  m.customProgramCacheKey = () => kind + !!sheen;
  return m;
}
const SETS = {
  club: { w: { a: '#f3d9a8', b: '#d9ab6a', kind: 'wood', rough: .38 }, b: { a: '#3b241b', b: '#140b08', kind: 'wood', rough: .28 }, frame: '#4a2a18' },
  park: { w: { a: '#f7ecd0', b: '#efdfba', rough: .3 }, b: { a: '#b31b1d', b: '#8c1013', rough: .22, coat: 1 }, frame: '#22313c' },
  marble: { w: { a: '#f6f2ea', b: '#b9b2a6', kind: 'marble', rough: .2 }, b: { a: '#12503d', b: '#6fa08d', kind: 'marble', rough: .16 }, frame: '#e9e3d8' },
};
// the six opponents, each in its own material
const HEROES = [
  { k: 'p', a: '#efcf9a', b: '#c98f4c', kind: 'wood', rough: .36 },
  { k: 'n', a: '#4a2b1e', b: '#170c08', kind: 'wood', rough: .24, coat: 1 },
  { k: 'b', a: '#f5f1e9', b: '#9d968a', kind: 'marble', rough: .16, coat: 1 },
  { k: 'r', a: '#e07a4a', b: '#c25c34', metal: 1, rough: .28, coat: .2, env: 1.6 },
  { k: 'q', a: '#0b6b4c', b: '#074431', rough: .06, coat: 1, env: 2.2 },
  { k: 'k', a: '#ffd061', b: '#f0b53c', metal: 1, rough: .2, coat: .3, env: 1.7 },
];

export async function createStage(canvas) {
  const R = new T.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  R.toneMapping = T.NeutralToneMapping; R.toneMappingExposure = 1.05; R.shadowMap.enabled = true; R.shadowMap.type = T.PCFSoftShadowMap; R.setClearColor(0, 0);
  const raw = await (await fetch('pieces.json')).json(), GEO = {};
  const dec = (s, C) => new C(Uint8Array.from(atob(s), c => c.charCodeAt(0)).buffer);
  for (const k in raw) {
    const g = new T.BufferGeometry(), p = dec(raw[k].p, Int16Array), n = dec(raw[k].n, Int8Array);
    g.setAttribute('position', new T.BufferAttribute(Float32Array.from(p, v => v / 20000), 3)); g.setAttribute('normal', new T.BufferAttribute(Float32Array.from(n, v => v / 120), 3));
    g.setIndex(new T.BufferAttribute(dec(raw[k].i, Uint16Array), 1)); GEO[k] = g;
  }
  /* a photographer's room of softboxes, for reflections */
  const env = (() => {
    const s = new T.Scene(), box = (w, h, x, y, z, c, i) => { const m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ color: new T.Color(c).multiplyScalar(i), side: 2 })); m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m); };
    s.add(new T.Mesh(new T.SphereGeometry(20, 24, 12), new T.MeshBasicMaterial({ color: '#3a3733', side: 1 })));
    box(9, 5, -8, 7, 5, '#fff1dc', 11); box(5, 9, 5, 2, 11, '#ffe9cc', 1.6); box(5, 9, -6, 1, 10, '#fff', 1.1); box(3, 9, 9, 3, 2, '#dfeaff', 6); box(12, 3, 0, 10, -6, '#ffffff', 5); box(2, 8, -9, 1, -5, '#ffe2bd', 5); box(16, 16, 0, -10, 0, '#2a2018', 1);
    const g = new T.PMREMGenerator(R), t = g.fromScene(s, .02).texture; g.dispose(); return t;
  })();
  const blob = (() => { const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'), g = x.createRadialGradient(64, 64, 18, 64, 64, 64); g.addColorStop(0, 'rgba(0,0,0,.8)'); g.addColorStop(.55, 'rgba(0,0,0,.42)'); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(0, 0, 128, 128); return new T.CanvasTexture(c); })();
  const flatPlane = new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const cam = new T.PerspectiveCamera(30, 1, .1, 200);
  const mkScene = (key, x, y, z, half) => {
    const s = new T.Scene(); s.environment = env; s.environmentIntensity = .8;
    const l = new T.DirectionalLight('#fff0da', key); l.position.set(x, y, z); l.castShadow = true; l.shadow.mapSize.set(2048, 2048); l.shadow.radius = 5; l.shadow.bias = -.0004; l.shadow.normalBias = .02;
    Object.assign(l.shadow.camera, { left: -half, right: half, top: half, bottom: -half, near: 1, far: 40 }); s.add(l, l.target); s.key = l; return s;
  };

  /* ---------- the board ---------- */
  const S = mkScene(2.7, -6, 11, 5, 7.5), root = new T.Group(); S.add(root);
  const top = new T.MeshPhysicalMaterial({ roughness: .42, clearcoat: .35, clearcoatRoughness: .25, envMapIntensity: .8 });
  const slab = new T.Mesh(new T.PlaneGeometry(8, 8).rotateX(-Math.PI / 2), top); slab.receiveShadow = true; root.add(slab);
  const frameM = new T.MeshPhysicalMaterial({ roughness: .35, clearcoat: .5 });
  for (const [w, d, x, z] of [[9, .5, 0, 4.25], [9, .5, 0, -4.25], [.5, 8, 4.25, 0], [.5, 8, -4.25, 0], [9, 9, 0, 0]]) { const m = new T.Mesh(new T.BoxGeometry(w, w === d ? .3 : .42, d), frameM); m.position.set(x, w === d ? -.17 : -.19, z); m.receiveShadow = m.castShadow = true; root.add(m); }
  const floor = new T.Mesh(new T.PlaneGeometry(60, 60).rotateX(-Math.PI / 2), new T.ShadowMaterial({ opacity: .34 })); floor.position.y = -.41; floor.receiveShadow = true; root.add(floor);
  const MATS = {}, tex = {}; let look = 'club';
  const mats = l => MATS[l] || (MATS[l] = { w: mat(SETS[l].w), b: mat(SETS[l].b) });
  function setLook(l) {
    look = l; frameM.color.set(SETS[l].frame);
    if (!tex[l]) { tex[l] = new T.Texture(); tex[l].colorSpace = T.SRGBColorSpace; tex[l].anisotropy = 8; fetch(`img/${l}_board.webp`).then(r => r.blob()).then(b => { const i = new Image(), t = tex[l]; i.onload = () => { t.image = i; t.needsUpdate = true; top.needsUpdate = true; dirty = true; URL.revokeObjectURL(i.src); }; i.src = URL.createObjectURL(b); }); }
    top.map = tex[l]; top.needsUpdate = true; for (const m of men) m.mesh.material = mats(l)[m.c]; dirty = true;
  }
  const spot = new T.SpotLight('#fff0d8', 0, 0, .3, .8, 1.2); spot.castShadow = true; spot.shadow.mapSize.set(1024, 1024); spot.shadow.bias = -.0006; spot.shadow.normalBias = .02; spot.shadow.radius = 4; S.add(spot, spot.target);
  let house = 1; const lights = k => { house = k; S.key.intensity = mixN(.35, 2.7, k); S.environmentIntensity = mixN(.2, .8, k); spot.intensity = (1 - k) * 120; };
  let men = [], marks = [], dirty = true;
  function man(c, t, s) {
    const g = new T.Group(), mesh = new T.Mesh(GEO[t], mats(look)[c]); mesh.castShadow = mesh.receiveShadow = true;
    const sh = new T.Mesh(flatPlane, new T.MeshBasicMaterial({ map: blob, transparent: true, depthWrite: false })); sh.scale.setScalar(.98); sh.position.y = .004; sh.renderOrder = 1;
    const [x, z] = pos(s); g.position.set(x, 0, z); mesh.rotation.y = c === 'w' ? 0 : Math.PI; if (t === 'n') mesh.rotation.y += c === 'w' ? -.5 : -.5;
    g.add(mesh, sh); root.add(g); const m = { g, mesh, sh, c, t, s }; mesh.userData.m = m; return m;
  }
  function sync(list) { // list of {square,type,color}
    const old = men; men = [];
    for (const p of list) { const i = old.findIndex(m => m && m.s === p.square && m.t === p.type && m.c === p.color && !m.moved); if (i >= 0) { men.push(old[i]); old[i] = null; } else men.push(man(p.color, p.type, p.square)); }
    for (const m of old) if (m) { root.remove(m.g); m.sh.material.dispose(); } dirty = true;
  }
  function setMarks(o) { // {square: colour}, dots and rings for where a piece can go
    for (const m of marks) { root.remove(m); m.material.dispose(); } marks = [];
    for (const [s, c, kind] of o) {
      const [x, z] = pos(s), geo = kind === 'dot' ? DOT : kind === 'ring' ? RING : flatPlane, m = new T.Mesh(geo, new T.MeshBasicMaterial({ color: c, transparent: true, opacity: kind ? .62 : .5, depthWrite: false, toneMapped: false }));
      m.position.set(x, .006, z); m.renderOrder = 2; root.add(m); marks.push(m);
    } dirty = true;
  }
  const DOT = new T.CircleGeometry(.15, 32).rotateX(-Math.PI / 2), RING = new T.RingGeometry(.4, .48, 48).rotateX(-Math.PI / 2);
  // chips that fly when wood hits wood
  const N = 34, chips = new T.InstancedMesh(new T.BoxGeometry(.045, .02, .07), new T.MeshStandardMaterial({ roughness: .6 }), N); chips.castShadow = true; chips.visible = false; chips.frustumCulled = false; root.add(chips); let fly = [];

  /* ---------- the line-up ---------- */
  const H = mkScene(3.1, -4, 7, 5, 6), GAP = 1.3, heroes = HEROES.map((h, i) => {
    const g = new T.Group(), m = new T.Mesh(GEO[h.k], mat(h)); m.castShadow = m.receiveShadow = true; m.scale.set(1.12, 1.3, 1.12); m.position.y = .12; g.add(m);
    const tile = new T.Mesh(new T.CylinderGeometry(.56, .6, .12, 72), mat({ a: '#2b1a12', b: '#120a07', kind: 'wood', rough: .3 })); tile.position.y = .06; tile.castShadow = tile.receiveShadow = true; g.add(tile);
    const sh = new T.Mesh(flatPlane, new T.MeshBasicMaterial({ map: blob, transparent: true, depthWrite: false })); sh.scale.setScalar(1.9); sh.position.y = .002; g.add(sh);
    g.position.x = i * GAP; H.add(g); return { g, m, on: m.material };
  });
  const hidden = new T.MeshPhysicalMaterial({ color: '#0d0f0e', roughness: .5, clearcoat: .4, envMapIntensity: .35 });
  const hf = new T.Mesh(new T.PlaneGeometry(80, 40).rotateX(-Math.PI / 2), new T.ShadowMaterial({ opacity: .4 })); hf.receiveShadow = true; H.add(hf);
  let at = 0, want = 0, spin = 0;
  const lineup = open => heroes.forEach((h, i) => { h.m.material = i < open ? h.on : hidden; });

  /* ---------- camera ---------- */
  let rect = { x: 0, y: 0, w: 400, h: 400 }, W = 1, Hh = 1;
  const V = { x: 0, y: 0, z: 0, az: 0, el: Math.PI / 2, d: 20, f: 24, cx: 0, cy: 0, roll: 0 };
  function resize() { W = canvas.clientWidth || 1; Hh = canvas.clientHeight || 1; R.setPixelRatio(Math.min(devicePixelRatio || 1, 2)); R.setSize(W, Hh, false); cam.aspect = W / Hh; dirty = true; }
  function aim(v) {
    const c = Math.cos(v.el), s = Math.sin(v.el), sa = Math.sin(v.az), ca = Math.cos(v.az);
    cam.fov = v.f; cam.position.set(v.x + v.d * sa * c, v.y + v.d * s, v.z + v.d * ca * c); cam.up.set(-sa * s, c, -ca * s); cam.lookAt(v.x, v.y, v.z);
    cam.setViewOffset(W, Hh, W / 2 - v.cx, Hh / 2 - v.cy, W, Hh); cam.updateProjectionMatrix(); cam.updateMatrixWorld();
  }
  const tan = f => Math.tan(f * Math.PI / 360);
  const mid = () => ({ cx: rect.x + rect.w / 2, cy: rect.y + rect.h / 2 });
  const flat = flip => ({ x: 0, y: 0, z: 0, az: flip ? Math.PI : 0, el: Math.PI / 2, f: 24, d: 4 * Hh / rect.w / tan(24), ...mid() });
  function tilt(flip, el = .92, az = 0) { // the whole board, as if you were sat at it
    const v = { x: 0, y: .25, z: 0, az: (flip ? Math.PI : 0) + az, el, f: 30, d: 14, ...mid() }; let lo = 6, hi = 60;
    for (let i = 0; i < 18; i++) { v.d = (lo + hi) / 2; aim(v); let far = 0; for (const [x, z] of [[-4.02, -4.02], [4.02, -4.02], [-4.02, 4.02], [4.02, 4.02]]) { const p = new T.Vector3(x, 0, z).project(cam); far = Math.max(far, Math.abs((p.x * .5 + .5) * W - v.cx) / (rect.w / 2)); } far > 1 ? (lo = v.d) : (hi = v.d); }
    return v;
  }
  function closeUp(a, b, flip) { // low and close on b, side on to the attack, wherever fewest pieces are in the way
    const [ax, az] = pos(a), [bx, bz] = pos(b), dir = Math.atan2(bx - ax, bz - az), len = Math.hypot(bx - ax, bz - az), face = flip ? Math.PI : 0; let best = null;
    for (const o of [1.1, -1.1, 1.4, -1.4, 1.7, -1.7, .8, -.8, 2.1, -2.1, .5, -.5]) {
      const z = dir + o, sx = Math.sin(z), sz = Math.cos(z); let bad = (1 - Math.cos(z - face)) * .9 + Math.abs(Math.abs(o) - 1.2) * .3;
      for (const m of men) { if (m.s === a || m.s === b) continue; const [x, y] = pos(m.s), t = (x - bx) * sx + (y - bz) * sz, l = Math.abs((x - bx) * sz - (y - bz) * sx); if (t > .3 && l < .5 + t * .16) bad += (m.t === 'p' ? .7 : 1.3) * Math.max(.4, 2.4 - t * .28); }
      if (!best || bad < best.bad) best = { bad, z };
    }
    const wide = Math.min(5.6, Math.max(2.9, len * .62 + 1.6)), f = 30, k = .16;
    return { x: mixN(bx, ax, k * Math.min(1, 2.4 / len)), y: .3, z: mixN(bz, az, k * Math.min(1, 2.4 / len)), az: near(best.z, V.az), el: Math.min(.82, .38 + best.bad * .07), f, d: wide / (2 * tan(f) * Math.min(1.25, W / Hh)), cx: W / 2, cy: Hh * (W > Hh ? .5 : .42) };
  }
  const near = (a, b) => b + Math.atan2(Math.sin(a - b), Math.cos(a - b)); // the short way round
  let gapT = 90, gapB = 0; const TALL = [1.08, 1.32, 1.32, 1.2, 1.32, 1.42]; // how high each one stands, plinth included
  function hall() {
    const f = 26, el = .13; if (W > Hh) return { x: at * GAP - .9, y: .7, z: 0, az: 0, el, f, d: 4.6 / (2 * tan(f) * (W / Hh)), cx: W / 2, cy: Hh * .47 };
    // stand the plinth just above the name, and make the piece as big as the space allows
    const i = Math.max(0, Math.min(5, at)), a = Math.floor(i), h = mixN(TALL[a], TALL[Math.min(5, a + 1)], i - a), bot = gapB || Hh * .6, k = Math.min(W / 1.46, (bot - gapT - 26) / (h + .1)), y = .7;
    return { x: at * GAP, y, z: 0, az: 0, el, f, d: Hh / k / (2 * tan(f)), cx: W / 2, cy: bot - 14 - (y * Math.cos(el) + .6 * Math.sin(el)) * k };
  }

  /* ---------- time ---------- */
  let anims = [], mode = 'off', shake = 0, clock = 0, raf = 0, tape = null;
  const run = (ms, fn, e = ease) => new Promise(done => anims.push({ t: 0, ms, fn, e, done }));
  const go = (to, ms = 900, e) => { const a = { ...V }; if ('az' in to) to = { ...to, az: near(to.az, V.az) }; return run(ms, t => { for (const k in to) V[k] = mixN(a[k], to[k], t); }, e); };
  function step(ms) {
    clock += ms; const s = ms / 1000;
    for (const a of anims.slice()) { a.t = Math.min(1, a.t + ms / a.ms); a.fn(a.e(a.t)); if (a.t >= 1) { anims.splice(anims.indexOf(a), 1); a.done(); } dirty = true; }
    if (fly.length) {
      const M = new T.Matrix4(), q = new T.Quaternion(), e = new T.Euler(), one = new T.Vector3(1, 1, 1);
      fly.forEach((c, i) => { c.v.y -= 9 * s; c.p.addScaledVector(c.v, s); if (c.p.y < .02) { c.p.y = .02; c.v.multiplyScalar(.35); c.v.y *= -.6; c.r *= .5; } c.a += c.r * s; q.setFromEuler(e.set(c.a, c.a * .7, i)); chips.setMatrixAt(i, M.compose(c.p, q, one)); });
      chips.instanceMatrix.needsUpdate = true; dirty = true;
    }
    if (mode === 'hall') { at += (want - at) * Math.min(1, s * 9); spin += s * .45; heroes.forEach((h, i) => { h.m.rotation.y = spin + i * .6; h.g.position.x = i * GAP - (W > Hh ? 3.2 * Math.max(0, Math.min(1, at - i)) : 0); }); /* on a wide screen, the ones already passed step aside for the name */ H.key.position.set(at * GAP - 4, 7, 5); H.key.target.position.set(at * GAP, 0, 0); Object.assign(V, hall()); dirty = true; }
    if (shake > .001) { shake *= Math.exp(-s * 7); dirty = true; }
    if (tape) tape.push(men.filter(m => m.moved).map(m => [m, m.g.position.clone(), m.mesh.quaternion.clone(), m.sh.material.opacity]));
  }
  function draw() {
    if (!dirty) return; dirty = false;
    if (shake > .001) { const v = { ...V }; v.x += Math.sin(clock * .09) * shake; v.y += Math.cos(clock * .13) * shake; aim(v); } else aim(V);
    R.render(mode === 'hall' ? H : S, cam);
  }
  let then = 0; const loop = t => { raf = requestAnimationFrame(loop); const ms = Math.min(50, t - then || 16); then = t; step(ms); draw(); };
  const start = m => { mode = m; dirty = true; if (!raf && !api.manual) { then = performance.now(); raf = requestAnimationFrame(loop); } };
  const stop = () => { cancelAnimationFrame(raf); raf = 0; mode = 'off'; };

  /* ---------- pieces on the move ---------- */
  function hop(m, to, ms, high) { const [x, z] = pos(to), a = m.g.position.clone(); m.moved = true; return run(ms, t => { m.g.position.set(mixN(a.x, x, t), Math.sin(Math.PI * t) * high, mixN(a.z, z, t)); m.sh.material.opacity = 1 - Math.sin(Math.PI * t) * .75; }).then(() => { m.s = to; }); }
  function fall(m, dx, dz, ms = 950, push = .72) { // tips over its own foot, skids, and settles on its side
    m.moved = true; const l = Math.hypot(dx, dz) || 1, ax = new T.Vector3(dz / l, 0, -dx / l), q0 = m.mesh.quaternion.clone(), p0 = m.g.position.clone(), q = new T.Quaternion(), foot = .3;
    return run(ms, t => {
      const f = Math.min(1, t * 1.9), a = Math.PI / 2 * (f * f) - (t > .53 ? Math.sin((t - .53) / .47 * Math.PI) * .13 * (1 - t) * 2 : 0), roll = Math.max(0, t - .5) * 1.1;
      m.mesh.quaternion.copy(q0).premultiply(q.setFromAxisAngle(ax, a)); const s = out(t) * push;
      m.g.position.set(p0.x + dx / l * (s + Math.sin(a) * .1), Math.sin(a) * foot, p0.z + dz / l * (s + Math.sin(a) * .1)); m.mesh.rotateY(roll); m.sh.material.opacity = 1 - f * .8;
    }, x => x);
  }
  function burst(s, dx, dz, c) {
    const [x, z] = pos(s), l = Math.hypot(dx, dz) || 1; chips.material.color.set(SETS[look][c].a); chips.visible = true;
    fly = Array.from({ length: N }, () => ({ p: new T.Vector3(x, .25 + Math.random() * .3, z), v: new T.Vector3(dx / l * 1.8 + (Math.random() - .5) * 3, 1.5 + Math.random() * 2.4, dz / l * 1.8 + (Math.random() - .5) * 3), a: Math.random() * 6, r: (Math.random() - .5) * 26 }));
  }
  // one move, as chess.js describes it; onHit fires as wood meets wood
  async function strike(m, onHit, slow = 1) {
    const [ax, az] = pos(m.from), [bx, bz] = pos(m.to), a = men.find(x => x.s === m.from && !x.dead), vs = m.flags && m.flags.includes('e') ? m.to[0] + m.from[1] : m.to, v = m.captured && men.find(x => x.s === vs && x !== a), len = Math.hypot(bx - ax, bz - az);
    if (!a) return; const ms = (330 + len * 90) * slow, go = hop(a, m.to, ms, m.piece === 'n' ? .95 : v ? .42 : .16);
    if (v) { await new Promise(r => run(ms * .8, () => {}, x => x).then(r)); v.dead = true; v.s = '-'; shake = .11; burst(vs, bx - ax, bz - az, v.c); onHit && onHit(true); if (tape) { const x0 = V.x, z0 = V.z, y0 = V.y; run(900, t => { V.x = mixN(x0, bx + (bx - ax) / len * .55, t); V.z = mixN(z0, bz + (bz - az) / len * .55, t); V.y = mixN(y0, .15, t); }, out); } await Promise.all([go, fall(v, bx - ax, bz - az)]); } else { await go; onHit && onHit(false); }
    if (m.flags && /[kq]/.test(m.flags)) { const r = m.to[1], k = m.flags.includes('k'), rk = men.find(x => x.s === (k ? 'h' : 'a') + r); if (rk) await hop(rk, (k ? 'f' : 'd') + r, 300, .2); }
  }
  async function rewind(ms = 720) {
    const tp = tape || []; tape = null; anims = []; fly = []; chips.visible = false;
    await run(ms, t => { const f = tp[Math.floor((1 - t) * (tp.length - 1))]; if (f) for (const [m, p, q, o] of f) { m.g.position.copy(p); m.mesh.quaternion.copy(q); m.sh.material.opacity = o; } }, x => x);
    for (const m of men) { m.moved = m.dead = false; }
  }
  const ray = new T.Raycaster();
  function hit(px, py) { // which square is under this point: pieces first, then the board
    aim(V); ray.setFromCamera(new T.Vector2(px / W * 2 - 1, 1 - py / Hh * 2), cam); const m = ray.intersectObjects(men.filter(x => !x.dead).map(x => x.mesh))[0]; if (m) return m.object.userData.m.s;
    const p = new T.Vector3(); if (!ray.ray.intersectPlane(new T.Plane(new T.Vector3(0, 1, 0), 0), p) || Math.abs(p.x) > 4 || Math.abs(p.z) > 4) return null; return FILES[Math.floor(p.x + 4)] + (8 - Math.floor(p.z + 4));
  }
  const api = {
    dim(s, ms = 900) { const [x, z] = pos(s), a = house; spot.position.set(x - 3, 9, z + 3); spot.target.position.set(x, 0, z); return run(ms, t => lights(mixN(a, 0, t))); }, undim(ms = 700) { const a = house; return run(ms, t => lights(mixN(a, 1, t))); },
    manual: false, V, resize, setLook, sync, setMarks, strike, rewind, hit, lineup, stop, step, draw, go, run,
    record() { tape = []; for (const m of men) m.moved = false; },
    place(r) { rect = r; }, room(a, b) { gapT = a; gapB = b; dirty = true; }, touch() { dirty = true; },
    hall() { chips.visible = false; start('hall'); }, pickHero(i, now) { want = i; if (now) at = i; }, drift(d) { want = d; },
    fromFlat(flip) { anims = []; lights(1); Object.assign(V, flat(flip)); fly = []; chips.visible = false; start('board'); }, flat, tilt, closeUp,
    async topple(s, flip) { const k = men.find(m => m.s === s); if (!k) return; const [x, z] = pos(s), dz = flip ? -1 : 1; await go({ x, y: .3, z, az: V.az + .5, el: .72, d: 4.2 / (2 * tan(30) * Math.min(1.25, W / Hh)), f: 30, cx: W / 2, cy: Hh * .42 }, 1300); await fall(k, .5, dz * .6, 1500, .35); },
    orbit() { const a = V.az; return run(26000, t => { V.az = a + t * 1.5; }, x => x); }, calm() { anims = []; },
  };
  resize(); setLook('club'); return api;
}
