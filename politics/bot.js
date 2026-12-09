// The computer opponent. Plays chess under whatever laws are in force, and backs bills too.
(function (root) {
  const G = root.Politics, { WORTH, row, col } = root.PoliticsLaws;
  const MATE = 100000;
  let deadline = Infinity;

  function evaluate(s) {
    let v = 0, men = 0;
    for (const p of s.b) if (p) men++;
    for (let i = 0; i < 64; i++) {
      const p = s.b[i];
      if (!p) continue;
      const mid = 7 - Math.abs(row(i) - 3.5) - Math.abs(col(i) - 3.5), up = p.c === 'w' ? 6 - row(i) : row(i) - 1;
      let x = WORTH[p.t] * 100;
      if (p.lead) x += men < 13 && p.t === 'K' ? mid * 8 : -mid * 6 - (p.t === 'P' ? up * 12 : 0); // keep the leader at home
      else if (p.t === 'P') x += up * up * 2 + (col(i) > 1 && col(i) < 6 ? up * 5 : 0);
      else x += mid * ('NB'.includes(p.t) ? 7 : 2);
      v += p.c === 'w' ? x : -x;
    }
    return s.turn === 'w' ? v : -v;
  }

  const score = (s, m) => (m.cap >= 0 ? (G.takesLeader(s, m) ? 9000 : s.b[m.cap].c === s.turn ? -900 : WORTH[s.b[m.cap].t] * 100 - WORTH[s.b[m.from].t]) : 0) + (m.promo ? WORTH[m.promo] * 90 : 0);
  const sorted = (s, l) => l.map(m => [score(s, m), m]).sort((a, b) => b[0] - a[0]).map(x => x[1]);

  function quiet(s, a, b, left, ply) {
    const caps = sorted(s, G.legal(s).filter(m => m.cap >= 0 && s.b[m.cap].c !== s.turn));
    if (caps.length && G.takesLeader(s, caps[0]) && G.apply(s, caps[0]).over) return MATE - ply;
    const v = evaluate(s);
    if (v >= b || !left) return v;
    a = Math.max(a, v);
    for (const m of caps) {
      const x = -quiet(G.apply(s, m), -b, -a, left - 1, ply + 1);
      if (x >= b) return x;
      a = Math.max(a, x);
    }
    return a;
  }
  function search(s, a, b, depth, ply = 1) {
    if (Date.now() > deadline) throw 'time';
    if (s.over) return -MATE + ply;
    if (!depth) return quiet(s, a, b, 4, ply);
    let best = -Infinity;
    for (const m of sorted(s, G.legal(s))) {
      best = Math.max(best, -search(G.apply(s, m), -b, -Math.max(a, best), depth - 1, ply + 1));
      if (best >= b) break;
    }
    return best === -Infinity ? evaluate(s) : best;
  }

  function choose(s, level) {
    const hard = level === 'hard', moves = G.legal(s);
    if (!moves.length) return { t: 'pass' };
    const quick = moves.map(m => { const n = G.apply(s, m); return { m, n, v: (n.over ? MATE : -quiet(n, -MATE, MATE, 2, 1)) + Math.random() * (hard ? 8 : 130) }; });
    quick.sort((a, b) => b.v - a.v);
    let pick = quick[0];
    if ((hard || s.b.filter(Boolean).length < 9) && !pick.n.over) {
      deadline = Date.now() + (hard ? 900 : 250);
      let list = quick;
      try {
        for (let d = 1; d < 6; d++) {
          let a = -Infinity, top = null;
          for (const x of list) {
            const v = x.n.over ? MATE : -search(x.n, -Infinity, -a, d);
            if (v > a) { a = v; top = x; }
          }
          if (!top) break;
          pick = top;
          list = [top, ...list.filter(x => x !== top)];
          if (Math.abs(a) > MATE / 2) break;
        }
      } catch (e) { if (e !== 'time') throw e; }
      deadline = Infinity;
    }
    return { t: 'move', ...pick.m };
  }

  // What a bill is worth to us: try it out a few times (some are random) and look at the board.
  function worth(s, v) {
    const c = s.turn;
    let t = 0;
    for (let k = 0; k < 3; k++) {
      const n = G.copy(s);
      n.seed = Math.floor(Math.random() * 2 ** 31);
      G.enact(n, s.bills[v]);
      n.turn = 'w'; // white moves first after a vote
      n.over = null;
      const x = search(n, -MATE, MATE, 0);
      t += (c === 'w' ? x : -x) - (G.threats(n, c).length ? 60 : 0);
    }
    return t / 3;
  }

  // Back a bill, and bribe if the vote is close. Returns a list of actions, to be played first.
  function lobby(s, level) {
    const c = s.turn, hard = level === 'hard';
    if (s.voteIn > 1 && s.back[c] >= 0) return []; // made up its mind; look again just before the vote
    const gap = worth(s, 0) - worth(s, 1) + (Math.random() - .5) * (hard ? 10 : 120);
    const v = gap >= 0 ? 0 : 1, out = s.back[c] === v ? [] : [{ t: 'back', v }];
    if (out.length) s = G.act(s, out[0]);
    // Just before the vote, buy whatever it takes, cheapest votes first. Only if the bill matters.
    if (s.voteIn > 1 || Math.abs(gap) < (hard ? 20 : 60) || (!hard && Math.random() < .5)) return out;
    for (let k = 0; k < 6; k++) {
      const n = G.poll(s);
      if (n[v] > n[1 - v]) break;
      const gain = p => { const x = G.ballot(s, p); return (x.v === 1 - v ? 2 : 1) * x.w / G.price(p); };
      const l = s.b.filter(p => p && G.canBribe(s, p)).sort((a, b) => gain(b) - gain(a));
      if (!l.length) break;
      const a = { t: 'bribe', id: l[0].id };
      s = G.act(s, a); out.push(a);
    }
    return out;
  }

  root.Minister = { choose, lobby };
  if (typeof module !== 'undefined') module.exports = root.Minister;
})(typeof window !== 'undefined' ? window : globalThis);
