// VoltaLive: the page's end of the live channel. Reconnects by itself (waiting a bit
// longer each time) and catches up on anything it missed while away.
//
//   VoltaLive.on('coins', (e) => ...); VoltaLive.on('notification', (e) => ...);
//   VoltaLive.on('resync', () => reload your data); VoltaLive.connect();
(() => {
  const handlers = {};
  let ws = null, lastSeq = 0, tries = 0, stopped = false, timer = null;

  function emit(type, e) { (handlers[type] || []).forEach((fn) => { try { fn(e); } catch (err) { console.error(err); } }); }

  function connect() {
    stopped = false;
    const url = (location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/live';
    ws = new WebSocket(url);
    ws.onopen = () => { tries = 0; emit('status', { online: true }); };
    ws.onmessage = (m) => {
      let e; try { e = JSON.parse(m.data); } catch { return; }
      if (e.t === 'ready') { ws.send(JSON.stringify({ t: 'hello', since: lastSeq })); if (!lastSeq) lastSeq = e.seq; return; }
      if (e.t === 'resync') { lastSeq = e.seq; return emit('resync', e); }
      if (e.t === 'caught_up') return;
      if (e.seq) { if (e.seq <= lastSeq) return; lastSeq = e.seq; }
      emit(e.t, e);
    };
    ws.onclose = (ev) => {
      emit('status', { online: false });
      if (stopped || ev.code === 4003) return;            // signed out or suspended: don't retry
      const wait = Math.min(30000, 1000 * 2 ** tries++) + Math.random() * 500;
      timer = setTimeout(connect, wait);
    };
  }

  window.VoltaLive = {
    connect,
    on(type, fn) { (handlers[type] = handlers[type] || []).push(fn); return this; },
    send(obj) { if (ws && ws.readyState === 1) ws.send(JSON.stringify(obj)); },
    stop() { stopped = true; clearTimeout(timer); if (ws) ws.close(); },
  };
  // Back online after the phone slept: reconnect straight away.
  window.addEventListener('online', () => { if (ws && ws.readyState > 1 && !stopped) { clearTimeout(timer); connect(); } });
})();
