// The CEO: a chess search over the moves it still remembers, plus a decision every turn about
// whether to ask the AI instead. It asks when the AI's move is better by more than the skill it
// would forget is worth, and it knows the AI gets worse the more it's asked. Mostly.
(function (root) {
  const C = root.Chess, A = root.Automation;
  const MATE = A.MATE;
  let deadline = Infinity;

  // From the side to move. Forgotten skills are a worry: the worse ones, the bigger the worry.
  const COST = { 1: 15, 2: 45, 3: 110, 4: 170 };
  const rot = (s, c) => s.forgot[c].reduce((n, id) => n + COST[A.SKILL[id].tier], 0);
  const side = s => { const v = A.evaluate(s) + rot(s, 'b') - rot(s, 'w'); return s.turn === 'w' ? v : -v; };

  const score = m => (m.cap ? (m.cap[1] === 'K' ? 1e6 : 10 * A.WORTH[m.cap[1]] * 100) : 0) + (m.promo ? 800 : 0);
  const order = l => l.map(m => [score(m), m]).sort((a, b) => b[0] - a[0]).map(x => x[1]);
  // In the search, both sides make the moves they still remember. The other side may ask the AI,
  // which knows everything, so for them look at every move.
  const options = (s, me) => (s.turn === me ? A.moves(s) : C.pseudo(s));

  function quiet(s, a, b, left, ply, me) {
    if (!s.b.includes(s.turn + 'K')) return -MATE + ply;
    const l = options(s, me);
    if (l.some(m => m.cap && m.cap[1] === 'K')) return MATE - ply;
    const v = side(s);
    if (v >= b || !left) return v;
    a = Math.max(a, v);
    for (const m of order(l.filter(m => m.cap))) {
      const x = -quiet(C.apply(s, m), -b, -a, left - 1, ply + 1, me);
      if (x >= b) return x;
      a = Math.max(a, x);
    }
    return a;
  }
  function search(s, a, b, depth, ply, me) {
    if (Date.now() > deadline) throw 'time';
    if (!s.b.includes(s.turn + 'K')) return -MATE + ply;
    if (!depth) return quiet(s, a, b, 4, ply, me);
    const l = options(s, me);
    if (!l.length) return 0;
    let best = -Infinity;
    for (const m of order(l)) {
      best = Math.max(best, -search(C.apply(s, m), -b, -Math.max(a, best), depth - 1, ply + 1, me));
      if (best >= b) break;
    }
    return best;
  }
  // The value of a move for the side making it
  const worth = (s, m, depth, me) => { const n = A.act(s, m, !!m.ask); return n.over ? MATE : -search(n, -Infinity, Infinity, depth, 1, me); };

  // Returns a move to play by hand, or { ask: true }.
  function choose(s, level) {
    const me = s.turn, l = A.moves(s), hard = level === 'hard';
    if (!l.length) return A.canAsk(s) ? { ask: true } : null;
    const quick = l.map(m => ({ m, v: worth(s, m, 0, me) })).sort((a, b) => b.v - a.v);
    let pick = quick[0];
    if (!hard) { // easy: sees captures, misses plans, gets distracted
      const ok = quick.filter(x => x.v > pick.v - 120);
      if (Math.random() < .35) pick = ok[Math.floor(Math.random() * ok.length)];
    } else {
      deadline = Date.now() + 900;
      let list = quick;
      try {
        for (let d = 1; d < 6; d++) {
          let a = -Infinity, top = null;
          for (const x of list) {
            const v = worth(s, x.m, d, me);
            if (v > a) { a = v; top = x; }
          }
          pick = { m: top.m, v: a };
          list = [top, ...list.filter(x => x !== top)];
          if (Math.abs(a) > MATE / 2) break;
        }
      } catch (e) { if (e !== 'time') throw e; }
      deadline = Infinity;
    }
    // Would the AI do better? Its move, judged the same way, with the forgetting priced in.
    // The easy CEO is lazier: it doesn't care how worn out the AI is, and sometimes asks for no reason.
    if (A.canAsk(s)) {
      const ai = A.aiMove(s), v = worth(s, ai, hard ? 1 : 0, me), q = A.quality(s);
      const margin = hard ? 40 + 60 * (1 - q) : 50;
      if (v > pick.v + margin || (!hard && q >= .5 && Math.random() < .08)) return { ask: true };
    }
    return pick.m;
  }

  root.CEO = { choose };
  if (typeof module !== 'undefined') module.exports = root.CEO;
})(typeof window !== 'undefined' ? window : globalThis);
