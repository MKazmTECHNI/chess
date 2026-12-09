// node tests/nuke.js [bot games]
const assert = require('assert');
const C = require('../shared/chess.js'), N = require('../nuke/rules.js'), B = require('../nuke/bot.js');
const at = C.at, mv = (s, a, b, promo) => { const m = N.find(s, { from: at(a), to: at(b), promo }); assert(m, a + b); return N.act(s, m); };
const play = (s, ...l) => l.reduce((s, x) => mv(s, x.slice(0, 2), x.slice(2)), s);

// Holding the middle cracks the codes
let s = N.start();
assert.equal(N.hold(s).by, null);
s = play(s, 'e2e4');
assert.equal(N.hold(s).by, 'w');
assert.equal(s.codes, 0); // no points until Black has had a go at the middle
assert.equal(play(s, 'a7a6').codes, 1);
s = play(s, 'd7d5');
assert.equal(N.hold(s).by, 'b'); // d5 is held by the pawn and the queen behind it
assert.equal(s.fuel, 1);

// Launch, flight, blast
s = { ...N.start(), codes: N.CRACK, fuel: 30 };
s.b = Array(64).fill(null); s.castle = '';
s.b[at('a1')] = 'wK'; s.b[at('h8')] = 'bK'; s.b[at('g7')] = 'bQ'; s.b[at('d4')] = 'wR';
assert(N.canLaunch(s) && !N.canLaunch(s, 'b'));
let ev = [];
s = N.act(s, { launch: at('g7') }, ev);
assert.equal(ev[0].k, 'launch');
assert.deepEqual([s.codes, s.fuel, s.missile.left], [0, 0, 4]);
s = play(s, 'h8g8', 'a1a2', 'g8f8', 'a2a3');
assert(!s.over);
ev = [];
s = N.act(s, N.find(s, { from: at('f8'), to: at('e8') }), ev); // still inside the 5x5
assert.equal(ev[0].k, 'boom');
assert.deepEqual(s.over, { winner: 'w', why: 'nuke' });
assert.equal(s.b[at('g7')], 'xX');
assert.equal(N.zone(s, at('g7')).filter(i => s.b[i] === 'xX').length, 16);

// Taking the middle back turns the missile around
s = { ...N.start(), codes: -N.CRACK, fuel: 30, turn: 'b' };
s.b = Array(64).fill(null); s.castle = '';
s.b[at('e1')] = 'wK'; s.b[at('e8')] = 'bK'; s.b[at('a8')] = 'bN'; s.b[at('h1')] = 'wR';
s = N.act(s, { launch: at('e2') });
assert.equal(s.missile.by, 'b');
s = play(s, 'h1h4'); // the rook now owns d4 and e4
assert.deepEqual([s.missile.by, C.name(s.missile.at), s.missile.left], ['w', 'e7', 4]); // and Black gets the full 3 moves
// With turning off, it's called off instead
let t = { ...N.start({ turn: false }), codes: -N.CRACK, fuel: 30, turn: 'b' };
t.b = s.b.slice(); t.b[at('h4')] = null; t.b[at('h1')] = 'wR';
t = play(N.act(t, { launch: at('e2') }), 'h1h4');
assert.equal(t.missile, null);

// Craters block moves and sight
s = { ...N.start(), turn: 'w' };
s.b = Array(64).fill(null); s.castle = ''; s.b[at('a1')] = 'wR'; s.b[at('a4')] = 'xX'; s.craters = { [at('a4')]: 2 }; s.b[at('h1')] = 'wK'; s.b[at('h8')] = 'bK';
assert(!N.moves(s).some(m => m.from === at('a1') && (m.to === at('a4') || m.to === at('a5'))));
s = play(s, 'h1g1', 'h8g8');
assert.equal(s.b[at('a4')], null); // and fade

// Bot games: nothing crashes, and missiles actually fly
const n = +process.argv[2] || 6, tally = {}, launches = [], hit = [];
for (let g = 0; g < n; g++) {
  let s = N.start(), seen = {};
  const lv = process.argv[3] ? [process.argv[3], process.argv[3]] : g % 2 ? ['easy', 'hard'] : ['hard', 'easy'];
  while (true) {
    const k = N.key(s); seen[k] = (seen[k] || 0) + 1;
    const st = N.status(s, seen[k]);
    if (st !== 'play') { const r = st === 'draw' ? 'draw' : (s.over.winner ? (lv[s.over.winner === 'w' ? 0 : 1] + ' won') : 'everyone lost') + ' by ' + s.over.why; tally[r] = (tally[r] || 0) + 1; break; }
    const a = B.choose(s, lv[s.turn === 'w' ? 0 : 1]), ev = [];
    if ('launch' in a) launches.push(s.ply);
    s = N.act(s, a, ev);
    for (const e of ev) if (e.k === 'boom') hit.push(e.hit.length); else if (e.k === 'turned') tally.turned = (tally.turned || 0) + 1;
  }
  tally.plies = (tally.plies || 0) + s.ply;
}
console.log('ok', tally, 'launched at ply', launches.join(' '), 'pieces hit', hit.join(' '));
