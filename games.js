// The games on the front page. To add one, add an entry to the list at the bottom.
(function () {
  // A piece inside a 100x100 scene: x and y are its top left corner, k its size.
  const pc = (p, x, y, k) => `<g class="pc ${p[0]}" transform="translate(${x} ${y}) scale(${k / 45})">${Pieces.svg(p).replace(/^<svg[^>]*>|<\/svg>$/g, '')}</g>`;

  function wheel() { // the gambling ring, with the light running round it
    const spots = [], C = ['#d42b3a', '#ffd23f', '#d42b3a', '#8fe0d0', '#ff9d5c', '#d42b3a', '#ffd23f', '#fff'];
    for (let i = 0; i < 5; i++) spots.push([i, 0]);
    for (let i = 1; i < 5; i++) spots.push([4, i]);
    for (let i = 3; i >= 0; i--) spots.push([i, 4]);
    for (let i = 3; i > 0; i--) spots.push([0, i]);
    return spots.map(([x, y], i) => `<rect class="lamp" style="animation-delay:${(i * .15 - 2.4).toFixed(2)}s" x="${11 + x * 16}" y="${11 + y * 16}" width="14" height="14" fill="${C[i % 8]}"/>`).join('')
      + `<g class="rattle">${pc('wQ', 30, 29, 40)}</g>`;
  }

  function factory() { // ingots go in, pawns come out
    const items = f => [-50, -25, 0, 25, 50, 75].map(f).join('');
    const teeth = [0, 45, 90, 135].map(a => `<rect x="-3" y="-13" width="6" height="26" transform="rotate(${a})"/>`).join('');
    return `<clipPath id="in"><rect width="50" height="100"/></clipPath><clipPath id="out"><rect x="50" width="50" height="100"/></clipPath>
      <g fill="#ffe3c2">${[0, 1, 2].map(i => `<circle class="puff" style="animation-delay:-${i}s" cx="61" cy="20" r="5"/>`).join('')}</g>
      <g clip-path="url(#in)"><g class="belt">${items(x => `<path d="M${x + 5} 78l3-10h9l3 10z" fill="#ffb02e" stroke="#3a1406" stroke-width="1.5"/>`)}</g></g>
      <g clip-path="url(#out)"><g class="belt">${items(x => pc('wP', x, 55.5, 26))}</g></g>
      <path d="M55 40V20h12v20z" fill="#3a1406"/><path d="M30 82V40h40v42z" fill="#3a1406"/>
      <g transform="translate(50 59)" fill="#ffb02e"><g class="gear">${teeth}<circle r="9.500"/><circle r="4" fill="#3a1406"/></g></g>
      <path d="M0 78h100v8H0z" fill="#3a1406"/><path class="tread" d="M-10 82h120" stroke="#ffb02e" stroke-width="2" stroke-dasharray="6 6.5"/>`;
  }

  function parliament() { // the pieces vote, and don't agree
    const sign = (x, y, yes, d) => `<g class="vote" style="animation-delay:${d}s"><path d="M${x} ${y}v34" stroke="#f3e3b3" stroke-width="3"/><circle cx="${x}" cy="${y}" r="10" fill="${yes ? '#fff' : '#e0314b'}"/><path d="${yes ? `M${x - 5} ${y}l4 4 6-8` : `M${x - 4} ${y - 4}l8 8m0-8l-8 8`}" fill="none" stroke="${yes ? '#0f5c3a' : '#fff'}" stroke-width="3"/></g>`;
    return sign(27, 25, 1, 0) + sign(59, 17, 0, -2.7) + sign(89, 27, 0, -1.4)
      + pc('wN', -1, 44, 38) + pc('wK', 27, 36, 44) + pc('wP', 62, 46, 36)
      + '<path d="M0 76h100v24H0z" fill="#7a4a21"/><path d="M0 76h100v4H0z" fill="#a8692f"/><path d="M12 86h20v14H12zM40 86h20v14H40zM68 86h20v14H68z" fill="#5f3817"/>';
  }

  function silo() { // the missile peeks out while both sides lean in
    return `<path d="M0 74h100v26H0z" fill="#2a3016"/><path d="M28 74h44v8H28z" fill="#ffcc1f"/><path d="M28 74l8 8h8l-8-8zM44 74l8 8h8l-8-8zM60 74l8 8h4v-4l-4-4z" fill="#1e2410"/>
      <g class="rise"><path d="M50 14c7 7 9 16 9 26v34H41V40c0-10 2-19 9-26z" fill="#efe8c8" stroke="#1e2410" stroke-width="2.5"/><path d="M41 58l-8 12v4h8zM59 58l8 12v4h-8z" fill="#e0401e" stroke="#1e2410" stroke-width="2.5"/>
      <circle cx="50" cy="42" r="6" fill="#ffcc1f" stroke="#1e2410" stroke-width="2"/><circle cx="50" cy="42" r="1.6" fill="#1e2410"/></g>
      <circle class="siren" cx="50" cy="8" r="5" fill="#e0401e"/>
      <g class="lean">${pc('wN', 2, 40, 34)}</g><g class="lean2">${pc('bP', 66, 42, 32)}</g>`;
  }

  function office() { // a robot takes the desk; the pawn leaves with its box
    return `<path d="M0 80h100v20H0z" fill="#0f0d22"/><path d="M8 62h52v6H8z" fill="#c9c4ea"/><path d="M12 68h4v12h-4zM52 68h4v12h-4z" fill="#c9c4ea"/>
      <rect x="18" y="44" width="30" height="18" rx="2" fill="#22d3ee" stroke="#0f0d22" stroke-width="2"/><path d="M33 62v-4" stroke="#0f0d22" stroke-width="2"/>
      <g><rect x="22" y="14" width="22" height="20" rx="5" fill="#ecebf6" stroke="#0f0d22" stroke-width="2"/><rect x="25" y="20" width="16" height="6" rx="3" fill="#22d3ee" stroke="#0f0d22" stroke-width="1.5"/>
      <path d="M33 14V7" stroke="#0f0d22" stroke-width="2"/><circle class="siren" cx="33" cy="6" r="3" fill="#ff4d6d"/><path d="M26 34h14v10H26z" fill="#ecebf6" stroke="#0f0d22" stroke-width="2"/></g>
      <g class="walk" transform="translate(62 52)">${pc('wP', 0, 0, 30)}<path d="M4 20h20v12H4z" fill="#c89b5f" stroke="#0f0d22" stroke-width="1.5"/></g>`;
  }

  // but:    finishes the sentence "Chess, but"
  // href:   the game's page. Leave it out until the game is playable.
  // main:   the square's colour. light and dark: the board's colours while it's picked.
  window.GAMES = [
    { but: 'you can gamble a piece', href: 'gamble/index.html', main: '#1c45a3', light: '#f1f4fb', dark: '#c3cee9', scene: wheel },
    { but: 'it gets political', href: 'politics/index.html', main: '#0f5c3a', light: '#eaf7ec', dark: '#b4dcbf', scene: parliament },
    { but: 'there’s an inconspicuous thermonuclear missile', href: 'nuke/index.html', main: '#3b4320', light: '#f3efd8', dark: '#cfc795', scene: silo },
    { but: 'AI steals your job', href: 'ai/index.html', main: '#17142e', light: '#ecebf6', dark: '#b5b0d6', scene: office },
    { but: 'there’s an industrial revolution', main: '#b5410f', light: '#fff0dd', dark: '#f8c694', scene: factory },
  ];
})();
