import { Chess } from './chess.js';
import { Engine, explain, judge, win, uci, other, NAME, TYPES, ROOKIE, material, settle, opponentPlan, opponentPick, prize } from './coach.js';

const $ = id => document.getElementById(id);
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids.filter(k => k != null)); return e; };
const wait = ms => new Promise(r => setTimeout(r, ms));
const START = new Chess().fen(), DAY = 864e5;
const STOP = 15;            // winning chances lost before a slip counts as a rookie error
const GAPS = [1, 3, 7, 21]; // days until a solved mistake comes back
const REWINDS = 1; // one second chance a game

/* ---------- who you play ---------- */
const FOES = [ // name, strength, chess set, home screen colour: always dark enough for cream lettering
  ['The Pawn', 400, 'club', '#17573f'], ['The Knight', 575, 'club', '#9c3a22'], ['The Bishop', 775, 'park', '#1b4f6b'],
  ['The Rook', 1025, 'park', '#7d5412'], ['The Queen', 1300, 'marble', '#5e1f3a'], ['The King', 1500, 'royal', '#1f5f5a'],
];
const the = i => FOES[i][0].replace('The', 'the');
const INK = { club: ['#4b2a18', '#efd3a0'], marble: ['#2f5f4f', '#f6f2ea'], park: ['#3c5463', '#f3ead3'], royal: ['#fff6da', '#efdca8'] };

/* ---------- saved progress ---------- */
const KEY = 'rookie.v2';
const fresh = () => ({ v: 2, at: 0, pr: 600, beat: [0, 0, 0, 0, 0, 0], tally: null, games: [], mist: [], seen: [], cur: null, sound: true, three: false });
let S = fresh();
try { const s = JSON.parse(localStorage.getItem(KEY)); if (s && s.v === 2) S = { ...fresh(), ...s }; } catch {}
let remote = null, saveT = 0, writing = false, dirty = false;
function save() { S.at = Date.now(); try { localStorage.setItem(KEY, JSON.stringify(S)); } catch {} dirty = true; clearTimeout(saveT); saveT = setTimeout(push, 1500); }
async function push() { if (!remote || writing || !dirty) return; writing = true; dirty = false; try { await remote.set({ json: JSON.stringify(S), at: S.at }); } catch {} writing = false; if (dirty) setTimeout(push, 1500); }
async function link() {
  try {
    const [db, user] = await Promise.all([claude.use('db'), claude.use('user')]); if (!db || !user) return; const id = await user.id(); if (!id) return;
    const doc = db.doc(`data/users/${id}/progress`), snap = await doc.get();
    if (snap.exists) { const d = snap.data(); if (d.at > S.at) { S = { ...fresh(), ...JSON.parse(d.json) }; try { localStorage.setItem(KEY, JSON.stringify(S)); } catch {} if (!$('home').hidden) home(); } }
    else if (snap.metadata && snap.metadata.fromCache) return;
    remote = doc; if (S.at && !(snap.exists && snap.data().at >= S.at)) { dirty = true; push(); }
  } catch {}
}

/* ---------- sound: wood on wood, made on the spot ---------- */
let ac = null; addEventListener('pointerdown', () => { try { ac = ac || new AudioContext(); if (ac.state === 'suspended') ac.resume(); } catch {} }, true);
function tone(f, ms, v = .2, type = 'sine', to = f, at = 0) { if (!ac || !S.sound) return; const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime + at; o.type = type; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(to, t + ms / 1000); g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(.0008, t + ms / 1000); o.connect(g).connect(ac.destination); o.start(t); o.stop(t + ms / 1000); }
function hiss(ms, v, f, q = 1, to = f) { if (!ac || !S.sound) return; const n = ac.sampleRate * ms / 1000 | 0, b = ac.createBuffer(1, n, ac.sampleRate), d = b.getChannelData(0); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n) ** 3; const s = ac.createBufferSource(), k = ac.createBiquadFilter(), g = ac.createGain(); s.buffer = b; k.type = 'bandpass'; k.Q.value = q; k.frequency.setValueAtTime(f, ac.currentTime); k.frequency.exponentialRampToValueAtTime(to, ac.currentTime + ms / 1000); g.gain.value = v; s.connect(k).connect(g).connect(ac.destination); s.start(); }
const snd = {
  move() { hiss(45, .8, 1500, 1.4); tone(210, 70, .16, 'sine', 130); }, take() { hiss(80, 1.3, 1100, 1.1); tone(170, 130, .32, 'sine', 80); },
  smash() { hiss(260, 1.8, 900, .7, 300); tone(120, 340, .5, 'sine', 42); tone(330, 90, .15, 'triangle', 160); }, tape() { hiss(720, .5, 500, 3, 4200); tone(180, 700, .06, 'sawtooth', 900); },
  good() { [523, 659, 784].forEach((f, i) => tone(f, 420, .13, 'sine', f, i * .07)); }, win() { [392, 523, 659, 784, 1047].forEach((f, i) => tone(f, 700, .15, 'sine', f, i * .11)); }, lose() { [330, 262, 196].forEach((f, i) => tone(f, 600, .14, 'sine', f, i * .2)); },
};

/* ---------- look ---------- */
let look = 'club', stage = null, three = false;
const img = p => `img/${look}_${p}.webp`;
function dress(l) { look = l; const d = document.documentElement; d.dataset.look = l; d.style.setProperty('--wood', `url(img/${l}_board.webp)`); for (const c of 'wb') for (const p of 'PNBRQK') new Image().src = img(c + p); layout(); if (stage) stage.setLook(l); }

