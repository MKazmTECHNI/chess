// "There's an inconspicuous thermonuclear missile": who holds the silo, the launch codes, fuel, the blast.
// You win by capturing the enemy king, by hand or by missile. Check is only a warning.
// No randomness anywhere, so an online game is just the list of moves.
(function (root) {
  const C = root.Chess;
  const SILO = [27, 28, 35, 36]; // d5 e5 d4 e4
  const CRACK = 10;              // the codes bar runs from -10 (Black cracked it) to 10 (White did)
  const CRATER = 6;              // turns a crater stays
  const WORTH = { P: 1, N: 3, B: 3, R: 5, Q: 9, K: 0 };

  // Game options, set on the page. Each game carries its own copy in s.opt.
  const DEFAULTS = {
    blast: 2,      // radius: 1 = 3x3, 2 = 5x5, 3 = 7x7
    count: 3,      // moves the target gets before it lands
    fuel: 30,      // fuel needed: one a round (two once half the material is gone), plus the points of every capture
    turn: true,    // retaking the middle turns the missile around (off: it's called off)
    craters: true, // the blast leaves craters nobody can enter for a while
    sabotage: true,// capturing a piece in the middle knocks the codes your way
  };

  const start = (opt = {}) => ({ ...C.start(), opt: { ...DEFAULTS, ...opt }, codes: 0, fuel: 0, missile: null, craters: {}, ply: 0, over: null });
  const copy = s => ({ ...s, b: s.b.slice(), craters: { ...s.craters }, missile: s.missile && { ...s.missile } });
  const sign = c => (c === 'w' ? 1 : -1);

  // Pieces on or attacking a square, per side. Craters belong to nobody.
  function pull(b, i) {
    if (b[i] === 'xX') return { w: 0, b: 0 };
    const w = C.attackers(b, i, 'w').length + (b[i] && b[i][0] === 'w' ? 1 : 0);
    return { w, b: C.attackers(b, i, 'b').length + (b[i] && b[i][0] === 'b' ? 1 : 0) };
  }
  const owner = (b, i) => { const p = pull(b, i); return p.w > p.b ? 'w' : p.b > p.w ? 'b' : null; };
  // Who holds the missile: whoever owns more of the four middle squares.
  // On a tie, whoever has more pieces aimed at the middle in total.
  function hold(s) {
    const n = { w: 0, b: 0 }, all = { w: 0, b: 0 };
    for (const i of SILO) {
      const p = pull(s.b, i);
      all.w += p.w; all.b += p.b;
      if (p.w !== p.b) n[p.w > p.b ? 'w' : 'b']++;
    }
    const by = n.w !== n.b ? (n.w > n.b ? 'w' : 'b') : all.w !== all.b ? (all.w > all.b ? 'w' : 'b') : null;
    return { w: n.w, b: n.b, by };
  }

  const cracked = (s, c) => s.codes * sign(c) >= CRACK;
  const fuelled = s => s.fuel >= s.opt.fuel;
  // You also can't be losing the middle at the time, or it would turn straight round.
  const canLaunch = (s, c = s.turn) => !s.over && !s.missile && fuelled(s) && cracked(s, c) && hold(s).by !== C.other(c);
  // The squares a blast on `at` destroys.
  function zone(s, at) {
    const r = s.opt.blast, out = [];
    for (let y = (at >> 3) - r; y <= (at >> 3) + r; y++) for (let x = (at & 7) - r; x <= (at & 7) + r; x++) if (C.on(y, x)) out.push(y * 8 + x);
    return out;
  }

  // Ordinary moves: no stepping into craters.
  const moves = s => (s.over ? [] : C.pseudo(s).filter(m => !(m.cap && m.cap[0] === 'x')));
  const kings = (b, c) => b.includes(c + 'K');

  // Everything that happens at the end of a turn. n is a fresh copy, me the side that just played.
  function after(n, me, ev) {
    n.ply++;
    for (const i in n.craters) if (!--n.craters[i]) { delete n.craters[i]; if (n.b[i] === 'xX') n.b[i] = null; }
    const h = hold(n);
    if (n.missile) {
      if (h.by && h.by !== n.missile.by) {
        if (n.opt.turn) { n.missile.by = h.by; n.missile.at ^= 56; n.missile.left = 2 * n.opt.count - 1; ev.push({ k: 'turned', by: h.by }); } // the clock restarts: its new target gets the full time to react
        else { n.missile = null; ev.push({ k: 'abort', by: h.by }); }
      }
      if (n.missile && !n.missile.left--) blast(n, ev);
    } else {
      if (me === 'b') n.fuel = Math.min(n.opt.fuel, n.fuel + (points(n.b, 'w') + points(n.b, 'b') <= 39 ? 2 : 1));
      // You score for holding the middle only once the other side has had a go at taking it.
      // A contested middle lets the codes slip back towards nobody's.
      if (h.by && h.by !== me) n.codes = Math.max(-CRACK, Math.min(CRACK, n.codes + sign(h.by) * (h[h.by] >= 3 ? 2 : 1)));
      else if (!h.by && n.codes && me === 'b') n.codes -= Math.sign(n.codes);
    }
    const w = kings(n.b, 'w'), b = kings(n.b, 'b');
    if (!w || !b) n.over = { winner: w ? 'w' : b ? 'b' : null, why: ev.some(e => e.k === 'boom') ? 'nuke' : 'capture' };
    return n;
  }

  function blast(n, ev) {
    const m = n.missile, hit = [];
    for (const i of zone(n, m.at)) {
      if (n.b[i] && n.b[i] !== 'xX') hit.push(n.b[i]);
      if (n.opt.craters) { n.b[i] = 'xX'; n.craters[i] = CRATER; } else n.b[i] = null;
    }
    C.fixCastle(n);
    n.missile = null; n.codes = 0; n.fuel = 0; n.half = 0; n.ep = -1;
    ev.push({ k: 'boom', at: m.at, by: m.by, hit });
  }

  // a = a move from moves(s), or { launch: square }. Returns the new state; ev lists what happened.
  function act(s, a, ev = []) {
    const me = s.turn;
    let n;
    if ('launch' in a) {
      n = copy(s);
      n.missile = { by: me, at: a.launch, left: 2 * s.opt.count - 1 };
      n.codes = 0; n.fuel = 0; n.turn = C.other(me); n.ep = -1; n.half = 0;
      ev.push({ k: 'launch', by: me, at: a.launch });
    } else {
      n = C.apply(s, a);
      n.craters = { ...s.craters }; n.missile = s.missile && { ...s.missile };
      if (a.cap) {
        if (!n.missile) n.fuel = Math.min(n.opt.fuel, n.fuel + WORTH[a.cap[1]]);
        if (n.opt.sabotage && !n.missile && SILO.includes(a.to) && a.cap[1] !== 'K') n.codes = Math.max(-CRACK, Math.min(CRACK, n.codes + sign(me)));
      }
    }
    return after(n, me, ev);
  }

  // Is this action allowed right now? Used for moves that come from the other player online.
  function find(s, a) {
    if (!a || typeof a !== 'object') return null;
    if ('launch' in a) return Number.isInteger(a.launch) && a.launch >= 0 && a.launch < 64 && canLaunch(s) ? { launch: a.launch } : null;
    return moves(s).find(m => m.from === a.from && m.to === a.to && (m.promo || '') === (a.promo || '')) || null;
  }

  const key = s => s.b.map(p => p || '.').join('') + s.turn + s.castle + s.ep + s.codes + ':' + s.fuel + JSON.stringify(s.missile) + Object.keys(s.craters).join();

  // play | draw (nothing to do, the 50-move rule, or the same position three times)
  function status(s, seen = 0) {
    if (s.over) return 'over';
    if (!moves(s).length && !canLaunch(s)) return 'draw';
    return s.half >= 100 || seen >= 3 || s.ply >= 600 ? 'draw' : 'play';
  }
  const points = (b, c) => b.reduce((n, p) => n + (p && p[0] === c ? WORTH[p[1]] : 0), 0);

  root.Nuke = { DEFAULTS, SILO, CRACK, CRATER, WORTH, start, copy, pull, owner, hold, cracked, fuelled, canLaunch, zone, moves, act, find, key, status, points, kings };
  if (typeof module !== 'undefined') module.exports = root.Nuke;
})(typeof window !== 'undefined' ? window : globalThis);
