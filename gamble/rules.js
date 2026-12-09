// "You can gamble a piece": the spin, its odds, and how games end.
// You win by capturing every enemy king. Check is only a warning, so any move is allowed.
(function (root) {
  const C = root.Chess;
  const START_CHIPS = 3, MAX_CHIPS = 5;

  // House rules, switched on the page. Each game carries its own copy in s.opt.
  const DEFAULTS = {
    rescue: false, // a check cuts a double move short, so the other player can respond
    harsh: true,   // "Lose a turn" with the king also costs your next turn
    kings: true,   // kings can be gambled
    free: false,   // unlimited chips
  };
  const opt = s => s.opt || DEFAULTS;

  // The 36 squares around the board, clockwise from the top-left corner.
  // These strings ARE the odds: edit them to rebalance the game (keep them 36 long).
  // b bust, u upgrade, d double, p lose a turn, s defect, j jackpot, t teleport
  const RING = 'bubdbpubjbus' + 'bubdbpubjbus' + 'dubpbdbpjbus';
  const KING_RING = 'ptpptpjpptpt'.repeat(3);
  const CHECK_RING = 'ppppppjppppp'.repeat(3); // in check, only the jackpot teleports

  const KINDS = {
    j: { name: 'Jackpot', icon: '★', rule: 'Take a random enemy piece. In check, take the one checking you.', king: 'A second king. Your opponent has to capture both.', check: 'Your king teleports to a random safe square.' },
    t: { name: 'Teleport', icon: '◎', king: 'Your king jumps to a random safe square.' },
    u: { name: 'Upgrade', icon: '▲', rule: 'Pawn, then knight or bishop, rook, queen, amazon.' },
    d: { name: 'Double', icon: '×2', rule: 'A copy lands on a free square next to it.' },
    p: { name: 'Lose a turn', icon: '=', rule: 'The piece stays as it is.', king: 'You miss your next turn too.', check: 'Your king stays in check, so it can be taken.' },
    s: { name: 'Defect', icon: '⇄', rule: 'The piece joins the other side.' },
    b: { name: 'Bust', icon: '✕', rule: 'The piece is gone.' },
  };
  const NEXT = { P: ['N', 'B'], N: ['R'], B: ['R'], R: ['Q'], Q: ['A'], A: [] };

  const start = (rules = DEFAULTS) => ({ ...C.start(), opt: { ...DEFAULTS, ...rules }, chips: { w: START_CHIPS, b: START_CHIPS }, skip: null });
  const kings = (s, c) => s.b.reduce((n, p) => n + (p === c + 'K'), 0);
  const canGamble = (s, sq) => s.chips[s.turn] > 0 && !!s.b[sq] && s.b[sq][0] === s.turn && (opt(s).kings || s.b[sq][1] !== 'K');
  const canSpin = s => s.b.some((p, i) => canGamble(s, i));
  const ring = (s, sq) => (s.b[sq][1] !== 'K' ? RING : C.inCheck(s) ? CHECK_RING : KING_RING);

  // "Lose a turn" with a king sets skip to the unlucky player, who then misses their next turn.
  // With the rescue rule on, being in check gives them their turn back. With it
  // off, two moves in a row can mean check, then take the king.
  function pass(n, me) {
    const foe = C.other(me);
    if (n.skip !== foe) return n;
    n.skip = null;
    if (kings(n, foe) && !(opt(n).rescue && C.inCheck(n, foe))) { n.turn = me; n.ep = -1; }
    return n;
  }

  function move(s, m) {
    const n = C.apply(s, m);
    if (m.cap && !opt(s).free) n.chips = { ...s.chips, [s.turn]: Math.min(MAX_CHIPS, s.chips[s.turn] + 1) };
    return pass(n, s.turn);
  }

  // Every equally likely way one kind of result can play out for the piece on sq.
  function variants(s, sq, kind) {
    const me = s.turn, foe = C.other(me), p = s.b[sq], king = p[1] === 'K';
    const set = (i, piece, leave) => {
      const b = s.b.slice();
      if (leave) b[sq] = null;
      if (i >= 0) b[i] = piece;
      return {
        at: i, piece,
        next: pass(C.fixCastle({
          ...s, b, turn: foe, ep: -1, half: i >= 0 ? 0 : s.half + 1,
          chips: { ...s.chips, [me]: s.chips[me] - (opt(s).free ? 0 : 1) },
        }), me),
      };
    };
    if (king && kind === 'j') kind = C.inCheck(s) ? 't' : 'd'; // a king's jackpot: escape check, or a second king
    let out = [];
    if (kind === 't') {
      const b = s.b.slice();
      b[sq] = null;
      for (let i = 0; i < 64; i++) if (!s.b[i] && !C.attackers(b, i, foe).length) out.push(set(i, p, true));
    } else if (kind === 'p' && king && opt(s).harsh) {
      const x = set(-1, null);
      // If the other player was about to miss a turn too, the two cancel out.
      x.next = { ...x.next, turn: foe, skip: s.skip === foe ? null : me };
      out = [x];
    } else if (kind === 'b') out = [set(sq, null)];
    else if (kind === 's') out = [set(sq, foe + p[1])];
    else if (kind === 'u') out = NEXT[p[1]].map(t => set(sq, me + t));
    else if (kind === 'd') {
      for (let dr = -1; dr < 2; dr++) for (let dc = -1; dc < 2; dc++) {
        const r = (sq >> 3) + dr, c = (sq & 7) + dc, i = r * 8 + c;
        if (C.on(r, c) && !s.b[i] && !(p[1] === 'P' && (r === 0 || r === 7))) out.push(set(i, p));
      }
      if (king) { // a new king prefers a safe square
        const safe = out.filter(x => !C.attackers(x.next.b, x.at, foe).length);
        if (safe.length) out = safe;
      }
    } else if (kind === 'j') {
      const ok = i => s.b[i] && s.b[i][0] === foe && s.b[i][1] !== 'K';
      let targets = C.checkers(s.b, me).filter(ok);
      if (!targets.length) targets = s.b.map((x, i) => i).filter(ok);
      out = targets.map(i => set(i, me + s.b[i][1]));
    }
    return out.length ? out : [set(-1, null)]; // no room, or nothing to win: it just costs the turn
  }

  // All outcomes with probabilities. `safe` = none of the spinner's kings can be taken next turn.
  function outcomes(s, sq) {
    const out = [], r = ring(s, sq);
    for (const kind of new Set(r)) {
      const v = variants(s, sq, kind), slots = r.split(kind).length - 1;
      for (const x of v) out.push({ ...x, kind, p: slots / 36 / v.length, safe: x.next.turn === s.turn || !C.inCheck(x.next, s.turn) });
    }
    return out;
  }
  // Can the other side take one of c's kings before c moves again, double move included?
  const exposed = (n, c) => n.turn !== c && (C.inCheck(n, c) ||
    (n.skip === c && C.pseudo(n).some(m => { const k = move(n, m); return k.turn !== c && C.inCheck(k, c); })));
  const safety = (s, sq) => outcomes(s, sq).reduce((t, o) => t + (exposed(o.next, s.turn) ? 0 : o.p), 0);

  // rand(n) returns an integer in 0..n-1
  function spin(s, sq, rand) {
    const r = ring(s, sq), slot = rand(36), kind = r[slot], v = variants(s, sq, kind);
    return { ...v[rand(v.length)], slot, kind, ring: r };
  }

  const key = s => s.b.map(p => p || '.').join('') + s.turn + s.castle + s.ep + s.chips.w + s.chips.b + (s.skip || '');

  // lost (side to move has no king left) | draw | stuck (nothing can move, no chips) | play
  function status(s, seen = 0) {
    if (!kings(s, s.turn)) return 'lost';
    const moves = C.pseudo(s);
    if (!moves.length) return canSpin(s) ? 'play' : 'stuck';
    if (moves.some(m => m.cap && m.cap[1] === 'K')) return 'play';
    const rest = s.b.filter(p => p && p[1] !== 'K');
    if (!rest.length || (rest.length === 1 && 'NB'.includes(rest[0][1]) && !s.chips[rest[0][0]])) return 'draw';
    return s.half >= 100 || seen >= 3 ? 'draw' : 'play';
  }

  // Every move leaves a king to be taken. A spin might still save it.
  const mated = s => C.inCheck(s) && !C.legal(s).length;

  // Real checkmate: the last king is lost whatever you move, and you can't take a king first.
  const checkmate = s => !s.skip && kings(s, s.turn) === 1 && mated(s) && !C.pseudo(s).some(m => m.cap && m.cap[1] === 'K');

  root.Gamble = { DEFAULTS, opt, canSpin, RING, KING_RING, CHECK_RING, KINDS, MAX_CHIPS, start, kings, ring, move, canGamble, outcomes, safety, spin, status, mated, checkmate, key };
  if (typeof module !== 'undefined') module.exports = root.Gamble;
})(typeof window !== 'undefined' ? window : globalThis);
