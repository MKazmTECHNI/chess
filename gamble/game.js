(function () {
  const C = Chess, G = Gamble, N = Pieces.NAMES, $ = id => document.getElementById(id);
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const rand = n => { const a = new Uint32Array(1); crypto.getRandomValues(a); return Math.floor(a[0] / 2 ** 32 * n); };

  let s, mode, sel = -1, moves = [], state, busy, over, last, hit, seen, note, face, game = 0;
  let side = 'w'; // the colour you play, or null when two people share the screen
  let net = null, animating = false, practice = false; // the online match, if any; a spin is running
  let hist = [], view = 0; // one entry per turn played; view is the one on screen
  const past = () => view < hist.length - 1;

  // ---- build the table once ----
  const table = $('table'), squares = [], slots = [];
  const put = (el, r, c) => { el.style.gridArea = `${r + 1} / ${c + 1}`; table.append(el); return el; };
  for (let i = 0; i < 64; i++) {
    const el = document.createElement('button');
    el.type = 'button'; el.dataset.i = i;
    squares.push(put(el, (i >> 3) + 1, (i & 7) + 1));
  }
  [...G.RING].forEach((k, i) => {
    const el = document.createElement('div'), side = Math.floor(i / 9), n = i % 9;
    el.setAttribute('aria-hidden', 'true');
    slots.push(put(el, ...[[0, n], [n, 9], [9, 9 - n], [9 - n, 0]][side]));
  });
  // Show a ring and its odds. Kings have their own.
  let shown = '', legend = '';
  function paint(ring) {
    const harsh = G.opt(s).harsh;
    if (ring === shown && legend === ring + harsh) return;
    shown = ring; legend = ring + harsh;
    slots.forEach((el, i) => { el.className = 'slot k-' + ring[i]; el.textContent = G.KINDS[ring[i]].icon; });
    $('oddsfor').textContent = ring === G.RING ? 'Gambling a piece' : ring === G.KING_RING ? 'Gambling your king' : 'Gambling your king in check';
    $('odds').innerHTML = Object.entries(G.KINDS).filter(([k]) => ring.includes(k)).map(([k, v]) =>
      `<div><span class="slot k-${k}" aria-hidden="true">${v.icon}</span><span><dt>${v.name}</dt><dd>${k === 'p' && !harsh && ring === G.KING_RING ? 'Nothing else happens.' : ring === G.RING ? v.rule : ring === G.KING_RING ? v.king : v.check}</dd></span><dd class="n">${ring.split(k).length - 1} in 36</dd></div>`).join('');
  }

  // ---- helpers ----
  const online = () => mode === 'online';
  const bot = () => !practice && !online() && side && s.turn !== side;
  const locked = () => (practice ? s.turn !== 'w' : bot() || (online() && (s.turn !== side || !net.ready))); // not your turn
  const foe = () => (online() ? 'Your friend' : 'The House');
  const who = c => (!side ? (c === 'w' ? 'White' : 'Black') : c === side ? 'You' : foe());
  const verb = (c, you, they) => `${who(c)} ${who(c) === 'You' ? you : they}`;
  const wins = c => verb(c, 'win', 'wins');
  const end = (text, winner) => { over = { text, winner }; };

  // Big "Checkmate" across the board. The game goes on: a spin may still save the king.
  let mateTimer;
  function showMate(on) {
    clearTimeout(mateTimer);
    $('mate').hidden = !on;
    if (on) mateTimer = setTimeout(() => { $('mate').hidden = true; }, 1800);
  }
  async function showResult() {
    const id = game, w = over.winner;
    await wait(700); // let the final move be seen first
    if (id !== game || past() || practice) return;
    $('result').className = !w ? 'drawn' : side && w !== side ? 'lost' : 'won';
    $('verdict').textContent = !w ? 'Draw' : !side ? `${who(w)} wins` : w === side ? 'You win' : 'You lose';
    $('reason').textContent = !w ? over.text.replace(/^Draw\. /, '') : !side ? `${who(C.other(w))}'s king was captured.` : w === side ? `You captured ${online() ? "your friend's" : "the House's"} king.` : `${foe()} captured your king.`;
    showAgain();
    $('result').hidden = false;
    Sound.play(!w ? 'draw' : side && w !== side ? 'lose' : 'win');
  }

  // ---- move history and material ----
  const WORTH = { P: 1, N: 3, B: 3, R: 5, Q: 9, A: 12, K: 0 };
  const points = (b, c) => b.reduce((n, p) => n + (p && p[0] === c ? WORTH[p[1]] : 0), 0);

  // e.g. Nf3, exd5, Rad1, e8=Q, O-O
  function notation(m, next) {
    const t = s.b[m.from][1], from = C.name(m.from), to = C.name(m.to);
    const check = C.inCheck(next, C.other(s.turn)) ? '+' : '';
    if (m.rook !== undefined) return (m.rook > m.from ? 'O-O' : 'O-O-O') + check;
    if (t === 'P') return (m.cap ? from[0] + 'x' : '') + to + (m.promo ? '=' + m.promo : '') + check;
    const twins = moves.filter(x => x.to === m.to && x.from !== m.from && s.b[x.from] === s.b[m.from]).map(x => C.name(x.from));
    const which = !twins.length ? '' : twins.every(x => x[0] !== from[0]) ? from[0] : twins.every(x => x[1] !== from[1]) ? from[1] : from;
    return t + which + (m.cap ? 'x' : '') + to + check;
  }
  // Store the turn that was just played. took = piece captured by a move.
  function record(short, text, me, took, slot = -1) {
    const old = hist[hist.length - 1];
    const caps = !old ? { w: [], b: [] } : took ? { ...old.caps, [me]: [...old.caps[me], took].sort((a, b) => WORTH[a[1]] - WORTH[b[1]] || (a < b ? -1 : 1)) } : old.caps;
    hist.push({ s, last, face, slot, short, text, caps, by: me });
    view = hist.length - 1;
    // White on the left, black on the right, with a gap for a missed turn.
    let html = '', row = 0, col = 'b';
    const cell = (c, inner) => { if (c === 'w') html += `<span class="no">${++row}.</span>`; html += inner; col = c; };
    hist.slice(1).forEach((h, i) => {
      if (h.by === col) cell(C.other(col), `<span class="missed">${i ? 'missed' : ''}</span>`);
      cell(h.by, `<button type="button" data-n="${i + 1}" title="${h.text}">${h.short}</button>`);
    });
    $('moves').innerHTML = html;
  }
  function go(n) {
    if (busy || $('promo').open) return;
    const to = Math.max(0, Math.min(hist.length - 1, n));
    if (to === view + 1 && hist[to].last.length === 2 && hist[to].slot < 0) Motion.queue([hist[to].last]);
    view = to;
    sel = -1; drag = null;
    showMate(false); $('result').hidden = true;
    render();
  }

  function renderHistory() {
    for (const b of $('moves').querySelectorAll('button')) {
      const on = +b.dataset.n === view;
      b.disabled = busy;
      if (on) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current');
      if (on) { // keep the current move in sight without scrolling the page
        const box = $('moves'), top = b.offsetTop - box.offsetTop;
        if (top < box.scrollTop) box.scrollTop = top;
        else if (top + b.offsetHeight > box.scrollTop + box.clientHeight) box.scrollTop = top + b.offsetHeight - box.clientHeight;
      }
    }
    if (!view) $('moves').scrollTop = 0;
    $('first').disabled = $('prev').disabled = busy || !view;
    $('next').disabled = $('latest').disabled = busy || !past();
  }

  function render() {
    const now = hist[view], old = past();
    draw(old ? now.s : s, old ? now.last : last, old ? now.face : face, now, old);
    renderHistory();
    Motion.run(squares);
  }

  const risky = (s, m) => { const n = G.move(s, m); return n.turn !== s.turn && C.inCheck(n, s.turn); };

  // s here is the position on screen, which may be an earlier one.
  function draw(s, last, face, now, old) {
    paint(!busy && sel >= 0 && (G.opt(s).kings || s.b[sel][1] !== 'K') ? G.ring(s, sel) : face);
    if (!busy) slots.forEach((el, i) => el.classList.toggle('lit', i === now.slot && shown === now.face));
    const ended = over && !old, idle = busy || over || old || locked();
    const targets = moves.filter(m => m.from === sel);
    squares.forEach((el, i) => {
      const p = s.b[i], t = targets.find(m => m.to === i);
      const check = !ended && p === s.turn + 'K' && C.attackers(s.b, i, C.other(s.turn)).length;
      const mine = p && p[0] === s.turn && !idle;
      el.className = ['sq', ((i >> 3) + i) % 2 && 'dk', mine && 'mine', last.includes(i) && 'last', check && 'chk',
        i === sel && 'sel', t && 'go', t && t.cap && 'cap', t && $('dots').checked && risky(s, t) && 'risky', i === hit && 'hit'].filter(Boolean).join(' ');
      const html = p ? Pieces.svg(p) : '';
      if (el.html !== html) { el.innerHTML = html; el.html = html; }
      el.setAttribute('aria-label', C.name(i) + (p ? `, ${p[0] === 'w' ? 'white' : 'black'} ${N[p[1]]}` : '') + (t ? ', can move here' + (el.classList.contains('risky') ? ', leaves your king open' : '') : ''));
    });
    hit = -1;
    const lead = points(s.b, 'w') - points(s.b, 'b');
    const took = c => {
      const up = c === 'w' ? lead : -lead, l = now.caps[c];
      return `<span class="took"><span class="caps" role="img" aria-label="Captured: ${l.map(p => N[p[1]]).join(', ') || 'nothing'}">${l.map(Pieces.svg).join('')}</span>${up > 0 ? `<b title="Ahead by ${up} points of material">+${up}</b>` : ''}</span>`;
    };
    $('players').innerHTML = (side === 'b' ? ['w', 'b'] : ['b', 'w']).map(c => `<div class="player ${!ended && s.turn === c ? 'on' : ''}">${Pieces.svg(c + 'K')}${who(c)}${took(c)}
      ${G.opt(s).free ? '<span class="chips">Unlimited chips</span></div>' : `<span class="chips" role="img" aria-label="${s.chips[c]} of ${G.MAX_CHIPS} chips">${Array.from({ length: G.MAX_CHIPS }, (_, i) =>
        `<i class="chip ${i < s.chips[c] ? '' : 'off'}"></i>`).join('')}</span></div>`}`).join('');

    const btn = $('spin');
    $('status').className = old || busy ? '' : over ? (over.winner && side && over.winner !== side ? 'danger' : '') : G.checkmate(s) ? 'danger' : '';
    if (old) {
      btn.disabled = false;
      btn.textContent = 'Back to the game';
      $('status').textContent = view ? now.text : 'The starting position.';
      return;
    }
    const can = !idle && sel >= 0 && G.canGamble(s, sel);
    btn.disabled = !can && !over;
    btn.textContent = busy ? 'Spinning' : over ? againText() : can ? `Gamble this ${N[s.b[sel][1]]}` : !locked() && !s.chips[s.turn] ? 'No chips left' : 'Pick a piece to gamble';
    $('status').textContent = [note, hint(can)].filter(Boolean).join(' ');
  }

  function hint(can) {
    if (over) return over.text;
    if (online() && !net.ready) return net.text;
    if (busy) return '';
    if (practice && s.turn !== 'w') return '';
    if (locked()) return G.checkmate(s) ? `Checkmate! ${foe()} ${G.canSpin(s) ? 'needs a lucky spin' : 'has no way to save the king'}.` : `${foe()} is thinking.`;
    if (can) {
      const pct = G.safety(s, sel) * 100;
      if (pct < 99.99) return `${G.checkmate(s) ? 'Checkmate! ' : C.inCheck(s) ? 'Check! ' : ''}Gamble this ${N[s.b[sel][1]]} and the chance your king is safe afterwards is ${pct && pct < 1 ? 'under 1' : Math.round(pct)}%.`;
    }
    if (!moves.length) return `${verb(s.turn, 'have', 'has')} no move. Pick a piece and spin.`;
    if (moves.some(m => m.cap && m.cap[1] === 'K')) return `${verb(s.turn, 'can', 'can')} capture a king!`;
    if (G.checkmate(s)) return G.canSpin(s) ? 'Checkmate: no move saves the king, but a spin might.' : s.chips[s.turn] ? 'Checkmate, and nothing to gamble. No move saves the king.' : 'Checkmate, and no chips left. No move saves the king.';
    if (C.inCheck(s)) return `${verb(s.turn, 'are', 'is')} in check.`;
    return (!side ? `${who(s.turn)} to play.` : 'Your turn.') + (s.skip ? ` ${verb(s.turn, 'get', 'gets')} two moves in a row${G.opt(s).rescue ? ', unless the first gives check' : ''}.` : '');
  }

  // Called after every completed turn.
  function advance() {
    sel = -1; busy = false;
    if (practice && s.turn === 'b' && !over && G.kings(s, 'b')) s = { ...s, turn: 'w', ep: -1, skip: null }; // in the tutorial, Black just waits
    const k = G.key(s);
    seen[k] = (seen[k] || 0) + 1;
    state = G.status(s, seen[k]);
    moves = C.pseudo(s);
    if (state === 'lost') end(`King captured. ${wins(C.other(s.turn))}!`, C.other(s.turn));
    if (state === 'stuck') end('No moves and no chips. Nobody wins.');
    if (state === 'draw') end('Draw. Nobody wins.');
    showMate(!over && G.checkmate(s));
    render();
    if (over) showResult();
    else if (bot()) botTurn();
  }

  function play(m) {
    const me = s.turn, foeC = C.other(me), skip = s.skip, p = s.b[m.from], next = G.move(s, m), short = notation(m, next);
    const text = `${who(s.turn)}: ${N[p[1]]} ${C.name(m.from)} ${m.cap ? 'takes ' + N[m.cap[1]] + ' on' : 'to'} ${C.name(m.to)}${m.promo ? ', promotes to ' + N[m.promo] : ''}.`;
    if (online()) {
      const act = { from: m.from, to: m.to, promo: m.promo || '' };
      if (s.turn === side && net.ready) net.conn.send({ t: 'move', n: net.acts.length, ...act });
      net.acts.push(act);
    }
    s = next;
    last = [m.from, m.to]; face = G.RING;
    Motion.queue([[m.from, m.to], ...(m.rook !== undefined ? [[m.rook, (m.from + m.to) / 2]] : [])]);
    Sound.move(m.cap ? 'capture' : m.rook !== undefined ? 'castle' : m.promo ? 'promote' : C.inCheck(s) ? 'check' : 'move');
    note = [m.cap === foeC + 'K' && G.kings(s, foeC) ? `One king down, ${G.kings(s, foeC)} to go.` : '', missed(skip, foeC)].filter(Boolean).join(' ');
    record(short, text, me, m.cap);
    advance();
  }

  // What happened to a player who was due to miss a turn.
  function missed(skip, c) {
    if (skip !== c || !G.kings(s, c)) return '';
    return s.turn === c ? `Check, so ${who(c) === 'You' ? 'you move' : who(c).replace(/^Y|^T/, x => x.toLowerCase()) + ' moves'} after all.` : `${verb(c, 'miss', 'misses')} a turn.`;
  }

  function describe(r, p, me) {
    const it = N[p[1]], got = r.piece && N[r.piece[1]], name = G.KINDS[r.kind].name + '!';
    if (r.kind === 'b') return `Bust! The ${it} is gone.`;
    if (r.kind === 's') return `Defect! The ${it} switches sides.`;
    if (r.kind === 'p') return p[1] !== 'K' || !G.opt(s).harsh ? `${verb(me, 'lose', 'loses')} a turn.` : r.next.skip === me ? `Lose a turn! ${verb(me, 'miss', 'misses')} the next turn too.` : 'Lose a turn! That cancels the extra move.';
    const twin = r.kind === 'd' || r.ring === G.KING_RING && r.kind === 'j'; // a copy, rather than a teleport
    if (r.at >= 0 && p[1] === 'K' && !twin) return `${name} The king teleports to ${C.name(r.at)}.`;
    if (r.at < 0) return `${name} ${p[1] === 'K' ? (twin ? 'But there is no free square for a second king.' : 'But no square is safe, so the king stays put.') : { u: 'But an amazon is already the top.', d: 'But there is no free square for a copy.', j: 'But there is nothing left to take.' }[r.kind]}`;
    if (p[1] === 'K') return `${name} A second king lands on ${C.name(r.at)}. Both have to be captured.`;
    if (r.kind === 'u') return `${name} The ${it} is now ${got === 'amazon' ? 'an amazon, a queen that also jumps like a knight' : 'a ' + got}.`;
    if (r.kind === 'd') return `${name} A second ${it} lands on ${C.name(r.at)}.`;
    return `${name} ${verb(me, 'take', 'takes')} the ${got} on ${C.name(r.at)}.`;
  }

  // roll supplies the random numbers for the result. Online, both players make them together.
  async function gamble(sq, roll = rand) {
    const id = game, me = s.turn, p = s.b[sq], r = G.spin(s, sq, roll);
    animating = true;
    showMate(false);
    busy = true; sel = -1; view = hist.length - 1; last = []; face = r.ring;
    note = `${verb(me, 'gamble', 'gambles')} the ${N[p[1]]} on ${C.name(sq)}.`;
    slots.forEach(x => x.classList.remove('lit'));
    render();
    squares[sq].classList.add('bet');
    table.classList.add('spinning');
    // Two laps of the ring, slowing down onto the result.
    const from = calm ? r.slot : rand(36), steps = calm ? 0 : 72 + (r.slot - from + 36) % 36;
    for (let i = 0; i <= steps; i++) {
      if (i) slots[(from + i - 1) % 36].classList.remove('lit');
      slots[(from + i) % 36].classList.add('lit');
      if (i % 2 === 0 || steps - i < 24) Sound.play('click');
      const left = steps - i;
      await wait(calm ? 500 : left > 24 ? 14 : 14 + (24 - left) ** 2 * 0.42);
      if (id !== game) return;
      if (document.hidden) break; // background tabs run timers far too slowly
    }
    await wait(350);
    if (id !== game) return;
    table.classList.remove('spinning');
    animating = false;
    Sound.play(r.kind === 'j' || r.kind === 'u' || r.kind === 'd' ? 'jackpot' : r.kind === 'b' || r.kind === 's' ? 'bust' : r.kind === 't' ? 'whoosh' : 'illegal');
    settle(r, p, sq, me);
    advance();
    pump();
  }
  function settle(r, p, sq, me) {
    const skip = s.skip;
    s = r.next;
    note = [describe(r, p, me), r.kind === 'p' && p[1] === 'K' && G.opt(s).harsh ? '' : missed(skip, C.other(me))].filter(Boolean).join(' ');
    hit = r.at; last = r.at >= 0 && r.at !== sq ? [sq, r.at] : [sq];
    record(`<span class="slot k-${r.kind}">${G.KINDS[r.kind].icon}</span>${p[1] === 'P' ? '' : p[1]}${C.name(sq)}`,
      `${who(me)}: gambled the ${N[p[1]]} on ${C.name(sq)}. ${note}`, me, null, r.slot);
  }

  async function botTurn() {
    const id = game;
    await wait(G.checkmate(s) ? 1900 : note ? 1500 : 450); // leave time to read a spin result
    if (id !== game) return;
    const c = House.choose(s, mode);
    c.move ? play(c.move) : gamble(c.spin);
  }

  // ---- input: click, drag or keyboard ----
  function tryMove(to) {
    const found = moves.filter(m => m.from === sel && m.to === to);
    if (!found.length) return false;
    if (found.length === 1) { play(found[0]); return true; }
    const d = $('promo'), id = game;
    d.innerHTML = found.map(m => `<button type="button" value="${m.promo}" aria-label="${N[m.promo]}">${Pieces.svg(s.turn + m.promo)}</button>`).join('');
    d.onclick = e => {
      const b = e.target.closest('button');
      if (!b) return;
      d.close();
      if (id === game) play(found.find(m => m.promo === b.value));
    };
    d.showModal();
    return true;
  }
  // Returns true if the square was already selected.
  function press(i) {
    if (busy || over || past() || locked()) return false;
    if (sel >= 0 && tryMove(i)) return false;
    const was = sel === i;
    sel = s.b[i] && s.b[i][0] === s.turn ? i : -1;
    render();
    return was && sel === i;
  }
  const mid = el => { const r = el.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }; // a dragged piece sits centred on the pointer
  let drag = null;
  table.addEventListener('pointerdown', e => {
    const el = e.target.closest('.sq');
    if (!el || e.button || drag) return;
    const i = +el.dataset.i, again = press(i);
    if (sel === i) drag = { i, again, id: e.pointerId, x: e.clientX, y: e.clientY, c: mid(squares[i]), pc: squares[i].querySelector('.pc'), moved: false };
  });
  addEventListener('pointermove', e => {
    if (!drag || e.pointerId !== drag.id) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (Math.hypot(dx, dy) > 5) drag.moved = true;
    if (drag.moved) { drag.pc.classList.add('drag'); drag.pc.style.transform = `translate(${e.clientX - drag.c[0]}px, ${e.clientY - drag.c[1]}px)`; }
  });
  const drop = e => {
    if (!drag || e.pointerId !== drag.id) return;
    const d = drag; drag = null;
    d.pc.classList.remove('drag'); d.pc.style.transform = '';
    if (sel !== d.i || e.type === 'pointercancel') return;
    if (d.moved) {
      const el = document.elementFromPoint(e.clientX, e.clientY)?.closest('.sq');
      if (el) { Motion.dropped(d.i, +el.dataset.i); tryMove(+el.dataset.i); }
    } else if (d.again) { sel = -1; render(); }
  };
  addEventListener('pointerup', drop);
  addEventListener('pointercancel', drop);
  table.addEventListener('click', e => { // keyboard and assistive tech; the mouse is handled above
    const el = e.target.closest('.sq');
    if (el && e.detail === 0) press(+el.dataset.i);
  });
  $('spin').onclick = () => {
    if (past()) return go(hist.length - 1);
    if (busy) return;
    if (over) return again();
    if (!locked() && sel >= 0 && G.canGamble(s, sel)) online() ? bet(sel) : gamble(sel);
  };
  $('again').onclick = () => again();
  $('review').onclick = () => { $('result').hidden = true; $('prev').focus(); };
  $('first').onclick = () => go(0);
  $('prev').onclick = () => go(view - 1);
  $('next').onclick = () => go(view + 1);
  $('latest').onclick = () => go(hist.length - 1);
  $('moves').onclick = e => { const b = e.target.closest('button'); if (b) go(+b.dataset.n); };
  addEventListener('keydown', e => {
    if (e.ctrlKey || e.altKey || e.metaKey || e.target.closest?.('select, input')) return;
    const to = { ArrowLeft: view - 1, ArrowRight: view + 1, ArrowUp: 0, ArrowDown: hist.length - 1 }[e.key];
    if (to !== undefined) { e.preventDefault(); go(to); }
  });
  $('setup').onsubmit = e => {
    e.preventDefault();
    if (Tutorial.on) Tutorial.stop(true, false); // starting a real game ends the tutorial
    if (net && net.ready && !over && !confirm('Leave this match? Your friend can’t finish it without you.')) return;
    leave();
    if ($('mode').value === 'online') openMatch(); else newGame();
  };

  // ---- house rules ----
  const boxes = [...document.querySelectorAll('#options input')];
  const chosen = () => Object.fromEntries(Object.keys(G.DEFAULTS).map(k => [k, $(k).checked]));
  try {
    const saved = JSON.parse(localStorage.getItem('chessbut-rules')) || {};
    for (const x of boxes) if (typeof saved[x.id] === 'boolean') x.checked = saved[x.id];
  } catch {}
  $('options').onchange = () => {
    try { localStorage.setItem('chessbut-rules', JSON.stringify(Object.fromEntries(boxes.map(x => [x.id, x.checked])))); } catch {}
    render();
  };
  // Say so when the game on the board doesn't use the standard rules.
  function showRules() {
    const o = G.opt(s), l = [o.rescue && 'check interrupts a double move', !o.harsh && 'losing a turn with the king costs only one turn', !o.kings && "kings can't be gambled", o.free && 'unlimited chips'].filter(Boolean);
    $('inplay').textContent = l.length ? `House rules in this game: ${l.join(', ')}.` : '';
    $('kingrule').hidden = !o.kings;
    $('chiprule').hidden = o.free;
  }

  // ---- online match ----
  // Both browsers run the same rules and check every move they receive.
  // A spin works like a coin flip by phone: the spinner locks in a secret (sends
  // its hash), the other player adds a number, then the secret is revealed. The
  // result comes from both, so neither side can choose it.
  const RULES = [G.RING, G.KING_RING, G.CHECK_RING, 3].join();
  const isHex = (x, n) => typeof x === 'string' && x.length === n && /^[0-9a-f]+$/.test(x);
  const seal = async (n, sq, a) => [...await Net.sha256(`${n}:${sq}:${a}`)].map(x => x.toString(16).padStart(2, '0')).join('');
  async function sharedRoll(a, b) {
    const v = new DataView((await Net.sha256(`${a}:${b}`)).buffer);
    let i = 0;
    return n => Math.floor(v.getUint32(4 * i++) / 2 ** 32 * n);
  }
  const findMove = m => C.pseudo(s).find(k => k.from === m.from && k.to === m.to && (k.promo || '') === m.promo);

  function leave() {
    if (!net) return;
    net.conn.close();
    net = null;
    $('invite').hidden = true;
    history.replaceState(null, '', location.pathname + location.search);
  }
  function openMatch(room) {
    leave();
    $('mode').value = 'online';
    // acts: every turn so far. mine / theirs: a spin still being agreed on.
    const me = { ready: false, text: room ? "Connecting to your friend's game." : 'Setting up your match.', acts: [], inbox: [], match: 0, host: 'w', opt: chosen(), mine: null, theirs: null, want: false, asked: false };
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
        me.inbox = [];
        if (!me.conn.host) return; // the guest waits for the host to send the game
        if (!me.match) startMatch(rand(2) ? 'w' : 'b');
        me.ready = true; me.asked = false;
        $('invite').hidden = true;
        sendGame();
        resume();
        render();
      }),
      data: on(m => { if (me.inbox.length < 50) me.inbox.push(m); pump(); }),
      lost: on(() => {
        me.ready = false;
        me.text = me.conn.host ? 'Your friend lost connection. They can come back with the same link.' : 'Connection lost. Trying to get back in.';
        $('invite').hidden = !me.conn.host;
        sel = -1; render(); showAgain();
      }),
      fail: on(text => {
        me.ready = false; me.text = text;
        $('invite').hidden = true;
        sel = -1; render(); showAgain();
      }),
    });
    newGame();
  }
  function startMatch(hostColour) {
    Object.assign(net, { match: net.match + 1, host: hostColour, opt: chosen(), acts: [], mine: null, theirs: null, want: false, asked: false });
    newGame();
  }
  const sendGame = () => net.conn.send({ t: 'start', v: RULES, match: net.match, host: net.host, opt: net.opt, acts: net.acts });
  // After a reconnect, repeat whatever was still being agreed on.
  function resume() {
    const m = net.mine;
    if (m && m.n === net.acts.length) { busy = true; net.conn.send({ t: 'bet', n: m.n, sq: m.sq, h: m.h }); }
    if (over && net.want) net.conn.send({ t: 'again' });
  }

  async function bet(sq) {
    const me = net, n = me.acts.length, match = me.match, a = Net.hex(16);
    busy = true; sel = -1;
    render();
    const h = await seal(n, sq, a);
    if (net !== me || me.match !== match || me.acts.length !== n) return;
    me.mine = { n, sq, a, h };
    me.conn.send({ t: 'bet', n, sq, h });
  }
  async function commit(me, sq, a, b) {
    const roll = await sharedRoll(a, b);
    if (net !== me) return;
    me.acts.push({ sq, a, b });
    gamble(sq, roll);
  }

  // Messages are handled one at a time, and wait for a running spin to finish.
  let pumping = false;
  async function pump() {
    if (pumping) return;
    pumping = true;
    while (net && net.inbox.length && !animating) {
      const me = net;
      let ok = false;
      try { ok = await receive(me, me.inbox.shift()); } catch (e) { console.error(e); }
      if (!ok && net === me) me.conn.fail("The two games don't match any more, so this match is over. Start a new one.");
    }
    pumping = false;
  }
  // Nothing from the other side is trusted. Returns false if it breaks the rules.
  async function receive(me, m) {
    const n = me.acts.length, host = me.conn.host;
    if (m.t === 'full' && !host) { me.conn.fail('This match already has two players.'); return true; }
    if (m.t === 'start' && !host) return loadGame(me, m);
    if (!me.ready) return false;
    if (m.t === 'again') {
      if (over) { me.asked = true; rematch(); showAgain(); }
      return true;
    }
    if (m.n !== n || over) return false;
    if (m.t === 'salt') {
      const x = me.mine;
      if (!x || x.n !== n || !isHex(m.b, 32)) return false;
      me.conn.send({ t: 'open', n, a: x.a });
      await commit(me, x.sq, x.a, m.b);
      return true;
    }
    if (s.turn === side) return false;
    const x = me.theirs && me.theirs.n === n ? me.theirs : null;
    if (m.t === 'move') {
      const move = findMove(m);
      if (x || !move) return false; // no backing out of a spin
      play(move);
      return true;
    }
    if (m.t === 'bet') {
      if (!Number.isInteger(m.sq) || !G.canGamble(s, m.sq) || !isHex(m.h, 64)) return false;
      if (x && (x.sq !== m.sq || x.h !== m.h)) return false; // no swapping a spin after a reconnect
      me.theirs = x || { n, sq: m.sq, h: m.h, b: Net.hex(16) };
      busy = true;
      me.conn.send({ t: 'salt', n, b: me.theirs.b });
      return true;
    }
    if (m.t === 'open') {
      if (!x || !isHex(m.a, 32) || await seal(n, x.sq, m.a) !== x.h) return false;
      await commit(me, x.sq, m.a, x.b);
      return true;
    }
    return false;
  }

  // Guest: take the game from the host, replaying and checking every turn.
  async function loadGame(me, m) {
    if (m.v !== RULES) { me.conn.fail('You and your friend have different versions of the game. Both of you, refresh the page.'); return true; }
    if (!Array.isArray(m.acts) || m.acts.length > 5000 || (m.host !== 'w' && m.host !== 'b')) return false;
    const keys = Object.keys(G.DEFAULTS);
    if (!m.opt || keys.some(k => typeof m.opt[k] !== 'boolean')) return false;
    const opt = Object.fromEntries(keys.map(k => [k, m.opt[k]]));
    const acts = m.acts.map(x => ('sq' in x ? { sq: x.sq, a: x.a, b: x.b } : { from: x.from, to: x.to, promo: x.promo }));
    if (m.match === me.match) { // same game after a reconnect: its history can't have changed
      const short = me.acts.length - acts.length, text = l => JSON.stringify(l);
      const lastMine = hist[hist.length - 1].by === side; // only my own undelivered turn may be missing
      if (text(opt) !== text(me.opt) || m.host !== me.host || short > 1 || (short === 1 && !lastMine)) return false;
      if (text(acts.slice(0, me.acts.length)) !== text(me.acts.slice(0, acts.length))) return false;
    } else {
      if (me.match && !(over && me.want)) return false; // a new game needs my agreement
      me.mine = me.theirs = null; me.want = false;
    }
    const rolls = await Promise.all(acts.map(x => 'sq' in x && sharedRoll(x.a, x.b)));
    if (net !== me) return true;
    Object.assign(me, { match: m.match, host: m.host, opt, acts: [], asked: false, ready: false });
    newGame();
    for (let i = 0; i < acts.length; i++) {
      const x = acts[i];
      if (over) return false;
      if (rolls[i]) {
        if (!Number.isInteger(x.sq) || !G.canGamble(s, x.sq)) return false;
        const p = s.b[x.sq], turn = s.turn, r = G.spin(s, x.sq, rolls[i]);
        face = r.ring; me.acts.push(x);
        settle(r, p, x.sq, turn);
        advance();
      } else {
        const move = findMove(x);
        if (!move) return false;
        play(move); // not marked ready yet, so this isn't sent back
      }
    }
    me.ready = true;
    resume();
    render();
    return true;
  }

  // After a game: an online rematch needs both players, anything else just restarts.
  const againText = () => (!online() || !net.ready ? 'New game' : net.want ? 'Waiting for your friend' : net.asked ? 'Accept rematch' : 'Rematch');
  function showAgain() {
    $('again').textContent = againText();
    if (over && !past()) $('spin').textContent = againText();
  }
  function again() {
    if (!online()) return newGame();
    if (!net.ready) return openMatch();
    if (net.want) return;
    net.want = true;
    net.conn.send({ t: 'again' });
    rematch(); showAgain();
  }
  function rematch() {
    if (!net.conn.host || !net.want || !net.asked) return;
    startMatch(C.other(net.host)); // swap colours
    sendGame();
  }

  $('copy').onclick = async () => {
    try { await navigator.clipboard.writeText($('link').value); } catch { $('link').select(); document.execCommand('copy'); }
    $('copy').textContent = 'Copied';
    setTimeout(() => { $('copy').textContent = 'Copy link'; }, 2000);
  };
  $('link').onfocus = () => $('link').select();
  addEventListener('beforeunload', e => { if (net && net.ready && !over) e.preventDefault(); });
  const invited = () => (/^#join=([0-9a-f]{20})$/.exec(location.hash) || [])[1];
  addEventListener('hashchange', () => { const room = invited(); if (room) { const hash = location.hash; openMatch(room); history.replaceState(null, '', hash); } });

  function newGame(position) {
    game++;
    mode = net ? 'online' : $('mode').value;
    side = practice ? 'w' : mode === 'two' ? null : !net ? 'w' : net.conn.host === false ? C.other(net.host) : net.host;
    squares.forEach((el, i) => { // your own side at the bottom
      const k = side === 'b' ? 63 - i : i;
      el.style.gridArea = `${(k >> 3) + 2} / ${(k & 7) + 2}`;
    });
    animating = false;
    s = position || G.start(net ? net.opt : chosen());
    showRules();
    over = null; last = []; hit = -1; seen = {}; note = ''; face = G.RING; drag = null;
    $('result').hidden = true;
    hist = []; record('', '');
    if ($('promo').open) $('promo').close();
    table.classList.remove('spinning');
    slots.forEach(x => x.classList.remove('lit'));
    advance();
  }
  // ---- the tutorial ----
  function setup(list) { // e.g. 'wKe1 bKe8'
    const st = { ...G.start(chosen()), castle: '' };
    st.b = Array(64).fill(null);
    for (const x of list.split(' ')) st.b[C.at(x.slice(2))] = x.slice(0, 2);
    return st;
  }
  const box = n => squares[C.at(n)];
  Tutorial.attach('gamble', $('howto'), [
    { say: 'Pick any of your pieces, then press Gamble. A spin costs a chip and your turn.', setup: () => newGame(), show: () => $('spin'),
      done: () => hist.length > 1 && !busy, yes: 'The light stopped on what happened to it.' },
    { say: 'The ring round the board is the odds. Yellow upgrades, red busts, white is the jackpot. Pick a piece to see its own odds.', show: () => ['u', 'b', 'j'].map(k => slots[G.RING.indexOf(k)]) },
    { say: 'Capture a piece to win a chip back.', setup: () => newGame(setup('wKe1 wPe4 wPa2 bKe8 bPd5 bPa7')), show: () => [box('e4'), box('d5')],
      done: () => s.chips.w > 3, yes: 'One more chip. You can hold up to 5.' },
    { say: 'There’s no check rule. Capture the king to win.', setup: () => newGame(setup('wKe1 wRa1 bKa8 bPh7')), show: () => [box('a1'), box('a8')],
      done: () => !!over, yes: 'That’s the game.' },
    { say: 'Red dots mark moves that leave your king open. Kings can be gambled too, at their own odds. Good luck.' },
  ], { begin() { practice = true; leave(); }, end(restart) { practice = false; if (restart) newGame(); } });

  if (invited()) { const hash = location.hash; openMatch(invited()); if (location.hash !== hash) history.replaceState(null, '', hash); } else newGame();
  window.debugPosition = newGame; // try a custom position from the console
})();
