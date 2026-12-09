// Every law in the game. Add one by adding an entry to the list.
//
// name, text   what the bill is called and what it does
// say          [piece type, quote] said when it passes
// like         how much each piece type wants it, -3 to 3 (G = checkers piece). Pieces vote with
//              their king unless they care a lot: 3 or more apart between the two bills, 2 for pawns
// once         happens once when passed, instead of staying in force
// for          stays in force for this many votes, then lapses
// group        laws in the same group replace each other
// silly        only changes how things look
// odds         how often it comes up (1 is normal)
// if(s)        only proposed when this is true
//
// What a law can do:
// also(s,p,i)       extra ways to move for the piece p on square i (letters, see STEPS in rules.js)
// instead(s,p,i)    replaces how the piece moves
// moves(s,p,i)      extra squares it can go to
// bar(s,m,p)        true = this move is forbidden (m.from, m.to, m.cap = captured square or -1)
// after(n,m,p,q)    right after a move. p moved, q was captured. Never change a piece here, replace it.
// enter(s) leave(s) round(s)   when passed, when it ends, after every round
(function (root) {
  const row = i => i >> 3, col = i => i & 7, light = i => (row(i) + col(i)) % 2 === 0;
  const foe = c => (c === 'w' ? 'b' : 'w');
  const dist = (a, b) => Math.max(Math.abs(row(a) - row(b)), Math.abs(col(a) - col(b)));
  const ALL = [...Array(64).keys()], MID = [27, 28, 35, 36], CORNERS = [0, 7, 56, 63];
  const AROUND = ALL.map(i => ALL.filter(k => dist(i, k) === 1));
  const home = (c, i) => (c === 'w' ? row(i) > 3 : row(i) < 4); // in c's own half
  const crosses = m => row(m.from) > 3 !== row(m.to) > 3;
  const free = (s, i) => !s.b[i] && !s.x[i];
  const middle = i => row(i) > 0 && row(i) < 7; // where pawns may be put
  const WORTH = { P: 1, N: 3, B: 3.1, R: 5, Q: 9, A: 12, K: 4, G: 1.5 };

  // Random numbers come from the game state, so two browsers get the same ones.
  function rnd(s, n) {
    s.seed = (s.seed + 0x6D2B79F5) | 0;
    let t = Math.imul(s.seed ^ (s.seed >>> 15), 1 | s.seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) % n;
  }
  const any = (s, list) => list[rnd(s, list.length)];
  const find = (s, f) => ALL.filter(i => s.b[i] && f(s.b[i], i));
  const own = (s, c, types) => find(s, p => p.c === c && !p.lead && types.includes(p.t));
  const both = f => { f('w'); f('b'); };

  const NAMES = {
    P: 'Gary Linda Kevin Susan Dave Brenda Colin Tina Barry Janet Steve Maureen Craig Debbie Nigel Pam Trevor Sheila Darren Carol Keith Donna Wayne Sandra Clive Tracy Norman Gail Ricky Jean Stuart Babs'.split(' '),
    N: ['Biscuit', 'Sir Neighs-a-lot', 'Glue', 'Lasagne', 'Gerald the Horse', 'Buttercup', 'Hoofrey', 'Maximum Horse'],
    B: ['Father Dominic', 'Father Figure', 'Bishop Kyle', 'Reverend Chad', 'Pope Adjacent', 'Brother Steven', 'Canon Fodder', 'Deacon Bacon'],
    R: ['Landlord Keith', 'Brick Wallace', 'Tower of Lisa', 'Property Pete', 'Rook Astley', 'Mort Gage', 'Flat Pat', 'Castle Carl'],
    Q: ['Queen Margot', 'Queen Denise', 'Queen Size', 'Queen Latte', 'Drama Queen'],
    K: ['King Nigel II', 'King Trevor IV', 'King Size', 'King Prawn', 'King Kyle'],
  };
  NAMES.G = ['Chip', 'Stack Overflow', 'Discard', 'Anton Checkov', 'Roundy', 'Puck', 'King Me', 'Draughty'];
  NAMES.A = NAMES.Q;
  function spawn(s, c, t, i, more) {
    const id = s.nid, pool = NAMES[t];
    s.nid = id + 1;
    s.b[i] = { id, c, t, name: pool[(id + s.shift) % pool.length], moved: true, ...more };
  }
  // Remove a piece without a capture. Leaders are never removed this way.
  function remove(s, i) {
    const p = s.b[i];
    if (!p || p.lead) return;
    s.dead = [...s.dead, p];
    s.b[i] = null;
  }
  const FIELD = ALL.filter(i => row(i) > 1 && row(i) < 6);
  function block(s, law, k, n, spots = FIELD) {
    for (; n > 0; n--) {
      const l = spots.filter(i => free(s, i));
      if (!l.length) return;
      s.x = { ...s.x, [any(s, l)]: { k, law } };
    }
  }
  const unblock = (s, law) => { s.x = Object.fromEntries(Object.entries(s.x).filter(([, v]) => v.law !== law)); };
  const count = (s, law) => Object.values(s.x).filter(v => v.law === law).length;
  const turn = (s, i, t) => { s.b[i] = { ...s.b[i], t }; };
  const crown = (s, c, i) => { s.b.forEach(p => { if (p && p.c === c) p.lead = false; }); s.b[i].lead = true; };
  const elect = s => both(c => {
    const pawns = find(s, p => p.c === c && p.t === 'P'), list = pawns.length ? pawns : find(s, p => p.c === c && p.t !== 'K');
    if (list.length) crown(s, c, any(s, list));
  });
  const restore = s => both(c => {
    const k = find(s, p => p.c === c && p.t === 'K')[0];
    if (k !== undefined) crown(s, c, k);
  });
  // A checkers piece moves into c's half.
  const arrive = (s, c) => { const l = ALL.filter(i => free(s, i) && middle(i) && home(c, i)); if (l.length) spawn(s, c, 'G', any(s, l)); };
  const every = (s, n) => s.round % n === 0;
  const far = m => dist(m.from, m.to);
  const newPawn = (n, c, i) => { if (free(n, i) && middle(i)) spawn(n, c, 'P', i); };
  function pushPawns(s, d, f = () => true) {
    both(c => {
      const up = (c === 'w' ? -8 : 8) * d, l = find(s, (p, i) => p.c === c && p.t === 'P' && f(i));
      if (up > 0) l.reverse();
      for (const i of l) if (middle(i + up) && free(s, i + up)) { s.b[i + up] = { ...s.b[i], moved: true }; s.b[i] = null; }
    });
    s.ep = -1;
  }
  const nextTo = (s, i, f) => AROUND[i].some(k => s.b[k] && f(s.b[k], k));

  const LAWS = {
    // ---- workers' rights ----
    ubm: { name: 'Universal basic movement', text: 'Every piece can also step one square in any direction, but not to capture.', like: { P: 3, K: 2, B: 1, R: -1, Q: -2 }, say: ['P', 'I have waited my whole life to walk sideways.'],
      also: () => 'k' },
    fourday: { name: 'Four-day week', text: 'No piece can move two turns in a row.', like: { P: 3, N: 2, R: 1, Q: -3, K: -2 }, say: ['P', 'I moved one square on Monday. I’m exhausted.'],
      bar: (s, m, p) => s.last[p.c] === p.id },
    punch: { name: 'No punching down', text: 'Queens and rooks can’t capture pawns.', like: { P: 3, B: 1, R: -2, Q: -3 }, say: ['P', 'Pick on somebody with a horse.'],
      bar: (s, m, p) => m.cap >= 0 && 'QRA'.includes(p.t) && s.b[m.cap].t === 'P' },
    retreat: { name: 'Right to run away', text: 'Pawns can also step one square backwards.', like: { P: 3, N: -1, K: -2, Q: -1 }, say: ['P', 'It’s not cowardice, it’s a commute.'],
      also: (s, p) => (p.t === 'P' ? 'b' : '') },
    retire: { name: 'Early retirement', text: 'Pawns promote one row early.', group: 'promo', like: { P: 3, Q: -3, R: -1, K: 1 }, say: ['P', 'I’m retiring at 7 to become a queen.'] },
    intern: { name: 'Unpaid internships', text: 'Pawns no longer promote. They get great exposure.', group: 'promo', like: { P: -3, Q: 3, R: 2, K: 1, N: 1 }, say: ['Q', 'When I was a pawn, I simply worked hard.'],
      leave: s => both(c => find(s, (p, i) => p.c === c && p.t === 'P' && row(i) === (c === 'w' ? 0 : 7)).forEach(i => turn(s, i, 'Q'))) },
    coffee: { name: 'Free coffee for pawns', text: 'Pawns can always move two squares.', like: { P: 3, B: -1, R: -1 }, say: ['P', 'I CAN SEE THROUGH TIME.'] },
    straight: { name: 'Straight talk act', text: 'Pawns capture straight ahead instead of diagonally.', like: { P: 1, R: 2, B: -3, N: 1 }, say: ['R', 'Diagonals are how crime starts.'] },
    strike: { name: 'General strike', text: 'Pawns don’t move until the next vote.', for: 1, like: { P: 3, R: -2, Q: -2, K: -2 }, say: ['P', 'What do we want? Snacks! When do we want them? Already!'],
      bar: (s, m, p) => p.t === 'P' },
    maternity: { name: 'Paid maternity leave', text: 'When a queen captures, she leaves a baby pawn behind.', like: { Q: 3, P: 2, K: 1, B: 1, N: -1 }, say: ['Q', 'Back at work in zero turns. I’m fine.'],
      after: (n, m, p, q) => { if (q && 'QA'.includes(p.t)) newPawn(n, p.c, m.from); } },
    breaks: { name: 'Mandatory paperwork', text: 'A piece that captures can’t move on your next turn.', like: { P: 1, B: 1, Q: -3, N: -1, R: -1 }, say: ['B', 'Form 27B is for murder. Form 27C is for en passant.'],
      bar: (s, m, p) => s.killer[p.c] === p.id },
    jobshare: { name: 'Job sharing', text: 'As a move, a piece can swap places with one of your pieces next to it.', like: { P: 2, N: 1, K: 2, R: 1, Q: -1 }, say: ['K', 'Gary, you’re king until Thursday.'],
      moves: (s, p, i) => AROUND[i].filter(k => s.b[k] && s.b[k].c === p.c && (p.t !== 'P' || middle(k)) && (s.b[k].t !== 'P' || middle(i))).map(to => ({ from: i, to, cap: -1, swap: true })) },
    buddy: { name: 'Buddy system', text: 'You have to end your move next to one of your own pieces.', like: { P: 2, B: 1, K: 1, N: -2, Q: -2 }, say: ['P', 'Nobody goes to e5 alone. Not after Colin.'],
      bar: (s, m, p) => !nextTo(s, m.to, (q, k) => k !== m.from && q.c === p.c) },
    nepotism: { name: 'Nepotism', text: 'Pieces next to their own leader can also move like knights, pawns included.', like: { K: 3, Q: 2, B: 1, P: -2, N: -2 }, say: ['K', 'He’s not my nephew. He’s my very qualified nephew.'],
      also: (s, p, i) => (p.t !== 'N' && nextTo(s, i, q => q.c === p.c && q.lead) ? 'N' : '') },
    housing: { name: 'Affordable housing', text: 'After each round, an army with fewer than 4 pawns gets a new one.', like: { P: 3, B: 1, R: -3, Q: -1 }, say: ['P', 'It’s a studio on b2. The kitchen is also b2.'],
      round: s => both(c => { const l = ALL.filter(i => row(i) === (c === 'w' ? 6 : 1) && free(s, i)); if (l.length && find(s, p => p.c === c && p.t === 'P').length < 4) spawn(s, c, 'P', any(s, l), { moved: false }); }) },

    // ---- the church ----
    church: { name: 'Separation of church and state', text: 'Bishops can’t end a move next to a king.', like: { B: -3, N: 2, P: 1, Q: 1, K: 1 }, say: ['N', 'Finally. Those two never stop whispering.'],
      bar: (s, m, p) => p.t === 'B' && nextTo(s, m.to, (q, k) => q.t === 'K' && k !== m.cap) },
    sabbath: { name: 'Keep Sunday holy', text: 'Nobody can capture in every third round.', like: { B: 3, P: 1, K: 1, Q: -2, N: -1 }, say: ['B', 'Thou shalt not kill. Until Monday.'],
      bar: (s, m) => m.cap >= 0 && s.round % 3 === 0 },
    baptism: { name: 'Aggressive baptism', text: 'When a bishop captures, you get a new pawn where it stood.', like: { B: 3, P: 1, N: -2, R: -1 }, say: ['B', 'Welcome to the faith. Here is a spear.'],
      after: (n, m, p, q) => { if (q && p.t === 'B') newPawn(n, p.c, m.from); } },
    progress: { name: 'Modernise the church', text: 'Bishops can also step one square straight, but not to capture.', like: { B: 2, P: 1, N: 1, R: -2 }, say: ['B', 'After 1,500 years of debate: one square.'],
      also: (s, p) => (p.t === 'B' ? 'o' : '') },
    taxchurch: { name: 'Tax the church', text: 'Bishops can move at most 2 squares.', like: { B: -3, P: 2, R: 2, N: 1 }, say: ['R', 'If I pay council tax, so does God.'],
      bar: (s, m, p) => p.t === 'B' && far(m) > 2 },
    sanctuary: { name: 'Sanctuary', text: 'Pieces next to their own bishop can’t be captured. Bishops can.', like: { B: 3, K: 2, P: 1, N: -1, Q: -2 }, say: ['B', 'You can hide under my hat, my child.'],
      bar: (s, m) => m.cap >= 0 && s.b[m.cap].t !== 'B' && nextTo(s, m.cap, q => q.t === 'B' && q.c === s.b[m.cap].c) },
    crusade: { name: 'Crusade', text: 'Bishops can also move like knights.', like: { B: 3, N: -3, P: -1, K: 1 }, say: ['B', 'God has told me to get a horse.'],
      also: (s, p) => (p.t === 'B' ? 'N' : '') },
    prohibition: { name: 'Prohibition', text: 'Nobody can move diagonally for more than one square. Walk in a straight line, sir.', like: { R: 3, B: -2, Q: -2, K: 1 }, say: ['R', 'I’ve seen how bishops walk home.'],
      bar: (s, m) => far(m) > 1 && Math.abs(row(m.from) - row(m.to)) === Math.abs(col(m.from) - col(m.to)) },

    // ---- property and transport ----
    trespass: { name: 'No trespassing', text: 'Nobody can end a move next to an enemy rook, unless they capture.', like: { R: 3, P: -1, N: -2, K: 1 }, say: ['R', 'You’re standing on my driveway.'],
      bar: (s, m, p) => m.cap < 0 && nextTo(s, m.to, q => q.t === 'R' && q.c !== p.c) },
    zoning: { name: 'Planning permission', text: 'Rooks can’t leave their own half. They are buildings.', like: { R: -3, P: 2, B: 1, N: 1 }, say: ['P', 'A tower chased me across town. I want answers.'],
      bar: (s, m, p) => p.t === 'R' && home(p.c, m.from) && !home(p.c, m.to) },
    rightofway: { name: 'Eviction rights', text: 'Rooks can move straight through their own pawns.', like: { R: 3, P: -3, Q: -1 }, say: ['R', 'I’m not evicting you. I’m driving through you.'] },
    gentry: { name: 'Gentrification', text: 'After each round, pawns next to a rook get moved one square forward.', like: { R: 3, Q: 1, P: -2 }, say: ['R', 'The area is up and coming. You are up and going.'],
      round: s => pushPawns(s, 1, i => nextTo(s, i, q => q.t === 'R')) },
    carbon: { name: 'Carbon tax', text: 'Nobody can move more than 3 squares at once.', like: { P: 2, N: 2, R: -3, Q: -3, B: -2 }, say: ['N', 'I run on grass.'],
      bar: (s, m) => far(m) > 3 },
    minspeed: { name: 'Minimum speed limit', text: 'Bishops, rooks and queens must move at least 2 squares.', like: { R: 2, Q: 1, P: -1, B: -1, N: 1 }, say: ['R', 'Get out of the fast lane, Father.'],
      bar: (s, m, p) => 'BRQA'.includes(p.t) && far(m) < 2 },
    metro: { name: 'The metro', text: 'A piece in a corner can travel to any other free corner.', like: { R: 2, P: 1, K: 1, N: -2 }, say: ['R', 'Please mind the gap between h1 and a8.'], zone: CORNERS,
      moves: (s, p, i) => (p.t !== 'P' && CORNERS.includes(i) ? CORNERS.filter(k => free(s, k)).map(to => ({ from: i, to, cap: -1 })) : []) },
    rail: { name: 'High-speed rail', text: 'Every piece on the a or h file can also move like a rook. Only 94 billion over budget.', like: { P: 2, K: 1, N: 1, R: -3 }, say: ['P', 'First class. There’s a trolley.'], zone: ALL.filter(i => col(i) % 7 === 0),
      also: (s, p, i) => (col(i) % 7 === 0 && !'RQA'.includes(p.t) ? 'R' : '') },
    roadworks: { name: 'Roadworks', text: 'Three squares are coned off. The cones move every round. Nobody is working there.', like: { N: 3, R: -2, B: -2, Q: -1 }, say: ['N', 'Can’t stop what can jump.'],
      enter: s => block(s, 'roadworks', 'cone', 3), round: s => { unblock(s, 'roadworks'); block(s, 'roadworks', 'cone', 3); } },
    potholes: { name: 'Council budget cuts', text: 'A pothole opens on a random empty square after every round, up to 7.', like: { N: 2, R: -2, P: -1, Q: 1, K: 1 }, say: ['K', 'We can fix the roads, or I can have a second moat.'],
      enter: s => block(s, 'potholes', 'hole', 1), round: s => { if (count(s, 'potholes') < 7) block(s, 'potholes', 'hole', 1); } },
    wall: { name: 'Build the wall', text: 'A wall goes up across the middle, with gaps. Both sides get the invoice.', like: { K: 2, R: 3, B: -2, N: -1 }, say: ['R', 'Those bricks are my cousins.'],
      enter: s => { block(s, 'wall', 'wall', 3, [24, 25, 26, 27]); block(s, 'wall', 'wall', 3, [36, 37, 38, 39]); } },
    statues: { name: 'Statues for everyone', text: 'After a capture, a statue of the victim blocks the square the attacker came from. Up to 6.', like: { K: 2, Q: 2, B: 1, P: 1, N: -1 }, say: ['P', 'So you DO appreciate me. Now that I’m dead.'],
      after: (n, m, p, q) => { if (q && free(n, m.from) && count(n, 'statues') < 6) n.x = { ...n.x, [m.from]: { k: 'statue', law: 'statues', t: q.t } }; } },
    duck: { name: 'Duck protection act', text: 'A duck lives on the board now. It wanders, it’s in the way, and you can’t touch it.', odds: 2, like: { N: 2, P: 2, B: 1, Q: -2, R: -1 }, say: ['N', 'He’s the only one here with integrity.'],
      enter: s => block(s, 'duck', 'duck', 1), round: s => { unblock(s, 'duck'); block(s, 'duck', 'duck', 1); } },
    castletax: { name: 'Close the castling loophole', text: 'No more castling. It was tax evasion.', like: { K: -3, R: -2, P: 3, N: 1 }, say: ['P', 'I can’t swap places with my house. Why can he?'], if: s => find(s, p => p.t === 'K' && !p.moved).length > 0,
      bar: (s, m) => m.rook !== undefined },

    // ---- borders ----
    visa: { name: 'Border control', text: 'A piece can only cross the middle if it starts its move right next to the border. Papers, please.', group: 'border', odds: 2, like: { P: 3, R: 1, K: 1, B: -2, Q: -2, N: -1 }, say: ['P', 'These bishops come over here, taking our diagonals.'], line: true,
      bar: (s, m) => crosses(m) && row(m.from) !== 3 && row(m.from) !== 4 },
    hardborder: { name: 'Hard border', text: 'To cross the middle, a piece has to stand next to the border and wait there for a turn. Knights just jump it.', group: 'border', like: { N: 3, P: 1, R: 2, B: -3, Q: -3 }, say: ['N', 'It’s a fence. I’m a horse. Think it through.'], line: true,
      bar: (s, m, p) => crosses(m) && p.t !== 'N' && ((row(m.from) !== 3 && row(m.from) !== 4) || s.last[p.c] === p.id) },
    abroad: { name: 'Study abroad', text: 'Pieces in the enemy half can also move like knights, pawns included.', group: 'border', like: { P: 2, B: 1, N: -3, K: -1 }, say: ['P', 'I went to e6 and found myself.'],
      also: (s, p, i) => (p.t !== 'N' && !home(p.c, i) ? 'N' : '') },
    dmz: { name: 'Demilitarised zone', text: 'No captures on the four centre squares.', like: { P: 2, B: 2, Q: -1, N: -2 }, say: ['B', 'A place of peace, with absolutely no exits.'], zone: MID,
      bar: (s, m) => MID.includes(m.cap) },
    refugees: { name: 'Pawn resettlement', text: 'Captured pawns come back on a free square of their second row.', like: { P: 3, B: 2, R: -2, Q: -1 }, say: ['P', 'I died and all I got was a2.'],
      after: (n, m, p, q) => {
        if (!q || q.t !== 'P' || q.lead) return;
        const r = q.c === 'w' ? 48 : 8, i = ALL.slice(r, r + 8).find(k => free(n, k));
        if (i !== undefined) { n.b[i] = { ...q, moved: false }; n.dead = n.dead.filter(d => d.id !== q.id); }
      } },
    globe: { name: 'The Earth is round', text: 'The a and h files are joined. Walk off one side and come back on the other.', like: { R: 2, Q: 2, N: 1, B: -3, K: -2 }, say: ['N', 'I went left for so long that I ended up on the right.'] },
    left: { name: 'Ban the left', text: 'Nobody can move towards the a file, which is White’s left. Black has been told to see it as a metaphor.', group: 'wing', like: { R: 2, K: 2, P: -2 }, say: ['R', 'The left has gone too far. So now it can’t.'],
      bar: (s, m) => col(m.to) < col(m.from) || (m.swap && col(m.to) !== col(m.from)) },
    right: { name: 'Ban the right', text: 'Nobody can move towards the h file, which is White’s right.', group: 'wing', like: { P: 2, N: 1, R: -2, K: -2 }, say: ['P', 'Two wrongs don’t make a right. Nothing does. It’s illegal.'],
      bar: (s, m) => col(m.to) > col(m.from) || (m.swap && col(m.to) !== col(m.from)) },
    distance: { name: 'Social distancing', text: 'Nobody can end a move next to an enemy, unless they capture.', like: { K: 2, B: 1, R: 1, P: -2 }, say: ['K', 'Two squares, please. Stabbing is fine.'],
      bar: (s, m, p) => m.cap < 0 && nextTo(s, m.to, q => q.c !== p.c) },

    // ---- horses ----
    vegan: { name: 'Horses are vegetarian', text: 'Knights can’t capture.', like: { N: -2, P: 3, B: 2, Q: 1 }, say: ['P', 'A horse ate my brother. This is for him.'],
      bar: (s, m, p) => p.t === 'N' && m.cap >= 0 },
    camel: { name: 'Camel subsidies', text: 'Knights jump three squares and one sideways, instead of two and one.', like: { N: 1, P: 1, B: -1, K: 1 }, say: ['N', 'I’m a camel now. Don’t make it weird.'],
      instead: (s, p) => (p.t === 'N' ? 'C' : '') },
    horsepower: { name: 'Horsepower', text: 'Rooks can also move like knights.', like: { R: 3, N: -3, P: -1 }, say: ['R', 'They put a horse in my basement.'],
      also: (s, p) => (p.t === 'R' ? 'N' : '') },
    jaywalk: { name: 'Jaywalking ban', text: 'Knights can’t jump over a piece standing right in front of the jump.', like: { N: -3, R: 2, P: 1, B: 1 }, say: ['R', 'Use the crossing, you absolute horse.'],
      bar: (s, m, p) => {
        const dr = row(m.to) - row(m.from), dc = col(m.to) - col(m.from);
        return p.t === 'N' && Math.min(Math.abs(dr), Math.abs(dc)) === 1 && Math.max(Math.abs(dr), Math.abs(dc)) < 4 && far(m) > 1 && !!s.b[m.from + (Math.abs(dr) > 1 ? 8 * Math.sign(dr) : Math.sign(dc))];
      } },
    everyhorse: { name: 'A horse for every household', text: 'Pawns can also jump like knights, but not to capture.', odds: .6, like: { P: 3, N: -3, K: -1, R: -1 }, say: ['P', 'My landlord says no pets. My horse says otherwise.'],
      also: (s, p) => (p.t === 'P' ? 'n' : '') },

    // ---- the crown ----
    republic: { name: 'Abolish the monarchy', text: 'Each army’s pawn chosen at random becomes president. Capture the president to win. The king is just some guy now.', odds: 4, like: { P: 3, B: 2, N: 1, Q: -2, K: -3 }, say: ['B', 'I crowned him. I can un-crown him.'], enter: elect, leave: restore },
    bodyguard: { name: 'Bodyguards', text: 'A leader with 3 or more of their own pieces around them can’t be captured.', like: { K: 3, Q: 1, R: 1, P: -1, N: -1 }, say: ['K', 'You three. Stand there. Forever.'],
      bar: (s, m) => m.cap >= 0 && s.b[m.cap].lead && AROUND[m.cap].filter(k => s.b[k] && s.b[k].c === s.b[m.cap].c).length > 2 },
    fitness: { name: 'Royal fitness plan', text: 'Kings can move two squares.', like: { K: 2, N: 1, B: -1 }, say: ['K', 'I did a lunge and now I’m on g3.'],
      also: (s, p) => (p.t === 'K' ? 'D' : '') },
    wfh: { name: 'Working from home', text: 'Kings can’t move until the next vote. They’re on a call.', for: 1, like: { K: -1, P: 2, Q: 2, N: 1, B: -1 }, say: ['Q', 'You’re on mute, darling. Stay on mute.'],
      bar: (s, m, p) => p.t === 'K' },
    heir: { name: 'Line of succession', text: 'If your leader is captured, your queen takes over and the game goes on.', like: { Q: 3, B: 1, K: -2, P: -1 }, say: ['Q', 'Oh no. Not my husband. Anyway.'] },
    divorce: { name: 'Royal divorce', text: 'Kings and queens can’t end a move next to their ex.', like: { Q: 3, K: 1, B: -3, P: 1 }, say: ['Q', 'I get the castle. Both of them.'],
      bar: (s, m, p) => 'KQ'.includes(p.t) && nextTo(s, m.to, q => q.c === p.c && q.t === (p.t === 'K' ? 'Q' : 'K')) },
    equalup: { name: 'Equal pay', text: 'Kings can also move like queens.', group: 'pay', like: { K: 3, Q: -2, P: -1, N: -1 }, say: ['K', 'I have discovered running.'],
      also: (s, p) => (p.t === 'K' ? 'Q' : '') },
    equaldown: { name: 'Equal pay, but cheaper', text: 'Queens can only move one square, like kings.', group: 'pay', like: { Q: -3, K: 2, P: 2, R: 2, N: 1 }, say: ['R', 'We found the savings. She’s the savings.'],
      bar: (s, m, p) => 'QA'.includes(p.t) && far(m) > 1 },
    bookclub: { name: 'Queens’ book club', text: 'Queens can’t move in even rounds. They’re busy.', like: { Q: 2, P: 2, K: -1, R: 1 }, say: ['Q', 'Nobody read the book. There is a lot of wine.'],
      bar: (s, m, p) => 'QA'.includes(p.t) && s.round % 2 === 0 },

    // ---- law and disorder ----
    peace: { name: 'Peace talks', text: 'No captures until the next vote.', for: 1, like: { P: 2, B: 3, K: 1, Q: -2, N: -1 }, say: ['B', 'We have agreed to disagree, armed, at close range.'],
      bar: (s, m) => m.cap >= 0 },
    ground: { name: 'Stand your ground', text: 'Whoever captures a rook dies too. Leaders are exempt, obviously.', like: { R: 3, Q: -2, N: -1, B: -1 }, say: ['R', 'I am a loaded building.'],
      after: (n, m, p, q) => { if (q && q.t === 'R') remove(n, m.to); } },
    friendly: { name: 'Team-building exercises', text: 'You can capture your own pieces, except your leader. HR has been notified.', like: { Q: 2, N: 2, P: -3 }, say: ['N', 'It was a trust fall. He trusted. He fell.'] },
    checkers: { name: 'The checkers lobby wins', text: 'If you can capture something, you have to.', odds: 1.5, like: { P: -1, N: 2, Q: 1, B: -2, K: -1 }, say: ['N', 'A round man in a suit gave me forty sugar cubes.'] },
    holyhell: { name: 'En passant is mandatory', text: 'If you can capture en passant, you have to. You know why.', group: 'ep', like: { P: 2, B: 2 }, say: ['B', 'Holy hell.'] },
    noep: { name: 'Ban en passant', text: 'Nobody understood it anyway.', group: 'ep', like: { P: 1, N: 1, R: 1, B: -2 }, say: ['R', 'So he walks past you and you die? Witchcraft.'],
      bar: (s, m) => !!m.ep },
    daylight: { name: 'Daylight saving', text: 'In odd rounds only pieces on light squares can move. In even rounds, only those on dark squares.', odds: .7, like: { B: -2, N: 2, R: 1, Q: -1 }, say: ['N', 'I don’t know what time it is and I have never felt more alive.'],
      bar: (s, m) => light(m.from) !== (s.round % 2 === 1) },
    curfew: { name: 'Curfew', text: 'Nobody can end a move on the edge of the board.', like: { K: 1, B: 1, R: -3, P: -1, N: 1 }, say: ['B', 'Nothing good happens on the h file after dark.'],
      bar: (s, m) => row(m.to) % 7 === 0 || col(m.to) % 7 === 0 },

    // ---- one-off acts ----
    conscript: { name: 'Conscription', text: 'Each army gets 2 new pawns in its own half.', once: true, like: { K: 3, P: -2, R: 1, Q: 1 }, say: ['K', 'Some of you may die, but that’s a move I’m willing to make.'],
      enter: s => both(c => { for (let n = 0; n < 2; n++) { const l = ALL.filter(i => free(s, i) && middle(i) && home(c, i)); if (l.length) spawn(s, c, 'P', any(s, l)); } }) },
    career: { name: 'Career change scheme', text: 'Every knight becomes a bishop. Every bishop becomes a knight.', once: true, like: { N: 2, B: -1, P: 1, K: -1 }, say: ['B', 'I have found God. He gave me a hat.'], if: s => find(s, p => 'NB'.includes(p.t)).length > 1,
      enter: s => find(s, p => 'NB'.includes(p.t)).forEach(i => turn(s, i, s.b[i].t === 'N' ? 'B' : 'N')) },
    lottery: { name: 'National lottery', text: 'One random pawn in each army becomes a queen.', once: true, like: { P: 3, Q: -3, R: -2, N: -1 }, say: ['P', 'It won’t change me. Kneel.'], if: s => own(s, 'w', 'P').length && own(s, 'b', 'P').length,
      enter: s => both(c => { const l = own(s, c, 'P'); if (l.length) turn(s, any(s, l), 'Q'); }) },
    eatrich: { name: 'Eat the rich', text: 'Each army’s most valuable piece is removed. Leaders excluded, for now.', once: true, like: { P: 3, N: 1, B: 1, K: -1, R: -2, Q: -3 }, say: ['P', 'Tastes like privilege.'], if: s => own(s, 'w', 'NBRQAK').length && own(s, 'b', 'NBRQAK').length,
      enter: s => both(c => { const l = own(s, c, 'NBRQAK').sort((a, b) => WORTH[s.b[b].t] - WORTH[s.b[a].t]); if (l.length) remove(s, l[0]); }) },
    breakup: { name: 'Break up the monopolies', text: 'Every queen is split into a rook and a bishop.', once: true, like: { R: 3, B: 3, Q: -3, P: 1, K: -1 }, say: ['B', 'So that’s where the third one was hiding.'], if: s => own(s, 'w', 'Q').length + own(s, 'b', 'Q').length > 0,
      enter: s => find(s, p => p.t === 'Q' && !p.lead).forEach(i => {
        const { c } = s.b[i], near = AROUND[i].filter(k => free(s, k)), l = near.length ? near : ALL.filter(k => free(s, k));
        turn(s, i, 'R');
        spawn(s, c, 'B', any(s, l));
      }) },
    forward: { name: 'Forward, together', text: 'Every pawn that can moves one square forward.', once: true, like: { P: 1, N: 1, K: 1, R: 2 }, say: ['R', 'Together! You first.'], enter: s => pushPawns(s, 1) },
    backward: { name: 'The good old days', text: 'Every pawn that can moves one square back.', once: true, like: { K: 2, B: 2, R: 1, P: -1 }, say: ['B', 'Back when a pawn knew his square.'], if: s => s.round > 6, enter: s => pushPawns(s, -1) },
    prison: { name: 'Prison reform', text: 'Each army gets its last captured piece back, queens excluded.', once: true, like: { P: 2, B: 2, K: 1, R: -1 }, say: ['P', 'He’s changed. He has a ponytail now.'], if: s => ['w', 'b'].every(c => s.dead.some(p => p.c === c && 'PNBR'.includes(p.t))),
      enter: s => both(c => {
        const p = s.dead.filter(d => d.c === c && 'PNBR'.includes(d.t)).pop(), l = ALL.filter(i => free(s, i) && middle(i) && home(c, i));
        if (!p || !l.length) return;
        s.dead = s.dead.filter(d => d.id !== p.id);
        s.b[any(s, l)] = { ...p, lead: false, moved: true };
      }) },
    exchange: { name: 'Student exchange', text: 'A random knight or bishop from each army joins the other side.', once: true, like: { N: 2, B: 1, K: -2, P: 1 }, say: ['N', 'The food is better and they clap when I jump.'], if: s => own(s, 'w', 'NB').length && own(s, 'b', 'NB').length,
      enter: s => { const a = own(s, 'w', 'NB'), b = own(s, 'b', 'NB'); if (!a.length || !b.length) return; const i = any(s, a), k = any(s, b); s.b[i] = { ...s.b[i], c: 'b' }; s.b[k] = { ...s.b[k], c: 'w' }; } },
    reshuffle: { name: 'Cabinet reshuffle', text: 'Each army’s knights, bishops, rooks and queens swap places at random.', once: true, like: { N: 2, K: 1, B: -1, R: -2 }, say: ['N', 'I’m Minister for Health now. I’m a horse.'],
      enter: s => both(c => { const l = own(s, c, 'NBRQA'), ps = l.map(i => s.b[i]); for (const i of l) s.b[i] = { ...ps.splice(rnd(s, ps.length), 1)[0], moved: true }; }) },
    flat: { name: 'The Earth is flat', text: 'Every pawn on the a and h files falls off the edge.', once: true, like: { N: 2, R: 2, P: -3, B: 1 }, say: ['R', 'Finally, a sea view.'], if: s => find(s, (p, i) => p.t === 'P' && !p.lead && col(i) % 7 === 0).length > 1,
      enter: s => find(s, (p, i) => p.t === 'P' && col(i) % 7 === 0).forEach(i => remove(s, i)) },
    blame: { name: 'Blame the horses', text: 'One knight from each army is deported. Nobody can say what they did.', once: true, like: { N: -3, P: 1, B: 2, R: 2, K: 2 }, say: ['K', 'Inflation? Horses. The weather? Horses.'], if: s => own(s, 'w', 'N').length && own(s, 'b', 'N').length,
      enter: s => both(c => { const l = own(s, c, 'N'); if (l.length) remove(s, any(s, l)); }) },
    bonfire: { name: 'Bonfire of red tape', text: 'Every law is repealed.', once: true, like: { R: 2, Q: 2, N: 1, B: 1, P: -2 }, say: ['R', 'Including fire safety. Stand back.'], if: s => s.laws.length > 3, enter: s => s.laws.slice().forEach(l => root.Politics.repeal(s, l.id)) },
    prayers: { name: 'Thoughts and prayers', text: 'Nothing happens.', once: true, like: { B: 2, K: 2, R: 1, Q: 1 }, say: ['K', 'We have done all that we were willing to do.'], enter: () => {} },
    committee: { name: 'Form a committee', text: 'Nothing happens, but there are sandwiches.', once: true, like: { K: 2, R: 1, P: 2, B: 1 }, say: ['P', 'Egg and cress. Democracy works.'], enter: () => {} },

    // ---- foreign affairs ----
    quota: { name: 'Refugee quota', text: 'Each army takes in two refugee checkers pieces.', once: true, odds: 1.5, like: { B: 3, N: 1, P: -1, R: -1, G: 3 }, say: ['B', 'They move diagonally. Finally, decent people.'],
      enter: s => both(c => { for (let n = 0; n < 2; n++) arrive(s, c); }) },
    squares: { name: '“They’re taking our squares”', text: 'Checkers pieces can’t enter the enemy half. They can still do all the work in yours.', odds: 1.5, like: { P: 3, R: 2, K: 1, B: -3, N: -1, G: -3 }, say: ['P', 'I’m not round-ist. My dentist is round.'], if: s => find(s, p => p.t === 'G').length > 0,
      bar: (s, m, p) => p.t === 'G' && home(p.c, m.from) && !home(p.c, m.to) },

    // ---- the army ----
    coup: { name: 'Military coup', text: 'Every knight defects to the other army. Horses have no loyalty, only appetite.', once: true, odds: 1.5, like: { N: 3, K: -3, Q: -1, B: -1 }, say: ['N', 'Different king, same hay.'], if: s => own(s, 'w', 'N').length + own(s, 'b', 'N').length > 0,
      enter: s => own(s, 'w', 'N').concat(own(s, 'b', 'N')).forEach(i => { s.b[i] = { ...s.b[i], c: foe(s.b[i].c) }; }) },

    // ---- welfare and infrastructure ----
    citizen: { name: 'Citizenship for checkers pieces', text: 'Checkers pieces can also move like bishops. One of them is already a doctor.', like: { G: 3, B: 2, P: -2, R: -1 }, say: ['G', 'I passed the test. The capital is “C”.'], if: s => find(s, p => p.t === 'G').length > 0, also: (s, p) => (p.t === 'G' ? 'B' : '') },
    borders: { name: 'Open borders', text: 'Every 4 rounds, each army gets a refugee checkers piece.', like: { G: 3, B: 2, N: 1, P: -2, R: -2 }, say: ['G', 'I brought snacks. They’re round.'], round: s => { if (every(s, 4)) both(c => arrive(s, c)); } },
    great: { name: 'Make the board great again', text: 'The board stays exactly the same. But now it’s great.', silly: true, odds: 1.5, like: { R: 3, P: 2, K: 2, G: -3, B: -1 }, say: ['R', 'Tremendous squares. The best squares. Many people are saying it.'] },
    uni: { name: 'Free university', text: 'Pawns can also step sideways. They call it a gap year.', like: { P: 3, B: 1, R: -2, Q: -1 }, say: ['P', 'I’m finding myself. On the f file.'], also: (s, p) => (p.t === 'P' ? 's' : '') },
    girlboss: { name: 'Girlboss initiative', text: 'Queens can also move like knights. Everyone has to hear about it.', like: { Q: 3, N: -2, K: -1 }, say: ['Q', 'I don’t take breaks. I take squares.'], also: (s, p) => (p.t === 'Q' ? 'N' : '') },
    moat: { name: 'Expenses for a moat', text: 'Nobody can stop next to an enemy leader, unless they capture something.', like: { K: 3, R: 2, N: -2, P: -1 }, say: ['K', 'The duck house was extra.'], bar: (s, m, p) => m.cap < 0 && AROUND[m.to].some(k => s.b[k] && s.b[k].lead && s.b[k].c !== p.c) },
    bunker: { name: 'Leaders in bunkers', text: 'Leaders can’t move, and can’t be captured from more than 2 squares away.', like: { K: -2, R: 3, Q: -1, P: 1 }, say: ['K', 'I’m running the country from down here. It has a fridge.'], bar: (s, m, p) => p.lead || (m.cap >= 0 && s.b[m.cap].lead && dist(m.from, m.cap) > 2) },
    pacifist: { name: 'Conscientious objectors', text: 'Pawns can’t capture. They make banners instead.', like: { P: 3, B: 2, Q: -2, R: -2, K: -1 }, say: ['P', 'My banner says “no”. Just “no”.'], bar: (s, m, p) => p.t === 'P' && m.cap >= 0 },
    bikes: { name: 'Bicycle lanes', text: 'Bishops, rooks and queens can also hop two squares straight, over traffic, but not to capture.', like: { B: 3, R: 1, Q: 1, N: -2 }, say: ['B', 'I cycle now. Have I mentioned I cycle?'], also: (s, p) => ('BRQ'.includes(p.t) ? 'h' : '') },
    service: { name: 'National service', text: 'Every 4 rounds, each army gets a new pawn in its own half.', like: { K: 3, R: 1, P: -3 }, say: ['K', 'Some of you may die. That’s rather the point.'],
      round: s => { if (every(s, 4)) both(c => { const l = ALL.filter(i => free(s, i) && middle(i) && home(c, i)); if (l.length) spawn(s, c, 'P', any(s, l)); }); } },

    // ---- deeply important cosmetic laws ----
    comic: { name: 'The Comic Sans act', text: 'All official documents must be fun.', silly: true, like: { P: 3, N: 2, B: -3, Q: -2 }, say: ['P', 'Now it’s accessible AND whimsical.'] },
    upside: { name: 'Southern hemisphere rights', text: 'The board is shown upside down.', silly: true, odds: .7, like: { N: 2, P: 1, R: -2, K: -1 }, say: ['N', 'G’day.'] },
    pink: { name: 'Paint it pink', text: 'The board is pink now.', silly: true, like: { Q: 3, N: 1, P: 1, R: -1 }, say: ['Q', 'Four months of debate. Worth it.'] },
    moustache: { name: 'Mandatory moustaches', text: 'Every piece must wear one.', silly: true, odds: 1.5, like: { K: 2, B: 2, R: 2, P: 1, Q: -1 }, say: ['R', 'I have never felt so load-bearing.'] },
    hats: { name: 'Party hats for all parties', text: 'Every piece gets a party hat.', silly: true, odds: 1.5, like: { P: 3, N: 2, B: -2, K: -1 }, say: ['N', 'It doesn’t fit over my ears. I love it.'] },
    googly: { name: 'Transparency act', text: 'Every piece gets googly eyes, so we can see them seeing.', silly: true, odds: 1.5, like: { P: 2, N: 2, Q: -2, K: -2 }, say: ['N', 'I HAVE SEEN THINGS.'] },
    rebrand: { name: 'Pawn rebranding', text: 'Pawns are now called “junior kings”. Nothing else changes. They’re thrilled.', silly: true, like: { P: 3, K: -2, R: 1 }, say: ['P', 'Put it on my lanyard.'] },
    lean: { name: 'Youth outreach', text: 'Every piece must stand at a cool angle.', silly: true, like: { P: 1, N: 2, B: -2, R: -2 }, say: ['N', 'How do you do, fellow squares.'] },
  };
  for (const id in LAWS) LAWS[id].id = id;

  root.PoliticsLaws = { LAWS, ALL, AROUND, WORTH, NAMES, row, col, foe, dist, home, free, middle, rnd, any, find, spawn, unblock };
  if (typeof module !== 'undefined') module.exports = root.PoliticsLaws;
})(typeof window !== 'undefined' ? window : globalThis);
