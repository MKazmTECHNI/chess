// The House: our own alpha-beta engine (not Stockfish), so it knows amazons,
// chips, double kings and spins.
(function (root) {
  const C = root.Chess, G = root.Gamble;
  const VAL = { P: 100, N: 310, B: 325, R: 500, Q: 900, A: 1250, K: 700 }; // K = a spare king
  const CHIPS = [0, 50, 60, 66, 70, 72]; // the last chip can save your king, the rest are for spending
  const MATE = 100000;
  let deadline = Infinity;

  // Score in centipawns -> chance of winning. Spins are judged on this, so the
  // House plays safe when it is ahead and takes long shots when it is losing.
  const chance = v => 1 / (1 + Math.exp(-v / 400));

  function evaluate(s) {
    let v = CHIPS[s.chips.w] - CHIPS[s.chips.b], men = 0;
    for (const p of s.b) if (p) men++;
    const late = men < 13;
    for (let i = 0; i < 64; i++) {
      const p = s.b[i];
      if (!p) continue;
      const r = i >> 3, c = i & 7, t = p[1];
      const mid = 7 - Math.abs(r - 3.5) - Math.abs(c - 3.5);
      let x = VAL[t];
      if (t === 'P') { const up = p[0] === 'w' ? 6 - r : r - 1; x += up * up * 2 + (c > 1 && c < 6 ? up * 5 : 0); }
      else if (t === 'K') x += mid * (late ? 10 : -6);
      else x += mid * (t === 'N' || t === 'B' ? 7 : 2);
      v += p[0] === 'w' ? x : -x;
    }
    return (s.turn === 'w' ? v : -v) + (s.skip ? (G.opt(s).rescue ? 70 : 250) : 0); // two moves in a row are worth something
  }

  const score = m => (m.cap ? (m.cap[1] === 'K' ? 9000 : VAL[m.cap[1]] + 50) : 0) + (m.promo ? VAL[m.promo] : 0);
  const order = ms => ms.sort((a, b) => score(b) - score(a));
  // Moves sorted best capture first; a king capture that wins on the spot is always first.
  const wins = (s, m) => !!m && !!m.cap && m.cap[1] === 'K' && G.kings(s, C.other(s.turn)) === 1;

  // Value of position n for whoever moves in s. A missed turn can mean the same
  // player moves again, so the sign doesn't always flip.
  const value = (s, n, a, b, f) => (n.turn === s.turn ? f(n, a, b) : -f(n, -b, -a));

  // Play out captures so the evaluation isn't taken mid-exchange.
  function quiet(s, a, b, left = 5, ply = 0) {
    const caps = order(C.pseudo(s).filter(m => m.cap));
    if (wins(s, caps[0])) return MATE - ply;
    const v = evaluate(s);
    if (v >= b || !left) return v;
    a = Math.max(a, v);
    for (const m of caps) {
      const x = value(s, G.move(s, m), a, b, (n, a, b) => quiet(n, a, b, left - 1, ply + 1));
      if (x >= b) return x;
      a = Math.max(a, x);
    }
    return a;
  }

  function search(s, a, b, depth, ply = 1, extra = 1) {
    if (Date.now() > deadline) throw 'time';
    if (!depth) {
      if (!extra || !C.inCheck(s)) return quiet(s, a, b, 5, ply);
      depth = 1; extra = 0; // look one move further when in check
    }
    const moves = order(C.pseudo(s));
    if (!moves.length) return 0;
    if (wins(s, moves[0])) return MATE - ply;
    let best = -Infinity;
    for (const m of moves) {
      best = Math.max(best, value(s, G.move(s, m), Math.max(a, best), b, (n, a, b) => search(n, a, b, depth - 1, ply + 1, extra)));
      if (best >= b) break;
    }
    return best;
  }

  // Chance of winning after gambling the piece on sq, averaged over every result.
  function spinChance(s, sq, f) {
    let all = G.outcomes(s, sq), total = 0;
    if (s.b[sq][1] === 'K') for (const kind of 'jt') { // a sample of teleport squares is enough
      const jumps = all.filter(o => o.kind === kind), step = Math.ceil(jumps.length / 12);
      const few = jumps.filter((o, i) => i % step === 0);
      all = [...all.filter(o => o.kind !== kind), ...few.map(o => ({ ...o, p: o.p * jumps.length / few.length }))];
    }
    for (const o of all) total += o.p * chance(value(s, o.next, -Infinity, Infinity, f));
    return total;
  }
  function rankSpins(s, squares, f) {
    return squares.map(sq => ({ sq, p: spinChance(s, sq, f) })).sort((a, b) => b.p - a.p);
  }

  // Returns { move } or { spin: square }
  function choose(s, level) {
    const hard = level === 'hard', moves = order(C.pseudo(s));
    if (wins(s, moves[0])) return { move: moves[0] };
    const glance = n => quiet(n, -MATE, MATE, 2, 1);
    const mine = s.b.map((p, i) => i).filter(i => G.canGamble(s, i));
    const spins = rankSpins(s, mine, glance);
    if (!moves.length) return { spin: spins[0].sq };

    const quick = moves.map(m => ({ m, v: value(s, G.move(s, m), -MATE, MATE, glance) }));
    let bar = chance(Math.max(...quick.map(x => x.v))); // what a spin has to beat
    for (const x of quick) x.v += Math.random() * (hard ? 8 : 120);
    quick.sort((a, b) => b.v - a.v);
    const mate = moves.find(m => { const n = G.move(s, m); return n.turn !== s.turn && G.checkmate(n); });
    if (mate && !hard) return { move: mate };

    let pick = quick[0].m, found = 0;
    const depths = []; // best score found at each depth
    if (hard || s.b.filter(Boolean).length < 9) { // easy still needs to know how to finish a game
      deadline = Date.now() + (hard ? 800 : 250);
      let list = quick.map(x => x.m);
      try {
        for (let d = 1; d < 7; d++) {
          let a = -Infinity, top = null;
          for (const m of list) {
            const v = value(s, G.move(s, m), a, Infinity, (n, a, b) => search(n, a, b, d));
            if (v > a) { a = v; top = m; }
          }
          pick = top; found = depths[d] = a;
          list = [top, ...list.filter(m => m !== top)];
          if (Math.abs(a) > MATE / 2) break;
        }
      } catch (e) { if (e !== 'time') throw e; }
      deadline = Infinity;
    }
    if (!spins.length || found > MATE / 2) return { move: pick };

    let best = spins[0];
    if (hard) {
      // Judge the most promising spins as deeply as the moves, against the same yardstick.
      const king = spins.find(x => s.b[x.sq][1] === 'K');
      // A piece that is about to be captured anyway is the best thing to gamble.
      const doomed = spins.filter(x => 'NBRQA'.includes(s.b[x.sq][1]) && C.attackers(s.b, x.sq, C.other(s.turn)).length);
      const tries = [...new Set([...spins.slice(0, 3), ...doomed.slice(0, 2), king])].filter(Boolean).map(x => x.sq);
      deadline = Date.now() + 700;
      try {
        for (let d = 1; d < 3 && depths[d] !== undefined; d++) {
          best = rankSpins(s, tries, (n, a, b) => search(n, a, b, d))[0];
          bar = chance(depths[d]);
        }
      } catch (e) { if (e !== 'time') throw e; }
      deadline = Infinity;
      if (found < -MATE / 2) bar = 0; // every move loses the king: spin
      return best.p > bar + 0.003 ? { spin: best.sq } : { move: pick };
    }
    const itch = Math.random() < 0.3 ? 0.07 : 0; // easy sometimes just feels lucky
    return best.p + itch > bar ? { spin: best.sq } : { move: pick };
  }

  root.House = { choose };
  if (typeof module !== 'undefined') module.exports = root.House;
})(typeof window !== 'undefined' ? window : globalThis);
