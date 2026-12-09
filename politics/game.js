(function () {
  const G = Politics, { LAWS, NAMES, WORTH, foe, row, col } = PoliticsLaws, $ = id => document.getElementById(id);
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const rand = n => Math.floor(crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32 * n);

  let s, mode, side = 'w', sel = -1, moves = [], banned = [], busy = false, note = '', last = [], game = 0, danger = null;
  let net = null, practice = false, bribing = false; // the online match, if any; the tutorial is running
  let hist = [], view = 0;   // one entry per position; view is the one on screen
  const past = () => view < hist.length - 1;
  const online = () => mode === 'online';
  const bot = () => !practice && !online() && side && s.turn !== side;
  const locked = () => busy || !!s.over || (practice ? s.turn !== 'w' : bot() || (online() && (s.turn !== side || !net.ready)));
  const rival = () => (online() ? 'Your friend' : 'The Opposition');
  const who = c => (!side ? (c === 'w' ? 'White' : 'Black') : c === side ? 'You' : rival());
  const whom = c => who(c).replace(/^You/, 'you').replace(/^The /, 'the ');
  const verb = (c, you, they) => `${who(c)} ${who(c) === 'You' ? you : they}`;
  const typeName = (t, st = s) => (t === 'P' && G.has(st, 'rebrand') ? 'junior king' : Pieces.NAMES[t]);

  // ---- drawing ----
  const THINGS = {
    cone: '<path d="M8 37h29v-4H8z" fill="#ff7a1a"/><path d="M19 8h7l7 25H12z" fill="#ff7a1a"/><path d="M17 16h11l2 6H15z" fill="#fff"/>',
    hole: '<ellipse cx="22.5" cy="24" rx="17" ry="12" fill="#5c6b62"/><ellipse cx="22.5" cy="26" rx="14" ry="9" fill="#12201a"/><path d="M6 20l-4-5M37 17l5-4M30 35l3 6" fill="none"/>',
    wall: '<path d="M3 8h39v30H3z" fill="#c2512f"/><path d="M3 18h39M3 28h39M16 8v10M30 8v10M9 18v10M23 18v10M36 18v10M16 28v10M30 28v10" stroke="#f3d9c8" fill="none"/>',
    duck: '<path d="M6 25c5 3 9 1 12-2-4-3-5-13 4-14 8-1 11 7 7 13 8 1 11 14-4 15H19C10 37 6 32 6 25z" fill="#ffd23f"/><path d="M29 15l10 1-9 5z" fill="#ff7a1a"/><circle cx="25" cy="15" r="1.6" fill="#12291d"/><path d="M15 29c3 4 9 4 12 0" fill="none"/>',
  };
  const thing = x => (x.k === 'statue' ? `<span class="man">${Pieces.svg('w' + x.t).replace('pc w', 'pc statue')}</span>` : `<span class="man"><svg class="fx" viewBox="0 0 45 45" stroke="#12291d" stroke-width="1.5" stroke-linejoin="round">${THINGS[x.k]}</svg></span>`);
  const THING_NAMES = { cone: 'traffic cones', hole: 'pothole', wall: 'wall', duck: 'duck', statue: 'statue' };
  // Where each piece's face and the top of its head are
  const FACE = { P: [22.5, 13.5], N: [21, 14], B: [22.5, 18], R: [22.5, 22], Q: [22.5, 26], K: [22.5, 23], A: [21, 20], G: [22.5, 25] };
  const TOP = { P: [22.5, 9], N: [22, 8], B: [22.5, 6], R: [22.5, 8], Q: [22.5, 10], K: [22.5, 5], A: [21, 5], G: [22.5, 18] };
  function dress(st, p) {
    const [x, y] = FACE[p.t], [a, b] = TOP[p.t];
    let f = '';
    if (p.lead && p.t !== 'K') f += `<path d="M36 27l2.200 4.700 5.100.6-3.800 3.500 1 5.100-4.500-2.500-4.500 2.500 1-5.100-3.800-3.500 5.100-.6z" fill="#ffd23f" stroke="#12291d"/>`;
    if (G.has(st, 'googly')) f += `<g fill="#fff" stroke="#12291d"><circle cx="${x - 4}" cy="${y - 1}" r="4"/><circle cx="${x + 4}" cy="${y - 1}" r="4"/></g><g fill="#12291d"><circle cx="${x - 4 + p.id % 4 - 1.5}" cy="${y}" r="1.700"/><circle cx="${x + 4 - p.id % 3 + 1}" cy="${y - 2 + p.id % 3}" r="1.700"/></g>`;
    if (G.has(st, 'moustache')) f += `<path transform="translate(${x} ${y + 4})" d="M0-1c3-3 6 0 10-2-1 6-7 6-10 3-3 3-9 3-10-3 4 2 7-1 10 2z" fill="#5f3817" stroke="#fff" stroke-width=".6"/>`;
    if (G.has(st, 'hats')) f += `<g stroke="#12291d"><path d="M${a - 6} ${b}l6-13 6 13z" fill="${['#ff5fa2', '#8fd0ff', '#ffd23f'][p.id % 3]}"/><circle cx="${a}" cy="${b - 13}" r="2" fill="#fff"/></g>`;
    return f && `<svg class="fx" viewBox="0 0 45 45">${f}</svg>`;
  }
  const man = (st, p) => `<span class="man">${Pieces.svg(p.c + p.t)}${dress(st, p)}</span>`;

  const table = $('table'), squares = [];
  for (let i = 0; i < 64; i++) {
    const el = document.createElement('button');
    el.type = 'button'; el.dataset.i = i;
    squares.push(el); table.append(el);
  }
  const fence = document.createElement('div');
  fence.className = 'border'; table.append(fence);

  const boss = (st, c) => st.b.find(p => p && p.c === c && p.lead);
  const office = p => (p && p.t === 'K' ? 'king' : p && p.t === 'P' ? 'president' : 'leader');
  const points = (st, c) => Math.round(st.b.reduce((t, p) => t + (p && p.c === c && !p.lead ? WORTH[p.t] : 0), 0));

  function render() {
    const h = hist[view], st = past() ? h.s : s, old = past(), idle = locked() || old;
    const target = {}, no = {};
    if (!idle && sel >= 0) {
      for (const m of moves) if (m.from === sel) target[m.to] = m;
      for (const x of banned) if (x.m.from === sel && !target[x.m.to]) no[x.m.to] = x;
    }
    const zones = st.laws.flatMap(l => LAWS[l.id].zone || []), on = old ? h.last : last;
    const hot = danger && danger.s === st ? danger.sq : -1;
    const flip = (side === 'b') !== G.has(st, 'upside');
    squares.forEach((el, i) => {
      const p = st.b[i], x = st.x[i], t = target[i], k = flip ? 63 - i : i;
      el.style.gridArea = `${(k >> 3) + 1} / ${(k & 7) + 1}`;
      const buy = bribing && !idle && p && G.canBribe(st, p);
      el.className = ['sq', (row(i) + col(i)) % 2 && 'dk', zones.includes(i) && 'zone', on.includes(i) && 'last', i === sel && 'sel', i === hot && 'chk', t && 'go', t && t.cap >= 0 && 'cap', t && $('reds').checked && risky(t) && 'risky', no[i] && $('crosses').checked && 'no', buy && 'buy'].filter(Boolean).join(' ');
      let html = p ? man(st, p) : x ? thing(x) : '';
      if (p && !st.over && ($('pips').checked || bribing)) { const v = G.ballot(st, p); html += `<i class="pip ${v.v < 0 ? 'none' : 'v' + v.v} ${v.why === 'bribe' ? 'paid' : v.why === 'cares' ? 'rebel' : ''}"></i>`; }
      if (buy) html += `<i class="tag">${G.price(p)}</i>`;
      if (el.html !== html) { el.innerHTML = html; el.html = html; }
      el.setAttribute('aria-label', 'abcdefgh'[col(i)] + (8 - row(i)) + (p ? `, ${p.name}, ${p.c === 'w' ? 'white' : 'black'} ${typeName(p.t, st)}${p.lead ? ', leader' : ''}` : x ? `, ${THING_NAMES[x.k]}` : '') + (t ? ', can move here' : no[i] ? `, forbidden by ${no[i].law}` : ''));
    });
    fence.hidden = !st.laws.some(l => LAWS[l.id].line);
    table.classList.toggle('pink', G.has(st, 'pink'));
    table.classList.toggle('lean', G.has(st, 'lean'));
    table.classList.toggle('great', G.has(st, 'great'));
    document.body.classList.toggle('comic', G.has(st, 'comic'));

    $('players').innerHTML = (side === 'b' ? ['w', 'b'] : ['b', 'w']).map(c => {
      const l = boss(st, c), votes = st.b.reduce((t, p) => t + (p && p.c === c ? G.weight(p) : 0), 0);
      return `<div class="player ${st.turn === c && !st.over ? 'on' : ''}">${Pieces.svg(c + (l ? l.t : 'K'))}<span class="name">${who(c)}</span><b class="stat">${votes}<small>votes</small></b><b class="stat">${st.cash[c]}<small>cash</small></b></div>`;
    }).join('');

    const text = old ? (h.text || 'The start of the game.') : status();
    $('status').textContent = text;
    $('status').classList.toggle('danger', !old && hot >= 0 && !st.over);
    bills(st, idle);
    $('lawcount').textContent = st.laws.length ? `Laws in force (${G.serious(st).length} of ${st.opt.max}${G.serious(st).length < st.laws.length ? ', plus the fun ones' : ''})` : 'No laws yet. Enjoy it.';
    const full = G.serious(st).length >= st.opt.max && G.serious(st)[0], rounds = n => (n === 1 ? 'at the end of this round' : `in ${n} rounds`);
    $('laws').innerHTML = st.laws.map(l => {
      const n = G.lasts(st, l);
      return `<li><b>${LAWS[l.id].name}</b><span>${LAWS[l.id].text}</span> <em>${n ? `Runs out ${rounds(n)}.` : 'Here forever.'}${l === full ? ' First to go if another law passes.' : ''}</em></li>`;
    }).join('');
    $('first').disabled = $('prev').disabled = view === 0;
    $('next').disabled = $('latest').disabled = !past();
    $('result').hidden = !st.over || old || reviewed;
    Motion.run(squares);
  }
  const risky = m => { m.risk = m.risk === undefined ? G.threats(G.apply(s, m), s.turn).length > 0 && !G.takesLeader(s, m) : m.risk; return m.risk; };

  // What would happen if the vote were now, in words
  function forecast(st) {
    const n = G.poll(st), me = side || (st.turn === 'b' ? 'b' : 'w'), mine = st.back[me];
    const rebels = st.b.filter(p => p && p.c === me && G.ballot(st, p).why === 'cares').map(p => p.name);
    const odd = rebels.length ? ` ${rebels.length > 2 ? `${rebels.length} of ${side ? 'your' : `${who(me)}’s`} pieces ignore ${side ? 'you' : 'them'} on this one.` : `${rebels.join(' and ')} ${rebels.length > 1 ? 'ignore' : 'ignores'} ${side ? 'you' : 'their king'} on this one.`}` : '';
    if (mine < 0) return `Back a bill and ${side ? 'your' : 'their'} pieces will mostly follow.${odd}`;
    if (n[0] === n[1]) return `It’s ${n[0]} all. A coin would decide.${odd}`;
    const win = n[0] > n[1] ? 0 : 1;
    return (win === mine ? `${side ? 'You’re' : `${who(me)} is`} winning this vote, ${n[win]} to ${n[1 - win]}.` : `${side ? 'You’re' : `${who(me)} is`} losing this vote, ${n[mine]} to ${n[1 - mine]}. Bribe someone?`) + odd;
  }
  function bills(st, idle) {
    if (st.over) { $('bills').hidden = true; return; }
    $('bills').hidden = false;
    const v = st.voteIn, me = side || (st.turn === 'b' ? 'b' : 'w'), mine = st.back[me], n = G.poll(st);
    $('bills').innerHTML = `<h2>${v > 1 ? `Vote in ${v} rounds` : 'Vote at the end of this round'}</h2>` + st.bills.map((id, k) => {
      const b = G.bill(id), fans = ['w', 'b'].filter(c => st.back[c] === k);
      return `<button type="button" class="bill v${k} ${mine === k ? 'mine' : ''}" data-v="${k}" aria-pressed="${mine === k}" ${idle ? 'disabled' : ''}><b>${b.name}</b><i>${n[k]}</i><span>${b.text}</span>${fans.length ? `<em>${fans.map(c => `${verb(c, 'back', 'backs')} this`).join('. ')}.</em>` : !idle && mine < 0 ? '<em>Click to back this bill</em>' : ''}</button>`;
    }).join('') + `<p class="forecast">${forecast(st)}</p>` +
      `<button type="button" class="bribe ${bribing ? 'on' : ''}" aria-pressed="${bribing}" ${idle || mine < 0 ? 'disabled' : ''}>${bribing ? 'Stop bribing' : `Bribe a piece (${st.cash[me]} cash)`}</button>`;
  }
  // Why a piece votes the way it does
  function reason(st, p) {
    const x = G.ballot(st, p), bill = x.v >= 0 ? `“${G.bill(st.bills[x.v]).name}”` : '';
    return `${p.name} (${x.w} vote${x.w > 1 ? 's' : ''}) ` + ({
      boss: `votes for ${bill}, as ${p.c === side ? 'you' : who(p.c) === 'You' ? 'you' : 'their player'} said.`,
      bribe: `votes for ${bill}. Somebody paid.`,
      cares: `votes for ${bill}, whatever the king says. This one matters to a ${typeName(p.t, st)}.`,
      king: `votes for ${bill}, like the king.`,
      own: `votes for ${bill}. Nobody told them what to think.`,
      lazy: 'can’t be bothered to vote this time.',
      torn: 'hasn’t decided.',
    })[x.why];
  }

  function status() {
    if (online() && !net.ready) return net.text;
    if (s.over) return note;
    const say = t => [note, t].filter(Boolean).join(' ');
    if (s.turn === 'end') return note;
    if (danger && danger.s === s && danger.sq >= 0) {
      const o = office(s.b[danger.sq]), yours = !side ? `${who(s.turn)}’s` : s.turn === side ? 'Your' : online() ? 'Your friend’s' : 'The Opposition’s';
      if (danger.mate) return say(s.turn === 'b' && s.voteIn === 1 ? `Checkmate, unless Parliament does something stupid.` : `Checkmate! Every move loses ${yours.toLowerCase()} ${o}.`);
      return say(`${yours} ${o} is in danger.`);
    }
    if (bot() || (online() && s.turn !== side)) return say(`${rival()} is thinking.`);
    if (danger && danger.lawless) return say('You have no legal moves, so you can break one law this turn.');
    if (bribing) return 'Click a piece to buy its vote. The price is its number of votes: pawn 1, knight and bishop 3, rook 5, queen 9.';
    return say(side ? 'Your turn.' : `${who(s.turn)} to play.`);
  }

  // ---- history and news ----
  function record(text, big) {
    hist.push({ s, last, text });
    if (!past() || view === hist.length - 2) view = hist.length - 1;
    if (text) { const li = document.createElement('li'); li.textContent = text; if (big) li.className = 'big'; $('news').prepend(li); }
  }
  const go = n => { const to = Math.max(0, Math.min(hist.length - 1, n)); if (to === view + 1 && hist[to].last && hist[to].last.length === 2) Motion.queue([hist[to].last]); view = to; sel = -1; if (!past()) reviewed = false; render(); };
  let reviewed = false;
  $('first').onclick = () => go(0);
  $('prev').onclick = () => go(view - 1);
  $('next').onclick = () => go(view + 1);
  $('latest').onclick = () => go(hist.length - 1);
  $('review').onclick = () => { reviewed = true; render(); $('prev').focus(); };
  addEventListener('keydown', e => {
    if (e.target.closest?.('select, input, dialog') || !$('paper').hidden || e.ctrlKey || e.altKey || e.metaKey) return;
    const n = { ArrowLeft: view - 1, ArrowRight: view + 1, ArrowUp: 0, ArrowDown: hist.length - 1 }[e.key];
    if (n !== undefined) { e.preventDefault(); go(n); }
    if (e.key === 'Escape') { sel = -1; render(); }
  });

  // ---- the front page ----
  let closePaper = null;
  function paper(html, war) {
    const el = $('paper');
    el.className = war ? 'war' : '';
    el.innerHTML = html + '<button type="button">Carry on</button>';
    el.hidden = false; el.scrollTop = 0;
    el.querySelector('button').focus({ preventScroll: true });
    return new Promise(r => {
      closePaper = () => { el.hidden = true; closePaper = null; r(); };
      el.querySelector('button').onclick = closePaper;
    });
  }
  const LINES = {
    cares: { P: 'I’m voting for the little guy. I am the little guy.', N: 'Neigh. I mean, neigh to the king.', B: 'The king is wrong about this. God told me.', R: 'I’m thinking of the property values.', Q: 'I do what I want. I always have.', G: 'I’m voting with my conscience. It’s round.', A: 'I am half horse. I vote how I like.' },
    lazy: ['stayed home. It was raining.', 'was going to vote, then took a nap.', 'thought the vote was on Thursday.', 'couldn’t find a pen.', 'was “busy”.'],
    bribe: ['Somebody left an envelope on my chair. Unrelated.', 'I have a boat now. Don’t ask.', 'My opinion changed for personal, financial reasons.'],
  };
  function votePage(e) {
    const slow = calm ? 0 : 35, b = G.bill(e.bills[e.win]);
    const hall = k => {
      const l = e.list.filter(x => x.v === k);
      return `<div class="hall"><b>${G.bill(e.bills[k]).name}</b><i>${e.n[k]}</i><div class="heads">${l.map((x, i) => `<span style="animation-delay:${i * slow}ms;--k:${Math.sqrt(x.w)}" title="${x.name}, ${x.w}">${Pieces.svg(x.c + x.t)}</span>`).join('')}</div></div>`;
    };
    // The best stories: a piece defying its king, a bought vote, a pawn who stayed home.
    const quotes = [], any = l => l[Math.floor(Math.random() * l.length)];
    const rebel = any(e.list.filter(x => x.why === 'cares')), paid = any(e.list.filter(x => x.why === 'bribe')), home = any(e.list.filter(x => x.why === 'lazy'));
    if (rebel) { const said = G.bill(e.bills[rebel.v]).say; quotes.push([rebel, said && said[0] === rebel.t ? said[1] : LINES.cares[rebel.t] || LINES.cares.P]); }
    if (paid) quotes.push([paid, any(LINES.bribe)]);
    if (home) quotes.push([home, null]);
    if (!quotes.length && b.say) { const [t, q] = b.say, pool = NAMES[t] || NAMES.P; quotes.push([{ c: rand(2) ? 'w' : 'b', t, name: pool[rand(pool.length)] }, q]); }
    const delay = Math.max(...[0, 1].map(k => e.list.filter(x => x.v === k).length)) * slow + 150;
    return `<div class="halls">${hall(0)}${hall(1)}</div>
      <div class="verdict" style="animation-delay:${calm ? 0 : delay}ms">${e.tie ? '<p class="why">It’s a tie. A coin has been flipped:</p>' : ''}<h2 id="headline">${b.name}</h2><p>${b.text}</p>${e.gone.length ? `<p class="gone">No longer law: ${e.gone.join(', ')}.</p>` : ''}</div>
      <div class="quotes">${quotes.map(([x, q]) => `<div class="quote">${Pieces.svg(x.c + x.t)}<span>${q ? `<q>${q}</q> <b>${x.name}</b>` : `<b>${x.name}</b> ${any(LINES.lazy)}`}</span></div>`).join('')}</div>`;
  }

  // ---- playing ----
  function tell(a, before, after) { // what just happened, in words
    const c = before.turn;
    if (a.t === 'pass') return `${verb(c, 'have', 'has')} no moves at all and ${who(c) === 'You' ? 'pass' : 'passes'}.`;
    const p = before.b[a.from], q = a.cap >= 0 ? before.b[a.cap] : null, sq = 'abcdefgh'[col(a.to)] + (8 - row(a.to));
    if (a.rook !== undefined) return `${p.name} castles.`;
    if (a.swap) return `${p.name} and ${before.b[a.to].name} swap places.`;
    let t = q ? `${p.name} takes ${q.name} on ${sq}` : `${p.name} goes to ${sq}`;
    if (a.ep) t += ' en passant';
    if (a.promo) t += ` and becomes a ${Pieces.NAMES[a.promo]}`;
    if (q && q.lead && !after.over) { const n = boss(after, q.c); if (n) t += `. ${n.name} takes over`; }
    const e = G.explain(before, a);
    if (e) t += !e.broke ? `, thanks to “${e.name}”` : `, breaking “${e.name}” because there was no legal move`;
    return t + '.';
  }
  // Play one action, from whoever's turn it is. Returns false if it isn't allowed.
  function play(a, quiet) {
    const before = s, n = G.act(s, a);
    if (!n) return false;
    if (online()) {
      if (s.turn === side && net.ready && !quiet) net.conn.send({ t: 'act', n: net.acts.length, a });
      net.acts.push({ a, by: s.turn });
    }
    s = n;
    if (a.t === 'back') { hist[hist.length - 1].s = s; return true; }
    if (a.t === 'bribe') { Sound.play('coin'); const p = before.b.find(k => k && k.id === a.id); note = `${verb(before.turn, 'slip', 'slips')} ${p.name} an envelope.`; record(note); return true; }
    const real = a.t === 'move' ? G.legal(before).find(m => m.from === a.from && m.to === a.to && (m.promo || '') === (a.promo || '') && !!m.swap === !!a.swap) : a;
    sel = -1; last = a.t === 'move' ? [a.from, a.to] : [];
    if (a.t === 'move') {
      Motion.queue([[a.from, a.to], ...(real.swap ? [[a.to, a.from]] : []), ...(real.rook !== undefined ? [[real.rook, (a.from + a.to) / 2]] : [])]);
      const c = before.turn;
      Sound.move(real.cap >= 0 ? 'capture' : real.rook !== undefined ? 'castle' : real.promo ? 'promote' : !s.over && G.threats({ ...s, turn: foe(c) }, foe(c)).length ? 'check' : 'move');
    }
    note = tell({ ...real, t: a.t }, before, s);
    record(note);
    return true;
  }
  // The laws and Parliament take their turn.
  function tick() {
    const r = G.step(s);
    s = r.s;
    for (const e of r.ev) { note = `Passed: ${G.bill(e.bills[e.win]).name}.`; record(note, true); }
    hist[hist.length - 1].s = s;
    return r.ev;
  }

  async function advance() {
    const id = game;
    busy = true;
    while (!s.over && s.turn === 'end') {
      const before = s, ev = tick();
      if (ev.length) {
        // Keep the old board behind the page until the news is out.
        const now = s, news = note;
        s = { ...before, turn: 'end' }; note = 'Parliament is voting.'; render(); s = now;
        if (!document.hidden) await wait(450);
        if (id !== game) return;
        for (const e of ev) { Sound.play('gavel'); await paper(votePage(e)); if (id !== game) return; }
        note = news;
      }
    }
    busy = false;
    if (practice && s.turn === 'b' && !s.over) s = { ...s, turn: 'w' }; // in the tutorial, Black just waits
    ready();
    if (s.over) return finish();
    if (online() && (s.turn !== side || moves.length)) return pump();
    if (!moves.length) { busy = true; render(); await wait(900); if (id === game) { play({ t: 'pass' }); advance(); } return; }
    if (!bot()) return;
    await wait(450);
    if (id !== game) return;
    for (const a of Minister.lobby(s, mode)) { play(a); ready(); await wait(500); if (id !== game) return; }
    await wait(30);
    if (id !== game) return;
    play(Minister.choose(s, mode));
    advance();
  }
  function ready() { // work out what the player needs to see
    if (locked()) bribing = false;
    const mine = s.turn === 'w' || s.turn === 'b';
    moves = mine && !s.over ? G.legal(s) : [];
    banned = mine && !s.over ? G.forbidden(s) : [];
    danger = null;
    if (mine && !s.over) {
      const t = G.threats(s, s.turn).length;
      danger = { s, sq: t ? s.b.findIndex(p => p && p.lead && p.c === s.turn) : -1, mate: t && G.mated(s), lawless: G.lawless(s) };
    }
    render();
  }
  function finish() {
    const o = s.over, w = o.winner;
    $('result').className = side && w !== side ? 'lost' : 'won';
    $('verdict').textContent = !side ? `${who(w)} wins` : w === side ? 'You win' : 'You lose';
    const title = o.t && { K: 'King', P: 'President' }[o.t], name = o.name && (o.name.startsWith(title) ? o.name : [title, o.name].filter(Boolean).join(' '));
    $('reason').textContent = `${name} was captured.`;
    note = `${$('verdict').textContent}. ${$('reason').textContent}`;
    if (!past()) reviewed = false;
    Sound.play(side && w !== side ? 'lose' : 'win');
    showAgain(); render();
    if (!$('result').hidden) $('again').focus({ preventScroll: true });
  }
  async function mine(a) { // the player did something
    if (locked() || past()) return;
    if (!play(a)) return;
    if (a.t === 'move') advance(); else ready();
  }

  // ---- input ----
  async function tryMove(to) {
    const l = moves.filter(m => m.from === sel && m.to === to);
    if (!l.length) {
      const x = banned.find(x => x.m.from === sel && x.m.to === to);
      if (x) { note = `Illegal: ${x.law}.`; render(); return true; }
      return false;
    }
    let m = l[0];
    if (m.promo) {
      const d = $('promo'), id = game;
      d.innerHTML = [...'QRBN'].map(t => `<button type="button" value="${t}" aria-label="${Pieces.NAMES[t]}">${Pieces.svg(s.turn + t)}</button>`).join('');
      const t = await new Promise(r => {
        d.onclick = e => { const b = e.target.closest('button'); if (b) { d.onclose = null; d.close(); r(b.value); } };
        d.onclose = () => r('');
        d.showModal();
      });
      if (!t || id !== game) return true;
      m = l.find(k => k.promo === t);
    }
    const a = { t: 'move', from: m.from, to: m.to, promo: m.promo || '', swap: !!m.swap };
    if (m.rook !== undefined) a.rook = m.rook;
    mine(a);
    return true;
  }
  async function tap(i) {
    const st = past() ? hist[view].s : s, p = st.b[i];
    const can = !locked() && !past();
    if (can && bribing && p) {
      if (G.canBribe(s, p)) { bribing = false; mine({ t: 'bribe', id: p.id }); } else { note = G.ballot(s, p).v === s.back[s.turn] ? `${p.name} already votes your way.` : p.lead ? 'Leaders aren’t for sale.' : `${p.name} costs ${G.price(p)}, and you have ${s.cash[s.turn]}.`; render(); }
      return;
    }
    if (can && sel >= 0 && sel !== i && await tryMove(i)) return;
    sel = can && p && p.c === s.turn && sel !== i ? i : -1;
    if (p && !st.over) note = reason(st, p);
    render();
  }
  const mid = el => { const r = el.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }; // a dragged piece sits centred on the pointer
  let drag = null, skip = false;
  table.addEventListener('pointerdown', e => {
    const el = e.target.closest('.sq');
    skip = false;
    if (!el || e.button || locked() || past()) return;
    const i = +el.dataset.i, p = s.b[i];
    if (p && p.c === s.turn && !moves.some(m => m.from === sel && m.to === i)) drag = { i, x: e.clientX, y: e.clientY, c: mid(el), el, on: false };
  });
  addEventListener('pointermove', e => {
    if (!drag) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (!drag.on) {
      if (Math.hypot(dx, dy) < 6) return;
      drag.on = true; sel = drag.i; render();
    }
    const m = drag.el.querySelector('.man');
    if (m) { m.classList.add('drag'); m.style.transform = `translate(${e.clientX - drag.c[0]}px, ${e.clientY - drag.c[1]}px)`; }
  });
  const drop = e => {
    const d = drag;
    drag = null;
    if (!d || !d.on) return;
    skip = true; setTimeout(() => { skip = false; });
    const m = d.el.querySelector('.man');
    if (m) { m.classList.remove('drag'); m.style.transform = ''; }
    const el = e.type === 'pointerup' && document.elementsFromPoint(e.clientX, e.clientY).map(x => x.closest('.sq')).find(x => x);
    if (el && +el.dataset.i !== d.i) { Motion.dropped(d.i, +el.dataset.i); tryMove(+el.dataset.i); }
  };
  addEventListener('pointerup', drop); addEventListener('pointercancel', drop);
  table.addEventListener('click', e => { const el = e.target.closest('.sq'); if (el && !skip) tap(+el.dataset.i); });
  $('bills').onclick = e => {
    const b = e.target.closest('.bill');
    if (b) return mine({ t: 'back', v: +b.dataset.v });
    if (e.target.closest('.bribe') && !locked() && !past()) { bribing = !bribing; sel = -1; render(); }
  };

  // ---- options ----
  const KEY = 'chessbut-politics', LAST = [1, 2, 3, 4, 5, 6, 8, 10, 0]; // the slider's stops. 0 = forever
  let off = [];
  const screen = ['pips', 'crosses', 'reds'], picks = ['o-every', 'o-max'];
  try {
    const o = JSON.parse(localStorage.getItem(KEY)) || {};
    for (const id of screen) if (typeof o[id] === 'boolean') $(id).checked = o[id];
    for (const id of picks) if ([...$(id).options].some(x => x.value === String(o[id]))) $(id).value = o[id];
    if (LAST.includes(o.last)) $('o-last').value = LAST.indexOf(o.last);
    if (Array.isArray(o.off)) off = G.clean({ off: o.off }).off;
  } catch {}
  const chosen = () => G.clean({ every: +$('o-every').value, max: +$('o-max').value, last: LAST[+$('o-last').value], off });
  function save() {
    const o = chosen();
    try { localStorage.setItem(KEY, JSON.stringify({ pips: $('pips').checked, crosses: $('crosses').checked, reds: $('reds').checked, 'o-every': o.every, 'o-max': o.max, last: o.last, off })); } catch {}
    const n = LAST[+$('o-last').value];
    $('lastout').textContent = n ? `${n} vote${n > 1 ? 's' : ''}` : 'Forever';
    $('bookopen').textContent = `Choose which laws come up (${Object.keys(LAWS).length - off.length} of ${Object.keys(LAWS).length})`;
  }
  $('options').oninput = $('options').onchange = () => { save(); render(); };
  save();

  // The law book: every law, with a switch
  const KINDS = [
    ['Moves', l => !l.silly && !l.once && !l.bar && (l.also || l.instead || l.moves || l.after)],
    ['Bans', l => !l.silly && !l.once && l.bar],
    ['Things that happen', l => !l.silly && (l.once || (!l.bar && !l.also && !l.instead && !l.moves && !l.after))],
    ['Just for looks', l => l.silly],
  ];
  function book() {
    const all = Object.values(LAWS), seen = new Set();
    $('booklist').innerHTML = KINDS.map(([name, f]) => {
      const l = all.filter(x => !seen.has(x.id) && f(x)).sort((a, b) => a.name.localeCompare(b.name));
      l.forEach(x => seen.add(x.id));
      return `<h3>${name}</h3>` + l.map(x => `<label class="law"><input type="checkbox" value="${x.id}" ${off.includes(x.id) ? '' : 'checked'}><span><b>${x.name}</b>${x.text}${x.once ? ' <em>Happens once.</em>' : ''}</span></label>`).join('');
    }).join('');
    count();
  }
  const count = () => { $('bookcount').textContent = `${Object.keys(LAWS).length - off.length} of ${Object.keys(LAWS).length} laws can come up. Changes count from your next game.`; };
  $('booklist').onchange = e => { const x = e.target; if (!x.value) return; off = x.checked ? off.filter(id => id !== x.value) : [...off, x.value].sort(); save(); count(); };
  const all = on => { off = on === true ? [] : on === false ? Object.keys(LAWS) : Object.keys(LAWS).filter(id => on(LAWS[id])).sort(); save(); book(); };
  $('bookall').onclick = () => all(true);
  $('booknone').onclick = () => all(false);
  $('booknobans').onclick = () => { off = [...new Set([...off, ...Object.keys(LAWS).filter(id => LAWS[id].bar)])].sort(); save(); book(); };
  $('bookopen').onclick = () => { book(); $('book').showModal(); };
  $('bookdone').onclick = () => $('book').close();

  // ---- online match ----
  // Both browsers play the same list of actions from the same seed and check each other's.
  const VERSION = 'politics-votes-' + Object.keys(LAWS).length;
  function clean(a) { // nothing from the other side is trusted
    if (!a || typeof a !== 'object') return null;
    if (a.t === 'pass') return { t: 'pass' };
    if (a.t === 'back') return Number.isInteger(a.v) ? { t: 'back', v: a.v } : null;
    if (a.t === 'bribe') return Number.isInteger(a.id) ? { t: 'bribe', id: a.id } : null;
    if (a.t !== 'move' || !Number.isInteger(a.from) || !Number.isInteger(a.to)) return null;
    const m = { t: 'move', from: a.from, to: a.to, promo: String(a.promo || ''), swap: !!a.swap };
    if (Number.isInteger(a.rook)) m.rook = a.rook;
    return m;
  }
  function leave() {
    if (!net) return;
    net.conn.close(); net = null;
    $('invite').hidden = true;
    history.replaceState(null, '', location.pathname + location.search);
  }
  function openMatch(room) {
    leave();
    $('mode').value = 'online';
    const me = { ready: false, text: room ? 'Connecting to your friend’s game.' : 'Setting up your match.', acts: [], inbox: [], match: 0, host: 'w', seed: 1, opt: chosen(), want: false, asked: false };
    net = me;
    if (!window.isSecureContext || location.protocol === 'file:' || !window.Peer) {
      me.conn = { close() {}, send() {} };
      me.text = 'Online play only works on the website, not from a file on your computer.';
      return newGame();
    }
    const on = f => (...a) => { if (net === me) f(...a); };
    const off = text => { me.ready = false; me.text = text; sel = -1; showAgain(); render(); };
    me.conn = Net.connect(room, {
      ready: on(id => {
        $('link').value = `${location.origin}${location.pathname}#join=${id}`;
        $('invite').hidden = false;
        me.text = 'Send this link to your friend. The game starts when they open it.';
        render();
      }),
      open: on(() => {
        me.inbox = [];
        if (!me.conn.host) return; // the guest waits for the host to send the game
        me.ready = true; me.asked = false;
        $('invite').hidden = true;
        if (!me.match) startMatch(rand(2) ? 'w' : 'b');
        sendGame();
        if (s.over && me.want) me.conn.send({ t: 'again' });
        render();
      }),
      data: on(m => { if (me.inbox.length < 200) me.inbox.push(m); pump(); }),
      lost: on(() => { off(me.conn.host ? 'Your friend lost connection. They can come back with the same link.' : 'Connection lost. Trying to get back in.'); $('invite').hidden = !me.conn.host; }),
      fail: on(text => { off(text); $('invite').hidden = true; }),
    });
    newGame();
  }
  function startMatch(colour) {
    Object.assign(net, { match: net.match + 1, host: colour, seed: rand(2 ** 31), opt: chosen(), acts: [], want: false, asked: false });
    newGame();
  }
  const sendGame = () => net.conn.send({ t: 'start', v: VERSION, match: net.match, host: net.host, seed: net.seed, opt: net.opt, acts: net.acts });
  function pump() {
    while (net && net.inbox.length) {
      // Actions wait until this screen has caught up. A fresh copy of the game doesn't have to.
      if (busy && net.inbox[0].t === 'act') return;
      const me = net;
      let ok = false;
      try { ok = receive(me, me.inbox.shift()); } catch (e) { console.error(e); }
      if (!ok && net === me) me.conn.fail('The two games don’t match any more, so this match is over. Start a new one.');
    }
  }
  function receive(me, m) {
    const host = me.conn.host;
    if (m.t === 'full' && !host) { me.conn.fail('This match already has two players.'); return true; }
    if (m.t === 'start' && !host) return loadGame(me, m);
    if (!me.ready) return false;
    if (m.t === 'again') { me.asked = true; rematch(); showAgain(); return true; }
    if (m.t !== 'act' || m.n !== me.acts.length || s.over || s.turn === side) return false;
    const a = clean(m.a);
    if (!a || !play(a)) return false;
    if (a.t === 'move' || a.t === 'pass') advance(); else ready();
    return true;
  }
  function loadGame(me, m) {
    if (m.v !== VERSION) { me.conn.fail('You and your friend have different versions of the game. Both of you, refresh the page.'); return true; }
    if (!Array.isArray(m.acts) || m.acts.length > 5000 || (m.host !== 'w' && m.host !== 'b') || !Number.isInteger(m.seed) ) return false;
    const opt = G.clean(m.opt);
    if (JSON.stringify(opt) !== JSON.stringify(m.opt)) return false;
    const acts = m.acts.map(x => clean(x && x.a)), text = JSON.stringify, seat = foe(m.host);
    if (m.match === me.match) { // same game after a reconnect: only my own undelivered actions may be missing
      if (m.seed !== me.seed || JSON.stringify(opt) !== JSON.stringify(me.opt) || m.host !== me.host || me.acts.slice(acts.length).some(x => x.by !== seat)) return false;
      if (me.acts.slice(0, acts.length).some((x, i) => text(clean(x.a)) !== text(acts[i]))) return false;
      if (me.acts.length === acts.length) { me.ready = true; if (s.over && me.want) me.conn.send({ t: 'again' }); render(); return true; }
    } else if (me.match && !(s.over && me.want)) return false; // a new game needs my agreement
    Object.assign(me, { match: m.match, host: m.host, seed: m.seed, opt, acts: [], asked: false, want: false, ready: false });
    newGame(true);
    for (const a of acts) {
      if (!a || s.over || !play(a, true)) return false;
      while (!s.over && s.turn === 'end') tick();
    }
    me.ready = true;
    advance();
    return true;
  }
  const againText = () => (!online() || !net.ready ? 'New game' : net.want ? 'Waiting for your friend' : net.asked ? 'Accept rematch' : 'Rematch');
  const showAgain = () => { $('again').textContent = againText(); };
  function rematch() {
    if (!net.conn.host || !net.want || !net.asked || !s.over) return;
    startMatch(foe(net.host));
    sendGame();
  }
  $('again').onclick = () => {
    if (!online()) return newGame();
    if (!net.ready) return openMatch();
    if (net.want) return;
    net.want = true;
    net.conn.send({ t: 'again' });
    rematch(); showAgain();
  };
  $('copy').onclick = async () => {
    try { await navigator.clipboard.writeText($('link').value); } catch { $('link').select(); document.execCommand('copy'); }
    $('copy').textContent = 'Copied';
    setTimeout(() => { $('copy').textContent = 'Copy link'; }, 2000);
  };
  $('link').onfocus = () => $('link').select();
  addEventListener('beforeunload', e => { if (net && net.ready && !s.over) e.preventDefault(); });
  const invited = () => (/^#join=([0-9a-f]{20})$/.exec(location.hash) || [])[1];
  const join = () => { const hash = location.hash; openMatch(invited()); history.replaceState(null, '', hash); };
  addEventListener('hashchange', () => { if (invited()) join(); });

  $('setup').onsubmit = e => {
    e.preventDefault();
    if (Tutorial.on) Tutorial.stop(true, false); // starting a real game ends the tutorial
    if (net && net.ready && !s.over && !confirm('Leave this match? Your friend can’t finish it without you.')) return;
    leave();
    if ($('mode').value === 'online') openMatch(); else newGame();
  };
  function newGame(wait) {
    game++;
    mode = net ? 'online' : $('mode').value;
    side = practice ? 'w' : mode === 'two' ? null : !net ? 'w' : net.conn && net.conn.host === false ? foe(net.host) : net.host;
    s = net ? G.start(net.seed, net.opt) : G.start(rand(2 ** 31), practice ? G.DEFAULTS : chosen());
    sel = -1; last = []; note = ''; hist = []; view = 0; drag = null; busy = false; reviewed = false; danger = null;
    $('news').innerHTML = '';
    $('paper').hidden = true; closePaper = null;
    if ($('promo').open) $('promo').close();
    record('');
    if (!wait) advance();
  }

  // ---- the tutorial ----
  const load = f => { const n = G.copy(s); f(n); s = n; hist[hist.length - 1].s = s; busy = false; advance(); };
  const at = n => (8 - n[1]) * 8 + 'abcdefgh'.indexOf(n[0]);
  let mark = 0;
  Tutorial.attach('politics', $('howto'), [
    { say: 'Every few rounds every piece votes on a new law. Richer pieces get more votes, and most follow their king. Click the bill you want.', setup: () => newGame(), show: () => $('bills'),
      done: () => s.back.w >= 0, yes: 'Backed. The dots show how each piece will vote. Click any piece to see why.' },
    { say: 'Your bishops want a crusade, whatever you say. Short of votes? Press Bribe, then click a piece.', hint: 'Bribe one of the bishops, or an enemy piece.',
      setup: () => load(n => { n.bills = ['crusade', 'great']; n.back.w = 1; n.cash.w = 9; }), show: () => [...document.querySelectorAll('#bills .bribe'), squares[at('c1')], squares[at('f1')]],
      done: () => Object.keys(s.bribed).length > 0, yes: 'Bought. A piece costs as much as its votes: a pawn 1, a queen 9. You get a little cash every round.' },
    { say: '“Ban the left” is now law: nothing may move left. Move any piece.', setup: () => { load(n => G.enact(n, 'left')); mark = hist.length; }, show: () => $('laws'),
      done: () => hist.length > mark, yes: 'Laws run out after a few votes. Crosses mark moves the law forbids.' },
    { say: 'Capture the enemy leader to win. In Options you can make laws last forever, or switch off the ones you hate.', show: () => $('options') },
  ], { begin() { practice = true; leave(); }, end(restart) { practice = false; if (restart) newGame(); } });

  if (invited()) join(); else newGame();
  // For trying things out from the console: politics.pass('republic'), politics.load(state)
  window.politics = { get s() { return s; }, load(x) { s = x; hist[hist.length - 1].s = s; busy = false; advance(); }, pass(id) { const n = G.copy(s); G.enact(n, id); this.load(n); } };
})();