/* ---------- board ---------- */
const FILES = 'abcdefgh';
const B = { fen: START, flip: false, mover: null, onMove: null, last: [], marks: {}, arrows: [], sel: null, legal: [], els: [] };
const sqs = {};
for (let i = 0; i < 64; i++) { const b = el('button', { className: 'sq' }); b.onclick = e => { if (e.detail === 0) tap(b.dataset.s); }; $('sqs').append(b); }
$('sqs').onkeydown = e => {
  const d = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -8, ArrowDown: 8 }[e.key]; if (!d) return; e.preventDefault();
  const a = [...$('sqs').children], i = a.indexOf(document.activeElement) + d; if (a[i]) a[i].focus();
};
const xy = s => { const x = FILES.indexOf(s[0]), y = 8 - s[1]; return B.flip ? [7 - x, 7 - y] : [x, y]; };
const at = (x, y) => B.flip ? FILES[7 - x] + (y + 1) : FILES[x] + (8 - y);
function layout() {
  [...$('sqs').children].forEach((b, i) => {
    const x = i % 8, y = i >> 3, s = at(x, y); b.dataset.s = s; sqs[s] = b; b.style.left = x * 12.5 + '%'; b.style.top = y * 12.5 + '%';
    const dark = (FILES.indexOf(s[0]) + +s[1]) % 2 === 1; b.style.setProperty('--co', INK[look][dark ? 1 : 0]);
    if (x === 0) b.dataset.r = s[1]; else delete b.dataset.r; if (y === 7) b.dataset.f = s[0]; else delete b.dataset.f;
  });
}
const place = (e, s) => { const [x, y] = xy(s); e.style.transform = `translate(${x * 100}%,${y * 100}%)`; e.style.zIndex = 10 + y; e._s = s; };
function show(o = {}) {
  const flip = B.flip; Object.assign(B, { marks: {}, arrows: [], sel: null }, o);
  if (flip !== B.flip || !sqs.a1 || o.relay) layout();
  const g = new Chess(B.fen, { skipValidation: true }), want = g.board().flat().filter(Boolean), old = B.els.slice(), next = [];
  const take = f => { const i = old.findIndex(f); return i < 0 ? null : old.splice(i, 1)[0]; };
  const left = [];
  for (const p of want) { const k = p.color + p.type.toUpperCase(), e = take(e => e._k === k && e._s === p.square); e ? next.push(e) : left.push([k, p.square]); }
  for (const [k, s] of left) {
    const e = take(e => e._k === k && s === B.last[1] && e._s === B.last[0]) || take(e => e._k === k) || el('div', { className: 'pc' }, el('img', { alt: '', draggable: false }));
    if (e._k !== k) { e._k = k; } if (!e.isConnected) { e.style.transition = 'none'; $('pcs').append(e); requestAnimationFrame(() => (e.style.transition = '')); }
    e._n = s; next.push(e);
  }
  old.forEach(e => e.remove());
  for (const e of next) { const u = img(e._k), i = e.firstChild; if (i.getAttribute('src') !== u) i.src = u; e.classList.remove('drag'); place(e, e._n || e._s); e._n = null; }
  B.els = next; B.g = g; if (three) in3D(o.mv); paint(); took(g);
}
function paint() {
  if (three) marks3D();
  const chk = B.g.inCheck() ? B.g.findPiece({ type: 'k', color: B.g.turn() })[0] : null;
  for (const s in sqs) {
    const p = B.g.get(s); sqs[s].className = 'sq' + (B.last.includes(s) ? ' last' : '') + (B.sel === s ? ' sel' : '') + (s === chk ? ' chk' : '') + (B.marks[s] ? ' ' + B.marks[s] : '');
    sqs[s].ariaLabel = s + (p ? `, ${p.color === 'w' ? 'white' : 'black'} ${NAME[p.type]}` : '');
  }
  $('dots').replaceChildren(...(B.sel ? B.legal : []).filter((m, i, a) => a.findIndex(n => n.to === m.to) === i).map(m => { const [x, y] = xy(m.to), i = el('i', { className: m.captured ? 'x' : '' }); i.style.left = x * 12.5 + '%'; i.style.top = y * 12.5 + '%'; return i; }));
  const R = $('board').clientHeight / $('board').clientWidth || 1; $('arr').setAttribute('viewBox', `0 0 8 ${8 * R}`);
  $('arr').innerHTML = B.arrows.map(([a, b, c]) => {
    const mid = s => { const [x, y] = xy(s); return [x + .5, (y + .5) * R]; }, [x1, y1] = mid(a), [x2, y2] = mid(b), d = Math.hypot(x2 - x1, y2 - y1), u = (x2 - x1) / d, v = (y2 - y1) / d, hx = x2 - u * .42, hy = y2 - v * .42, w = .3;
    return `<g fill="${c}" stroke="${c}" opacity=".86"><line x1="${x1}" y1="${y1}" x2="${hx}" y2="${hy}" stroke-width=".19" stroke-linecap="round"/><path stroke="none" d="M${x2} ${y2}L${hx - v * w - u * .1} ${hy + u * w - v * .1}L${hx + v * w - u * .1} ${hy - u * w - v * .1}Z"/></g>`;
  }).join('');
}
let names = ['', '']; // who sits above and below the board
function took(g) {
  const n = { w: {}, b: {} }; g.board().flat().forEach(p => p && (n[p.color][p.type] = (n[p.color][p.type] || 0) + 1));
  const full = { q: 1, r: 2, b: 2, n: 2, p: 8 }, me = B.flip ? 'b' : 'w';
  const row = c => Object.keys(full).flatMap(t => Array.from({ length: Math.max(0, full[t] - (n[c][t] || 0)) }, () => el('img', { src: img(c + t.toUpperCase()), alt: NAME[t] })));
  const strip = (id, name, kids) => $(id).replaceChildren(...(name ? [el('b', { textContent: name }), ...kids] : []));
  strip('tkA', names[0], row(me)); const won = row(other(me)); strip('tkB', names[1], won);
  for (const id of ['tkA', 'tkB']) $(id).classList.toggle('many', $(id).children.length > 9);
  if (names[1] === 'You' && (won.length || row(me).length)) { const d = material(g, me); $('tkB').append(el('span', { className: d > 0 ? 'up' : d < 0 ? 'down' : '', textContent: d ? `${Math.abs(d)} ${Math.abs(d) === 1 ? 'point' : 'points'} ${d > 0 ? 'ahead' : 'behind'}` : 'Level' })); }
}
const mine = s => { const p = B.g && B.g.get(s); return B.mover && p && p.color === B.mover && B.g.turn() === B.mover; };
function pick(s) { B.sel = s; B.legal = s ? B.g.moves({ square: s, verbose: true }) : []; paint(); }
async function drop(s) {
  const ms = B.legal.filter(m => m.to === s); if (!ms.length) return false;
  let m = ms[0]; const from = B.sel;
  if (ms.length > 1) { const p = await promo(); if (!p) { show({ fen: B.fen }); return true; } m = ms.find(x => x.promotion === p); }
  pick(null); const f = B.onMove; if (f && B.mover) f(from + s + (m.promotion || '')); return true;
}
function promo() {
  return new Promise(r => { const p = $('promo'), t0 = Date.now(), done = v => { if (Date.now() - t0 < 350) return; p.hidden = true; r(v); }; // the tap that opened it must not also answer it
    p.hidden = false; p.onclick = e => { if (e.target === p) done(null); };
    p.replaceChildren(...'qrbn'.split('').map(t => el('button', { ariaLabel: NAME[t], onclick: () => done(t) }, el('img', { src: img(B.mover + t.toUpperCase()), alt: '' })))); });
}
async function tap(s) { if (!s) return pick(null); if (B.sel && B.sel !== s && await drop(s)) return; pick(mine(s) && B.sel !== s ? s : null); }
{
  let d = null; const bd = $('board');
  const sq = e => {
    if (three) return stage.hit(e.clientX, e.clientY); const r = bd.getBoundingClientRect(), x = Math.floor((e.clientX - r.left) / r.width * 8), y = Math.floor((e.clientY - r.top) / r.height * 8); return x < 0 || y < 0 || x > 7 || y > 7 ? null : at(x, y); };
  bd.addEventListener('pointerdown', e => {
    if (!$('promo').hidden || e.button) return; const s = sq(e); if (!s && !three) return;
    if (three) d = { orbit: true, s, x: e.clientX, y: e.clientY, az: stage.V.az, el: stage.V.el, on: false }, bd.setPointerCapture(e.pointerId);
    else if (mine(s)) { const was = B.sel === s; if (!was) pick(s); d = { s, was, x: e.clientX, y: e.clientY, e: B.els.find(p => p._s === s), on: false }; bd.setPointerCapture(e.pointerId); }
    else if (B.sel) drop(s).then(ok => ok || pick(null));
  });
  bd.addEventListener('pointermove', e => {
    if (d && d.orbit) { // look around the table
      if (!d.on && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 9) return; d.on = true; stage.calm(); stage.V.az = d.az - (e.clientX - d.x) * .008; stage.V.el = Math.max(.35, Math.min(1.45, d.el + (e.clientY - d.y) * .006)); return stage.touch();
    }
    if (!d || !d.e) return; if (!d.on && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 7) return;
    d.on = true; d.e.classList.add('drag'); const r = bd.getBoundingClientRect(), w = r.width / 8, t = r.height / 8;
    d.e.style.transform = `translate(${e.clientX - r.left - w / 2}px,${e.clientY - r.top - t * (e.pointerType === 'touch' ? 1.2 : .6)}px)`;
  });
  const up = async e => { const k = d; d = null; if (!k) return; if (k.orbit) return k.on || tap(k.s); const s = sq(e);
    if (k.on) { k.e.classList.remove('drag'); place(k.e, k.s); if (e.type === 'pointercancel' || !s || s === k.s || !await drop(s)) paint(); }
    else if (k.was) pick(null); };
  bd.addEventListener('pointerup', up); bd.addEventListener('pointercancel', up);
}

