// Pieces slide to their new square instead of jumping there.
// A game calls Motion.queue([[from, to], ...]) when it plays a move, and Motion.run(squares) at the
// end of drawing the board. A piece the player dragged is already where it belongs: call
// Motion.dropped(from, to) before playing the move, and that slide is skipped.
(function () {
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  let pending = [], skip = null;

  function queue(pairs) { pending = pairs.filter(([a, b]) => !(skip && skip[0] === a && skip[1] === b)); skip = null; }
  const dropped = (from, to) => { skip = [from, to]; };
  const clear = () => { pending = []; skip = null; };

  // The piece's element in a square: whatever the game draws it as
  const pieceIn = el => el && (el.querySelector(':scope > .man') || el.querySelector(':scope > .pc') || el.querySelector('.pc'));

  function run(squares, ms = 170) {
    const list = pending;
    pending = [];
    if (calm.matches || !list.length) return;
    for (const [from, to] of list) {
      const a = squares[from], b = squares[to], p = pieceIn(b);
      if (!a || !b || !p || from === to) continue;
      const r1 = a.getBoundingClientRect(), r2 = b.getBoundingClientRect();
      const dx = r1.left - r2.left, dy = r1.top - r2.top;
      if (!dx && !dy) continue;
      b.style.zIndex = 8;
      const anim = p.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'translate(0, 0)' }], { duration: ms, easing: 'cubic-bezier(.25, .8, .35, 1)' });
      anim.onfinish = anim.oncancel = () => { b.style.zIndex = ''; };
    }
  }

  window.Motion = { queue, dropped, clear, run };
})();
