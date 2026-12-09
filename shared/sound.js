// Sounds, made on the spot with Web Audio, so there are no files to load.
// Sound.play(name) for one of the sounds below. Sound.move(kind) picks a board sound:
// move, capture, castle, promote, check. A speaker button in the page's .top mutes everything.
(function () {
  const KEY = 'chessbut-sound';
  let ctx = null, out = null, on = true;
  try { on = localStorage.getItem(KEY) !== 'off'; } catch {}

  // The browser only allows sound after the player has touched the page.
  function wake() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
    const A = window.AudioContext || window.webkitAudioContext;
    if (!A) return;
    ctx = new A();
    out = ctx.createDynamicsCompressor();
    out.connect(ctx.destination);
  }
  addEventListener('pointerdown', wake, true);
  addEventListener('keydown', wake, true);

  // ---- building blocks ----
  let noiseBuf = null;
  const noise = () => {
    if (!noiseBuf) {
      noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate);
      const d = noiseBuf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    const n = ctx.createBufferSource();
    n.buffer = noiseBuf;
    return n;
  };
  const env = (t, peak, attack, decay) => {
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
    return g;
  };
  // A tone. type: sine, square, sawtooth, triangle. to: slide the pitch there.
  function tone(t, f, { type = 'sine', gain = .2, attack = .005, decay = .2, to, filter } = {}) {
    const o = ctx.createOscillator(), g = env(t, gain, attack, decay);
    o.type = type;
    o.frequency.setValueAtTime(f, t);
    if (to) o.frequency.exponentialRampToValueAtTime(to, t + attack + decay);
    let last = o;
    if (filter) { const b = ctx.createBiquadFilter(); b.type = 'lowpass'; b.frequency.value = filter; o.connect(b); last = b; }
    last.connect(g); g.connect(out);
    o.start(t); o.stop(t + attack + decay + .05);
    return o;
  }
  // A burst of noise through a filter. type: bandpass, lowpass, highpass. to: sweep the filter there.
  function hiss(t, f, { type = 'bandpass', q = 1, gain = .3, attack = .002, decay = .08, to } = {}) {
    const n = noise(), b = ctx.createBiquadFilter(), g = env(t, gain, attack, decay);
    b.type = type; b.Q.value = q;
    b.frequency.setValueAtTime(f, t);
    if (to) b.frequency.exponentialRampToValueAtTime(to, t + attack + decay);
    n.connect(b); b.connect(g); g.connect(out);
    n.start(t, Math.random() * 2); n.stop(t + attack + decay + .05);
  }
  // A piece set down on a wooden board
  const tock = (t, k = 1) => { hiss(t, 2200 * k, { q: 1.5, gain: .5, decay: .05 }); tone(t, 190 * k, { gain: .35, decay: .07, to: 120 * k }); };

  const SOUNDS = {
    move: t => tock(t),
    capture: t => { hiss(t, 3200, { q: 1, gain: .7, decay: .04 }); tock(t + .012, .75); hiss(t + .03, 900, { gain: .25, decay: .09 }); },
    castle: t => { tock(t); tock(t + .1, .9); },
    promote: t => { tock(t); [784, 988, 1319].forEach((f, i) => tone(t + .06 + i * .07, f, { type: 'triangle', gain: .12, decay: .25 })); },
    check: t => { tock(t); tone(t + .03, 988, { type: 'triangle', gain: .14, decay: .12 }); tone(t + .13, 1319, { type: 'triangle', gain: .14, decay: .2 }); },
    illegal: t => tone(t, 130, { type: 'square', gain: .05, decay: .12, filter: 900 }),
    start: t => [523, 659, 784].forEach((f, i) => tone(t + i * .06, f, { type: 'triangle', gain: .09, decay: .35 })),
    win: t => [523, 659, 784, 1047].forEach((f, i) => tone(t + i * .11, f, { type: 'triangle', gain: .14, decay: i === 3 ? .8 : .25 })),
    lose: t => [392, 370, 349, 262].forEach((f, i) => tone(t + i * .2, f, { type: 'sawtooth', gain: .06, decay: i === 3 ? .9 : .25, filter: 1400 })),
    draw: t => { tone(t, 523, { type: 'triangle', gain: .1, decay: .3 }); tone(t + .2, 523, { type: 'triangle', gain: .1, decay: .5 }); },
    // The nuke
    siren: t => { const o = tone(t, 520, { type: 'sawtooth', gain: .09, attack: .2, decay: 2.4, filter: 2200 }); [0, .6, 1.2, 1.8].forEach(k => { o.frequency.linearRampToValueAtTime(900, t + k + .3); o.frequency.linearRampToValueAtTime(520, t + k + .6); }); },
    launch: t => { hiss(t, 200, { type: 'lowpass', gain: .7, attack: .15, decay: 1.6 }); hiss(t, 400, { type: 'bandpass', q: .7, gain: .4, attack: .3, decay: 1.4, to: 4000 }); tone(t, 55, { gain: .4, attack: .1, decay: 1.6, to: 40 }); },
    tick: t => tone(t, 1760, { type: 'square', gain: .05, decay: .05, filter: 4000 }),
    alarm: t => [0, .25, .5].forEach(k => tone(t + k, 880, { type: 'square', gain: .06, decay: .16, filter: 2500 })),
    whoosh: t => hiss(t, 300, { q: 2, gain: .5, attack: .1, decay: .6, to: 3000 }),
    boom: t => {
      hiss(t, 4000, { type: 'lowpass', gain: 1, attack: .003, decay: 3.2, to: 80 });
      tone(t, 90, { gain: .9, attack: .005, decay: 2.2, to: 22 });
      tone(t, 45, { gain: .7, attack: .02, decay: 3, to: 18 });
      for (let k = 0; k < 14; k++) hiss(t + .3 + Math.random() * 2, 1500 + Math.random() * 3000, { q: 3, gain: .12, decay: .03 }); // debris
    },
    // The AI
    blip: t => [880, 1320, 1760].forEach((f, i) => tone(t + i * .045, f, { type: 'square', gain: .045, decay: .05, filter: 3500 })),
    fired: t => [392, 370, 349, 330].forEach((f, i) => { const o = tone(t + i * .32, f, { type: 'sawtooth', gain: .08, attack: .02, decay: i === 3 ? .9 : .28, filter: 1200 }); if (i === 3) for (let k = 0; k < 8; k++) o.frequency.setValueAtTime(k % 2 ? 318 : 342, t + .96 + k * .09); }),
    // Politics
    gavel: t => { [0, .16].forEach(k => { hiss(t + k, 700, { q: 2, gain: .6, decay: .06 }); tone(t + k, 110, { gain: .5, decay: .1, to: 70 }); }); },
    coin: t => { tone(t, 1568, { type: 'square', gain: .05, decay: .08, filter: 5000 }); tone(t + .08, 2093, { type: 'square', gain: .05, decay: .3, filter: 5000 }); },
    // Gambling
    click: t => hiss(t, 4500, { q: 4, gain: .12, decay: .015 }),
    jackpot: t => [1047, 1319, 1568, 2093, 1568, 2093].forEach((f, i) => tone(t + i * .07, f, { type: 'square', gain: .05, decay: .12, filter: 5000 })),
    bust: t => { tone(t, 160, { type: 'sawtooth', gain: .12, decay: .5, to: 50, filter: 800 }); hiss(t, 600, { type: 'lowpass', gain: .3, decay: .4 }); },
  };

  function play(name, delay = 0) {
    if (!on || !ctx || ctx.state !== 'running' || !SOUNDS[name]) return;
    try { SOUNDS[name](ctx.currentTime + .01 + delay); } catch (e) { console.error(e); }
  }

  // The speaker button, next to "How to play"
  const style = document.createElement('style');
  style.textContent = '.mute{flex:none;width:40px;height:40px;padding:0;border:2px solid currentColor;background:none;color:inherit;cursor:pointer;display:grid;place-items:center}.mute svg{width:22px;height:22px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}.top-buttons{display:flex;flex-direction:column;gap:.5rem;flex:none;align-items:flex-end}';
  document.head.append(style);
  const ICON = { on: '<path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor"/><path d="M16 9c1.5 1.5 1.5 4.5 0 6M19 6c3 3 3 9 0 12"/>', off: '<path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor"/><path d="M17 9l5 6M22 9l-5 6"/>' };
  function button() {
    const top = document.querySelector('.top'), how = top && top.querySelector('.howto');
    if (!how) return;
    const b = document.createElement('button'), box = document.createElement('div');
    b.type = 'button'; b.className = 'mute';
    const show = () => { b.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${ICON[on ? 'on' : 'off']}</svg>`; b.setAttribute('aria-label', on ? 'Sound on. Click to mute' : 'Sound off. Click to turn on'); b.setAttribute('aria-pressed', String(!on)); b.title = on ? 'Mute' : 'Sound on'; };
    b.onclick = () => { on = !on; try { localStorage.setItem(KEY, on ? 'on' : 'off'); } catch {} show(); wake(); if (on) play('move'); };
    show();
    box.className = 'top-buttons';
    how.replaceWith(box);
    box.append(b, how);
  }
  if (document.readyState === 'loading') addEventListener('DOMContentLoaded', button); else button();

  window.Sound = {
    play,
    move: kind => play(SOUNDS[kind] ? kind : 'move'),
    get on() { return on; },
  };
})();