/* ---------- the board in 3D ---------- */
const rect = () => { const r = $('board').getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; };
const list = g => g.board().flat().filter(Boolean);
function in3D(mv) { const l = list(B.g); if (mv) stage.strike(mv, h => h ? snd.take() : snd.move(), .9).then(() => three && stage.sync(l)); else stage.sync(l); }
const TINT = { bad: '#e2361c', ok: '#35c060' };
function marks3D() {
  const o = B.last.map(s => [s, '#ffd54a']); if (B.sel) o.push([B.sel, '#ffd54a']); for (const s in B.marks) o.push([s, (felt() && B.marks[s] === 'ok' ? '#ffd24f' : TINT[B.marks[s]]) || '#ffd54a']); for (const [a, b, c] of B.arrows) o.push([a, c], [b, c]);
  if (B.g.inCheck()) o.push([B.g.findPiece({ type: 'k', color: B.g.turn() })[0], '#ff2a12']);
  if (B.sel) for (const m of B.legal) o.push([m.to, felt() ? '#fff3cf' : '#10251c', m.captured ? 'ring' : 'dot']); stage.setMarks(o);
}
// swap the flat board for the 3D one, in exactly the same place
async function lift() { stage.setLook(look); stage.place(rect()); stage.sync(list(B.g)); stage.fromFlat(B.flip); stage.setMarks([]); $('stage').classList.add('on'); await wait(120); $('board').classList.add('gone'); }
async function land() { await stage.go(stage.flat(B.flip), 700); $('board').classList.remove('gone'); await wait(160); $('stage').classList.remove('on'); setTimeout(() => $('home').hidden && !$('stage').classList.contains('on') && stage.stop(), 260); }
async function flip3D() {
  if (!stage || busy) return; busy = true; pick(null);
  if (!three) { await lift(); three = true; paint(); stage.go(stage.tilt(B.flip), 900); } else { three = false; stage.setMarks([]); await land(); }
  S.three = three; save(); busy = false; if (G && G.id === run) gameTools();
}

/* ---------- words and buttons ---------- */
let busy = false; const still = matchMedia('(prefers-reduced-motion:reduce)');
function say(title, text = '', acts, tone = '') {
  const s = $('say'); s.className = tone; s.replaceChildren(title ? el('h2', { textContent: title }) : '', text ? el('p', { textContent: text }) : ''); if (acts) tools(acts);
  s.style.fontSize = ''; for (let f = 19; f > 13 && s.scrollHeight > s.clientHeight + 1 && s.clientHeight; f--) s.style.fontSize = f - 1 + 'px';
}
const button = ([t, f, k, sub]) => el('button', { className: k === 1 ? 'key' : '', onclick: f }, el('b', { textContent: t }), sub ? el('span', { textContent: sub }) : null);
const tools = l => $('tools').replaceChildren(...l.map(button));
const go = v => { for (const k of ['home', 'table', 'prog']) $(k).hidden = k !== v; $('moment').hidden = true; $('ask').hidden = true; document.body.classList.toggle('at-home', v === 'home'); };
const RED = '#e2361c', felt = () => look === 'royal', best = () => (felt() ? '#ffd24f' : '#35b45c'); // on the King's green cloth, the good move is gold
let run = 0; // every screen change bumps this, so late answers are dropped
function leave() { run++; B.mover = null; busy = false; three = false; $('board').classList.remove('gone'); document.body.classList.remove('cine', 'tape'); if (stage) { stage.calm(); stage.stop(); $('stage').classList.remove('on'); } return run; }

