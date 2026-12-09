// Short hands-on tutorials. Each step sets up a position, says one thing, and waits for you to do it.
// Tutorial.attach(name, button, steps, game) runs it the first time a page is opened, and again from the button.
// A step: { say, show: () => element(s) to point at, setup(), done: () => true when finished }.
// Steps without done get a Next button. game = { begin(), end() } switches the page into and out of practice.
(function () {
  const seenKey = name => 'chessbut-tutorial-' + name;
  let live = null;

  function run(name, steps, game) {
    stop(false);
    const card = document.createElement('div'), me = { card, i: -1, timer: 0, lit: [], game, name, steps };
    card.className = 'tut';
    card.setAttribute('role', 'dialog');
    card.setAttribute('aria-label', 'Tutorial');
    const top = document.querySelector('.top'); // sits under the page's title, so it never covers anything
    if (top) top.after(card); else document.body.append(card);
    live = me;
    game.begin();
    step(0);
  }

  function light(me, els) {
    for (const el of me.lit) el.classList.remove('tut-hi');
    me.lit = (els ? [].concat(els) : []).filter(Boolean);
    for (const el of me.lit) el.classList.add('tut-hi');
  }

  function step(i) {
    const me = live;
    if (!me) return;
    clearInterval(me.timer);
    if (i >= me.steps.length) return stop(true);
    me.i = i;
    const st = me.steps[i];
    if (st.setup) st.setup();
    me.card.innerHTML = `<div class="tut-top"><span class="tut-n">${i + 1} of ${me.steps.length}</span><button type="button" class="tut-skip">Skip tutorial</button></div>
      <p class="tut-say">${st.say}</p>${st.done ? `<p class="tut-do">${st.hint || 'Your turn: try it.'}</p><button type="button" class="tut-again">Start this step again</button>` : `<button type="button" class="tut-next">${i === me.steps.length - 1 ? 'Play a real game' : 'Next'}</button>`}`;
    me.card.querySelector('.tut-skip').onclick = () => stop(true);
    const redo = me.card.querySelector('.tut-again');
    if (redo) redo.onclick = () => step(i);
    const next = me.card.querySelector('.tut-next');
    if (next) { next.onclick = () => step(i + 1); next.focus({ preventScroll: true }); }
    const r = me.card.getBoundingClientRect();
    if (r.top < 0 || r.bottom > innerHeight) me.card.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    // Point at things after the page has redrawn.
    requestAnimationFrame(() => { if (live === me && me.i === i) light(me, st.show && st.show()); });
    if (st.done) me.timer = setInterval(() => {
      if (live !== me || me.i !== i) return clearInterval(me.timer);
      light(me, st.show && st.show()); // the page redraws, so keep pointing
      if (!st.done()) return;
      clearInterval(me.timer);
      me.card.querySelector('.tut-do').outerHTML = `<p class="tut-yes">${(typeof st.yes === 'function' ? st.yes() : st.yes) || 'Nice.'}</p>`;
      me.card.querySelector('.tut-again')?.remove();
      setTimeout(() => step(i + 1), 1400);
    }, 150);
  }

  // finished: true when skipped or completed, so it doesn't start by itself again.
  // restart: false when the page is about to start a game of its own.
  function stop(finished, restart = true) {
    const me = live;
    if (!me) return;
    live = null;
    clearInterval(me.timer);
    light(me, null);
    me.card.remove();
    if (finished) { try { localStorage.setItem(seenKey(me.name), '1'); } catch {} me.game.end(restart); }
  }

  function attach(name, button, steps, game) {
    button.onclick = () => run(name, steps, game);
    let seen = false;
    try { seen = !!localStorage.getItem(seenKey(name)); } catch {}
    if (!seen && !location.hash) setTimeout(() => offer(name, steps, game), 400);
  }

  // First visit: ask before starting.
  function offer(name, steps, game) {
    const back = document.createElement('div');
    back.className = 'tut-offer';
    back.innerHTML = `<div class="tut" role="dialog" aria-modal="true" aria-labelledby="tut-q"><p class="tut-say" id="tut-q">Would you like a quick tutorial?</p><p class="tut-small">${["One", "Two", "Three", "Four", "Five", "Six", "Seven"][steps.length - 1] || steps.length} steps, about a minute. You can always find it later under How to play.</p>
      <div class="tut-row"><button type="button" class="tut-next">Yes, show me</button><button type="button" class="tut-no">Skip</button></div></div>`;
    document.body.append(back);
    const close = () => { back.remove(); removeEventListener('keydown', esc); };
    const skip = () => { close(); try { localStorage.setItem(seenKey(name), '1'); } catch {} };
    const esc = e => { if (e.key === 'Escape') skip(); };
    addEventListener('keydown', esc);
    back.querySelector('.tut-next').onclick = () => { skip(); run(name, steps, game); }; // asked once: after that it's under How to play
    back.querySelector('.tut-no').onclick = skip;
    back.querySelector('.tut-next').focus();
  }

  window.Tutorial = { attach, run, stop, get on() { return !!live; } };
})();
