// "AI steals your job": chess with an "Ask AI" button.
//
// The whole fundament:
//   1. It's chess, but there's no check rule: capture the king to win.
//   2. On your turn, move by hand or ask the AI. The AI knows every rule and plays a strong move.
//   3. Every time you ask, you forget a skill. It starts tame (en passant, castling) and gets worse
//      (your knights forget how to knight). The AI still knows everything, so you need it more.
//   4. The AI learns from your hand moves. Its quality is the share of your last few moves you
//      made yourself. Ask all the time and it trains on its own output, and plays nonsense.
//
// Pieces are strings like 'wN', as in shared/chess.js. The dice come from the seed and the move
// number, and the AI's search has no clock, so two browsers always agree.
(function (root) {
  const C = root.Chess;
  const WORTH = { P: 1, N: 3, B: 3, R: 5, Q: 9, K: 0 };
  const DEFAULTS = {
    rot: 1,      // skills forgotten per ask
    memory: 6,   // how many of your recent moves the AI learns from
  };
  const clean = (o = {}) => ({
    rot: Number.isInteger(o.rot) && o.rot >= 0 && o.rot <= 5 ? o.rot : DEFAULTS.rot,
    memory: Number.isInteger(o.memory) && o.memory >= 2 && o.memory <= 20 ? o.memory : DEFAULTS.memory,
  });

  // ---- skills ----
  // back: towards your own side. left: towards your left, as you sit.
  const rows = (m, c) => (c === 'w' ? (m.to >> 3) - (m.from >> 3) : (m.from >> 3) - (m.to >> 3)); // > 0 is backwards
  const cols = (m, c) => (c === 'w' ? (m.to & 7) - (m.from & 7) : (m.from & 7) - (m.to & 7)); // < 0 is left
  const dist = m => Math.max(Math.abs((m.to >> 3) - (m.from >> 3)), Math.abs((m.to & 7) - (m.from & 7)));
  // Each skill: what it forbids. The text says it to whoever forgot: {Who} {they} {their}.
  const SKILLS = [
    { id: 'ep', tier: 1, name: 'En passant', no: m => m.ep, text: '{Who} forgot how to en passant. Not like {they} ever did anyway.' },
    { id: 'castle', tier: 1, name: 'Castling', no: m => m.rook !== undefined, text: '{Who} forgot how to castle. {They} won’t need it.' },
    { id: 'under', tier: 1, name: 'Promoting to anything but a queen', no: m => m.promo && m.promo !== 'Q', text: '{Who} forgot a pawn can promote to anything but a queen. Nobody remembers that.' },
    { id: 'double', tier: 1, name: 'Pawns moving two squares', no: m => m.two, text: '{Who} forgot pawns can move two squares at the start. One square is plenty.' },
    { id: 'Nback', tier: 2, type: 'N', name: 'Knights jumping backwards', no: (m, p, c) => p === 'N' && rows(m, c) > 0, text: '{Their} knights forgot how to jump backwards. Forward thinking only.' },
    { id: 'Bback', tier: 2, type: 'B', name: 'Bishops retreating', no: (m, p, c) => p === 'B' && rows(m, c) > 0, text: '{Their} bishops forgot how to retreat. They never admit a mistake anyway.' },
    { id: 'Rback', tier: 2, type: 'R', name: 'Rooks going backwards', no: (m, p, c) => p === 'R' && rows(m, c) > 0, text: '{Their} rooks forgot reverse gear.' },
    { id: 'Kback', tier: 2, type: 'K', name: 'The king stepping back', no: (m, p, c) => p === 'K' && rows(m, c) > 0, text: '{Their} king forgot how to step back. Leadership only moves forward.' },
    { id: 'far', tier: 2, name: 'Counting past three', no: (m, p) => 'BRQ'.includes(p) && dist(m) > 3, text: '{Their} bishops, rooks and queen forgot how to count past three. They stop there now.' },
    { id: 'Pcap', tier: 2, type: 'P', name: 'Pawns capturing', no: (m, p) => p === 'P' && m.cap, text: '{Their} pawns forgot how to capture. They’re pacifists now. Respect it.' },
    { id: 'Qdiag', tier: 3, type: 'Q', name: 'Queens moving diagonally', no: (m, p) => p === 'Q' && (m.from & 7) !== (m.to & 7) && m.from >> 3 !== m.to >> 3, text: '{Their} queen forgot the diagonals. She’s a rook with a crown now.' },
    { id: 'Rside', tier: 3, type: 'R', name: 'Rooks moving sideways', no: (m, p) => p === 'R' && m.from >> 3 === m.to >> 3, text: '{Their} rooks forgot sideways. Up and down only, like a lift.' },
    { id: 'Bleft', tier: 3, type: 'B', name: 'Bishops going left', no: (m, p, c) => p === 'B' && cols(m, c) < 0, text: '{Their} bishops forgot how to go left. Nobody knows why. Not even me.' },
    { id: 'Nall', tier: 3, type: 'N', name: 'Knights, entirely', no: (m, p) => p === 'N', text: '{Their} knights forgot how to knight. They just stand there now, being horses.' },
    { id: 'Ball', tier: 4, type: 'B', name: 'Bishops, entirely', no: (m, p) => p === 'B', text: '{Their} bishops forgot how to move at all. They’re praying for guidance. From me.' },
    { id: 'Pall', tier: 4, type: 'P', name: 'Pawns, entirely', no: (m, p) => p === 'P', text: '{Their} pawns forgot how to walk. Middle management has been informed.' },
    { id: 'Rall', tier: 4, type: 'R', name: 'Rooks, entirely', no: (m, p) => p === 'R', text: '{Their} rooks forgot everything. They’re just towers now. Decorative.' },
    { id: 'Qall', tier: 4, type: 'Q', name: 'Queens, entirely', no: (m, p) => p === 'Q', text: '{Their} queen forgot how to move. Don’t worry, I can still move her. For {them}.' },
    { id: 'Kall', tier: 4, type: 'K', name: 'The king, entirely', no: (m, p) => p === 'K', text: '{Who} forgot how to play chess. Don’t worry. I remember.' },
  ];
  const SKILL = Object.fromEntries(SKILLS.map(k => [k.id, k]));

  function start(opt, seed = 1) {
    return { ...C.start(), opt: clean(opt), seed: seed >>> 0, ply: 0, forgot: { w: [], b: [] }, recent: { w: '', b: '' }, asks: { w: 0, b: 0 }, over: null };
  }
  const copy = s => JSON.parse(JSON.stringify(s));

  // A number from 0 to n-1 for this turn and this purpose. The same state always gives the same one.
  function dice(s, what, n) {
    let h = (s.seed ^ Math.imul(s.ply + 1, 0x9E3779B1) ^ Math.imul(what, 0x85EBCA6B)) >>> 0;
    h = Math.imul(h ^ (h >>> 16), 0x7FEB352D) >>> 0;
    h = Math.imul(h ^ (h >>> 15), 0x846CA68B) >>> 0;
    return ((h ^ (h >>> 16)) >>> 0) % n;
  }

  // Model quality for c, 0 to 1: the share of their last opt.memory moves made by hand.
  // Before a player has moved, the AI has the whole internet to learn from: full quality.
  function quality(s, c = s.turn) {
    const r = s.recent[c].slice(-s.opt.memory).padStart(s.opt.memory, 'h');
    return [...r].filter(x => x === 'h').length / s.opt.memory;
  }
  // sharp, fine, shaky or collapsed: what the AI sounds like
  const mood = q => (q >= 0.8 ? 'sharp' : q >= 0.5 ? 'fine' : q >= 0.3 ? 'shaky' : 'collapsed');

  const all = s => C.pseudo(s);
  const allowed = (s, m, c = s.turn) => !s.forgot[c].some(id => SKILL[id].no(m, s.b[m.from][1], c));
  // The moves a player may still make by hand
  const moves = s => (s.over ? [] : all(s).filter(m => allowed(s, m)));
  // Piece types c can't move by hand at all any more
  const frozen = (s, c) => [...'PNBRQK'].filter(t => s.forgot[c].includes(t + 'all'));
  // Can a player ask? Only if there's a move to make.
  const canAsk = s => !s.over && all(s).length > 0;

  // The next skills to go: the tamest ones left, in an order the dice pick
  function forget(s, c, n, ev, salt = 0) {
    const out = s.forgot[c].slice();
    for (let k = 0; k < n; k++) {
      const left = SKILLS.filter(x => !out.includes(x.id));
      if (!left.length) break;
      const tier = Math.min(...left.map(x => x.tier)), l = left.filter(x => x.tier === tier);
      const id = l[dice(s, 50 + salt + k, l.length)].id;
      out.push(id);
      ev.push({ k: 'forgot', c, id });
    }
    return out;
  }
  // What's next, for the hint: the tier the next ask will hit
  const nextTier = (s, c) => { const left = SKILLS.filter(x => !s.forgot[c].includes(x.id)); return left.length ? Math.min(...left.map(x => x.tier)) : 0; };

  // ---- the AI's engine: no clock, so both browsers find the same move ----
  const VAL = { P: 100, N: 310, B: 325, R: 500, Q: 900, K: 0 };
  const MATE = 100000;
  function evaluate(s) { // from White's side
    let v = 0;
    for (let i = 0; i < 64; i++) {
      const p = s.b[i];
      if (!p) continue;
      const r = i >> 3, f = i & 7, mid = 3.5 - Math.max(Math.abs(r - 3.5), Math.abs(f - 3.5)), up = p[0] === 'w' ? 6 - r : r - 1;
      let x = VAL[p[1]];
      if (p[1] === 'P') x += up * up * 3;
      else if (p[1] !== 'K') x += mid * 8;
      else x -= mid * 10;
      v += p[0] === 'w' ? x : -x;
    }
    return v;
  }
  const side = s => (s.turn === 'w' ? evaluate(s) : -evaluate(s));
  const rank = m => (m.cap ? (m.cap[1] === 'K' ? 1e6 : 10 * VAL[m.cap[1]] - VAL[m.cap[1]] / 100) : 0) + (m.promo ? VAL[m.promo] : 0);
  const order = l => l.map((m, k) => [rank(m), k, m]).sort((a, b) => b[0] - a[0] || a[1] - b[1]).map(x => x[2]);
  function quiet(s, a, b, left, ply) {
    if (!s.b.includes(s.turn + 'K')) return -MATE + ply;
    const l = all(s);
    if (l.some(m => m.cap && m.cap[1] === 'K')) return MATE - ply;
    const v = side(s);
    if (v >= b || !left) return v;
    a = Math.max(a, v);
    for (const m of order(l.filter(m => m.cap))) {
      const x = -quiet(C.apply(s, m), -b, -a, left - 1, ply + 1);
      if (x >= b) return x;
      a = Math.max(a, x);
    }
    return a;
  }
  function search(s, a, b, depth, ply) {
    if (!s.b.includes(s.turn + 'K')) return -MATE + ply;
    if (!depth) return quiet(s, a, b, 4, ply);
    const l = all(s);
    if (!l.length) return 0;
    let best = -Infinity;
    for (const m of order(l)) {
      best = Math.max(best, -search(C.apply(s, m), -b, -Math.max(a, best), depth - 1, ply + 1));
      if (best >= b) break;
    }
    return best;
  }
  // Every move with the engine's score for it, best first
  function scores(s, depth = 2) {
    return order(all(s)).map(m => {
      const n = C.apply(s, m);
      return { m, v: m.cap && m.cap[1] === 'K' ? MATE : -search(n, -Infinity, Infinity, depth, 1) };
    }).sort((a, b) => b.v - a.v);
  }
  // What the AI plays for whoever's turn it is. The worse its quality, the noisier its judgement.
  // The move comes back with loss: how much worse it is than the best one the AI could see.
  function aiMove(s) {
    const l = scores(s);
    if (!l.length) return null;
    const q = quality(s), amp = Math.pow(1 - q, 1.4) * 1600;
    let pick = l[0], top = -Infinity;
    l.forEach((x, k) => {
      const v = Math.max(-3000, Math.min(3000, x.v)) + (amp ? dice(s, 100 + k, 1000) / 1000 * amp : 0);
      if (v > top) { top = v; pick = x; }
    });
    return { ...pick.m, ask: true, loss: Math.max(0, Math.min(3000, l[0].v) - Math.min(3000, pick.v)), q };
  }

  // Play a move. asked: the AI made it. Returns the new state; ev lists what happened.
  function act(s, m, asked = false, ev = []) {
    const me = s.turn;
    const n = { ...C.apply(s, m), opt: s.opt, seed: s.seed, ply: s.ply + 1, forgot: { ...s.forgot }, recent: { ...s.recent }, asks: { ...s.asks }, over: null };
    n.recent[me] = (s.recent[me] + (asked ? 'a' : 'h')).slice(-20);
    if (asked) { n.asks[me]++; n.forgot[me] = forget(s, me, s.opt.rot, ev); }
    if (!n.b.includes(C.other(me) + 'K')) n.over = { winner: me, asked };
    return n;
  }
  // An action from the other browser: { ask: true } or { from, to, promo }
  function find(s, a) {
    if (!a || typeof a !== 'object') return null;
    if (a.ask === true) return canAsk(s) ? aiMove(s) : null;
    return moves(s).find(m => m.from === a.from && m.to === a.to && (m.promo || '') === (a.promo || '')) || null;
  }

  const key = s => s.b.map(p => p || '.').join('') + s.turn + s.castle + s.ep + s.forgot.w.join() + ':' + s.forgot.b.join();
  // play | draw (nobody can move, the 50-move rule, or the same position three times)
  function status(s, seen = 0) {
    if (s.over) return 'over';
    if (!all(s).length) return 'draw';
    return s.half >= 100 || seen >= 3 || s.ply >= 600 ? 'draw' : 'play';
  }
  const points = (b, c) => b.reduce((n, p) => n + (p && p[0] === c ? WORTH[p[1]] : 0), 0);

  root.Automation = { DEFAULTS, WORTH, SKILLS, SKILL, clean, start, copy, dice, quality, mood, moves, allowed, frozen, canAsk, nextTier, evaluate, scores, aiMove, act, find, key, status, points, MATE };
  if (typeof module !== 'undefined') module.exports = root.Automation;
})(typeof window !== 'undefined' ? window : globalThis);
