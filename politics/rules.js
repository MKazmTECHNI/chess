// "It gets political": chess, plus a vote on a new law every few rounds. The laws are in laws.js.
// You win by capturing the enemy leader. Check is only a warning, so any move is allowed.
//
// The whole fundament:
//   1. It's chess. Capture the leader to win.
//   2. Every few rounds Parliament gets two random bills, and every piece votes.
//      Richer pieces get more votes (a queen has 9, a pawn 1). Pieces vote the way their king does,
//      unless a bill touches something they really care about. Some pawns don't bother.
//   3. You back a bill, and you can bribe pieces, yours or theirs, with cash.
//   4. Laws last a few votes (or forever, in the options).
//
// A game is a start seed plus a list of actions, so the same list always gives the same game.
// s.turn: w, b, or end (the round is being wrapped up: laws do their thing, maybe a vote)
(function (root) {
  const L = root.PoliticsLaws, { LAWS, NAMES, WORTH, foe, free, rnd, any, unblock } = L;

  // Game options, set on the page. Each game carries its own copy in s.opt.
  const DEFAULTS = {
    every: 3,  // rounds between votes (the first one comes a round sooner)
    last: 4,   // votes a law lasts. 0 = forever
    max: 4,    // laws in force at once, not counting cosmetic ones. One more and the oldest goes
    off: [],   // laws that never come up
  };
  const CASH = 2, MAX_CASH = 9;
  const VOTES = { P: 1, G: 2, N: 3, B: 3, R: 5, Q: 9, A: 12, K: 4 }; // money talks
  const clean = (o = {}) => {
    const n = v => Number.isInteger(v);
    return {
      every: n(o.every) && o.every >= 1 && o.every <= 10 ? o.every : DEFAULTS.every,
      last: n(o.last) && o.last >= 0 && o.last <= 20 ? o.last : DEFAULTS.last,
      max: n(o.max) && o.max >= 1 && o.max <= 20 ? o.max : DEFAULTS.max,
      off: Array.isArray(o.off) ? o.off.filter(id => typeof id === 'string' && id in LAWS).sort() : [],
    };
  };

  function start(seed, opt) {
    opt = clean(opt);
    const s = {
      b: Array(64).fill(null), x: {}, turn: 'w', round: 1, ep: -1, epAt: -1, seed: seed | 0, shift: 0, nid: 1,
      laws: [], used: [], bills: [], back: { w: -1, b: -1 }, voteIn: Math.max(1, opt.every - 1), opt, cash: { w: CASH, b: CASH }, bribed: {}, votes: 0,
      last: { w: 0, b: 0 }, killer: { w: 0, b: 0 }, dead: [], over: null,
    };
    s.shift = rnd(s, 1000);
    const back = 'RNBQKBNR', seen = {};
    const put = (c, t, i) => {
      const pool = NAMES[t], n = seen[t] = (seen[t] || 0) + 1;
      s.b[i] = { id: s.nid++, c, t, name: pool[(n + s.shift) % pool.length], moved: false, lead: t === 'K' };
    };
    for (let f = 0; f < 8; f++) { put('b', back[f], f); put('b', 'P', 8 + f); put('w', 'P', 48 + f); put('w', back[f], 56 + f); }
    propose(s);
    return s;
  }
  const copy = s => JSON.parse(JSON.stringify(s));

  // ---- which laws are active ----
  const cache = new WeakMap();
  function rules(s) {
    let r = cache.get(s.laws);
    if (!r) {
      r = { on: {}, also: [], instead: [], moves: [], bar: [], after: [] };
      for (const { id } of s.laws) {
        r.on[id] = true;
        for (const k of ['also', 'instead', 'moves', 'bar', 'after']) if (LAWS[id][k]) r[k].push(LAWS[id][k]);
      }
      cache.set(s.laws, r);
    }
    return r;
  }
  const NONE = { on: {}, also: [], instead: [], moves: [], bar: [], after: [] };
  const has = (s, id) => !!rules(s).on[id];

  // ---- moves ----
  const ORTH = [[0, 1], [0, -1], [1, 0], [-1, 0]], DIAG = [[1, 1], [1, -1], [-1, 1], [-1, -1]], QUEEN = ORTH.concat(DIAG);
  const leaps = (a, b) => [[a, b], [b, a], [-a, b], [-b, a], [a, -b], [b, -a], [-a, -b], [-b, -a]];
  const JUMP = leaps(1, 2), CAMEL = leaps(1, 3);
  // [directions, how far, may capture]
  const STEPS = {
    N: [[JUMP, 1, true]], C: [[CAMEL, 1, true]], B: [[DIAG, 7, true]], R: [[ORTH, 7, true]], Q: [[QUEEN, 7, true]], K: [[QUEEN, 1, true]],
    A: [[QUEEN, 7, true], [JUMP, 1, true]], D: [[QUEEN, 2, true]], // D: up to two squares
    k: [[QUEEN, 1, false]], o: [[ORTH, 1, false]], n: [[JUMP, 1, false]], // small letters can't capture
    s: [[[[0, 1], [0, -1]], 1, false]], G: [[DIAG, 1, true]], h: [[ORTH.map(([y, x]) => [2 * y, 2 * x]), 1, false]],
  };

  function gen(s, c, R) {
    const { b, x } = s, on = R.on, out = [];
    for (let i = 0; i < 64; i++) {
      const p = b[i];
      if (!p || p.c !== c) continue;
      const r = i >> 3, f = i & 7, d = c === 'w' ? -1 : 1, last = c === 'w' ? 0 : 7;
      let how = p.t;
      for (const g of R.instead) how = g(s, p, i) || how;
      for (const g of R.also) how += g(s, p, i);
      const add = (to, cap, more) => {
        const y = to >> 3;
        if (p.t === 'P' && c !== 'r' && !on.intern && (y === last || (on.retire && y === last - d))) for (const promo of 'QRBN') out.push({ from: i, to, cap, promo, ...more });
        else out.push({ from: i, to, cap, ...more });
      };
      const canTake = q => q.c !== c || (on.friendly && !q.lead);
      for (const t of how) {
        if (t === 'f') continue; // only changes the pawn's double step
        if (t === 'P') {
          const one = i + d * 8;
          if (r === last) continue;
          if (free(s, one)) {
            add(one, -1);
            const two = i + d * 16;
            if ((on.coffee || how.includes('f') || r === (c === 'w' ? 6 : 1)) && two >= 0 && two < 64 && free(s, two)) add(two, -1, { two: true });
          }
          for (const dc of on.straight ? [0] : [-1, 1]) {
            let g = f + dc;
            if (on.globe) g = (g + 8) & 7;
            if (g < 0 || g > 7) continue;
            const to = (r + d) * 8 + g;
            if (b[to]) { if (canTake(b[to])) add(to, to); } else if (dc && to === s.ep && b[s.epAt] && b[s.epAt].c !== c) add(to, s.epAt, { ep: true });
          }
        } else if (t === 'b') { const to = i - d * 8; if (to >= 0 && to < 64 && free(s, to)) add(to, -1); } else {
          for (const [dirs, max, cap] of STEPS[t]) go(dirs, max, cap);
          if (t === 'K' && !p.moved && f === 4) for (const rook of [i - 4, i + 3]) {
            const k = b[rook], dir = Math.sign(rook - i);
            if (!k || k.t !== 'R' || k.c !== c || k.moved) continue;
            let clear = true;
            for (let y = i + dir; y !== rook; y += dir) if (!free(s, y)) clear = false;
            if (clear) out.push({ from: i, to: i + 2 * dir, cap: -1, rook });
          }
        }
      }
      for (const g of R.moves) out.push(...g(s, p, i));

      function go(dirs, max, cap) {
        for (const [dy, dx] of dirs) {
          let y = r, g = f;
          for (let n = 0; n < max; n++) {
            y += dy; g += dx;
            if (on.globe) g = (g + 8) & 7;
            if (y < 0 || y > 7 || g < 0 || g > 7) break;
            const to = y * 8 + g, q = b[to];
            if (to === i || x[to]) break;
            if (q) {
              if (on.rightofway && p.t === 'R' && max > 1 && q.c === c && q.t === 'P') continue;
              if (cap && canTake(q)) add(to, to);
              break;
            }
            add(to, -1);
          }
        }
      }
    }
    return out;
  }

  // Everything c may do. If the law leaves no move at all, break as few rules as possible.
  function legal(s, c = s.turn) {
    const R = rules(s), all = gen(s, c, R);
    let l = R.bar.length ? all.filter(m => !R.bar.some(g => g(s, m, s.b[m.from]))) : all;
    if (R.on.holyhell) { const ep = l.filter(m => m.ep); if (ep.length) return ep; }
    if (R.on.checkers) { const caps = l.filter(m => m.cap >= 0 && s.b[m.cap].c !== c); if (caps.length) return caps; }
    if (l.length || !all.length) return l;
    const bad = all.map(m => R.bar.filter(g => g(s, m, s.b[m.from])).length), least = Math.min(...bad);
    return all.filter((m, i) => bad[i] === least);
  }
  // If a move isn't normal chess, the law that makes it possible. { name, broke }
  function explain(s, m) {
    const c = s.b[m.from].c, same = k => k.from === m.from && k.to === m.to && !!k.swap === !!m.swap && (k.cap >= 0) === (m.cap >= 0);
    const broke = lawless({ ...s, turn: c }) && why(s, m);
    if (broke) return { name: broke.name, broke: true };
    if (gen(s, c, NONE).some(same)) return null;
    for (const l of s.laws) { const n = { ...s, laws: s.laws.filter(k => k !== l) }; if (!gen(n, c, rules(n)).some(same)) return { name: LAWS[l.id].name }; }
    return null;
  }
  // The laws that give the piece on i extra moves right now
  const perks = (s, i) => [...new Set(legal(s, s.b[i].c).filter(m => m.from === i).map(m => explain(s, m)).filter(e => e && !e.broke).map(e => e.name))];
  // The law that forbids a move
  const why = (s, m) => s.laws.map(l => LAWS[l.id]).find(l => l.bar && l.bar(s, m, s.b[m.from]));
  function forbidden(s) {
    const ok = legal(s), all = gen(s, s.turn, rules(s)).filter(m => !ok.some(k => k.from === m.from && k.to === m.to));
    return all.map(m => ({ m, law: (why(s, m) || (has(s, 'holyhell') && ok.some(k => k.ep) ? LAWS.holyhell : LAWS.checkers)).name }));
  }
  const lawless = s => { const R = rules(s); return R.bar.length > 0 && !gen(s, s.turn, R).some(m => !R.bar.some(g => g(s, m, s.b[m.from]))); };

  // The move itself and what the laws make of it. Doesn't touch s, and is fast enough for the bot.
  function apply(s, m) {
    const b = s.b.slice(), p = b[m.from], c = p.c, q = m.cap >= 0 ? b[m.cap] : null;
    const n = { ...s, b, ep: -1, epAt: -1, turn: foe(c), round: s.round + (c === 'b' ? 1 : 0) };
    if (q) { b[m.cap] = null; n.dead = [...s.dead, q]; if (q.c !== c) n.cash = { ...s.cash, [q.c]: Math.min(MAX_CASH, s.cash[q.c] + 1) }; } // a little something for the bereaved
    b[m.from] = m.swap ? { ...b[m.to], moved: true } : null;
    b[m.to] = { ...p, t: m.promo || p.t, moved: true };
    if (m.rook !== undefined) { b[(m.from + m.to) / 2] = { ...b[m.rook], moved: true }; b[m.rook] = null; }
    if (m.two) { n.ep = (m.from + m.to) / 2; n.epAt = m.to; }
    n.last = { ...s.last, [c]: p.id };
    n.killer = { ...s.killer, [c]: q ? p.id : 0 };
    for (const g of rules(s).after) g(n, m, p, q);
    if (q && q.lead) {
      const heir = rules(s).on.heir ? n.b.findIndex(k => k && k.c === q.c && k.t === 'Q') : -1;
      if (heir >= 0) n.b[heir] = { ...n.b[heir], lead: true };
      else n.over = { winner: foe(q.c), name: q.name, t: q.t, loser: q.c };
    }
    return n;
  }

  // Pieces that could take c's leader on the next move.
  const threats = (s, c) => [...new Set(legal(s, foe(c)).filter(m => m.cap >= 0 && s.b[m.cap].lead && s.b[m.cap].c === c).map(m => m.from))];
  const takesLeader = (s, m) => m.cap >= 0 && !!s.b[m.cap].lead && s.b[m.cap].c !== s.turn;
  // Every move still loses the leader, and you can't take theirs first.
  const mated = s => {
    if (!threats(s, s.turn).length) return false;
    const l = legal(s);
    return !l.some(m => takesLeader(s, m)) && l.every(m => threats(apply(s, m), s.turn).length);
  };

  // ---- parliament ----
  // A bill is a law id, or "-id" to repeal that law.
  function bill(id) {
    if (id[0] !== '-') return LAWS[id];
    const l = LAWS[id.slice(1)];
    const like = {};
    for (const t in l.like) like[t] = -l.like[t];
    return { id, name: `Repeal: ${l.name}`, text: `No more “${l.text}”`, like, once: true, repeals: l.id };
  }
  const usable = s => Object.keys(LAWS).filter(id => !s.opt.off.includes(id));
  function propose(s) {
    const fits = id => !s.laws.some(l => l.id === id) && !s.used.includes(id) && (!LAWS[id].if || LAWS[id].if(s));
    const draw = not => {
      if (s.laws.length > 1 && rnd(s, 4) === 0 && !(not && not[0] === '-')) { const r = '-' + any(s, s.laws).id; if (r !== not) return r; }
      let list = usable(s).filter(id => id !== not && fits(id) && !(not && bill(not).silly && LAWS[id].silly) && !(not && bill(not).group && bill(not).group === LAWS[id].group));
      if (!list.length) { s.used = []; list = usable(s).filter(id => id !== not && !s.laws.some(l => l.id === id) && (!LAWS[id].if || LAWS[id].if(s))); }
      if (!list.length) return s.laws.length ? '-' + any(s, s.laws).id : 'prayers';
      let k = rnd(s, 1e6) / 1e6 * list.reduce((t, id) => t + (LAWS[id].odds || 1), 0);
      return list.find(id => (k -= LAWS[id].odds || 1) < 0) || list[0];
    };
    const a = draw(null);
    let b = draw(a);
    if (b === a) b = 'prayers' !== a ? 'prayers' : '-' + (s.laws[0] || { id: 'prayers' }).id;
    s.bills = [a, b];
    s.used = [...s.used, ...s.bills.filter(id => id[0] !== '-')].slice(-40);
    s.back = { w: -1, b: -1 };
    s.bribed = {};
  }

  function repeal(s, id) {
    if (!s.laws.some(l => l.id === id)) return;
    s.laws = s.laws.filter(l => l.id !== id);
    unblock(s, id);
    if (LAWS[id].leave) LAWS[id].leave(s);
  }
  const serious = s => s.laws.filter(l => !LAWS[l.id].silly); // cosmetic laws don't count towards the limit
  // Pass a bill. Returns the names of laws that went away because of it.
  function enact(s, id) {
    const b = bill(id), before = s.laws.map(l => l.id);
    if (b.repeals) repeal(s, b.repeals);
    else {
      if (b.group) for (const l of s.laws.slice()) if (LAWS[l.id].group === b.group) repeal(s, l.id);
      if (!b.once) {
        const real = serious(s);
        if (!b.silly && real.length >= s.opt.max) repeal(s, real[0].id);
        s.laws = [...s.laws, { id, left: b.for || s.opt.last }];
      }
      if (b.enter) b.enter(s);
    }
    s.ep = -1;
    return before.filter(x => !s.laws.some(l => l.id === x) && x !== b.repeals).map(x => LAWS[x].name);
  }

  // ---- the vote ----
  const taste = (p, id) => { const l = bill(id).like || {}; return l[p.t] ?? (p.t === 'G' || p.t === 'A' ? l[p.t === 'G' ? 'P' : 'Q'] || 0 : 0); };
  const weight = p => VOTES[p.t] || 1;
  // A pawn that can't be bothered this time. Decided per pawn and per vote, so it's the same in both browsers.
  const lazy = (s, p) => p.t === 'P' && !p.lead && ((Math.imul(p.id + 1, 2654435761) ^ Math.imul(s.votes + 7, 40503)) >>> 0) % 3 === 0;
  const fussy = p => (p.t === 'P' || p.t === 'G' ? 2 : 3); // how far apart the bills must be before a piece ignores its king
  // How a piece will vote: { v: 0, 1 or -1 (not voting), w: votes, why: boss, bribe, cares, king, own, lazy, torn }
  function ballot(s, p) {
    const w = weight(p), back = s.back[p.c];
    if (p.lead) return back >= 0 ? { v: back, w, why: 'boss' } : { v: -1, w, why: 'torn' };
    if (p.id in s.bribed) return { v: s.bribed[p.id].v, w, why: 'bribe', by: s.bribed[p.id].by };
    if (lazy(s, p)) return { v: -1, w, why: 'lazy' };
    const gap = taste(p, s.bills[0]) - taste(p, s.bills[1]), mine = gap > 0 ? 0 : 1;
    if (Math.abs(gap) >= fussy(p)) return { v: mine, w, why: back < 0 ? 'own' : back !== mine ? 'cares' : 'king' };
    if (back >= 0) return { v: back, w, why: 'king' };
    return gap ? { v: mine, w, why: 'own' } : { v: -1, w, why: 'torn' };
  }
  const voters = s => s.b.filter(p => p);
  function poll(s) {
    const n = [0, 0];
    for (const p of voters(s)) { const x = ballot(s, p); if (x.v >= 0) n[x.v] += x.w; }
    return n;
  }
  // Who would win if the vote were now: 0, 1, or -1 for a tie
  const outcome = s => { const n = poll(s); return n[0] === n[1] ? -1 : n[0] > n[1] ? 0 : 1; };
  const price = p => (p.lead ? 0 : weight(p));
  const canBribe = (s, p, c = s.turn) => !!p && !p.lead && s.back[c] >= 0 && s.cash[c] >= price(p) && ballot(s, p).v !== s.back[c];

  // Rounds until a law lapses, or 0 if it doesn't
  const lasts = (s, l) => (l.left ? s.voteIn + (l.left - 1) * s.opt.every : 0);
  function vote(s) {
    const list = voters(s).map(p => ({ id: p.id, c: p.c, t: p.t, name: p.name, lead: p.lead, ...ballot(s, p) })), n = [0, 0];
    for (const x of list) if (x.v >= 0) n[x.v] += x.w;
    const tie = n[0] === n[1], win = tie ? rnd(s, 2) : n[0] > n[1] ? 0 : 1;
    const lapsed = [];
    for (const l of s.laws.slice()) if (l.left && !--l.left) { repeal(s, l.id); lapsed.push(LAWS[l.id].name); }
    const e = { k: 'vote', bills: s.bills, back: { ...s.back }, win, n, tie, list };
    s.votes++;
    e.gone = [...lapsed, ...enact(s, s.bills[win])];
    s.voteIn = s.opt.every;
    propose(s);
    return e;
  }

  // ---- playing ----
  const same = (a, b) => a.from === b.from && a.to === b.to && (a.promo || '') === (b.promo || '') && !!a.swap === !!b.swap && (a.rook === undefined) === (b.rook === undefined);
  function can(s, a) {
    if (s.over || (s.turn !== 'w' && s.turn !== 'b')) return false;
    if (a.t === 'back') return (a.v === 0 || a.v === 1) && s.back[s.turn] !== a.v;
    if (a.t === 'bribe') return canBribe(s, s.b.find(p => p && p.id === a.id));
    return false;
  }

  // Do something on your turn: move, pass (only with no moves at all) or back a bill.
  // Returns the new state, or null if it isn't allowed.
  function act(s, a) {
    if (a.t === 'back' || a.t === 'bribe') {
      if (!can(s, a)) return null;
      const n = copy(s), c = s.turn;
      if (a.t === 'back') { n.back[c] = a.v; for (const id in n.bribed) if (n.bribed[id].by === c) n.bribed[id].v = a.v; } // the votes you bought follow you
      else { n.cash[c] -= price(s.b.find(p => p && p.id === a.id)); n.bribed[a.id] = { v: s.back[c], by: c }; }
      return n;
    }
    const c = s.turn;
    if (s.over || (c !== 'w' && c !== 'b')) return null;
    const moves = legal(s);
    let n;
    if (a.t === 'pass') {
      if (moves.length) return null;
      n = copy({ ...s, ep: -1, round: s.round + (c === 'b' ? 1 : 0), turn: foe(c) });
    } else if (a.t === 'move') {
      const m = moves.find(k => same(k, a));
      if (!m) return null;
      n = copy(apply(s, m));
    } else return null;
    if (c === 'b' && !n.over) n.turn = 'end';
    return n;
  }

  // The end of a round: laws do their thing, then maybe a vote. Returns { s, ev }.
  function step(s) {
    const n = copy(s), ev = [];
    for (const l of n.laws.slice()) if (LAWS[l.id].round) { const t = n.ep; LAWS[l.id].round(n); if (n.b[n.epAt]) n.ep = t; }
    for (const c of 'wb') n.cash[c] = Math.min(MAX_CASH, n.cash[c] + 1);
    if (--n.voteIn <= 0) ev.push(vote(n));
    n.turn = 'w';
    return { s: n, ev };
  }

  root.Politics = { DEFAULTS, clean, start, copy, has, legal, explain, perks, why, forbidden, lawless, apply, threats, takesLeader, mated, bill, enact, repeal, serious, lasts, VOTES, MAX_CASH, taste, weight, ballot, poll, outcome, price, canBribe, can, act, step };
  if (typeof module !== 'undefined') module.exports = root.Politics;
})(typeof window !== 'undefined' ? window : globalThis);
