// The coach: turns engine numbers into a plain reason. Nothing here touches the page.
import { Chess } from './chess.js';

export const VAL = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
export const NAME = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };
export const uci = m => ({ from: m.slice(0, 2), to: m.slice(2, 4), promotion: m[4] });
export const other = c => (c === 'w' ? 'b' : 'w');
// centipawns to winning chances, 0 to 100, for the side the score belongs to
export const win = cp => 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * Math.max(-1500, Math.min(1500, cp)))) - 1);

// what each kind of slip is called on the progress page
export const TYPES = {
  loose: 'Leaving pieces unprotected', fork: 'Two pieces hit at once', tactic: 'Not seeing their next move',
  allowed: 'Leaving your king open', missedmate: 'Missing checkmate', missed: 'Missing free pieces', quiet: 'Drifting',
};
export const ROOKIE = ['loose', 'fork', 'tactic', 'allowed']; // the slips worth stopping the game for

export const material = (g, c) => g.board().flat().reduce((s, p) => s + (p ? (p.color === c ? 1 : -1) * VAL[p.type] : 0), 0);

export function sanOf(fen, m) { try { return new Chess(fen).move(uci(m)).san; } catch { return m; } }

// play a line on to its calmest point
function calm(fen, pv, plies) {
  const g = new Chess(fen); let end = g.fen();
  for (let i = 0; i < Math.min(pv.length, plies); i++) {
    try { g.move(uci(pv[i])); } catch { break; }
    const next = pv[i + 1] && (() => { try { return new Chess(g.fen()).move(uci(pv[i + 1])).captured; } catch { return null; } })();
    if (!next || i === plies - 1) end = g.fen();
  }
  return end;
}
export const settle = (fen, pv, c, plies) => material(new Chess(calm(fen, pv, plies)), c);
// what colour c gave up between two positions, in words: "a rook", "the queen for a bishop"
function cost(from, to, c) {
  const count = f => { const n = {}; new Chess(f).board().flat().forEach(p => p && (n[p.color + p.type] = (n[p.color + p.type] || 0) + 1)); return n; };
  const x = count(from), y = count(to), net = {};
  for (const t of 'qrbnp') net[t] = (x[c + t] || 0) - (y[c + t] || 0) - ((x[other(c) + t] || 0) - (y[other(c) + t] || 0));
  const say = t => t === 'q' ? 'the queen' : `a ${NAME[t]}`, lost = [...'qrbn'].filter(t => net[t] > 0), got = [...'qrbn'].filter(t => net[t] < 0);
  if (lost.length === 1 && !got.length) return say(lost[0]);
  if (lost.length === 1 && got.length === 1 && VAL[lost[0]] > VAL[got[0]]) return `${say(lost[0])} for a ${NAME[got[0]]}`;
  if (!lost.length && !got.length) return net.p === 1 ? 'a pawn' : net.p > 1 ? `${net.p} pawns` : 'material';
  return 'material';
}

// What was that capture really worth? Counted from before the swapping began, not from one move ago,
// so a rook taken after losing your queen is "something back", never "free".
// What they can take back counts. What you might win later doesn't.
// h: the game so far with your capture last. pv: how it should go from here.
export function prize(h, pv = []) {
  const n = h.length - 1, l = h[n], me = l.color; if (!l.captured) return null;
  const at = f => material(new Chess(f), me), then = calm(l.after, pv, 6), end = at(then) < at(l.after) ? then : l.after, now = at(end), v = VAL[l.captured]; let from = l.before, top = -99;
  for (let k = n, stop = n - 7; k >= 0 && (k > stop || h[k].captured); k--) if (h[k].captured && !(k && h[k - 1].captured)) { const m = at(h[k].before); if (m > top) { top = m; from = h[k].before; } }
  const net = now - top, here = now - at(l.before), it = NAME[l.captured];
  if (net >= 2 && now < 0) return { good: true, title: 'Something back', text: `You got a ${it} back.` }; // still behind on points, so nothing is "free" yet
  if (v > 1 && here >= v && net >= v) return { good: true, title: 'Lovely', text: `A free ${it}.` };
  if (net >= 2) { const c = cost(from, end, other(me)); return { good: true, title: 'Good trade', text: c === 'material' || c.endsWith('pawns') || c === 'a pawn' ? 'You come out ahead.' : `You win ${c}.` }; }
  if (net < 0 && here > 0) { const [lost, got] = cost(from, end, me).split(' for '); return { title: 'Something back', text: got && lost !== 'material' ? `You got ${got} for your ${lost.replace(/^(the|a) /, '')}.` : `You got a ${it} back.` }; }
  return null;
}