const E = new Engine(s => { if (s === 'failed') E.dead = true; });
async function up(id) { if (E.up) return true; await Promise.race([E.ready, (async () => { while (!E.dead) await wait(300); })()]); if (id !== run) return false; if (E.dead) { B.mover = null; say('No opponent', 'The chess engine didn’t load. Close this page and open it again.', []); return false; } return true; }

/* ---------- home: the line-up ---------- */
let foe = 0;
// [won, played] against each opponent, kept for good; the list of games only goes back sixty
const tally = () => S.tally || (S.tally = FOES.map((_, i) => { const l = S.games.filter(g => g.foe === i), w = Math.max(S.beat[i], l.filter(g => g.res === 1).length); return [w, Math.max(l.length, w)]; }));
const pct = ([w, n]) => Math.round(w / n * 100) + '%', games = n => `${n} ${n === 1 ? 'game' : 'games'}`;
const open = () => Math.min(6, Math.max(2, S.beat.findLastIndex(n => n > 0) + 2)); // the first two are always there
function home() {
  leave(); go('home'); if (S.cur) foe = S.cur.foe; if (stage) { stage.resize(); stage.pickHero(foe, true); stage.hall(); $('stage').classList.add('on'); } meet(foe);
}
const room = () => { if (stage && !$('home').hidden) stage.room(($('saved') || $('logo')).getBoundingClientRect().bottom + ($('saved') ? 0 : 14), $('foe').getBoundingClientRect().top); };
function meet(i) {
  foe = Math.max(0, Math.min(5, i)); const f = FOES[foe], lock = foe >= open(), t = tally()[foe], mineNow = S.cur && S.cur.foe === foe;
  const st = document.body.style; st.setProperty('--hb', f[3]); if (stage) stage.pickHero(foe);
  $('foe').textContent = f[0]; $('line').textContent = lock ? `Beat ${the(foe - 1)} first` : mineNow ? `Move ${(S.cur.mv.length >> 1) + 1} of your game` : t[1] ? `${pct(t)} won, ${games(t[1])}` : 'Not played yet';
  $('dots6').replaceChildren(...FOES.map((x, k) => { const b = el('button', { ariaLabel: x[0], onclick: () => meet(k), className: S.beat[k] ? 'won' : '' }, el('i')); if (k === foe) b.setAttribute('aria-current', 'true'); return b; }));
  $('homeGo').replaceChildren(...(lock ? [button([`Play ${the(open() - 1)}`, () => { meet(open() - 1); }, 1])] : mineNow ? [button(['Carry on', () => play(), 1]), button(['Start again', () => play(foe)])] : [button(['Play', () => start(foe), 1])]));
  requestAnimationFrame(room); document.fonts?.ready.then(room);
  $('homeTwo').replaceChildren(button(['Practice', () => practise()]), button(['Stats', () => progress()]));
}
function start(i) {
  if (!S.cur || !S.cur.mv.length) return play(i); const a = $('ask');
  a.replaceChildren(el('div', { className: 'sh' }, el('h2', { textContent: `Leave ${the(S.cur.foe)}?` }), el('p', { textContent: 'You’re in the middle of a game. Starting a new one drops it.' }), button(['Start the new game', () => play(i), 1]), button(['Go back to my game', () => play()]))); a.hidden = false; a.onclick = e => { if (e.target === a) a.hidden = true; };
}
{ // swipe along the line-up
  let d = null; const h = $('home');
  h.addEventListener('pointerdown', e => { if (e.target.closest('button')) return; d = { x: e.clientX, i: foe }; h.setPointerCapture(e.pointerId); });
  h.addEventListener('pointermove', e => { if (d && stage) stage.drift(Math.max(-.3, Math.min(5.3, d.i - (e.clientX - d.x) / Math.min(260, innerWidth * .6)))); });
  const up = e => { if (!d) return; const x = e.clientX - d.x, i = d.i; d = null; meet(Math.abs(x) < 8 && Math.abs(e.clientX - innerWidth / 2) > innerWidth * .33 ? i + Math.sign(e.clientX - innerWidth / 2) : i - Math.round(x / Math.min(260, innerWidth * .6) + Math.sign(x) * (Math.abs(x) > 40 ? .3 : 0))); };
  h.addEventListener('pointerup', up); h.addEventListener('pointercancel', up);
  addEventListener('keydown', e => { if (h.hidden || !$('ask').hidden) return; if (e.key === 'ArrowLeft') meet(foe - 1); if (e.key === 'ArrowRight') meet(foe + 1); });
}
$('bHome').onclick = () => home();

