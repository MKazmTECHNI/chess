// Piece artwork. G is a piece from checkers. Colours come from pieces.css.
(function () {
  const base = '<path d="M11 39h23v-3.5c0-1.5-1-2.5-2.5-2.5h-18c-1.5 0-2.5 1-2.5 2.5z"/>';
  const horse = '<path d="M14 33c0-7 7-9 7.5-14.5-3 1-4.5 3.5-7.5 4.5-2 .6-4-1.5-3.5-3.5.8-3 4-5.500 5.500-9.500l.5-5 4 3.500c9 0 13 7 13 15 0 4-1 6.500-1.500 9.500z"/><circle class="dot" cx="19" cy="13.5" r="1.3"/>';
  const ART = {
    P: '<path d="M16 33c0-5 3.5-6 4-11h5c.5 5 4 6 4 11z"/><path d="M16.5 22h12v-2.500h-12z"/><circle cx="22.5" cy="14" r="5.5"/>' + base,
    R: '<path d="M14.5 33l1.5-16h13l1.5 16z"/><path d="M12 7h5v3.5h3V7h5v3.5h3V7h5v7.5L30 17H15l-3-2.5z"/>' + base,
    N: horse + base,
    B: '<path d="M17 33c0-3 1.5-4 2-7h7c.5 3 2 4 2 7z"/><path d="M22.5 8c5 3.5 8 7.5 8 11.5 0 3.500-2.500 6.500-5 6.500h-6c-2.500 0-5-3-5-6.500 0-4 3-8 8-11.500z"/><path class="cut" d="M22.5 13v8M19 17h7"/><circle cx="22.5" cy="6.5" r="2.2"/>' + base,
    Q: '<path d="M14 33L8.5 13l7 7L17 9.5l5.5 9.5L28 9.5l1.5 10.5 7-7L31 33z"/><circle cx="8" cy="11" r="2.2"/><circle cx="17" cy="7.5" r="2.2"/><circle cx="28" cy="7.5" r="2.2"/><circle cx="37" cy="11" r="2.2"/>' + base,
    K: '<path d="M21 3h3v3h3v3h-3v5h-3V9h-3V6h3z"/><path d="M14.5 33L9.5 20c-1-4 2-7 6-7 3.5 0 5.5 1.5 7 4 1.500-2.500 3.500-4 7-4 4 0 7 3 6 7l-5 13z"/>' + base,
    A: '<g transform="translate(2.5 8.5) scale(.89 .78)">' + horse + '</g><path d="M14 10.5L11.5 2l5 3.5L20.500 1l4 4.500 5-3.500-2.500 8.500z"/>' + base,
    G: '<path d="M8 27v6c0 4 6.500 7 14.500 7S37 37 37 33v-6z"/><ellipse cx="22.5" cy="27" rx="14.5" ry="7"/><path d="M8 19v6c0 4 6.500 7 14.500 7S37 29 37 25v-6z"/><ellipse cx="22.5" cy="19" rx="14.5" ry="7"/><ellipse class="cut" cx="22.5" cy="19" rx="9" ry="4"/>',
  };
  const NAMES = { G: 'checkers piece', P: 'pawn', N: 'knight', B: 'bishop', R: 'rook', Q: 'queen', K: 'king', A: 'amazon' };
  window.Pieces = {
    NAMES,
    svg: p => `<svg class="pc ${p[0]}" viewBox="0 0 45 45" aria-hidden="true">${ART[p[1]]}</svg>`,
  };
})();