// before: fen, move: uci, pre: engine lines before, post: engine line after (opponent to move).
// Says what goes wrong in plain words, and gives the moves that show it.
export function explain(before, move, pre, post) {
  const g = new Chess(before), me = g.turn(), them = other(me), m0 = material(g, me);
  const played = g.move(uci(move)), after = g.fen(), best = pre[0], line = post[0], bestGain = settle(before, best.pv, me, 7) - m0;
  const out = (type, text, extra = {}) => ({ type, text, reply: line && line.pv[0], show: line ? line.pv.slice(0, 1) : [], hit: [], ...extra });

  if (line && line.mate > 0) {
    const x = NAME[g.get(line.pv[0].slice(0, 2)).type], king = g.findPiece({ type: 'k', color: me });
    return line.mate === 1 ? out('allowed', `Their ${x} moves in, and that’s checkmate.`, { hit: king }) : out('allowed', 'Now they can force checkmate.', { show: line.pv.slice(0, line.mate === 2 ? 3 : 1), hit: king });
  }
  if (best.mate > 0 && !(line && line.mate < 0) && !g.isCheckmate())
    return out('missedmate', best.mate === 1 ? 'You had checkmate in one move.' : `You had checkmate in ${NUM[best.mate] || best.mate} moves.`, { missed: true });

  const swing = line ? settle(after, line.pv, me, 6) - m0 : 0, price = () => cost(before, calm(after, line.pv, 6), me);
  if (line && swing <= -1) {
    const h = new Chess(after), r = h.move(uci(line.pv[0])), x = NAME[r.piece];
    if (r.captured) {
      const s = r.to, thing = NAME[r.captured], att = g.attackers(s, them), def = g.attackers(s, me), was = new Chess(before).attackers(s, them).length > 0, hit = [s];
      if (s === played.to && !played.captured) return out('loose', def.length ? `Their ${x} takes your ${thing}, and you don’t get enough back.` : `Their ${x} takes your ${thing}. Nothing was protecting it.`, { hit });
      if (s !== played.to) {
        if (was && !def.length) return out('loose', `Your ${thing} was already under attack, and you left it there.`, { hit });
        if (!def.length) return out('loose', `That left your ${thing} unprotected, so their ${x} takes it.`, { hit });
        if (att.length > def.length) return out('loose', `${cap(NUM[att.length] || att.length)} of their pieces attack your ${thing}. Only ${NUM[def.length] || def.length} of yours protect${def.length === 1 ? 's' : ''} it.`, { hit });
      }
      const p = price(), swap = p.split(' for ')[1]; return out('tactic', swap ? `Their ${x} takes your ${thing}. You only get ${swap} back.` : p.endsWith(thing) ? `Their ${x} takes your ${thing}, and you can’t win it back.` : p === 'material' ? `Their ${x} takes your ${thing}, and you come off worse.` : `Their ${x} takes your ${thing}, and it ends up costing you ${p}.`, { hit });
    }
    const hit = h.board().flat().filter(p => p && p.color === me && h.attackers(p.square, them).includes(r.to) &&
      (p.type === 'k' || VAL[p.type] > VAL[r.piece] || !h.attackers(p.square, me).length) && p.type !== 'p');
    if (hit.length > 1 && swing <= -2) {
      hit.sort((a, b) => (b.type === 'k') - (a.type === 'k') || VAL[b.type] - VAL[a.type]);
      const [a, b] = hit.map(p => NAME[p.type]);
      return out('fork', `Their ${x} attacks your ${a === b ? `two ${a}s` : `${a} and ${b}`} at once. You can only save one.`, { hit: hit.slice(0, 2).map(p => p.square) });
    }
    if (swing <= -2) { // play on until something of yours is taken, so there is something to see
      const k = new Chess(after); let n = 0, end = 1; for (const m of line.pv.slice(0, 3)) { const v = k.move(uci(m)); n++; if (v.color === them && v.captured) { end = n; break; } }
      const p = price(); return out('tactic', p === 'material' ? `Their ${x} moves in, and you come off worse.` : `Their ${x} moves in, and it costs you ${p}.`, { show: line.pv.slice(0, end) });
    }
  }
  if (bestGain >= 1 && bestGain - swing >= 1) return out('missed', `You could have won ${cost(before, calm(before, best.pv, 7), them)}.`, { missed: true });
  return out('quiet', 'There was something better.');
}
const NUM = ['none', 'one', 'two', 'three', 'four', 'five', 'six'], cap = t => String(t)[0].toUpperCase() + String(t).slice(1);

/* ---------- the opponent ---------- */
const gauss = () => Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(2 * Math.PI * Math.random());
const mix = (x, a, b, y0, y1) => y0 + (y1 - y0) * Math.max(0, Math.min(1, (x - a) / (b - a)));