/* ---------- play ---------- */
let G = null;
const lastOf = c => c.mv.length ? [c.mv[c.mv.length - 1].slice(0, 2), c.mv[c.mv.length - 1].slice(2, 4)] : [];
const board = (o = {}) => show({ fen: G.g.fen(), flip: G.c.col === 'b', last: lastOf(G.c), mover: null, onMove: moved, ...o });
function tokens() { const n = G ? REWINDS - G.c.rw : 0; $('lives').replaceChildren(...(G ? [el('span', { textContent: 'Rewind' }), ...Array.from({ length: REWINDS }, (_, i) => el('i', { className: i < n ? '' : 'used', innerHTML: BACK }))] : [])); $('lives').ariaLabel = n > 0 ? 'One rewind left' : 'No rewind left'; }
const BACK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5.2 8.4A8 8 0 1 1 4 13" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/><path d="M4.2 3.2v6h6" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
async function play(i) {
  const id = leave(); go('table');
  if (i !== undefined) { const p = S.games[S.games.length - 1]; S.cur = { foe: i, col: p ? other(p.col) : 'w', mv: [], w: [50], k: [], rw: 0, err: 0, help: 0 }; save(); }
  const c = S.cur, g = new Chess(); c.mv.forEach(m => g.move(uci(m))); G = { id, c, g, warm: 0 }; names = [FOES[c.foe][0], 'You']; $('label').textContent = ''; dress(FOES[c.foe][2]); tokens(); board(); say('');
  if (S.three && stage) { await wait(30); await lift(); if (id !== run) return; three = true; stage.go(stage.tilt(B.flip), 1000); paint(); }
  gameTools(); if (await up(id)) turn();
}
const gameTools = () => tools([['Help', help], ...(stage ? [[three ? 'Flat' : '3D', flip3D]] : [])]);
async function turn() {
  const { id, c, g } = G; if (id !== run) return; if (g.isGameOver()) return finish();
  if (g.turn() === c.col) {
    G.warm = 0; B.mover = c.col; gameTools(); paint(); const h = g.history({ verbose: true }), l = h[h.length - 1];
    if (!c.mv.length) say('You go first', 'Tap a piece to see where it can go.');
    else if (g.inCheck()) say('Check', 'Your king is under attack. Move it, block, or take the attacker.', null, 'bad');
    else if (G.risk) { const seen = c.mv[c.mv.length - 1] === G.risk; G.risk = null; say(seen ? 'They saw it' : 'They missed it', seen ? l.captured ? `There goes your ${NAME[l.captured]}.` : '' : 'You got away with that one.', null, seen ? 'bad' : 'good'); }
    else if (l && l.captured) say('Your turn', `They took your ${NAME[l.captured]}.`); else say('Your turn');
    E.look(g.fen(), true); return; // think ahead while you do
  }
  const p = opponentPlan(FOES[c.foe][1]), n = Math.min(p.mpv, g.moves().length), t = Date.now(), r = await E.run(g.fen(), p.go, n, p.opts); if (id !== run) return;
  const m = p.strong ? r.best : opponentPick(FOES[c.foe][1], r.L); await wait(Math.max(0, 750 - (Date.now() - t))); if (id !== run) return;
  const mv = g.move(uci(m)); c.mv.push(m); c.w.push(c.w[c.w.length - 1]); save(); board({ mv }); if (!three) mv.captured ? snd.take() : snd.move(); turn();
}
async function moved(m) {
  const { id, c, g } = G, before = g.fen(), n = c.mv.length, mv = g.move(uci(m)); if (!three) mv.captured ? snd.take() : snd.move();
  show({ fen: g.fen(), last: [m.slice(0, 2), m.slice(2, 4)], mover: null, mv }); if ($('say').firstChild?.textContent !== 'Your turn') say('');
  const j = await judge(E, before, m); if (id !== run) return;
  const why = j.loss >= 8 ? explain(before, m, j.pre, j.post) : null, rookie = why && j.loss >= STOP && ROOKIE.includes(why.type);
  const keep = () => { c.mv.push(m); c.w[n] = Math.round(c.col === 'w' ? j.a : 100 - j.a); c.w[n + 1] = Math.round(c.col === 'w' ? j.b : 100 - j.b); save(); turn(); };
  const h = g.history({ verbose: true }), prev = h[h.length - 2], swap = prev && prev.captured; // are we in the middle of a swap?
  if (why && why.type === 'missed' && swap) why.text = why.text.replace('have won a', 'have won back a').replace('have won the', 'have won back the');
  if (why && why.type !== 'quiet') { c.k = c.k.filter(k => !(k.p === n && k.u === m)); c.k.push({ p: n, f: before, u: m, b: j.best.slice(0, 7), t: why.type, x: why.text, r: why.reply || '', l: Math.round(j.loss) }); }
  if (rookie) { c.err++; save(); if (c.rw < REWINDS) return moment(why, async () => { c.rw++; g.undo(); save(); }, keep); return keep(); }
  // say so when it was a good one
  if (j.loss <= 3 && !g.isGameOver()) {
    const a = j.pre[0], b = j.pre[1], w = prize(h, j.post[0] ? j.post[0].pv : []) || (b && win(a.cp) - win(b.cp) >= 15 && m === a.pv[0] && !(swap && prev.to === mv.to) ? { good: true, title: 'Good spot', text: 'That was the one move that worked.' } : null);
    if (w) { if (w.good) { snd.good(); B.marks = { [m.slice(2, 4)]: 'ok' }; paint(); } say(w.title, w.text, null, w.good ? 'good' : ''); await wait(1300); if (id !== run) return; }
  }
  keep();
}

/* ---------- the rookie error: watch it happen, then take it back ---------- */
async function moment(why, undo, keep) {
  const { id, c } = G, was3 = three, box = $('moment'); busy = true;
  const words = (title, text, acts) => { $('mTitle').textContent = title; $('mText').textContent = text; $('mActs').replaceChildren(...acts.map(button)); };
  const g = new Chess(G.g.fen()), flip = c.col === 'b';
  if (!stage || still.matches) { // no 3D here: show the same thing with an arrow
    busy = false; const r = why.reply; B.arrows = r ? [[r.slice(0, 2), r.slice(2, 4), RED]] : []; paint();
    return say('Rookie Error', why.text, [['Rewind', async () => { await undo(); tokens(); board(); turn(); }, 1, 'One a game'], ['Risk it', keep]], 'bad');
  }
  await wait(was3 ? 500 : 260); if (id !== run) return; if (!was3) await lift(); three = false; stage.setMarks([]); stage.sync(list(g)); document.body.classList.add('cine'); box.hidden = false; box.className = ''; $('mTitle').className = ''; words('', '', []);
  const home = was3 ? stage.tilt(flip) : null, ms = why.show.map(m => { const k = g.move(uci(m)); return k; });
  stage.dim(ms[0].to, 900); await stage.go(stage.closeUp(ms[0].from, ms[0].to, flip), 950); if (id !== run) return; stage.record();
  for (let i = 0; i < ms.length; i++) {
    const last = i === ms.length - 1; if (i) { stage.dim(ms[i].to, 500); await stage.go(stage.closeUp(ms[i].from, ms[i].to, flip), 550); if (id !== run) return; }
    await stage.strike(ms[i], h => { h ? snd.smash() : snd.move(); if (last) { box.className = 'hit'; $('mTitle').innerHTML = $('logo').innerHTML; $('mTitle').classList.add('fell'); } }, 1.15); if (id !== run) return;
  }
  if (!ms[ms.length - 1].captured) stage.setMarks(why.hit.map(s => [s, '#ff3a20']));
  const back = async () => {
    if (id !== run || box.className === 'tape') return; box.className = 'tape'; document.body.classList.add('tape'); $('mActs').replaceChildren(); snd.tape(); stage.setMarks([]); stage.undim(700); await stage.rewind(760); if (id !== run) return;
    await undo(); tokens(); box.hidden = true; document.body.classList.remove('cine', 'tape'); await settleDown(); if (id !== run) return; board(); if (!three) snd.move(); await turn(); if (G.id === run && B.mover) say('Have another go', TIP[why.type]);
  };
  const on = async () => { if (id !== run || box.className === 'tape') return; box.hidden = true; document.body.classList.remove('cine'); stage.setMarks([]); stage.undim(500); stage.sync(list(G.g)); await settleDown(); if (id !== run) return; G.risk = why.reply; keep(); };
  const settleDown = async () => { if (was3) { stage.sync(list(G.g)); await stage.go(home, 700); three = true; } else await land(); busy = false; };
  $('mText').textContent = why.text; $('mActs').replaceChildren(...[['Rewind', back, 1, 'One a game'], ['Risk it', on, 0, 'They may miss it']].map(button)); box.className = 'hit talk';
}
const TIP = { loose: 'Before you let go, check nothing of theirs can take it.', fork: 'Look at where their knights and queen can land.', tactic: 'Ask yourself what they’ll do next.', allowed: 'Look after your king first.' };

