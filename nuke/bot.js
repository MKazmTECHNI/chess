// The General: alpha-beta search that knows about the silo, the codes and the blast.
(function (root) {
  const C = root.Chess, N = root.Nuke;
  const VAL = { P: 100, N: 310, B: 325, R: 500, Q: 900, K: 0 };
  const MATE = 100000;
  let deadline = Infinity;

  // Moves the side under the missile still gets before it lands.
  function turnsLeft(s) {
    const m = s.missile, t = C.other(m.by);
    let n = 0;
    for (let k = 0, c = s.turn; k <= m.left; k++, c = C.other(c)) if (c === t) n++;
    return n;
  }
  // King steps to get out of the zone, or Infinity if every way out runs into the edge.
  function exit(s, i) {
    const r = s.opt.blast, R = s.missile.at >> 3, Cc = s.missile.at & 7, y = i >> 3, x = i & 7;
    const l = [];
    if (Cc - r - 1 >= 0) l.push(x - (Cc - r - 1));
    if (Cc + r + 1 <= 7) l.push(Cc + r + 1 - x);
    if (R - r - 1 >= 0) l.push(y - (R - r - 1));
    if (R + r + 1 <= 7) l.push(R + r + 1 - y);
    return Math.min(...l);
  }
  // How bad it is to have pieces under a missile. A king that can still get out is
  // worried in proportion to how far it has to go, so it starts running straight away.
  function fallout(s) {
    const m = s.missile, soon = 1 - m.left / (2 * s.opt.count), zone = N.zone(s, m.at);
    let v = 0;
    for (const i of zone) {
      const p = s.b[i];
      if (!p || p === 'xX') continue;
      let x;
      if (p[1] === 'K') {
        const need = exit(s, i), have = p[0] === m.by ? Infinity : turnsLeft(s);
        x = need > have ? 4000 : 400 + 500 * need;
      } else x = VAL[p[1]] * (.7 + .3 * soon);
      v += p[0] === 'w' ? -x : x;
    }
    return v;
  }

  // Score for White, in pawn hundredths.
  function evaluate(s) {
    if (s.over) return !s.over.winner ? -200 * (s.turn === 'w' ? 1 : -1) : s.over.winner === 'w' ? MATE : -MATE;
    let v = 0;
    for (let i = 0; i < 64; i++) {
      const p = s.b[i];
      if (!p || p === 'xX') continue;
      const r = i >> 3, c = i & 7, t = p[1], mid = 7 - Math.abs(r - 3.5) - Math.abs(c - 3.5);
      let x = VAL[t];
      if (t === 'P') { const up = p[0] === 'w' ? 6 - r : r - 1; x += up * up * 2; }
      else if (t !== 'K') x += mid * (t === 'N' || t === 'B' ? 6 : 2);
      v += p[0] === 'w' ? x : -x;
    }
    for (const i of N.SILO) { const o = N.owner(s.b, i); if (o) v += o === 'w' ? 35 : -35; }
    if (s.missile) v += fallout(s);
    else {
      const ready = .4 + .6 * s.fuel / s.opt.fuel; // codes matter more as the tank fills
      v += s.codes * 22 * ready;
      if (N.fuelled(s)) { if (N.cracked(s, 'w')) v += 120; if (N.cracked(s, 'b')) v -= 120; }
    }
    return v;
  }
  const score = s => (s.turn === 'w' ? 1 : -1) * evaluate(s);

  // Where a missile would do the most good: enemy pieces in the zone, ours not.
  function targets(s, few = 3) {
    const me = s.turn, l = [];
    for (let at = 0; at < 64; at++) {
      let v = 0;
      for (const i of N.zone(s, at)) {
        const p = s.b[i];
        if (!p || p === 'xX') continue;
        const x = p[1] === 'K' ? 1200 : VAL[p[1]];
        v += p[0] === me ? -x * 1.2 : x;
      }
      l.push({ launch: at, v });
    }
    return l.sort((a, b) => b.v - a.v).slice(0, few).filter(x => x.v > 0);
  }

  const rank = m => ('launch' in m ? 5000 : m.cap ? (m.cap[1] === 'K' ? 9000 : VAL[m.cap[1]] + 50) : 0) + (m.promo ? VAL[m.promo] : 0);
  const actions = s => [...(N.canLaunch(s) ? targets(s) : []), ...N.moves(s)].sort((a, b) => rank(b) - rank(a));

  function quiet(s, a, b, left, ply) {
    if (s.over) return score(s) > 0 ? MATE - ply : score(s) < 0 ? -MATE + ply : score(s);
    const v = score(s);
    if (v >= b || !left) return v;
    a = Math.max(a, v);
    for (const m of N.moves(s).filter(m => m.cap).sort((x, y) => rank(y) - rank(x))) {
      const x = -quiet(N.act(s, m), -b, -a, left - 1, ply + 1);
      if (x >= b) return x;
      a = Math.max(a, x);
    }
    return a;
  }
  function search(s, a, b, depth, ply) {
    if (Date.now() > deadline) throw 'time';
    if (s.over) return quiet(s, a, b, 0, ply);
    if (!depth) return quiet(s, a, b, 4, ply);
    const l = actions(s);
    if (!l.length) return 0;
    let best = -Infinity;
    for (const m of l) {
      best = Math.max(best, -search(N.act(s, m), -b, -Math.max(a, best), depth - 1, ply + 1));
      if (best >= b) break;
    }
    return best;
  }

  // Returns a move or { launch: square }.
  // Easy knows exactly what the missile is for, but looks only a move or two ahead and
  // now and then settles for a decent move instead of the best one.
  function choose(s, level, ms) {
    const hard = level === 'hard';
    let l = actions(s);
    if (!l.length) return null;
    const won = l.find(m => N.act(s, m).over?.winner === s.turn);
    if (won) return won;
    let pick = l[0], scores = [];
    deadline = Date.now() + (ms || (hard ? 1200 : 400));
    try {
      for (let d = 1; d < (hard ? 8 : 3); d++) {
        let a = -Infinity, top = null;
        const now = [];
        for (const m of l) {
          const v = -search(N.act(s, m), -Infinity, hard ? -a : Infinity, d - 1, 1);
          now.push({ m, v });
          if (v > a) { a = v; top = m; }
        }
        pick = top; scores = now;
        l = [top, ...l.filter(m => m !== top)];
        if (Math.abs(a) > MATE / 2) break;
      }
    } catch (e) { if (e !== 'time') throw e; }
    deadline = Infinity;
    if (!hard && scores.length && Math.random() < .3) {
      const best = Math.max(...scores.map(x => x.v)), ok = scores.filter(x => x.v > best - 150 && x.v > -MATE / 2);
      if (ok.length) pick = ok[Math.floor(Math.random() * ok.length)].m;
    }
    return pick;
  }

  root.General = { choose, evaluate, targets };
  if (typeof module !== 'undefined') module.exports = root.General;
})(typeof window !== 'undefined' ? window : globalThis);