// Misjudgement in centipawns by level, fitted by playing it against Stockfish's own 1400 setting.
const FIT = [[400, 400], [600, 310], [800, 250], [1000, 215], [1150, 190], [1400, 142]];
const curve = v => { const i = FIT.findIndex(p => p[0] >= v); return i < 1 ? FIT[i < 0 ? FIT.length - 1 : 0][1] : mix(v, FIT[i - 1][0], FIT[i][0], FIT[i - 1][1], FIT[i][1]); };
// Below 1400 it sees less far and misjudges; from 1400 Stockfish limits itself.
export function opponentPlan(level) {
  if (level >= 1400) return { go: 'depth 12 movetime 500', mpv: 1, opts: ['setoption name UCI_LimitStrength value true', `setoption name UCI_Elo value ${Math.min(3000, Math.max(1320, level))}`], strong: true };
  return { go: `depth ${level < 500 ? 2 : level < 900 ? 3 : 4}`, mpv: 24 };
}
export function opponentPick(level, lines) {
  const noise = curve(level), slip = mix(level, 400, 1400, .2, .08);
  const spread = Math.random() < slip ? noise * 2.6 : noise;
  let top = null, score = -1e9;
  for (const l of lines) {
    let s = Math.max(-1200, Math.min(1200, l.cp));
    if (l.mate === 1 && Math.random() < mix(level, 400, 1000, .55, 1)) return l.pv[0];
    s += gauss() * spread;
    if (s > score) { score = s; top = l; }
  }
  return top.pv[0];
}

/* ---------- engine in a worker ---------- */
export class Engine {
  constructor(onState) { this.q = []; this.cache = new Map(); this.cur = null; this.onState = onState || (() => {}); this.ready = new Promise(r => (this.ok = r)); this.boot('stockfish-19-lite-single.js', () => this.boot('stockfish-19-asm.js', () => this.onState('failed'))); }
  boot(src, fail) {
    let done = false; const bad = () => { if (!done) { done = true; clearTimeout(t); try { this.w.terminate(); } catch {} fail(); } };
    const t = setTimeout(bad, 25000);
    try { this.w = new Worker(src); } catch { return bad(); }
    this.w.onerror = bad;
    this.w.onmessage = e => {
      const l = typeof e.data === 'string' ? e.data : '';
      if (!done && l.startsWith('uciok')) { done = true; clearTimeout(t); this.up = true; this.ok(); this.onState('ready'); this.next(); return; }
      this.line(l);
    };
    this.w.postMessage('uci');
  }
  line(l) {
    const j = this.cur; if (!j) return;
    const m = l.match(/^info depth (\d+) .*?multipv (\d+) score (cp|mate) (-?\d+)(.*?) pv (.+)/);
    if (m && !/bound/.test(m[5])) {
      const v = +m[4], mate = m[3] === 'mate' ? v : null;
      j.L[m[2] - 1] = { d: +m[1], cp: mate === null ? v : (v > 0 ? 20000 - v : -20000 - v), mate, pv: m[6].trim().split(/\s+/) };
    }
    if (l.startsWith('bestmove')) { this.cur = null; j.done({ best: l.split(' ')[1], L: j.L.filter(Boolean), cut: j.cut }); this.next(); }
  }
  next() {
    if (this.cur || !this.up || !this.q.length) return;
    const j = this.cur = this.q.shift(), p = c => this.w.postMessage(c);
    p('setoption name UCI_LimitStrength value false'); (j.opts || []).forEach(p);
    p('setoption name MultiPV value ' + j.mpv); p('position fen ' + j.fen); p('go ' + j.go);
  }
  run(fen, go, mpv = 1, opts, bg) {
    return new Promise(done => {
      const j = { fen, go, mpv, opts, bg, L: [], done };
      if (bg) this.q.push(j); else {
        this.q = this.q.filter(x => !x.bg || (x.done({ L: [], cut: true }), false));
        this.q.push(j); if (this.cur && this.cur.bg) { this.cur.cut = true; this.w.postMessage('stop'); }
      }
      this.next();
    });
  }
  // full-strength look at a position, best lines first; remembered
  async look(fen, bg) {
    const hit = this.cache.get(fen); if (hit) return hit;
    const g = new Chess(fen); if (g.isGameOver()) return [];
    const r = await this.run(fen, bg ? 'depth 16 movetime 1600' : 'depth 14 movetime 900', 3, null, bg);
    if (r.cut && (!r.L[0] || r.L[0].d < 11)) return bg ? r.L : this.look(fen);
    this.cache.set(fen, r.L); if (this.cache.size > 400) this.cache.delete(this.cache.keys().next().value);
    return r.L;
  }
}

// score of a finished or searched position for the side that just moved
export function scoreAfter(fen, lines) {
  const g = new Chess(fen); if (g.isCheckmate()) return 20000; if (g.isGameOver()) return 0;
  return lines[0] ? -lines[0].cp : 0;
}
export async function judge(engine, before, move) {
  const pre = await engine.look(before); const g = new Chess(before); g.move(uci(move)); const after = g.fen();
  const post = await engine.look(after);
  const a = win(pre[0].cp), b = win(scoreAfter(after, post));
  const loss = move === pre[0].pv[0] ? 0 : Math.max(0, a - b);
  return { pre, post, after, loss, a, b, best: pre[0].pv };
}