/* ---------- help: first the danger, then the piece, then the move ---------- */
async function help() {
  if (!B.mover || busy) return; const { id, c, g } = G, fen = g.fen(), still = () => id === run && B.mover && g.fen() === fen;
  const L = await E.look(fen); if (!still()) return; const m = L[0].pv[0], from = m.slice(0, 2), to = m.slice(2, 4), p = g.get(from), prize = g.get(to);
  if (!G.warm) c.help++; B.sel = null;
  if (!G.warm && !g.inCheck()) {
    const f = fen.split(' '); f[1] = other(f[1]); f[3] = '-'; const t = f.join(' '); let h; try { h = new Chess(t); } catch {}
    if (h && h.moves().length) {
      const l = (await E.run(t, 'depth 12 movetime 600', 1)).L[0]; if (!still()) return; const k = h.turn(), grab = settle(t, l.pv, k, 5) - material(h, k), v = h.move(uci(l.pv[0]));
      if (l.mate === 1 || (v.captured && grab >= 1)) { G.warm = 1; B.arrows = [[l.pv[0].slice(0, 2), l.pv[0].slice(2, 4), RED]]; paint(); return say('Watch out', l.mate === 1 ? `Their ${NAME[v.piece]} is about to checkmate you.` : `Their ${NAME[v.piece]} wants your ${NAME[v.captured]}.`, null, 'bad'); }
    }
  }
  if (G.warm < 2) { const safe = !G.warm; G.warm = 2; B.arrows = []; B.marks = { [from]: 'ok' }; paint(); return say(`Try your ${NAME[p.type]}`, prize ? 'It can take something.' : safe ? 'Nothing of yours is in danger.' : 'That’s the piece to move.'); }
  B.marks = {}; B.arrows = [[from, to, best()]]; paint(); say('Go here', prize ? `It takes their ${NAME[prize.type]}.` : '');
}

/* ---------- the end of a game ---------- */
async function finish() {
  const { c, g } = G, id = leave(), f = FOES[c.foe], mate = g.isCheckmate(), won = mate && g.turn() !== c.col, before = open(); G.id = -1;
  const t = tally()[c.foe]; t[1]++; if (won) { t[0]++; S.beat[c.foe]++; } const game = { id: Date.now(), d: Date.now(), foe: c.foe, col: c.col, res: won ? 1 : mate ? 0 : .5, mv: c.mv, w: c.w, k: c.k, err: c.err, rw: c.rw, help: c.help };
  S.games.push(game); if (S.games.length > 60) S.games.shift(); S.cur = null; const bad = moments(game);
  for (const k of bad) if (!S.mist.some(m => m.f === k.f)) S.mist.push({ f: k.f, u: k.u, b: k.b, t: k.t, x: k.x, d: Date.now(), box: 0, due: Date.now() + DAY / 2 }); S.mist = S.mist.slice(-80); save();
  board(); const n = c.err, errs = n ? `${n} rookie ${n === 1 ? 'error' : 'errors'}` : 'No rookie errors', fresh = open() > before ? `${FOES[open() - 1][0]} is waiting.` : '';
  const how = g.isStalemate() ? 'Nobody can move, so it’s a draw.' : g.isThreefoldRepetition() ? 'The same position came up three times.' : 'Neither side can win from here.';
  const title = won ? 'Checkmate' : mate ? `${f[0]} wins` : 'A draw', text = `${mate ? '' : how + ' '}${errs}${c.help ? `, and you asked for help ${c.help === 1 ? 'once' : c.help === 2 ? 'twice' : c.help + ' times'}` : ''}. ${fresh}`.trim();
  const next = Math.min(open() - 1, c.foe + 1), more = won && next > c.foe;
  const acts = [...(bad.length ? [['Put it right', () => fix(game), 1, `${bad.length} ${bad.length === 1 ? 'move' : 'moves'} to look at`]] : more ? [[`Play ${the(next)}`, () => play(next), 1]] : []), ['Play again', () => play(c.foe), bad.length || more ? 0 : 1], ['Home', () => { S.cur = null; foe = more ? next : c.foe; home(); }]];
  won ? snd.win() : mate ? snd.lose() : 0;
  if (!stage || !mate || still.matches) return say(title, text, acts, won ? 'good' : '');
  busy = true; const king = g.findPiece({ type: 'k', color: g.turn() })[0]; if (!three) await lift(); three = false; stage.sync(list(g)); stage.setMarks([]); document.body.classList.add('cine'); $('moment').hidden = false; $('moment').className = ''; $('mTitle').className = ''; $('mTitle').textContent = ''; $('mText').textContent = ''; $('mActs').replaceChildren();
  stage.dim(king, 1200); await stage.topple(king, c.col === 'b'); if (id !== run) return; snd.smash(); $('mTitle').textContent = title; $('mText').textContent = text; $('mActs').replaceChildren(...acts.map(button)); $('moment').className = 'hit talk' + (won ? ' won' : ''); busy = false; stage.orbit();
}
const moments = g => { const s = new Set(); return g.k.filter(k => k.l >= 12).sort((a, b) => b.l - a.l).filter(k => !s.has(k.f) && s.add(k.f)).slice(0, 3).sort((a, b) => a.p - b.p); };

