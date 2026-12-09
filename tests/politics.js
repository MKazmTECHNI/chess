// Run with: node tests/politics.js [games]
const assert = require('assert');
const L = require('../politics/laws.js'), G = require('../politics/rules.js'), M = require('../politics/bot.js');
const C = require('../shared/chess.js');
const at = C.at, rand = n => Math.floor(Math.random() * n);

// With no laws, the moves match normal chess (both without check rules)
const old = p => (p ? p.c + p.t : null);
for (let g = 0; g < 30; g++) {
  let s = G.start(g);
  let c = C.start();
  for (let k = 0; k < 80; k++) {
    s = { ...s, laws: [], x: {} };
    const a = G.legal(s).filter(m => m.rook === undefined), b = C.pseudo(c).filter(m => m.rook === undefined);
    const key = m => [m.from, m.to, m.promo || ''].join();
    assert.deepEqual(a.map(key).sort(), b.map(key).sort());
    const m = a[rand(a.length)];
    if (!m || (m.cap >= 0 && s.b[m.cap].t === 'K')) break;
    c = C.apply(c, b.find(x => key(x) === key(m)));
    s = G.apply(s, m);
    assert.deepEqual(s.b.map(old), c.b);
  }
}

// Laws are well formed
for (const l of Object.values(L.LAWS)) assert(l.name && l.text && l.say && l.say[1], l.id);

const pass = (s, ...ids) => { const n = G.copy(s); ids.forEach(id => G.enact(n, id)); return n; };
const go = (s, a, b) => { const m = G.legal(s).find(x => x.from === at(a) && x.to === at(b)); return m && G.act(s, { t: 'move', ...m }); };
const s0 = G.start(1);
assert(go(s0, 'e2', 'e4') && !go(s0, 'e2', 'e5'));
assert(go(pass(s0, 'coffee'), 'e2', 'e4') && go(pass(s0, 'jobshare'), 'e1', 'd1'));
assert(!go(pass(s0, 'strike'), 'e2', 'e4') && go(pass(s0, 'strike'), 'g1', 'f3'));
assert(go(pass(s0, 'rightofway'), 'a1', 'a5') && go(pass(s0, 'everyhorse'), 'e2', 'd4'));
assert(!go(pass(s0, 'visa', 'rightofway'), 'a1', 'a5'));
assert(go(pass(s0, 'girlboss'), 'd1', 'c3') && go(pass(s0, 'everyhorse'), 'e2', 'f4'));
const rep = pass(s0, 'republic');
assert.equal(rep.b.filter(p => p && p.lead && p.t === 'P').length, 2);
assert.equal(pass(rep, '-republic').b.filter(p => p && p.lead && p.t === 'K').length, 2);
{ const k = pass(s0, 'coup'); assert(k.b[at('b8')].c === 'w' && k.b[at('g1')].c === 'b'); } // knights swap sides

// Every piece votes: richer pieces count more, they follow their king, unless they care a lot
const bills = (s, a, b) => { const n = G.copy(s); n.bills = [a, b]; return n; };
let t0 = bills(s0, 'pink', 'prayers'); // nobody minds either way much
const piece = (s, sq) => s.b[at(sq)];
assert.deepEqual(G.ballot(t0, piece(t0, 'e1')), { v: -1, w: 4, why: 'torn' }); // a king with no orders
t0 = G.act(t0, { t: 'back', v: 1 });
assert.deepEqual([G.ballot(t0, piece(t0, 'e1')).v, G.ballot(t0, piece(t0, 'd1')).v, G.ballot(t0, piece(t0, 'd1')).w], [1, 1, 9]);
let t1 = G.act(bills(s0, 'crusade', 'great'), { t: 'back', v: 1 }); // bishops would love a crusade
assert.deepEqual(G.ballot(t1, piece(t1, 'c1')), { v: 0, w: 3, why: 'cares' });
assert.deepEqual(G.ballot(t1, piece(t1, 'g1')), { v: 1, w: 3, why: 'king' }); // knights hate it, which happens to suit the king
const lazy = G.copy(t0), pawns = lazy.b.filter(p => p && p.t === 'P').map(p => G.ballot(lazy, p).why);
assert(pawns.includes('lazy') && pawns.includes('king'), pawns);
// Bribes: back a bill first, pay the piece's votes, and it votes your way
assert(!G.act(s0, { t: 'bribe', id: piece(s0, 'e7').id }));
assert(!G.act(t1, { t: 'bribe', id: piece(t1, 'c1').id })); // a bishop costs 3, and we have 2
t1.cash.w = 5;
t1 = G.act(t1, { t: 'bribe', id: piece(t1, 'c1').id });
assert.deepEqual([G.ballot(t1, piece(t1, 'c1')).v, G.ballot(t1, piece(t1, 'c1')).why, t1.cash.w], [1, 'bribe', 2]);
assert(!G.act(t1, { t: 'bribe', id: piece(t1, 'e1').id })); // kings aren't for sale
t1 = G.act(t1, { t: 'back', v: 0 });
assert.equal(G.ballot(t1, piece(t1, 'c1')).v, 0); // bought votes follow you
// The vote: weights add up, the bigger side wins
let r = (() => { const n = G.copy(t0); n.turn = 'end'; n.voteIn = 1; return G.step(n); })();
assert.deepEqual([r.ev[0].win, r.ev[0].n[1] > r.ev[0].n[0]], [1, true]);
assert.deepEqual(r.s.cash, { w: 3, b: 3 }); // everyone gets paid each round
assert.equal(G.act(s0, { t: 'back', v: 2 }), null);

