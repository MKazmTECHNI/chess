// Two browsers talking directly over WebRTC. PeerJS's free public service only
// introduces them (or relays encrypted traffic if a direct path is blocked).
// The host keeps the room; the guest can drop out and come back with the same link.
(function () {
  const PREFIX = 'chessbut-';
  const hex = n => [...crypto.getRandomValues(new Uint8Array(n))].map(x => x.toString(16).padStart(2, '0')).join('');
  const sha256 = async text => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));

  // Leave room empty to host. on = { ready(room), open(), data(msg), lost(), fail(text) }
  function connect(room, on) {
    const host = !room;
    let peer, conn = null, live = false, dead = false, guest = null, timer, started = Date.now();
    if (host) room = hex(10);

    // Remembered per tab, so a reload gets the same seat back.
    let key = '';
    if (!host) {
      try { key = sessionStorage.getItem('seat-' + room) || ''; } catch {}
      key = key || hex(10);
      try { sessionStorage.setItem('seat-' + room, key); } catch {}
    }

    function close() {
      if (dead) return;
      dead = true; live = false;
      clearTimeout(timer);
      removeEventListener('pagehide', close);
      document.removeEventListener('visibilitychange', wake);
      peer.destroy();
    }
    function fail(text) { if (!dead) { close(); on.fail(text); } }

    function use(c) {
      const old = conn;
      conn = c; live = true;
      if (old && old !== c) old.close();
      on.open();
    }
    function dropped(c) {
      if (dead || c !== conn) return;
      const was = live;
      conn = null; live = false;
      if (was) { started = Date.now(); on.lost(); }
      if (!host) retry(was ? 500 : 3000);
    }
    function listen(c) {
      c.on('data', m => { if (!dead && live && c === conn && m && typeof m === 'object') on.data(m); });
      c.on('close', () => dropped(c));
      c.on('error', () => dropped(c));
    }

    // Guest side: keep dialling until the host answers.
    function retry(ms) {
      clearTimeout(timer);
      if (Date.now() - started > 120000) return fail("Couldn't reach your friend. Ask them to keep the game open, then try again. If it keeps failing, switch network or turn off your VPN.");
      timer = setTimeout(dial, ms);
    }
    function dial() {
      if (dead || live) return;
      if (peer.disconnected) { wake(); return retry(2000); }
      const old = conn, c = peer.connect(PREFIX + room, { serialization: 'json', reliable: true, metadata: { key } });
      if (!c) return retry(3000);
      conn = c;
      if (old) old.close();
      listen(c);
      c.on('open', () => { if (c === conn && !live) { clearTimeout(timer); use(c); } });
      retry(15000);
    }
    function wake() { // phones cut the line while you are in another app
      if (!dead && !document.hidden && peer.disconnected && !peer.destroyed) try { peer.reconnect(); } catch {}
    }

    let ready = false;
    peer = host ? new Peer(PREFIX + room) : new Peer();
    peer.on('open', () => {
      if (ready) return;
      ready = true;
      if (host) on.ready(room); else dial();
    });
    peer.on('connection', c => {
      if (!host) return c.close();
      c.on('open', () => {
        if (dead) return;
        const k = String(c.metadata && c.metadata.key);
        if (guest && guest !== k) { c.send({ t: 'full' }); setTimeout(() => c.close(), 1000); return; }
        guest = k;
        listen(c);
        use(c);
      });
    });
    peer.on('disconnected', () => { if (!dead) setTimeout(wake, 2000); });
    peer.on('error', e => {
      if (dead) return;
      if (e.type === 'peer-unavailable') { if (!live) retry(3000); }
      else if (e.type === 'browser-incompatible') fail("This browser can't play online.");
      else if (!ready) fail("Couldn't reach the matchmaking service. Check your connection and try again.");
      else if (peer.destroyed && !live) fail('The connection was lost.');
    });
    addEventListener('pagehide', close);
    document.addEventListener('visibilitychange', wake);
    return { host, close, fail, send: m => { if (live) conn.send(m); } };
  }
  window.Net = { connect, hex, sha256 };
})();