/* ---------- putting one position right ---------- */
function solve(id, it, label, onNext, nextWord) {
  const g = new Chess(it.f), me = g.turn(); let i = 0, clean = true, step = 0; const line = it.line || it.b.slice(0, 1); G = null; tokens(); $('label').textContent = label; names = [me === 'w' ? 'Black' : 'White', `You (${me === 'w' ? 'White' : 'Black'})`];
  const face = (o = {}) => show({ fen: g.fen(), flip: me === 'b', mover: me, onMove: tryIt, last: [], ...o });
  const over = (t, x, tone) => { B.mover = null; paint(); it.done(clean); say(t, x, [[nextWord, onNext, 1]], tone); };
  const T = () => tools([['Help', () => { clean = false; const m = line[i], a = m.slice(0, 2); if (!step++) { B.arrows = []; B.marks = { [a]: 'ok' }; paint(); say(it.title, `Try your ${NAME[g.get(a).type]}.`); } else { B.marks = {}; B.arrows = [[a, m.slice(2, 4), best()]]; paint(); say(it.title, 'There. Make the move.'); } }]]);
  const prompt = () => { say(it.title, it.text); T(); };
  async function tryIt(m) {
    const before = g.fen(), mv = g.move(uci(m)); mv.captured ? snd.take() : snd.move(); show({ fen: g.fen(), last: [m.slice(0, 2), m.slice(2, 4)], mover: null });
    let good = m === line[i] || g.isCheckmate(), alt = false; const again = () => { g.undo(); face(); prompt(); };
    if (!good) {
      if (!await up(id)) return; const j = await judge(E, before, m); if (id !== run) return; const pm = j.pre[0].mate, am = j.post[0] ? j.post[0].mate : null;
      if (it.mate && am !== null && am < 0) { if (pm && -am <= pm - 1) good = true; else return say('That wins too', 'But there’s a quicker checkmate.', [['Try again', again, 1]]); }
      else if (j.loss <= (it.own ? 8 : 4)) good = alt = true;
      if (!good) { clean = false; const w = explain(before, m, j.pre, j.post), r = w.reply; if (r && !w.missed && w.type !== 'quiet') B.arrows = [[r.slice(0, 2), r.slice(2, 4), RED]]; paint(); return say('Not that one', w.missed || w.type === 'quiet' ? 'It lets the chance go. Look at every piece you could take, and every check.' : w.text, [['Try again', again, 1]], 'bad'); }
    }
    B.marks = { [m.slice(2, 4)]: 'ok' }; paint(); step = 0;
    if (!alt && line[i + 1] && !g.isGameOver()) { const r = line[i + 1]; say('Yes', 'Keep going.', null, 'good'); await wait(700); if (id !== run) return; const v = g.move(uci(r)); v.captured ? snd.take() : snd.move(); i += 2; if (line[i]) return face({ last: [r.slice(0, 2), r.slice(2, 4)] }), T(); }
    snd.good(); over(g.isCheckmate() ? 'Checkmate' : 'Yes', it.own && !g.isCheckmate() ? 'That keeps everything safe.' : '', 'good');
  }
  if (it.own) { face({ arrows: [[it.u.slice(0, 2), it.u.slice(2, 4), RED]] }); } else face();
  prompt();
}
const card = (k, done) => ({ ...k, own: true, title: 'What’s better?', text: `You played the red arrow. ${k.x}`, done });
function fix(game) {
  const id = leave(), l = moments(game); let i = 0; go('table'); dress(FOES[game.foe][2]);
  const next = () => { if (id !== run) return; if (i >= l.length) { $('label').textContent = ''; return say('All sorted', 'These come back in Practice until they stick.', [['Next game', () => { foe = Math.min(open() - 1, game.res === 1 ? game.foe + 1 : game.foe); home(); }, 1]], 'good'); } const k = l[i++]; solve(id, card(k, () => {}), `${i} of ${l.length}`, next, i < l.length ? 'Next one' : 'Done'); }; next();
}

/* ---------- practice ---------- */
let PZ = null;
async function practise() {
  const id = leave(); go('table'); dress('club'); G = null; tokens(); names = ['', '']; show({ fen: START, mover: null, last: [], flip: false }); say('', '', []); $('label').textContent = '';
  let all = []; try { all = PZ || (PZ = await (await fetch('puzzles.json')).json()); } catch {} if (id !== run) return;
  const now = Date.now(), set = S.mist.filter(m => m.due <= now).sort((a, b) => a.due - b.due).slice(0, 4), used = new Set(S.seen); let n = 0, right = 0;
  const draw = () => { let pool = all.map((p, i) => ({ p, i })).filter(x => !used.has(x.i)); if (!pool.length) { S.seen = []; used.clear(); pool = all.map((p, i) => ({ p, i })); } pool.sort((a, b) => Math.abs(a.p.r - S.pr) - Math.abs(b.p.r - S.pr)); return pool[Math.floor(Math.random() * Math.min(6, pool.length))]; };
  const next = () => {
    if (id !== run) return; if (n >= 6 || (n >= set.length && !all.length)) { $('label').textContent = ''; return say(right === n ? 'Six out of six' : `${right} out of ${n}`, right === n ? 'Every one, first go.' : 'Right first time, without help.', [['Another six', practise, 1], ['Home', home]], 'good'); }
    const label = `${n + 1} of 6`, m = set[n]; n++;
    if (m) return solve(id, card(m, ok => { right += ok; if (ok) { m.due = Date.now() + GAPS[Math.min(m.box, 3)] * DAY; m.box++; if (m.box > 4) S.mist = S.mist.filter(x => x !== m); } else { m.box = 0; m.due = Date.now() + DAY * .7; } save(); }), label, next, n < 6 ? 'Next one' : 'Done');
    const { p, i } = draw(); used.add(i); const mate = p.t.startsWith('mate') ? +p.t[4] : 0;
    solve(id, { f: p.f, b: p.m, line: p.m, mate, title: mate ? `Checkmate in ${['', 'one move', 'two moves', 'three moves'][mate]}` : 'Win a piece', text: mate ? 'Find it.' : 'Something of theirs is there to be won.', done: ok => { right += ok; const e = 1 / (1 + 10 ** ((p.r - S.pr) / 400)); S.pr = Math.round(Math.max(400, Math.min(2200, S.pr + 40 * (ok - e)))); S.seen = [...S.seen, i].slice(-Math.floor(all.length * .8)); save(); } }, label, next, n < 6 ? 'Next one' : 'Done');
  }; next();
}

