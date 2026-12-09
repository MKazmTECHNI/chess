// Run with: node tests/test.js
const assert = require('assert');
const C = require('../shared/chess.js'), G = require('../gamble/rules.js'), H = require('../gamble/bot.js');
const perft = (s, d) => d ? C.legal(s).reduce((n, m) => n + perft(C.apply(s, m), d - 1), 0) : 1;
function fen(f, chips = { w: 1, b: 1 }) {
  const [rows, turn, castle, ep] = f.split(' '), b = [];
  for (const ch of rows.replace(/\//g, '')) +ch ? b.push(...Array(+ch).fill(null)) : b.push((ch < 'a' ? 'w' : 'b') + ch.toUpperCase());
  return { b, turn, castle: castle === '-' ? '' : castle, ep: ep === '-' ? -1 : C.at(ep), half: 0, chips };
}
// Known move counts for standard chess
assert.equal(perft(C.start(), 4), 197281);
assert.equal(perft(fen('r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq -'), 3), 97862);
assert.equal(perft(fen('8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - -'), 4), 43238);
assert.equal(perft(fen('r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq -'), 3), 9467);

for (const r of [G.RING, G.KING_RING, G.CHECK_RING]) assert.equal(r.length, 36);
const near = (a, b) => assert(Math.abs(a - b) < 1e-9, `${a} != ${b}`);
const total = (o, f) => o.filter(f).reduce((t, x) => t + x.p, 0);

// Back-rank mate: the game goes on, and a pawn jackpot grabs the checking rook
const mated = fen('6k1/8/8/8/8/8/5PPP/r5K1 w - -');
assert(G.mated(mated) && G.checkmate(mated));
assert(!G.checkmate(fen('6k1/8/8/8/8/8/5PPP/r5K1 w - -'.replace('8/8/8/8/8', '8/8/8/8/K7')))); // a spare king means it isn't mate
 assert.equal(G.status(mated), 'play');
let o = G.outcomes(mated, C.at('h2'));
near(total(o, () => true), 1);
assert(o.filter(x => x.kind === 'j').every(x => x.safe && x.next.b[C.at('a1')] === 'wR'));
// King in check: only the jackpot teleports (3 in 36)
o = G.outcomes(mated, C.at('g1'));
near(total(o, x => x.at >= 0 && !x.next.b[C.at('g1')]), 3 / 36);
assert(o.filter(x => x.kind === 'j').every(x => x.safe));
// King not in check: teleports 12 in 36, always to safety; the jackpot (3 in 36) is a second king
const calm = fen('6k1/8/8/8/8/8/r4PPP/6K1 w - -');
o = G.outcomes(calm, C.at('g1'));
near(total(o, x => x.at >= 0 && !x.next.b[C.at('g1')]), 12 / 36);
near(total(o, x => x.kind === 'j' && G.kings(x.next, 'w') === 2), 3 / 36);
assert(o.every(x => x.safe));
// Capturing one of two kings doesn't win, the last one does
const cap = (s, a, b) => G.move(s, C.pseudo(s).find(m => m.from === C.at(a) && m.to === C.at(b)));
assert.equal(G.status(cap(fen('k6k/8/8/8/8/8/8/R3K2R w - -'), 'a1', 'a8')), 'play');
assert.equal(G.status(cap(fen('k7/8/8/8/8/8/8/R3K3 w - -'), 'a1', 'a8')), 'lost');
for (const l of ['easy', 'hard']) {
  assert.equal(H.choose(fen('k7/8/8/8/8/8/8/R3K3 w - -'), l).move.to, C.at('a8')); // takes a hanging king
}
assert(H.choose(mated, 'hard').spin >= 0); // hard spins when every move loses the king

// Lose a turn: the other side moves twice, unless the first move gives check or takes the king
const lose = (s, q) => G.outcomes(s, C.at(q)).find(x => x.kind === 'p').next;
const two = lose(fen('4k3/8/8/8/8/8/P3P3/4K2R b - -'.replace('4k3/8', '4k3/p7')), 'e8');
assert(two.turn === 'w' && two.skip === 'b');
let t2 = cap(two, 'a2', 'a4');
assert(t2.turn === 'w' && !t2.skip && t2.ep === -1);
assert.equal(cap(t2, 'a4', 'a5').turn, 'b');
const rule = o => ({ opt: { ...G.DEFAULTS, ...o } });
assert.equal(cap({ ...two, ...rule({ rescue: true }) }, 'h1', 'h8').turn, 'b'); // rescue rule: check gives the turn back
const brutal = cap(two, 'h1', 'h8'); // default: check, then take the king
assert.equal(brutal.turn, 'w'); assert.equal(G.status(cap(brutal, 'h8', 'e8')), 'lost');
assert.equal(H.choose(two, 'hard').move.to, C.at('h8')); // and hard knows it
assert(G.safety({ ...fen('4k3/p7/8/8/8/8/P3P3/4K2R b - -') }, C.at('e8')) < 0.9);
assert(!lose({ ...fen('4k3/p7/8/8/8/8/P3P3/4K2R b - -'), ...rule({ harsh: false }) }, 'e8').skip);
assert(!lose(fen('4k3/p7/8/8/8/8/P3P3/4K2R b - -'), 'a7').skip); // pieces only lose the one turn
assert.equal(lose(two, 'a2').turn, 'w'); // a piece losing a turn mid double move still leaves the second move
assert.equal(lose({ ...fen('4k3/p7/8/8/8/8/P3P3/4K2R b - -'), ...rule({ free: true }) }, 'a7').chips.b, 1);
assert(!G.canGamble({ ...mated, ...rule({ kings: false }) }, C.at('g1')));
assert.equal(G.status(cap({ ...fen('k7/8/8/8/8/8/8/R3K3 w - -'), skip: 'b' }, 'a1', 'a8')), 'lost');
const even = lose(two, 'e1');
assert(even.turn === 'b' && !even.skip); // two lost turns cancel out

// Full bot games: state stays sane to the end
const rand = n => Math.floor(Math.random() * n), GAMES = +process.argv[2] || 16, HARD = GAMES / 2;
const tally = {}, spun = { easy: 0, hard: 0 }, turns = { easy: 0, hard: 0 }, what = {};
let slow = 0;
for (let g = 0; g < GAMES; g++) {
  let s = G.start(g % 4 < 2 ? {} : { rescue: g % 8 < 4, kings: g % 3 > 0, free: g % 5 === 0, harsh: g % 7 > 0 }), seen = {}, res = 'unfinished';
  const side = g < HARD ? 'wb'[g % 2] : ''; // which colour plays hard
  for (let ply = 0; ply < 300; ply++) {
    const k = G.key(s); seen[k] = (seen[k] || 0) + 1;
    const st = G.status(s, seen[k]), level = s.turn === side ? 'hard' : 'easy';
    if (st !== 'play') { res = st === 'lost' ? (side ? (level === 'hard' ? 'easy wins' : 'hard wins') : 'king captured') : st; break; }
    const t = Date.now(), c = H.choose(s, level);
    slow = Math.max(slow, Date.now() - t); turns[level]++;
    if (c.move) s = G.move(s, c.move);
    else {
      assert(G.canGamble(s, c.spin)); spun[level]++;
      const w = level + ' ' + s.b[c.spin][1]; what[w] = (what[w] || 0) + 1;
      s = G.spin(s, c.spin, rand).next;
    }
    assert(s.b.every((p, i) => !p || p[1] !== 'P' || (i > 7 && i < 56)));
    for (const x of 'wb') assert(s.chips[x] >= 0 && s.chips[x] <= G.MAX_CHIPS);
  }
  const label = (side ? 'hard vs easy: ' : 'easy vs easy: ') + res;
  tally[label] = (tally[label] || 0) + 1;
}
console.log('ok', tally, { turns, spun, what, slowestMs: slow });
