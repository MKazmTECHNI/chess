// node tests/ai.js [bot games] [mix|easy|hard]
const assert = require('assert');
global.Chess = require('../shared/chess.js');
const C = global.Chess, A = require('../ai/rules.js'), B = require('../ai/bot.js');
const at = C.at, mv = (s, a, b) => { const m = A.find(s, { from: at(a), to: at(b) }); assert(m, a + b); return A.act(s, m); };
const play = (s, ...l) => l.reduce((s, x) => mv(s, x.slice(0, 2), x.slice(2)), s);
const ask = (s, ev = []) => A.act(s, A.find(s, { ask: true }), true, ev);

// Asking forgets the tamest skills first, and the same game forgets the same ones
let s = A.start({}, 7), ev = [];
assert.equal(A.quality(s), 1);
s = ask(s, ev);
assert.equal(ev.length, 1);
assert.equal(A.SKILL[ev[0].id].tier, 1);
assert.deepEqual(s.forgot.w, [ev[0].id]);
assert.deepEqual(ask(A.start({}, 7)).forgot, s.forgot);
const any = s => A.act(s, A.moves(s)[0]);
for (let k = 0; k < 3; k++) s = ask(any(s));
assert.equal(s.forgot.w.length, 4);
assert(s.forgot.w.every(id => A.SKILL[id].tier === 1)); // the four tame ones first
s = ask(any(s));
assert.equal(A.SKILL[s.forgot.w[4]].tier, 2);
assert.equal(s.forgot.b.length, 0);
// Quality: the share of the last few moves made by hand
assert.equal(A.quality(s, 'w'), 1 / 6);
assert.equal(A.quality(s, 'b'), 1);
s = any(any(any(any(s)))); // two hand moves each
assert.equal(A.quality(s, 'w'), 2 / 6);
// Forgotten skills are gone from hand moves, but the AI still knows them
let t = A.start({ rot: 0 });
t.forgot.w = ['double', 'Nall'];
assert(!A.moves(t).some(m => m.two || t.b[m.from] === 'wN'));
assert(A.moves(t).length === 8);
t.forgot.w = ['Qdiag', 'Kback', 'Pcap', 'far', 'Rside', 'Bleft', 'Nback', 'Bback', 'Rback'];
t.b = Array(64).fill(null); t.castle = '';
t.b[at('d4')] = 'wQ'; t.b[at('e1')] = 'wK'; t.b[at('e8')] = 'bK'; t.b[at('c3')] = 'wN'; t.b[at('c4')] = 'wB'; t.b[at('h4')] = 'wR'; t.b[at('b5')] = 'bP'; t.b[at('a4')] = 'wP';
const to = from => A.moves(t).filter(m => m.from === at(from)).map(m => C.name(m.to)).sort().join(' ');
assert.equal(to('d4'), 'd1 d2 d3 d5 d6 d7 e4 f4 g4'); // no diagonals, and no further than three
assert.equal(to('e1'), 'd1 d2 e2 f1 f2');
assert.equal(to('a4'), 'a5'); // can't take on b5
assert.equal(to('c3'), 'b5 d5 e4'); // forward jumps only, and a4 is taken
assert.equal(to('c4'), 'd5 e6 f7'); // forward only, rightwards only
assert.equal(to('h4'), 'h5 h6 h7'); // up only, three squares
// The AI is deterministic and sees a free king
t.forgot.w = []; t.b[at('e7')] = 'bQ'; t.b[at('e8')] = null; t.b[at('h8')] = 'bK';
const k1 = A.aiMove(t), k2 = A.aiMove(A.copy(t));
assert.deepEqual(k1, k2);
t.b[at('h5')] = null;
// A collapsed AI plays worse on average
let good = 0, bad = 0;
for (let k = 0; k < 40; k++) {
  const u = A.start({}, k); u.ply = k;
  u.b[at('d5')] = 'bQ'; // a free queen
  good += A.aiMove(u).loss; u.recent.w = 'aaaaaa'; bad += A.aiMove(u).loss;
}
assert(good === 0 && bad > 500, [good, bad]);
// Find refuses a move you forgot, and the AI won't play when there's nothing to move
const f = A.start(); f.forgot.w = ['double'];
assert(!A.find(f, { from: at('e2'), to: at('e4') }));
assert(A.find(f, { from: at('e2'), to: at('e3') }));
assert(A.clean({ rot: 9, memory: 4 }).rot === 1 && A.clean({ memory: 4 }).memory === 4);
console.log('rules ok');

// Bot games
const games = +process.argv[2] || 0, level = process.argv[3] || 'mix';
const tally = {}, stat = { asks: 0, forgot: 0, plies: 0, collapsed: 0, tiers: [0, 0, 0, 0, 0] };
let slow = 0;
for (let g = 0; g < games; g++) {
  let s = A.start({}, g * 7919 + 1);
  const seen = {}, lv = { w: level === 'mix' ? (g % 2 ? 'hard' : 'easy') : level, b: level === 'mix' ? (g % 2 ? 'easy' : 'hard') : level };
  while (true) {
    const k = A.key(s); seen[k] = (seen[k] || 0) + 1;
    if (A.status(s, seen[k]) !== 'play') break;
    const t0 = Date.now(), c = B.choose(s, lv[s.turn]);
    slow = Math.max(slow, Date.now() - t0);
    assert(c, 'no move');
    let m = c;
    if (c.ask) { m = A.find(s, { ask: true }); stat.asks++; if (A.mood(A.quality(s)) === 'collapsed') stat.collapsed++; }
    else assert(A.find(s, c), 'not a hand move');
    s = A.act(s, m, !!c.ask);
  }
  stat.plies += s.ply;
  for (const c of 'wb') for (const id of s.forgot[c]) stat.tiers[A.SKILL[id].tier]++;
  const r = s.over ? `${s.over.winner === 'w' ? 'white' : 'black'} (${lv[s.over.winner]}) won${s.over.asked ? ' via AI' : ''}` : 'draw';
  tally[r] = (tally[r] || 0) + 1;
}
if (games) console.log(tally, stat, 'slowest', slow, 'ms');
