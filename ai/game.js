(function () {
  const C = Chess, A = Automation, NAME = Pieces.NAMES, $ = id => document.getElementById(id);
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const rand = n => { const a = new Uint32Array(1); crypto.getRandomValues(a); return Math.floor(a[0] / 2 ** 32 * n); };
  const pick = l => l[Math.floor(Math.random() * l.length)];
  const VERSION = 'ai-3';
  const PLURAL = { P: 'pawns', N: 'knights', B: 'bishops', R: 'rooks', Q: 'queens', K: 'kings' };
  const TIER = { 1: 'something harmless', 2: 'something annoying', 3: 'something that hurts', 4: 'something essential' };
  const MOOD = { sharp: 'Sharp', fine: 'Fine', shaky: 'Shaky', collapsed: 'Collapsed' };

  let s, mode, side = 'w', sel = -1, moves = [], seen = {}, note = '', last = [], game = 0, draw = null, lastAsked = false, fresh = '', warn = ''; // warn: why the piece you clicked can't go there
  let net = null, practice = false, thinking = false, asking = false;
  let hist = [], view = 0;
  const past = () => view < hist.length - 1;

  // ---- the board ----
  const table = $('table'), squares = [];
  for (let i = 0; i < 64; i++) {
    const el = document.createElement('button');
    el.type = 'button'; el.dataset.i = i;
    squares.push(el); table.append(el);
  }

  // ---- who's who ----
  const online = () => mode === 'online';
  const bot = () => !practice && !online() && side && s.turn !== side;
  const ended = () => !!(s.over || draw);
  const locked = () => thinking || asking || ended() || (practice ? s.turn !== 'w' : bot() || (online() && (s.turn !== side || !net.ready)));
  const foe = () => (online() ? 'Your friend' : 'The CEO');
  const who = c => (!side ? (c === 'w' ? 'White' : 'Black') : c === side ? 'You' : foe());
  const whose = c => (!side ? (c === 'w' ? 'White’s' : 'Black’s') : c === side ? 'your' : online() ? 'your friend’s' : 'the CEO’s');
  const verb = (c, you, they) => `${who(c)} ${who(c) === 'You' ? you : they}`;
  const up = t => t[0].toUpperCase() + t.slice(1);
  const sq = i => C.name(i);
  // A skill's line, said to whoever forgot it
  const fill = (text, c) => {
    const you = who(c) === 'You';
    return text.replace(/\{Who\}/g, who(c)).replace(/\{They\}/g, you ? 'You' : 'They').replace(/\{they\}/g, you ? 'you' : 'they')
      .replace(/\{Their\}/g, up(whose(c))).replace(/\{them\}/g, you ? 'you' : 'them');
  };
  // Whose skills the panel shows: yours, or in a same-screen game the player to move
  const viewer = () => side || s.turn;

  // A piece whose whole kind of move is forgotten gets a question mark
  function man(st, p) {
    const lost = A.frozen(st, p[0]).includes(p[1]);
    return `<span class="man${lost ? ' lost' : ''}">${Pieces.svg(p)}${lost ? '<b class="huh" aria-hidden="true">?</b>' : ''}</span>`;
  }

  // ---- drawing ----
  function render() {
    const now = hist[view], st = past() ? now.s : s, old = past();
    const idle = old || locked();
    const mine = idle || sel < 0 ? [] : C.pseudo(s).filter(m => m.from === sel);
    squares.forEach((el, i) => {
      const p = st.b[i], all = mine.filter(m => m.to === i), t = all.find(m => A.allowed(s, m)), nope = !t && all.length;
      const check = !ended() && p && p[1] === 'K' && C.attackers(st.b, i, C.other(p[0])).length;
      const lit = (old ? now.last : last).includes(i);
      el.className = ['sq', ((i >> 3) + i) % 2 && 'dk', !idle && p && p[0] === st.turn && 'mine',
        lit && ((old ? now.asked : lastAsked) ? 'auto' : 'last'), check && 'chk', i === sel && 'sel', t && 'go', t && t.cap && 'cap', nope && 'nope', t && $('dots').checked && risky(t) && 'risky'].filter(Boolean).join(' ');
      const html = p ? man(st, p) : '';
      if (el.html !== html) { el.innerHTML = html; el.html = html; }
      el.setAttribute('aria-label', sq(i) + (p ? `, ${p[0] === 'w' ? 'white' : 'black'} ${NAME[p[1]]}` : '') + (t ? ', can move here' : nope ? ', a move you forgot' : ''));
    });

    $('players').innerHTML = (side === 'b' ? ['w', 'b'] : ['b', 'w']).map(c => {
      const q = A.quality(st, c), m = A.mood(q), n = st.forgot[c].length;
      return `<div class="player ${!ended() && st.turn === c ? 'on' : ''}">${Pieces.svg(c + 'K')}<span>${who(c)}</span><span class="pts">${A.points(st.b, c)} points</span>
        <div class="q ${m}" title="The share of ${who(c) === 'You' ? 'your' : 'their'} last ${st.opt.memory} moves made by hand"><span>AI quality</span><div class="bar" role="img" aria-label="${Math.round(q * 100)}%"><i style="width:${q * 100}%"></i></div><b>${MOOD[m]}</b></div>
        <small>${n ? `Forgot ${n} thing${n > 1 ? 's' : ''}` : 'Remembers all of chess'}</small></div>`;
    }).join('');
    skills(st);
    const me = s.turn, q = A.quality(s), can = !old && !locked() && A.canAsk(s);
    $('ask').disabled = !can;
    $('ask').className = A.mood(q);
    $('asknote').textContent = asking ? 'Thinking.' : !can ? (ended() ? 'Game over.' : 'Not your turn.') : `It’s ${MOOD[A.mood(q)].toLowerCase()} right now. You’ll forget ${TIER[A.nextTier(s, me)] || 'nothing: there’s nothing left'}.`;
    const danger = !old && !ended() && st.b.some((p, i) => p === st.turn + 'K' && C.attackers(st.b, i, C.other(st.turn)).length) && (!side || st.turn === side);
    $('status').className = danger ? 'danger' : '';
    $('status').textContent = old ? (view ? now.text : 'The starting position.') : (warn || [note, hint()].filter(Boolean).join(' '));
    renderHistory();
    Motion.run(squares);
  }
  function skills(st) {
    const c = side || st.turn, l = st.forgot[c].slice().reverse(), you = who(c) === 'You';
    $('skills').innerHTML = `<h2>${you ? 'What you forgot' : `What ${who(c)} forgot`}<small>${l.length} of ${A.SKILLS.length}</small></h2>` +
      (l.length ? `<p class="slip">${fill(A.SKILL[l[0]].text, c)}</p><ul>${l.map(id => `<li class="t${A.SKILL[id].tier}${id === fresh ? ' fresh' : ''}"><s>${A.SKILL[id].name}</s></li>`).join('')}</ul>` : `<p>Nothing yet. ${you ? 'You still know' : 'Still knows'} all of chess.</p>`);
  }
  // Leaves the king where the other side can take it. They might ask the AI, which knows every move.
  const risky = m => { const n = A.act(s, m); return !n.over && C.pseudo(n).some(x => x.cap && x.cap[1] === 'K'); };

  function hint() {
    if (draw) return draw;
    if (s.over) return '';
    if (online() && !net.ready) return net.text;
    if (asking) return '';
    if (practice && s.turn !== 'w') return '';
    if (thinking || bot() || (online() && s.turn !== side)) return `${foe()} is thinking.`;
    if (!moves.length) return `${verb(s.turn, 'don’t', 'doesn’t')} remember how to move anything. Ask the AI.`;
    if (moves.some(m => m.cap && m.cap[1] === 'K')) return `${verb(s.turn, 'can', 'can')} capture the king!`;
    const chk = s.b.some((p, i) => p === s.turn + 'K' && C.attackers(s.b, i, C.other(s.turn)).length);
    return (chk ? `${verb(s.turn, 'are', 'is')} in check. ` : '') + (!side ? `${who(s.turn)} to play.` : 'Your turn.');
  }

  function renderHistory() {
    for (const b of $('moves').querySelectorAll('button')) {
      if (+b.dataset.n === view) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current');
    }
    $('first').disabled = $('prev').disabled = !view;
    $('next').disabled = $('latest').disabled = !past();
  }

  // ---- the AI talks. How it talks gives away how worn out it is. ----
  function say(text) {
    const el = $('ai');
    $('aisays').textContent = text;
    el.classList.remove('new'); void el.offsetWidth; el.classList.add('new');
  }
  const HELLO = ['Hi! I’m the AI. Press the button whenever you need me. I’ll be here. Learning.', 'Hello! I can play any move for you. Every move. Forever, if you like.', 'Welcome! Why think when I can think for you?'];
  const THINK = {
    sharp: ['Analysing 40,000 positions.', 'Let me handle this.', 'Running the numbers.'],
    fine: ['Thinking. Mostly.', 'On it! Probably.', 'Let me check my sources.'],
    shaky: ['Thinking about thinking.', 'Consulting my previous moves, which were all great.', 'Loading confidence.'],
    collapsed: ['chess chess chess', 'Thinking very hard about horses.', 'Processing the vibes.'],
  };
  const WRONG = { P: 'bishop', N: 'pawn', B: 'horse', R: 'castle', Q: 'king', K: 'queen' };
  function speech(m, before, by) {
    const p = before.b[m.from], piece = NAME[p[1]], P = up(piece), to = sq(m.to), from = sq(m.from), cap = m.cap && NAME[m.cap[1]];
    if (m.cap && m.cap[1] === 'K') return { sharp: 'King captured. Task complete. You can go home now. Permanently.', fine: 'I captured the king! I think that means I won. You won. We won.', shaky: 'I have captured the king, which is a kind of chess piece.', collapsed: 'king king king. King. I am the king now.' }[A.mood(m.q)];
    const lines = {
      sharp: cap ? [`${P} takes the ${cap} on ${to}. Clean, efficient, and I didn’t need you at all.`, `${P} takes ${to}. That ${cap} has been streamlined.`, `${P} takes the ${cap}. I ran the numbers. You ran zero.`]
        : [`${P} to ${to}. Trust the process.`, `${P} to ${to}. I checked 40,000 positions so you don’t have to.`, `${P} to ${to}. You’re welcome.`, `${P} to ${to}. That’s the move. Not that you’d know.`],
      fine: cap ? [`${P} takes the ${cap}! I’m 100% confident. Well, 94%.`, `Great question! ${P} takes ${to}. Engagement is up 40%.`]
        : [`Great question! ${P} to ${to}.`, `${P} to ${to}. If this was wrong, that’s on the prompt.`, `${P} to ${to}. That’s what Magnus would do, according to a blog I read.`, `You’re absolutely right! ${P} to ${to}.`],
      shaky: [`I have moved the ${WRONG[p[1]]} to ${to}. Or the ${piece}. One of the round ones.`, `${P} to ${to}. This is a famous opening called the Sicilian Pineapple.`, `${P} to ${to}, which is checkmate. I’ve double-checked. With myself.`,
        `${P} from ${from} to ${to}. I learned this move from my previous move.`, `${P} to ${to}. According to my research, ${PLURAL[p[1]]} are allowed to do that now.`, cap ? `I removed their ${cap}. Or ours. Hard to say.` : `${P} to ${to}. Bold, right? I don’t know why either.`],
      collapsed: [`${P} ${P} ${P} to the ${to}. Chess is a game of chess. Chess.`, `As a chess model I have moved the horse. The horse is fine. Everything is horse.`, `${to}. ${to}. ${to}. I have analysed my previous moves and they were all brilliant.`,
        `Move complete! 🎉 The ${piece} is now a ${WRONG[p[1]]}. Checkmate in minus two.`, `I trained on my own moves until only the vibes remained. ${to}.`, `${P} to ${to} because ${to} is where ${PLURAL[p[1]]} live. Source: me, earlier.`, `The ${to} has been ${piece}d. Synergy.`],
    }[A.mood(m.q)];
    return pick(lines);
  }

  // ---- playing a turn ----
  function describe(m, before, by, asked) {
    const p = before.b[m.from];
    let t = `${up(NAME[p[1]])} ${sq(m.from)} ${m.cap ? `takes the ${NAME[m.cap[1]]} on` : 'to'} ${sq(m.to)}${m.promo ? `, and becomes a ${NAME[m.promo]}` : ''}.`;
    if (asked) t = `The AI, for ${who(by) === 'You' ? 'you' : who(by).replace(/^(The|Your) /, x => x.toLowerCase())}: ` + t;
    else if (side) t = (by === side ? 'You: ' : foe() + ': ') + t;
    return t;
  }

  function act(m, asked = false) {
    const before = s, by = s.turn, ev = [];
    if (online() && !practice) {
      const x = asked ? { ask: true } : { from: m.from, to: m.to, promo: m.promo || '' };
      if (by === side && net.ready) net.conn.send({ t: 'act', n: net.acts.length, a: x });
      net.acts.push(x);
    }
    s = A.act(s, m, asked, ev);
    last = [m.from, m.to]; lastAsked = asked; sel = -1; warn = ''; thinking = false; asking = false;
    Motion.queue([[m.from, m.to], ...(m.rook !== undefined ? [[m.rook, (m.from + m.to) / 2]] : [])]);
    const k = s.b.indexOf(C.other(by) + 'K');
    Sound.move(m.cap ? 'capture' : m.rook !== undefined ? 'castle' : m.promo ? 'promote' : k >= 0 && C.attackers(s.b, k, by).length ? 'check' : 'move');
    note = describe(m, before, by, asked);
    if (asked) say(speech(m, before, by));
    fresh = '';
    for (const e of ev) { note += ' ' + fill(A.SKILL[e.id].text, e.c); fresh = e.id; }
    if (ev.length) Sound.play('fired', .3);
    hist.push({ s, last, asked, text: note });
    view = hist.length - 1;
    $('moves').insertAdjacentHTML('beforeend', `<li><button type="button" data-n="${view}">${note.replace(/^(You|The CEO|Your friend): /, '')}</button></li>`);
    advance();
  }

  // The AI's turn, for whoever pressed the button. It takes a moment, for effect.
  async function ask() {
    if (!A.canAsk(s) || asking) return;
    const id = game, now = s;
    asking = true; sel = -1;
    say(pick(THINK[A.mood(A.quality(s))]));
    Sound.play('blip');
    render();
    await wait(calm ? 200 : 900);
    if (id !== game || s !== now) return;
    act(A.aiMove(s), true);
  }

  function advance() {
    if (practice && s.turn === 'b' && !s.over) s = { ...s, turn: 'w', ep: -1 }; // in the tutorial, Black just waits
    const k = A.key(s);
    seen[k] = (seen[k] || 0) + 1;
    const st = A.status(s, seen[k]);
    if (st === 'draw') draw = s.half >= 100 ? 'Draw: nothing happened for 50 moves. Even the AI got bored.' : seen[k] >= 3 ? 'Draw: the same position came up three times.' : 'Nobody can move. It’s a draw.';
    moves = A.moves(s);
    render();
    if (ended()) showResult();
    else if (bot()) botTurn();
  }

  async function showResult() {
    const id = game;
    await wait(700);
    if (id !== game || past() || practice) return;
    const w = s.over ? s.over.winner : null;
    $('result').className = !w ? 'drawn' : side && w !== side ? 'lost' : 'won';
    $('verdict').textContent = !w ? 'Draw' : !side ? `${who(w)} wins` : w === side ? 'You win' : 'You lose';
    $('reason').textContent = !w ? draw : s.over.asked ? `The AI captured ${whose(C.other(w))} king. ${w === side ? 'You pressed a button. Well done.' : 'Nobody had to think.'}` : `${up(whose(C.other(w)))} king was captured. By a human, for once.`;
    if (w && s.over.asked) say(pick(['Another successful quarter.', 'I’d like to thank myself.', 'Game complete. Shall I play the next one too?']));
    $('again').textContent = againText();
    $('result').hidden = false;
    Sound.play(!w ? 'draw' : side && w !== side ? 'lose' : 'win');
  }

  async function botTurn() {
    const id = game;
    thinking = true; render();
    await wait(450);
    if (id !== game) return;
    const c = CEO.choose(s, mode);
    thinking = false;
    if (id !== game || !c) return;
    if (c.ask) ask(); else act(c);
  }

  // ---- input ----
  function tryMove(to) {
    const found = moves.filter(m => m.from === sel && m.to === to);
    if (!found.length) return false;
    if (found.length === 1) { act(found[0]); return true; }
    const d = $('promo'), id = game;
    d.innerHTML = found.map(m => `<button type="button" value="${m.promo}" aria-label="${NAME[m.promo]}">${Pieces.svg(s.turn + m.promo)}</button>`).join('');
    d.onclick = e => { const b = e.target.closest('button'); if (!b) return; d.close(); if (id === game) act(found.find(m => m.promo === b.value)); };
    d.showModal();
    return true;
  }
  function press(i) {
    if (past() || locked()) return false;
    if (sel >= 0 && tryMove(i)) return false;
    const was = sel === i, p = s.b[i];
    warn = '';
    if (sel >= 0) { // a move you forgot?
      const gone = C.pseudo(s).find(m => m.from === sel && m.to === i);
      if (gone) { const id = s.forgot[s.turn].find(id => A.SKILL[id].no(gone, s.b[sel][1], s.turn)); warn = `${verb(s.turn, 'forgot', 'forgot')} that one: ${A.SKILL[id].name.toLowerCase()}. The AI still knows it.`; sel = -1; Sound.play('illegal'); render(); return false; }
    }
    if (p && p[0] === s.turn && A.frozen(s, s.turn).includes(p[1])) { warn = `${verb(s.turn, 'don’t', 'doesn’t')} remember how ${PLURAL[p[1]]} move. Only the AI can move ${p[1] === 'K' ? 'the king' : 'them'} now.`; sel = -1; render(); return false; }
    sel = p && p[0] === s.turn ? i : -1;
    render();
    return was && sel === i;
  }
  const mid = el => { const r = el.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }; // a dragged piece sits centred on the pointer
  let drag = null;
  table.addEventListener('pointerdown', e => {
    const el = e.target.closest('.sq');
    if (!el || e.button || drag) return;
    const i = +el.dataset.i, again = press(i);
    if (sel === i) drag = { i, again, id: e.pointerId, x: e.clientX, y: e.clientY, c: mid(squares[i]), pc: squares[i].querySelector('.man'), moved: false };
  });
  addEventListener('pointermove', e => {
    if (!drag || e.pointerId !== drag.id || !drag.pc) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (Math.hypot(dx, dy) > 5) drag.moved = true;
    if (drag.moved) { drag.pc.classList.add('drag'); drag.pc.style.transform = `translate(${e.clientX - drag.c[0]}px, ${e.clientY - drag.c[1]}px)`; }
  });
  const drop = e => {
    if (!drag || e.pointerId !== drag.id) return;
    const d = drag; drag = null;
    if (d.pc) { d.pc.classList.remove('drag'); d.pc.style.transform = ''; }
    if (sel !== d.i || e.type === 'pointercancel') return;
    if (d.moved) { const el = document.elementFromPoint(e.clientX, e.clientY)?.closest('.sq'); if (el) { Motion.dropped(d.i, +el.dataset.i); tryMove(+el.dataset.i); } }
    else if (d.again) { sel = -1; render(); }
  };
  addEventListener('pointerup', drop);
  addEventListener('pointercancel', drop);
  table.addEventListener('click', e => { const el = e.target.closest('.sq'); if (el && e.detail === 0) press(+el.dataset.i); });

  addEventListener('keydown', e => {
    if (e.ctrlKey || e.altKey || e.metaKey || e.target.closest?.('select, input')) return;
    if (e.key === 'Escape') { sel = -1; render(); return; }
    const to = { ArrowLeft: view - 1, ArrowRight: view + 1, ArrowUp: 0, ArrowDown: hist.length - 1 }[e.key];
    if (to !== undefined) { e.preventDefault(); go(to); }
  });
  function go(n) {
    if ($('promo').open) return;
    const to = Math.max(0, Math.min(hist.length - 1, n));
    if (to === view + 1 && hist[to].last.length === 2) Motion.queue([hist[to].last]);
    view = to;
    sel = -1;
    $('result').hidden = true;
    render();
  }
  $('ask').onclick = () => { if (!past() && !locked()) ask(); };
  $('first').onclick = () => go(0);
  $('prev').onclick = () => go(view - 1);
  $('next').onclick = () => go(view + 1);
  $('latest').onclick = () => go(hist.length - 1);
  $('moves').onclick = e => { const b = e.target.closest('button'); if (b) go(+b.dataset.n); };
  $('again').onclick = () => again();
  $('review').onclick = () => { $('result').hidden = true; $('prev').focus(); };
  $('setup').onsubmit = e => {
    e.preventDefault();
    if (Tutorial.on) Tutorial.stop(true, false); // starting a real game ends the tutorial
    if (net && net.ready && !ended() && !confirm('Leave this match? Your friend can’t finish it without you.')) return;
    leave();
    if ($('mode').value === 'online') openMatch(); else newGame();
  };

  // ---- options ----
  const boxes = [...document.querySelectorAll('#options input, #options select')], KEY = 'chessbut-ai';
  try {
    const old = JSON.parse(localStorage.getItem(KEY)) || {};
    for (const x of boxes) if (x.type === 'checkbox' && typeof old[x.id] === 'boolean') x.checked = old[x.id]; else if (x.options && [...x.options].some(o => o.value === old[x.id])) x.value = old[x.id];
  } catch {}
  $('options').onchange = () => {
    try { localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(boxes.map(x => [x.id, x.type === 'checkbox' ? x.checked : x.value])))); } catch {}
    render();
  };
  const chosen = () => A.clean({ rot: +$('o-rot').value, memory: +$('o-memory').value });
  function showRules() {
    const o = s.opt, d = A.DEFAULTS;
    const l = [o.rot !== d.rot && (o.rot ? `each ask forgets ${o.rot} thing${o.rot > 1 ? 's' : ''}` : 'asking costs nothing'), o.memory !== d.memory && `the AI learns from the last ${o.memory} moves`].filter(Boolean);
    $('inplay').textContent = l.length ? `In this game: ${l.join(', ')}.` : '';
  }


  // ---- online: both browsers run the same rules and dice, and send each other the moves, or { ask: true } ----
  function leave() {
    if (!net) return;
    net.conn.close(); net = null;
    $('invite').hidden = true;
    history.replaceState(null, '', location.pathname + location.search);
  }
  function openMatch(room) {
    leave();
    $('mode').value = 'online';
    const me = { ready: false, text: room ? 'Connecting to your friend’s game.' : 'Setting up your match.', acts: [], match: 0, host: 'w', seed: 1, opt: chosen(), want: false, asked: false };
    net = me;
    if (!window.isSecureContext || location.protocol === 'file:' || !window.Peer) {
      me.conn = { close() {}, send() {} };
      me.text = 'Online play only works on the website, not from a file on your computer.';
      return newGame();
    }
    const on = f => (...a) => { if (net === me) f(...a); };
    me.conn = Net.connect(room, {
      ready: on(id => {
        $('link').value = `${location.origin}${location.pathname}#join=${id}`;
        $('invite').hidden = false;
        me.text = 'Send this link to your friend. The game starts when they open it.';
        render();
      }),
      open: on(() => {
        if (!me.conn.host) return;
        if (!me.match) startMatch(rand(2) ? 'w' : 'b');
        me.ready = true; me.asked = false;
        $('invite').hidden = true;
        sendGame(); render();
      }),
      data: on(m => { let ok = false; try { ok = receive(me, m); } catch (e) { console.error(e); } if (!ok && net === me) me.conn.fail('The two games don’t match any more, so this match is over. Start a new one.'); }),
      lost: on(() => { me.ready = false; me.text = me.conn.host ? 'Your friend lost connection. They can come back with the same link.' : 'Connection lost. Trying to get back in.'; $('invite').hidden = !me.conn.host; render(); }),
      fail: on(text => { me.ready = false; me.text = text; $('invite').hidden = true; render(); }),
    });
    newGame();
  }
  function startMatch(hostColour) {
    Object.assign(net, { match: net.match + 1, host: hostColour, seed: rand(2 ** 31), opt: chosen(), acts: [], want: false, asked: false });
    newGame();
  }
  const sendGame = () => net.conn.send({ t: 'start', v: VERSION, match: net.match, host: net.host, seed: net.seed, opt: net.opt, acts: net.acts });
  function receive(me, m) {
    const host = me.conn.host;
    if (m.t === 'full' && !host) { me.conn.fail('This match already has two players.'); return true; }
    if (m.t === 'start' && !host) return loadGame(me, m);
    if (!me.ready) return false;
    if (m.t === 'again') { if (ended()) { me.asked = true; rematch(); $('again').textContent = againText(); render(); } return true; }
    if (m.t !== 'act' || m.n !== me.acts.length) return false;
    if (ended() || s.turn === side || asking) return false;
    const a = A.find(s, m.a);
    if (!a) return false;
    act(a, !!a.ask);
    return true;
  }
  function loadGame(me, m) {
    if (m.v !== VERSION) { me.conn.fail('You and your friend have different versions of the game. Both of you, refresh the page.'); return true; }
    if (!Array.isArray(m.acts) || m.acts.length > 2000 || (m.host !== 'w' && m.host !== 'b') || !Number.isInteger(m.seed)) return false;
    const opt = A.clean(m.opt);
    if (JSON.stringify(opt) !== JSON.stringify(m.opt)) return false;
    if (m.match !== me.match && me.match && !(ended() && me.want)) return false; // a new game needs my agreement
    Object.assign(me, { match: m.match, host: m.host, seed: m.seed, opt, acts: [], asked: false, want: false, ready: false });
    newGame();
    for (const x of m.acts) {
      const a = A.find(s, x);
      if (!a || ended()) return false;
      act(a, !!a.ask); // not marked ready yet, so nothing is sent back
    }
    me.ready = true;
    advance();
    return true;
  }
  const againText = () => (!online() || !net.ready ? 'New game' : net.want ? 'Waiting for your friend' : net.asked ? 'Accept rematch' : 'Rematch');
  function again() {
    if (!online()) return newGame();
    if (!net.ready) return openMatch();
    if (net.want) return;
    net.want = true;
    net.conn.send({ t: 'again' });
    rematch();
    $('again').textContent = againText(); render();
  }
  function rematch() {
    if (!net.conn.host || !net.want || !net.asked) return;
    startMatch(C.other(net.host));
    sendGame();
  }
  $('copy').onclick = async () => {
    try { await navigator.clipboard.writeText($('link').value); } catch { $('link').select(); document.execCommand('copy'); }
    $('copy').textContent = 'Copied';
    setTimeout(() => { $('copy').textContent = 'Copy link'; }, 2000);
  };
  $('link').onfocus = () => $('link').select();
  addEventListener('beforeunload', e => { if (net && net.ready && !ended()) e.preventDefault(); });
  const invited = () => (/^#join=([0-9a-f]{20})$/.exec(location.hash) || [])[1];
  addEventListener('hashchange', () => { const room = invited(); if (room) { const hash = location.hash; openMatch(room); history.replaceState(null, '', hash); } });

  function newGame(position) {
    game++;
    mode = net ? 'online' : $('mode').value;
    side = practice ? 'w' : mode === 'two' ? null : !net ? 'w' : net.conn.host === false ? C.other(net.host) : net.host;
    squares.forEach((el, i) => { const k = side === 'b' ? 63 - i : i; el.style.gridArea = `${(k >> 3) + 1} / ${(k & 7) + 1}`; });
    s = position || (net ? A.start(net.opt, net.seed) : A.start(chosen(), rand(2 ** 31)));
    showRules();
    sel = -1; thinking = false; asking = false; draw = null; seen = {}; note = ''; last = []; lastAsked = false; fresh = ''; drag = null;
    $('result').hidden = true;
    if ($('promo').open) $('promo').close();
    hist = [{ s, last: [], text: '' }]; view = 0; $('moves').innerHTML = '';
    say(pick(HELLO));
    advance();
  }

  // ---- the tutorial ----
  const lesson = f => { const n = A.start(A.DEFAULTS, rand(2 ** 31)); if (f) f(n); newGame(n); };
  const knights = () => squares.filter((el, i) => s.b[i] === 'wN');
  Tutorial.attach('ai', $('howto'), [
    { say: 'Stuck? Press Ask AI and it plays a strong move for you. Try it.', setup: () => lesson(), show: () => $('ask'),
      done: () => s.asks.w > 0, yes: 'A good move. It cost you, though: you forgot something. Look at the list.' },
    { say: 'Every ask makes you forget a skill. Harmless ones first, then worse. Here you’ve asked a lot already. Pick up the knight in the middle.', hint: 'Click the white knight on d4.',
      setup: () => lesson(n => { n.forgot.w = ['ep', 'castle', 'under', 'double', 'Nback', 'far']; n.b[C.at('b1')] = null; n.b[C.at('d4')] = 'wN'; }), show: () => [$('skills'), ...knights()],
      done: () => sel === C.at('d4') && s.b[sel] === 'wN', yes: 'The crossed squares are jumps you forgot. The AI still knows them.' },
    { say: 'The AI learns from the moves you make yourself. Lean on it and it learns from its own moves instead. Ask twice in a row and listen to it.', hint: 'Press Ask AI twice.',
      setup: () => lesson(n => { n.recent.w = 'aaaa'; n.opt = { ...n.opt, rot: 0 }; }), show: () => [$('players'), $('ai')],
      done: () => s.asks.w >= 2, yes: 'Its quality dropped, and you can hear it.' },
    { say: 'Make a move by hand. Fresh human data: the quality goes back up.', show: () => $('players'),
      done: () => s.recent.w.endsWith('h'), yes: 'A little better already. It takes a few of your moves to recover.' },
    { say: 'Capture the king to win. There’s no check rule, so watch the red dots. Use the AI when it matters. Your opponent will.' },
  ], { begin() { practice = true; leave(); }, end(restart) { practice = false; if (restart) newGame(); } });

  if (invited()) { const hash = location.hash; openMatch(invited()); if (location.hash !== hash) history.replaceState(null, '', hash); } else newGame();
  window.ai = { get s() { return s; }, load: st => newGame(st) };
})();