/* ---------- looking back over a game ---------- */
function replay(game) {
  const id = leave(); go('table'); dress(FOES[game.foe][2]); G = null; tokens(); const g = new Chess(), f = [g.fen()]; for (const m of game.mv) { g.move(uci(m)); f.push(g.fen()); }
  const bad = {}; for (const k of game.k) if (game.mv[k.p] === k.u && k.l >= 12) bad[k.p + 1] = k; let i = 0; names = [FOES[game.foe][0], 'You']; $('label').textContent = new Date(game.d).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' });
  const draw = () => {
    if (id !== run) return; const m = i ? game.mv[i - 1] : null, k = bad[i], nx = Object.keys(bad).find(n => n > i);
    show({ fen: f[i], flip: game.col === 'b', mover: null, last: m ? [m.slice(0, 2), m.slice(2, 4)] : [], arrows: k ? [[k.b[0].slice(0, 2), k.b[0].slice(2, 4), best()]] : [] });
    say(k ? 'Rookie Error' : i ? `Move ${(i + 1) >> 1}` : 'The start', k ? `${k.x} The ${felt() ? 'gold' : 'green'} arrow was better.` : '', [['Back', () => { if (i) i--; draw(); }], ['Forward', () => { if (i < f.length - 1) i++; draw(); }, nx ? 0 : 1], ...(nx ? [['Next error', () => { i = +nx; draw(); }, 1]] : [])], k ? 'bad' : '');
  }; draw();
}

/* ---------- progress ---------- */
const avg = l => l.reduce((s, g) => s + g.err, 0) / (l.length || 1), one = n => (Math.round(n * 10) / 10).toString();
function progress() {
  leave(); go('prog'); const box = el('div', { className: 'in' }), gs = S.games, add = (...a) => box.append(...a.filter(Boolean)), b = el('button', { className: 'pill', onclick: home, innerHTML: $('bHome').innerHTML });
  add(el('div', { className: 'bar' }, b)); add(el('div', { className: 'big', textContent: gs.length ? one(avg(gs.slice(-5))) : '–' }), el('p', { textContent: gs.length ? `rookie errors a game, over your last ${Math.min(5, gs.length) === 1 ? 'game' : Math.min(5, gs.length)}` : 'Rookie errors a game. Play one and it fills in.' }));
  if (gs.length > 1) { const l = gs.slice(-20), hi = Math.max(3, ...l.map(g => g.err)); add(el('div', { className: 'cols' }, ...l.map(g => { const i = el('i', { title: `${g.err}` }); i.style.height = Math.max(3, g.err / hi * 100) + '%'; if (g.res === 1) i.className = 'won'; return i; })), el('p', { className: 'cap', textContent: 'Each bar is a game, newest on the right. Brighter ones you won.' })); }
  const met = tally().map((t, i) => ({ t, i })).filter(x => x.t[1]);
  if (met.length) { add(el('h2', { textContent: 'Win rate' })); for (const { t, i } of met) { const f = FOES[i], bar = el('i'); bar.append(el('u')); bar.firstChild.style.width = t[0] / t[1] * 100 + '%'; add(el('div', { className: 'rate' }, el('img', { src: `img/${f[2]}_b${'PNBRQK'[i]}.webp`, alt: '' }), el('div', {}, el('b', { textContent: f[0] }), el('span', { textContent: `${t[0]} of ${t[1]}` })), el('strong', { textContent: pct(t) }), bar)); } }
  const cnt = {}; gs.slice(-20).forEach(g => g.k.filter(k => k.l >= STOP).forEach(k => (cnt[k.t] = (cnt[k.t] || 0) + 1))); const tp = Object.entries(cnt).filter(x => x[0] !== 'quiet').sort((x, y) => y[1] - x[1]);
  if (tp.length) { add(el('h2', { textContent: 'What catches you out' })); for (const [t, n] of tp) { const i = el('i'); i.style.width = n / tp[0][1] * 100 + '%'; add(el('div', { className: 'leak' }, el('span', { textContent: TYPES[t] }), el('b', { textContent: n }), i)); } }
  if (gs.length) { add(el('h2', { textContent: 'Games' })); for (const g of gs.slice(-12).reverse()) add(el('button', { className: 'gm', onclick: () => replay(g) }, el('b', { textContent: g.res === 1 ? 'Won' : g.res ? 'Drew' : 'Lost' }), el('span', { textContent: `${FOES[g.foe][0]}, ${g.err} ${g.err === 1 ? 'error' : 'errors'}` }), el('em', { textContent: new Date(g.d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) }))); }
  const t = el('button', { className: 'alt', textContent: S.sound ? 'On' : 'Off', onclick: () => { S.sound = !S.sound; t.textContent = S.sound ? 'On' : 'Off'; save(); snd.good(); } }); add(el('div', { className: 'set' }, 'Sound', t));
  $('prog').replaceChildren(box); $('prog').scrollTop = 0;
}

/* ---------- start ---------- */
dress('club'); home(); link();
import('./stage.js').then(m => m.createStage($('stage'))).then(s => { stage = s; if (!$('home').hidden) home(); else { if (!$('table').hidden && G && G.id === run) gameTools(); } document.body.classList.add('has3d'); }).catch(e => { console.warn('no 3D', e); document.body.classList.add('no3d'); });
const refit = () => { if (stage) { stage.resize(); stage.place(rect()); room(); if (three) Object.assign(stage.V, stage.tilt(B.flip)); } if (B.g) paint(); };
addEventListener('resize', refit); new ResizeObserver(refit).observe($('stage')); // the screen can settle a moment after opening
window.claude?.hot?.snapshot?.(() => ({ on: !$('table').hidden && !!S.cur && G && G.id === run }));
const boot = d => { if (d && d.on && S.cur) play(); };
window.claude?.hot?.ready ? window.claude.hot.ready(boot) : boot(window.claude?.hot?.data);
if (/^(localhost|127\.)/.test(location.hostname)) window.T = { get S() { return S; }, B, E, get G() { return G; }, get stage() { return stage; }, get run() { return run; }, get three() { return three; }, play, home, meet, progress, practise, replay, fix, finish, save };
