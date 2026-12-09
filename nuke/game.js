(function () {
  const C = Chess, N = Nuke, NAME = Pieces.NAMES, $ = id => document.getElementById(id);
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const rand = n => { const a = new Uint32Array(1); crypto.getRandomValues(a); return Math.floor(a[0] / 2 ** 32 * n); };
  const VERSION = 'nuke-3';

  let s, mode, side = 'w', sel = -1, moves = [], seen = {}, note = '', last = [], game = 0, draw = null;
  let aiming = false, hover = -1, net = null, practice = false, thinking = false, stage = null, cut = false, cutTimer = 0; // cut: a cutscene is playing, so nobody moves // stage: the board as it looked just before a blast, while the missile comes in
  let hist = [], view = 0;
  const past = () => view < hist.length - 1;

  // ---- the board ----
  const table = $('table'), squares = [];
  for (let i = 0; i < 64; i++) {
    const el = document.createElement('button');
    el.type = 'button'; el.dataset.i = i;
    squares.push(el); table.append(el);
  }
  const frame = table.parentElement, silo = document.createElement('div'), badge = document.createElement('div');
  silo.className = 'silo'; badge.className = 'badge';
  badge.innerHTML = '<svg viewBox="-12 -12 24 24" aria-hidden="true"><circle r="2.2"/><path d="M0-3.4L-3.4-9.6A11 11 0 0 1 3.4-9.6zM2.9 1.7L9.9 1.7A11 11 0 0 1 6.5 7.9zM-2.9 1.7L-6.5 7.9A11 11 0 0 1-9.9 1.7z" transform="rotate(0)"/></svg>';
  table.append(silo, badge);

  // ---- who's who ----
  const online = () => mode === 'online';
  const bot = () => !practice && !online() && side && s.turn !== side;
  const ended = () => !!(s.over || draw);
  const locked = () => thinking || cut || ended() || (practice ? s.turn !== 'w' : bot() || (online() && (s.turn !== side || !net.ready)));
  const foe = () => (online() ? 'Your friend' : 'The General');
  const who = c => (!side ? (c === 'w' ? 'White' : 'Black') : c === side ? 'You' : foe());
  const whose = c => (!side ? (c === 'w' ? 'White’s' : 'Black’s') : c === side ? 'your' : online() ? 'your friend’s' : 'the General’s');
  const verb = (c, you, they) => `${who(c)} ${who(c) === 'You' ? you : they}`;
  const me = () => side || s.turn; // whose point of view the gauges take
  const sq = i => C.name(i);

  // Turns the target side still gets before the missile lands.
  function turnsLeft(st) {
    const m = st.missile, t = C.other(m.by);
    let n = 0;
    for (let k = 0, c = st.turn; k <= m.left; k++, c = C.other(c)) if (c === t) n++;
    return n;
  }

  // ---- drawing ----
  function render() {
    const now = hist[view], st = past() ? now.s : stage || s, old = past();
    const idle = old || locked() || !!stage;
    const zone = st.missile ? new Set(N.zone(st, st.missile.at)) : new Set();
    const aim = aiming && hover >= 0 ? new Set(N.zone(st, hover)) : new Set();
    const targets = aiming || idle ? [] : moves.filter(m => m.from === sel);
    const tint = $('tint').checked;
    table.classList.toggle('tinted', tint);
    squares.forEach((el, i) => {
      const p = st.b[i], t = targets.find(m => m.to === i), crater = p === 'xX', o = tint && !crater ? N.owner(st.b, i) : null;
      const check = !ended() && p && p[1] === 'K' && C.attackers(st.b, i, C.other(p[0])).length;
      el.className = ['sq', ((i >> 3) + i) % 2 && 'dk', o && 'i' + o, crater && 'crater', !idle && !aiming && p && p[0] === st.turn && !crater && 'mine',
        (old ? now.last : last).includes(i) && 'last', check && 'chk', i === sel && 'sel', t && 'go', t && t.cap && 'cap',
        t && $('dots').checked && risky(t) && 'risky', zone.has(i) && 'zone', st.missile && i === st.missile.at && 'target', aiming && 'aim', aim.has(i) && 'aimz'].filter(Boolean).join(' ');
      const html = p && !crater ? Pieces.svg(p) : '';
      if (el.html !== html) { el.innerHTML = html; el.html = html; }
      if (crater) el.dataset.n = Math.ceil(st.craters[i] / 2); else if (st.missile && i === st.missile.at) el.dataset.n = turnsLeft(st); else delete el.dataset.n;
      el.setAttribute('aria-label', sq(i) + (crater ? ', crater' : p ? `, ${p[0] === 'w' ? 'white' : 'black'} ${NAME[p[1]]}` : '') + (zone.has(i) ? ', in the missile’s zone' : '') + (t ? ', can move here' : ''));
    });
    const h = N.hold(st);
    badge.className = 'badge ' + (h.by || '');
    badge.title = h.by ? `${who(h.by)} ${who(h.by) === 'You' ? 'hold' : 'holds'} the missile` : 'Nobody holds the missile';

    const pts = c => N.points(st.b, c);
    $('players').innerHTML = (side === 'b' ? ['w', 'b'] : ['b', 'w']).map(c => `<div class="player ${!ended() && st.turn === c ? 'on' : ''}">${Pieces.svg(c + 'K')}<i class="sw" style="background:var(--${c}t)"></i>${who(c)}<span class="pts">${pts(c)} points</span></div>`).join('');

    // The codes bar: your end on the right.
    const you = me(), v = st.codes * (you === 'w' ? 1 : -1), tug = $('tug');
    tug.style.setProperty('--left', `var(--${C.other(you)}t)`);
    tug.style.setProperty('--right', `var(--${you}t)`);
    const k = $('knob');
    k.style.left = 50 + Math.min(0, v) * 5 + '%'; k.style.width = Math.abs(v) * 5 + '%';
    k.style.setProperty('--fill', `var(--${v >= 0 ? you : C.other(you)}t)`);
    const yours = side ? 'yours' : you === 'w' ? 'White’s' : 'Black’s', theirs = side ? (online() ? 'your friend’s' : 'the General’s') : you === 'w' ? 'Black’s' : 'White’s';
    $('codestext').textContent = st.missile ? 'Reset' : !v ? 'Nobody’s' : `${Math.abs(v) >= N.CRACK ? 'Cracked' : `${Math.abs(v)} of ${N.CRACK}`}, ${v > 0 ? yours : theirs}`;
    tug.setAttribute('aria-label', 'Launch codes: ' + $('codestext').textContent);
    $('fuel').style.width = (st.missile ? 0 : Math.min(100, 100 * st.fuel / st.opt.fuel)) + '%';
    $('fueltext').textContent = st.missile ? 'In the air' : N.fuelled(st) ? 'Full' : `${st.fuel} of ${st.opt.fuel}`;
    $('silo').classList.toggle('ready', N.fuelled(st));

    const btn = $('launch'), can = !idle && N.canLaunch(s);
    btn.classList.toggle('armed', aiming);
    if (old) { btn.disabled = false; btn.textContent = 'Back to the game'; }
    else if (ended()) { btn.disabled = false; btn.textContent = againText(); }
    else if (aiming) { btn.disabled = false; btn.textContent = 'Cancel launch'; }
    else { btn.disabled = !can; btn.textContent = can ? 'Launch the missile' : s.missile ? 'Missile in the air' : 'Launch the missile'; }

    const danger = !old && !ended() && st.missile && st.b.some((p, i) => p === you + 'K' && zone.has(i));
    $('status').className = danger ? 'danger' : '';
    $('status').textContent = old ? (view ? now.text : 'The starting position.') : [note, hint(danger)].filter(Boolean).join(' ');
    renderHistory();
    frame.classList.toggle('doom', !old && !ended() && !!st.missile && turnsLeft(st) <= 1);
    Motion.run(squares);
  }
  const risky = m => { const n = N.act(s, m); return !n.over && N.moves(n).some(x => x.cap && x.cap[1] === 'K'); };

  function hint(danger) {
    if (draw) return draw;
    if (s.over) return '';
    if (online() && !net.ready) return net.text;
    if (aiming) return 'Pick the middle of the blast. Tap a square to see the zone, then tap it again to fire.';
    if (cut) return '';
    if (thinking) return `${foe()} is thinking.`;
    if (practice && s.turn !== 'w') return '';
    if (bot() || (online() && s.turn !== side)) return `${foe()} is thinking.`;
    if (s.missile && s.missile.by === s.turn && !danger) return `Your missile lands after ${turnsLeft(s)} more ${turnsLeft(s) === 1 ? 'move' : 'moves'} from them. Keep the middle${s.opt.turn ? ', or it turns round and comes back at you' : ', or the launch is called off'}.`;
    if (danger) return `Incoming in ${turnsLeft(s)} ${turnsLeft(s) === 1 ? 'move' : 'moves'}! Get your king out of the red zone, or take the middle back${s.opt.turn ? ' to turn it around' : ''}.`;
    if (N.canLaunch(s)) return 'The missile is ready. Launch it, or keep it as a threat.';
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

  // ---- playing a turn ----
  const at = i => sq(i);
  function describe(a, before, ev, by) {
    let t;
    if ('launch' in a) t = `${verb(by, 'launch', 'launches')} the missile at ${at(a.launch)}! It lands after ${before.opt.count} more moves.`;
    else {
      const p = before.b[a.from];
      t = `${NAME[p[1]][0].toUpperCase() + NAME[p[1]].slice(1)} ${at(a.from)} ${a.cap ? `takes the ${NAME[a.cap[1]]} on` : 'to'} ${at(a.to)}${a.promo ? `, and becomes a ${NAME[a.promo]}` : ''}.`;
      if (side) t = (by === side ? 'You: ' : foe() + ': ') + t;
    }
    for (const e of ev) {
      if (e.k === 'turned') t += ` The missile turns around! ${who(e.by) === 'You' ? 'You' : who(e.by)} took the middle, so now it flies at ${at(s.missile ? s.missile.at : 0)}.`;
      if (e.k === 'abort') t += ` ${who(e.by) === 'You' ? 'You' : who(e.by)} took the middle, so the launch is called off.`;
      if (e.k === 'boom') t += ` Boom. ${e.hit.length ? `${e.hit.length} ${e.hit.length === 1 ? 'piece' : 'pieces'} vaporised.` : 'It hit nothing but dirt.'}`;
    }
    return t;
  }

  function act(a) {
    const before = s, by = s.turn, ev = [];
    if (online() && !practice) {
      const x = 'launch' in a ? { launch: a.launch } : { from: a.from, to: a.to, promo: a.promo || '' };
      if (by === side && net.ready) net.conn.send({ t: 'act', n: net.acts.length, a: x });
      net.acts.push(x);
    }
    s = N.act(s, a, ev);

    last = 'launch' in a ? [a.launch] : [a.from, a.to];
    note = describe(a, before, ev, by);
    aiming = false; hover = -1; sel = -1;
    const boom = ev.find(e => e.k === 'boom');
    hist.push({ s, last, text: note });
    view = hist.length - 1;
    $('moves').insertAdjacentHTML('beforeend', `<li><button type="button" data-n="${view}">${note.replace(/^(You|The General|Your friend): /, '')}</button></li>`);
    if ('launch' in a) { Motion.clear(); launchShow(); }
    else {
      Motion.queue([[a.from, a.to], ...(a.rook !== undefined ? [[a.rook, (a.from + a.to) / 2]] : [])]);
      const them = C.other(by), k = s.b.indexOf(them + 'K');
      Sound.move(a.cap ? 'capture' : a.rook !== undefined ? 'castle' : a.promo ? 'promote' : k >= 0 && C.attackers(s.b, k, by).length ? 'check' : 'move');
    }
    if (ev.some(e => e.k === 'turned') && !boom) turnShow();
    if (boom) return blastShow(boom.at, before, a);
    if (s.missile && !ev.some(e => e.k === 'launch')) { if (turnsLeft(s) <= 1 && s.turn !== s.missile.by) Sound.play('alarm', .25); else Sound.play('tick', .2); }
    advance();
  }

  // ---- the big show ----
  const ROCKET = '<svg viewBox="0 0 40 110" aria-hidden="true"><path class="flame" d="M13 78c0 12 4 22 7 30 3-8 7-18 7-30z" fill="#ffcc1f"/><path class="flame" d="M16 78c0 8 2 14 4 20 2-6 4-12 4-20z" fill="#fff"/><path d="M20 2c8 8 10 18 10 28v48H10V30c0-10 2-20 10-28z" fill="#efe8c8" stroke="#1e2410" stroke-width="2.5"/><path d="M10 56L1 70v8h9zM30 56l9 14v8h-9z" fill="#e0401e" stroke="#1e2410" stroke-width="2.5"/><circle cx="20" cy="32" r="6" fill="#ffcc1f" stroke="#1e2410" stroke-width="2"/><path d="M20 28v4l3 2" stroke="#1e2410" stroke-width="1.6" fill="none"/></svg>';
  const fx = (cls, html = '') => { const d = document.createElement('div'); d.className = cls; d.innerHTML = html; document.body.append(d); return d; };
  const middle = el => { const r = el.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2, r.width]; };
  const gone = (el, ms) => setTimeout(() => el.remove(), ms);
  function banner(text, cls = '') {
    if (calm) return;
    const [x, y, w] = middle(table), b = fx('nuke-banner ' + cls, `<span>${text}</span>`);
    b.style.left = x + 'px'; b.style.top = y + 'px'; b.style.width = w * 1.1 + 'px';
    gone(b, 2000);
  }
  // A trail of smoke behind something that's moving
  function smoke(el, ms) {
    const t0 = performance.now(), id = setInterval(() => {
      if (performance.now() - t0 > ms || !el.isConnected) return clearInterval(id);
      const r = el.getBoundingClientRect(), p = fx('puff');
      p.style.left = r.left + r.width / 2 + (Math.random() - .5) * 10 + 'px'; p.style.top = r.bottom - r.height * .15 + 'px';
      gone(p, 1400);
    }, 40);
  }
  // Nobody moves until the show is over, the General included.
  function hold(ms) {
    if (calm) return;
    cut = true; clearTimeout(cutTimer);
    cutTimer = setTimeout(() => { cut = false; render(); }, ms);
  }
  const cutOver = async () => { while (cut) await wait(80); };
  function launchShow() {
    hold(1900);
    Sound.play('launch'); Sound.play('siren', .3);
    if (navigator.vibrate) navigator.vibrate(200);
    banner('☢ Missile launched ☢');
    if (calm) return;
    const [x, y, w] = middle(badge), r = fx('rocket', ROCKET);
    r.style.left = x + 'px'; r.style.top = y + 'px'; r.style.width = w * 1.3 + 'px';
    r.animate([{ transform: 'translate(-50%, -40%) scale(.4)' }, { transform: 'translate(-50%, -60%) scale(1)', offset: .25 }, { transform: `translate(-50%, ${-y - 400}px) scale(1.3)` }], { duration: 1600, easing: 'cubic-bezier(.55, 0, .9, .5)', fill: 'forwards' });
    smoke(r, 1500);
    table.animate([{ translate: '0 0' }, { translate: '-3px 2px' }, { translate: '3px -2px' }, { translate: '0 0' }], { duration: 120, iterations: 8 });
    gone(r, 1700);
  }
  function turnShow() {
    Sound.play('whoosh');
    banner('It’s turning around!', 'turn');
  }
  // The missile comes down on the old board, then everything happens at once.
  async function blastShow(at, before, a) {
    const id = game, now = s;
    document.querySelectorAll('.nuke-banner, .rocket').forEach(x => x.remove());
    stage = { ...before, missile: null, b: before.b.slice() };
    if (!('launch' in a)) { stage.b[a.to] = before.b[a.from]; stage.b[a.from] = null; }
    thinking = true; render();
    if (!calm) {
      Sound.play('whoosh');
      const [x, y, w] = middle(squares[at]), r = fx('rocket falling', ROCKET);
      r.style.left = x + 'px'; r.style.top = y + 'px'; r.style.width = w * .9 + 'px';
      await r.animate([{ transform: `translate(-50%, ${-y - 300}px) rotate(180deg)` }, { transform: 'translate(-50%, -50%) rotate(180deg)' }], { duration: 650, easing: 'cubic-bezier(.6, 0, 1, .8)', fill: 'forwards' }).finished.catch(() => {});
      r.remove();
    }
    if (id !== game) return;
    if (s !== now) { stage = null; thinking = false; return render(); } // the game moved on meanwhile
    const flying = N.zone(stage, at).filter(i => stage.b[i] && stage.b[i] !== 'xX').map(i => [i, stage.b[i], middle(squares[i])]);
    stage = null; thinking = false;
    hold(2000);
    explode(at, flying);
    advance();
  }

  function explode(at, flying = []) {
    Sound.play('boom');
    if (navigator.vibrate) navigator.vibrate([400, 80, 600]);
    if (calm) return;
    const [x, y, w] = middle(squares[at]);
    const big = fx('megaflash'); gone(big, 1600);
    const ring = fx('shock'); ring.style.left = x + 'px'; ring.style.top = y + 'px'; ring.style.width = ring.style.height = w * 2 + 'px'; gone(ring, 1300);
    const ring2 = fx('shock late'); ring2.style.left = x + 'px'; ring2.style.top = y + 'px'; ring2.style.width = ring2.style.height = w * 2 + 'px'; gone(ring2, 1600);
    document.body.animate([{ translate: '0 0' }, { translate: '-18px 10px' }, { translate: '16px -12px' }, { translate: '-12px 8px' }, { translate: '9px -6px' }, { translate: '-5px 3px' }, { translate: '0 0' }], { duration: 900, easing: 'ease-out' });
    // The pieces go flying
    for (const [, p, [px, py, pw]] of flying) {
      const d = fx('debris', Pieces.svg(p)), ang = Math.atan2(py - y, px - x) || Math.random() * 6.28, dist = 260 + Math.random() * 380;
      d.style.left = px + 'px'; d.style.top = py + 'px'; d.style.width = d.style.height = pw + 'px';
      const dx = Math.cos(ang) * dist, dy = Math.sin(ang) * dist - 220, spin = (Math.random() - .5) * 1440;
      d.animate([{ transform: 'translate(-50%, -50%)', opacity: 1 }, { transform: `translate(calc(-50% + ${dx * .6}px), calc(-50% + ${dy * .6}px)) rotate(${spin * .6}deg)`, opacity: 1, offset: .5 },
        { transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy + 500}px)) rotate(${spin}deg)`, opacity: 0 }], { duration: 1600 + Math.random() * 600, easing: 'cubic-bezier(.2, .6, .6, 1)', fill: 'forwards' });
      gone(d, 2400);
    }
    // Sparks and ash
    for (let k = 0; k < 40; k++) {
      const e = fx(k % 3 ? 'ember' : 'ember ash'), ang = Math.random() * 6.28, dist = 40 + Math.random() * w * 4;
      e.style.left = x + 'px'; e.style.top = y + 'px';
      e.animate([{ transform: 'translate(-50%, -50%) scale(1)', opacity: 1 }, { transform: `translate(${Math.cos(ang) * dist}px, ${Math.sin(ang) * dist - 120 - Math.random() * 200}px) scale(.3)`, opacity: 0 }], { duration: 900 + Math.random() * 1800, easing: 'cubic-bezier(.1, .7, .4, 1)', fill: 'forwards' });
      gone(e, 2800);
    }
    const word = fx('kaboom', '<span>KABOOM</span>'); word.style.left = x + 'px'; word.style.top = y + 'px'; gone(word, 1900);
    // The old effects on the board: burn, flash, cloud
    const zone = N.zone({ opt: s.opt }, at);
    for (const i of zone) { squares[i].classList.remove('boom'); void squares[i].offsetWidth; squares[i].classList.add('boom'); }
    const f = $('flash'); f.hidden = true; void f.offsetWidth; f.hidden = false;
    const r = squares[at].getBoundingClientRect(), t = table.getBoundingClientRect(), cloud = document.createElement('div');


    cloud.className = 'cloud';
    cloud.style.left = r.left - t.left + r.width / 2 + 'px'; cloud.style.top = r.top - t.top + r.height / 2 + 'px';
    cloud.innerHTML = `<svg viewBox="0 0 100 110" aria-hidden="true"><path d="M42 108c2-14 4-30 3-44h10c-1 14 1 30 3 44z" fill="#f6b13a"/><ellipse cx="50" cy="66" rx="20" ry="6" fill="#e86a22"/>
      <path d="M50 4c-14 0-24 8-26 18-10 1-18 9-18 19 0 12 11 20 25 20h38c14 0 25-8 25-20 0-10-8-18-18-19-2-10-12-18-26-18z" fill="#ffcc1f"/>
      <path d="M22 40c6 6 18 9 28 9s22-3 28-9c4 4 6 9 4 14-6 6-18 9-32 9s-26-3-32-9c-2-5 0-10 4-14z" fill="#e0401e"/><ellipse cx="50" cy="104" rx="34" ry="6" fill="#f6b13a"/></svg>`;
    table.append(cloud);
    setTimeout(() => { cloud.remove(); f.hidden = true; table.classList.remove('shake'); }, 2500);
  }

  function advance() {
    if (practice && s.turn === 'b' && !s.over) s = { ...s, turn: 'w', ep: -1 }; // in the tutorial, Black just waits
    const k = N.key(s);
    seen[k] = (seen[k] || 0) + 1;
    const st = N.status(s, seen[k]);
    if (st === 'draw') draw = !N.moves(s).length ? 'Nobody can move. It’s a draw.' : 'Draw: the same position came up three times, or nothing happened for 50 moves.';
    moves = N.moves(s);
    render();
    if (ended()) showResult();
    else if (bot()) botTurn();
  }

  async function showResult() {
    const id = game;
    await wait(s.over && s.over.why === 'nuke' && !calm ? 2200 : 700);
    if (id !== game || past() || practice) return;
    const w = s.over ? s.over.winner : null, nuked = s.over && s.over.why === 'nuke';
    $('result').className = !w ? 'drawn' : side && w !== side ? 'lost' : 'won';
    $('verdict').textContent = !w ? (s.over ? 'Everybody loses' : 'Draw') : !side ? `${who(w)} wins` : w === side ? 'You win' : 'You lose';
    $('reason').textContent = !w ? (s.over ? 'Both kings were vaporised. Nobody is in charge of anything now.' : draw) :
      `${whose(C.other(w)).replace(/^./, x => x.toUpperCase())} king was ${nuked ? 'vaporised' : 'captured'}.`;
    $('again').textContent = againText();
    $('result').hidden = false;
    Sound.play(!w ? 'draw' : side && w !== side ? 'lose' : 'win');
  }

  async function botTurn() {
    const id = game;
    await cutOver();
    if (id !== game) return;
    thinking = true; render();
    await wait(450);
    if (id !== game) return;
    const a = General.choose(s, mode);
    thinking = false;
    if (id === game && a) act(a);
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
    if (aiming) {
      if (hover === i) act({ launch: i }); else { hover = i; render(); }
      return false;
    }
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
    if (sel === i && !aiming) drag = { i, again, id: e.pointerId, x: e.clientX, y: e.clientY, c: mid(squares[i]), pc: squares[i].querySelector('.pc'), moved: false };
  });
  table.addEventListener('pointermove', e => {
    if (!aiming || e.pointerType !== 'mouse') return;
    const el = e.target.closest('.sq'), i = el ? +el.dataset.i : -1;
    if (i !== hover) { hover = i; render(); }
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

  $('launch').onclick = () => {
    if (past()) return go(hist.length - 1);
    if (ended()) return again();
    if (aiming) { aiming = false; hover = -1; return render(); }
    if (!locked() && N.canLaunch(s)) { aiming = true; sel = -1; hover = -1; render(); }
  };
  addEventListener('keydown', e => {
    if (e.key === 'Escape' && aiming) { aiming = false; hover = -1; render(); return; }
    if (e.ctrlKey || e.altKey || e.metaKey || e.target.closest?.('select, input')) return;
    const to = { ArrowLeft: view - 1, ArrowRight: view + 1, ArrowUp: 0, ArrowDown: hist.length - 1 }[e.key];
    if (to !== undefined) { e.preventDefault(); go(to); }
  });
  function go(n) {
    if ($('promo').open) return;
    const to = Math.max(0, Math.min(hist.length - 1, n));
    if (to === view + 1 && hist[to].last.length === 2) Motion.queue([hist[to].last]);
    view = to;
    sel = -1; aiming = false; hover = -1;
    $('result').hidden = true;
    render();
  }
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
  const boxes = [...document.querySelectorAll('#options input, #options select')], KEY = 'chessbut-nuke';
  try {
    const old = JSON.parse(localStorage.getItem(KEY)) || {};
    for (const x of boxes) if (x.type === 'checkbox' && typeof old[x.id] === 'boolean') x.checked = old[x.id]; else if (x.options && [...x.options].some(o => o.value === old[x.id])) x.value = old[x.id];
  } catch {}
  $('options').onchange = () => {
    try { localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(boxes.map(x => [x.id, x.type === 'checkbox' ? x.checked : x.value])))); } catch {}
    render();
  };
  const chosen = () => Object.fromEntries(Object.keys(N.DEFAULTS).map(k => [k, typeof N.DEFAULTS[k] === 'boolean' ? $('o-' + k).checked : +$('o-' + k).value]));
  function showRules() {
    const o = s.opt, d = N.DEFAULTS, l = [o.blast !== d.blast && `a ${2 * o.blast + 1} × ${2 * o.blast + 1} blast`, o.count !== d.count && `${o.count} moves to run`, o.fuel !== d.fuel && `${o.fuel} fuel to launch`,
      !o.turn && 'retaking the middle calls a launch off', !o.craters && 'no craters', !o.sabotage && 'no sabotage'].filter(Boolean);
    $('inplay').textContent = l.length ? `In this game: ${l.join(', ')}.` : '';
  }

  // ---- online: both browsers run the same rules and check every move they receive ----
  function leave() {
    if (!net) return;
    net.conn.close(); net = null;
    $('invite').hidden = true;
    history.replaceState(null, '', location.pathname + location.search);
  }
  function openMatch(room) {
    leave();
    $('mode').value = 'online';
    const me = { ready: false, text: room ? 'Connecting to your friend’s game.' : 'Setting up your match.', acts: [], match: 0, host: 'w', opt: chosen(), want: false, asked: false };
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
    Object.assign(net, { match: net.match + 1, host: hostColour, opt: chosen(), acts: [], want: false, asked: false });
    newGame();
  }
  const sendGame = () => net.conn.send({ t: 'start', v: VERSION, match: net.match, host: net.host, opt: net.opt, acts: net.acts });
  function receive(me, m) {
    const host = me.conn.host;
    if (m.t === 'full' && !host) { me.conn.fail('This match already has two players.'); return true; }
    if (m.t === 'start' && !host) return loadGame(me, m);
    if (!me.ready) return false;
    if (m.t === 'again') { if (ended()) { me.asked = true; rematch(); $('again').textContent = againText(); render(); } return true; }
    if (m.t !== 'act' || m.n !== me.acts.length || ended() || s.turn === side) return false;
    const a = N.find(s, m.a);
    if (!a) return false;
    act(a);
    return true;
  }
  function loadGame(me, m) {
    if (m.v !== VERSION) { me.conn.fail('You and your friend have different versions of the game. Both of you, refresh the page.'); return true; }
    if (!Array.isArray(m.acts) || m.acts.length > 2000 || (m.host !== 'w' && m.host !== 'b') || !m.opt) return false;
    const keys = Object.keys(N.DEFAULTS);
    if (keys.some(k => typeof m.opt[k] !== typeof N.DEFAULTS[k])) return false;
    const opt = Object.fromEntries(keys.map(k => [k, m.opt[k]]));
    if (![1, 2, 3].includes(opt.blast) || ![2, 3, 4].includes(opt.count) || !(opt.fuel >= 5 && opt.fuel <= 200)) return false;
    if (m.match !== me.match && me.match && !(ended() && me.want)) return false; // a new game needs my agreement
    Object.assign(me, { match: m.match, host: m.host, opt, acts: [], asked: false, want: false, ready: false });
    newGame();
    for (const x of m.acts) {
      const a = N.find(s, x);
      if (!a || ended()) return false;
      act(a); // not marked ready yet, so nothing is sent back
    }
    me.ready = true;
    render();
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
    s = position || N.start(net ? net.opt : chosen());
    showRules();
    sel = -1; aiming = false; hover = -1; thinking = false; cut = false; clearTimeout(cutTimer); draw = null; seen = {}; note = ''; last = []; drag = null;
    $('result').hidden = true; $('flash').hidden = true;
    if ($('promo').open) $('promo').close();
    hist = [{ s, last: [], text: '' }]; view = 0; $('moves').innerHTML = '';
    advance();
  }

  // ---- the tutorial ----
  // A position from a list like 'wKg1 wPf2 bKg8'.
  function setup(list, extra = {}) {
    const st = { ...N.start(), castle: '', ...extra };
    st.b = Array(64).fill(null);
    for (const x of list.split(' ')) st.b[C.at(x.slice(2))] = x.slice(0, 2);
    return st;
  }
  const lesson = st => { newGame(st); };
  const box = n => squares[C.at(n)];
  const ok = () => hist.length > 1;
  Tutorial.attach('nuke', $('howto'), [
    { say: 'The missile sits in the striped middle. Push a pawn into it.', setup: () => lesson(), show: () => [silo, box('e2'), box('d2')],
      done: () => ok() && N.hold(s).by === 'w', yes: 'The badge turned your colour. You hold the missile.' },
    { say: 'Keep it through their next move and the launch codes tick your way. Fuel fills every round, faster with captures.', show: () => $('silo') },
    { say: 'Codes cracked, tank full. Press Launch, then tap where it should land.', hint: 'Hit them where it hurts: near their king.',
      setup: () => lesson(setup('wKg1 wPf2 wPg2 wPh2 wNe4 wRd1 bKg8 bPf7 bPg7 bPh7 bQd8 bRa8', { codes: N.CRACK, fuel: 99 })), show: () => $('launch'),
      done: () => !!s.missile && s.missile.by === 'w', yes: 'Launched. Now hold the middle until it lands: if they take it back, it turns round at you.' },
    { say: 'Incoming! Run with the king, or take the middle back to turn the missile around. Its clock starts again, aimed at them.', hint: 'Get the king out of the red zone, or move the knight towards the middle.',
      setup: () => lesson(setup('wKg1 wPf2 wPg2 wPh2 wNb1 bKg8 bPf7 bPg7 bPh7 bNe5', { missile: { by: 'b', at: C.at('g2'), left: 4 } })), show: () => box('b1'),
      done: () => (!!s.missile && s.missile.by === 'w') || (!s.missile && N.kings(s.b, 'w')) || (!!s.missile && !N.zone(s, s.missile.at).includes(s.b.indexOf('wK'))),
      yes: () => (s.missile && s.missile.by === 'w' ? 'It turned around. Now it’s heading for their king.' : 'Out of the zone, just in time.') },
    { say: 'Capture the king to win, by hand or by missile. There’s no check rule: red dots warn you when a move leaves your king open.' },
  ], { begin() { practice = true; leave(); }, end(restart) { practice = false; if (restart) newGame(); } });

  if (invited()) { const hash = location.hash; openMatch(invited()); if (location.hash !== hash) history.replaceState(null, '', hash); } else newGame();
  window.nuke = { get s() { return s; }, load: st => newGame(st) };
})();
