// Core chess rules, shared by every variant. No DOM in here.
// Board: array of 64, index 0 = a8, 63 = h1. A piece is e.g. "wP" / "bQ".
// Extra piece: A = amazon (queen + knight).
(function (root) {
  const ORTH = [[0, 1], [0, -1], [1, 0], [-1, 0]];
  const DIAG = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
  const ALL = ORTH.concat(DIAG);
  const JUMP = [[1, 2], [2, 1], [-1, 2], [-2, 1], [1, -2], [2, -1], [-1, -2], [-2, -1]];
  const SLIDES = { B: DIAG, R: ORTH, Q: ALL, A: ALL };
  const CORNERS = { K: [63, 60, 'w'], Q: [56, 60, 'w'], k: [7, 4, 'b'], q: [0, 4, 'b'] };

  const other = c => (c === 'w' ? 'b' : 'w');
  const on = (r, c) => r >= 0 && r < 8 && c >= 0 && c < 8;
  const name = i => 'abcdefgh'[i & 7] + (8 - (i >> 3));
  const at = s => (8 - +s[1]) * 8 + 'abcdefgh'.indexOf(s[0]);

  function start() {
    const back = 'RNBQKBNR'.split('');
    return {
      b: [...back.map(p => 'b' + p), ...Array(8).fill('bP'), ...Array(32).fill(null),
        ...Array(8).fill('wP'), ...back.map(p => 'w' + p)],
      turn: 'w', castle: 'KQkq', ep: -1, half: 0,
    };
  }

  // Squares holding a piece of colour `by` that attacks `sq`.
  function attackers(b, sq, by) {
    const out = [], r = sq >> 3, c = sq & 7;
    for (const [dr, dc] of JUMP) {
      if (!on(r + dr, c + dc)) continue;
      const i = (r + dr) * 8 + c + dc, p = b[i];
      if (p && p[0] === by && (p[1] === 'N' || p[1] === 'A')) out.push(i);
    }
    for (let d = 0; d < 8; d++) {
      const [dr, dc] = ALL[d];
      for (let n = 1, y = r + dr, x = c + dc; on(y, x); n++, y += dr, x += dc) {
        const i = y * 8 + x, p = b[i];
        if (!p) continue;
        if (p[0] === by) {
          const t = p[1];
          if (t === 'Q' || t === 'A' || t === (d < 4 ? 'R' : 'B') || (n === 1 && t === 'K') ||
            (n === 1 && d > 3 && t === 'P' && dr === (by === 'w' ? 1 : -1))) out.push(i);
        }
        break;
      }
    }
    return out;
  }

  // Some variants allow more than one king, so look at all of them.
  function checkers(b, c) {
    const out = [];
    for (let i = b.indexOf(c + 'K'); i >= 0; i = b.indexOf(c + 'K', i + 1)) out.push(...attackers(b, i, other(c)));
    return [...new Set(out)];
  }
  const inCheck = (s, c = s.turn) => checkers(s.b, c).length > 0;

  function pseudo(s) {
    const { b, turn } = s, out = [];
    for (let i = 0; i < 64; i++) {
      const p = b[i];
      if (!p || p[0] !== turn) continue;
      const r = i >> 3, c = i & 7, t = p[1];
      if (t === 'P') {
        const d = turn === 'w' ? -1 : 1, last = turn === 'w' ? 0 : 7, home = turn === 'w' ? 6 : 1;
        const add = (to, x) => {
          if (to >> 3 === last) for (const promo of 'QRBN') out.push({ from: i, to, promo, ...x });
          else out.push({ from: i, to, ...x });
        };
        if (!b[i + d * 8]) {
          add(i + d * 8);
          if (r === home && !b[i + d * 16]) add(i + d * 16, { two: true });
        }
        for (const dc of [-1, 1]) {
          if (!on(r + d, c + dc)) continue;
          const to = i + d * 8 + dc;
          if (b[to]) { if (b[to][0] !== turn) add(to, { cap: b[to] }); }
          else if (to === s.ep) add(to, { cap: other(turn) + 'P', ep: true });
        }
        continue;
      }
      const step = (dr, dc, far) => {
        for (let y = r + dr, x = c + dc; on(y, x); y += dr, x += dc) {
          const to = y * 8 + x;
          if (b[to]) { if (b[to][0] !== turn) out.push({ from: i, to, cap: b[to] }); break; }
          out.push({ from: i, to });
          if (!far) break;
        }
      };
      if (t === 'N' || t === 'A') for (const [y, x] of JUMP) step(y, x, false);
      if (t === 'K') {
        for (const [y, x] of ALL) step(y, x, false);
        for (const side of turn === 'w' ? 'KQ' : 'kq') {
          if (!s.castle.includes(side) || i !== CORNERS[side][1]) continue;
          const [rook] = CORNERS[side], dir = rook > i ? 1 : -1;
          let clear = true;
          for (let x = i + dir; x !== rook; x += dir) if (b[x]) clear = false;
          if (clear && [i, i + dir, i + 2 * dir].every(x => !attackers(b, x, other(turn)).length))
            out.push({ from: i, to: i + 2 * dir, rook });
        }
      }
      if (SLIDES[t]) for (const [y, x] of SLIDES[t]) step(y, x, true);
    }
    return out;
  }

  // Drop castling rights whose king or rook is no longer at home.
  function fixCastle(s) {
    if (s.castle) s.castle = [...s.castle].filter(k => {
      const [rook, king, c] = CORNERS[k];
      return s.b[rook] === c + 'R' && s.b[king] === c + 'K';
    }).join('');
    return s;
  }

  function apply(s, m) {
    const b = s.b.slice(), p = b[m.from];
    b[m.from] = null;
    b[m.to] = m.promo ? p[0] + m.promo : p;
    if (m.ep) b[(m.from & 56) + (m.to & 7)] = null;
    if (m.rook !== undefined) { b[(m.from + m.to) / 2] = b[m.rook]; b[m.rook] = null; }
    return fixCastle({
      ...s, b, turn: other(s.turn), ep: m.two ? (m.from + m.to) / 2 : -1,
      half: m.cap || p[1] === 'P' ? 0 : s.half + 1,
    });
  }

  const legal = s => pseudo(s).filter(m => !inCheck(apply(s, m), s.turn));

  root.Chess = { start, other, on, name, at, attackers, checkers, inCheck, pseudo, legal, apply, fixCastle };
  if (typeof module !== 'undefined') module.exports = root.Chess;
})(typeof window !== 'undefined' ? window : globalThis);