// Laws run out after opt.last votes, or never, and there's a limit
let t = pass(s0, 'left', 'ubm');
assert.deepEqual(t.laws.map(l => G.lasts(t, l)), [11, 11]);
t = pass(G.start(1, { last: 0 }), 'left');
assert.equal(G.lasts(t, t.laws[0]), 0);
t = pass(G.start(1, { max: 2 }), 'left', 'duck', 'wall');
assert.deepEqual(t.laws.map(l => l.id), ['duck', 'wall']);
assert(!G.legal({ ...pass(s0, 'left'), turn: 'b' }).concat(G.legal(pass(s0, 'left'))).some(m => (m.to & 7) < (m.from & 7)));
// Switched-off laws never come up
const off = Object.keys(L.LAWS).filter(id => !['duck', 'left', 'prayers'].includes(id));
for (let k = 0; k < 20; k++) { const s = G.start(k, { off }); assert(s.bills.every(b => ['duck', 'left', 'prayers'].includes(b)), s.bills); }
assert.deepEqual(G.clean({ every: 'x', last: -3, off: ['duck', 'nope'] }), { ...G.DEFAULTS, off: ['duck'] });
t = pass(s0, 'nepotism');
assert.equal(G.explain(t, G.legal(t).find(m => m.from === at('e2') && m.to === at('d4'))).name, 'Nepotism');
assert.equal(G.explain(t, G.legal(t).find(m => m.from === at('e2') && m.to === at('e4'))), null);

// Full games
const N = +process.argv[2] || 12, tally = {}, seen = {}, ends = [], how = {};
let slow = 0, slowLobby = 0, lawless = 0, turns = 0;
for (let g = 0; g < N; g++) {
  const seed = rand(2 ** 31), acts = [];
  const opt = g % 4 ? {} : { every: 1 + rand(5), max: 1 + rand(8), last: rand(8) };
  let s = G.start(seed, opt);
  const side = g % 3 ? 'wb'[g % 2] : ''; // which colour plays hard
  const settle = s => { while (!s.over && s.turn === 'end') { const r = G.step(s); for (const e of r.ev) { const id = e.bills[e.win]; seen[id] = (seen[id] || 0) + 1; how[e.tie ? 'tie' : 'decided'] = (how[e.tie ? 'tie' : 'decided'] || 0) + 1; for (const x of e.list) how[x.why] = (how[x.why] || 0) + 1; } s = r.s; } return s; };
  while (!s.over) {
    const level = process.argv[3] === 'random' ? '' : s.turn === side ? 'hard' : 'easy';
    let a;
    turns++;
    if (G.lawless(s)) lawless++;
    if (level) {
      let d = Date.now();
      for (const x of M.lobby(s, level)) { s = G.act(s, x); assert(s); acts.push(x); if (x.t === 'bribe') how['bot bribes'] = (how['bot bribes'] || 0) + 1; }
      slowLobby = Math.max(slowLobby, Date.now() - d); d = Date.now();
      a = M.choose(s, level);
      slow = Math.max(slow, Date.now() - d);
    } else {
      if (rand(3) === 0) { const x = { t: 'back', v: rand(2) }; const k = G.act(s, x); if (k) { acts.push(x); s = k; } }
      if (rand(3) === 0) { const l = s.b.filter(p => p && G.canBribe(s, p)); if (l.length) { const x = { t: 'bribe', id: l[rand(l.length)].id }; s = G.act(s, x); assert(s); acts.push(x); } }
      const l = G.legal(s), m = l[rand(l.length)]; a = m ? { t: 'move', ...m } : { t: 'pass' };
    }
    const n = G.act(s, a);
    assert(n, JSON.stringify(a));
    acts.push(a);
    s = settle(n);
    for (const c of 'wb') assert(s.over || s.b.filter(p => p && p.c === c && p.lead).length === 1, 'leaders ' + s.laws.map(l => l.id) + JSON.stringify(a));
    assert(G.serious(s).length <= s.opt.max && s.bills[0] && s.bills[1] && s.bills[0] !== s.bills[1], s.bills);
    assert(s.b.every((p, i) => !p || !s.x[i]), 'piece on a blocked square');
    assert(s.cash.w >= 0 && s.cash.b >= 0 && s.cash.w <= G.MAX_CASH && s.cash.b <= G.MAX_CASH);
    assert(s.b.every(p => !p || (p.name && p.t && (p.c === 'w' || p.c === 'b'))));
    const ids = s.b.filter(Boolean).map(p => p.id);
    assert.equal(new Set(ids).size, ids.length);
    if (s.round > 400) break;
  }
  // The same actions always give the same game
  let r = G.start(seed, opt);
  for (const a of acts) r = settle(G.act(r, JSON.parse(JSON.stringify(a))));
  assert.deepEqual(r, s);
  ends.push(s.round);
  const res = !s.over ? 'unfinished' : side && s.over.winner ? (s.over.winner === side ? 'hard won' : 'easy won') : 'won';
  tally[res] = (tally[res] || 0) + 1;
}
ends.sort((a, b) => a - b);
console.log('ok', Object.keys(L.LAWS).length, 'laws', tally, how, { lawless, turns, slow, slowLobby, medianRounds: ends[N >> 1], longest: ends[N - 1] }, 'different bills passed', Object.keys(seen).length);
if (process.argv[3]) console.log('never passed:', Object.keys(L.LAWS).filter(id => !seen[id]).join(' '));
