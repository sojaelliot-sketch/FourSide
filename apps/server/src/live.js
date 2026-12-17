// The live channel: one WebSocket per open page, so the server can push things the
// moment they happen (coins, inbox, challenges, chat, match frames in later groups).
//
// Catch-up: every event to a player gets a number. A page that reconnects says the last
// number it saw and gets everything after it. If it was away too long, it's told to
// reload its data instead ("resync").
const { WebSocketServer } = require('ws');
const { readCookie, sameOrigin } = require('./http');

const KEEP_EVENTS = 200;          // per player, in memory
const PING_MS = 25_000;
const MAX_IN_PER_10S = 40;        // messages a page may send us

function createLive({ db, cookieName, path = '/live', log = console }) {
  const wss = new WebSocketServer({ noServer: true, maxPayload: 16 * 1024 });
  const sockets = new Map();      // accountId -> Set(ws)
  const history = new Map();      // accountId -> { seq, events: [] }
  const handlers = new Map();     // incoming message type -> fn({ account, ws, msg })
  const presence = [];            // fn(accountId, online) when a player's first page opens or last page closes

  function attach(server) {
    server.on('upgrade', async (req, socket, head) => {
      const url = new URL(req.url, 'http://localhost');
      if (url.pathname !== path || !sameOrigin(req)) return refuse(socket, 403);
      let account = null;
      try { account = await db.sessions.authenticate(readCookie(req, cookieName)); } catch { /* treated as signed out */ }
      if (!account) return refuse(socket, 401);
      wss.handleUpgrade(req, socket, head, (ws) => welcome(ws, account));
    });
  }

  function refuse(socket, code) {
    socket.write(`HTTP/1.1 ${code} ${code === 401 ? 'Unauthorized' : 'Forbidden'}\r\nConnection: close\r\n\r\n`);
    socket.destroy();
  }

  function welcome(ws, account) {
    const id = account.id;
    const first = !sockets.has(id);
    if (first) sockets.set(id, new Set());
    sockets.get(id).add(ws);
    if (first) tellPresence(id, true);
    ws.accountId = id;
    ws.alive = true;
    ws.inbox = [];
    ws.on('pong', () => { ws.alive = true; });
    ws.on('close', () => {
      const set = sockets.get(id);
      if (set) { set.delete(ws); if (!set.size) { sockets.delete(id); tellPresence(id, false); } }
    });
    ws.on('message', (raw) => {
      const now = Date.now();
      ws.inbox = ws.inbox.filter((t) => now - t < 10_000);
      if (ws.inbox.length >= MAX_IN_PER_10S) return;   // too chatty: ignore
      ws.inbox.push(now);
      let msg;
      try { msg = JSON.parse(String(raw)); } catch { return; }
      if (!msg || typeof msg.t !== 'string') return;
      if (msg.t === 'hello') return catchUp(ws, Number(msg.since) || 0);
      const fn = handlers.get(msg.t);
      if (fn) Promise.resolve(fn({ account: db.accounts.getAccount(id), ws, msg })).catch((err) => log.error('[live]', msg.t, err));
    });
    sendRaw(ws, { t: 'ready', seq: (history.get(id) || { seq: 0 }).seq });
  }

  function tellPresence(id, online) { for (const fn of presence) { try { fn(id, online); } catch (e) { log.error('[live] presence', e); } } }

  function catchUp(ws, since) {
    const h = history.get(ws.accountId);
    if (!h || since >= h.seq) return sendRaw(ws, { t: 'caught_up', seq: h ? h.seq : 0 });
    const missed = h.events.filter((e) => e.seq > since);
    if (!missed.length || missed[0].seq > since + 1) return sendRaw(ws, { t: 'resync', seq: h.seq });   // gap: reload data
    for (const e of missed) sendRaw(ws, e);
    sendRaw(ws, { t: 'caught_up', seq: h.seq });
  }

  function sendRaw(ws, obj) { if (ws.readyState === 1) ws.send(JSON.stringify(obj)); }

  /** Push an event to every open page of one player. Kept for catch-up. */
  function toAccount(accountId, event) {
    if (!accountId) return;
    const h = history.get(accountId) || { seq: 0, events: [] };
    const e = { ...event, seq: ++h.seq, at: Date.now() };
    h.events.push(e);
    if (h.events.length > KEEP_EVENTS) h.events.splice(0, h.events.length - KEEP_EVENTS);
    history.set(accountId, h);
    for (const ws of sockets.get(accountId) || []) sendRaw(ws, e);
  }

  /** Push to one player's open pages without keeping it (match frames: only the newest matters). */
  function send(accountId, event) { for (const ws of sockets.get(accountId) || []) sendRaw(ws, event); }

  /** Push to everyone online (not kept for catch-up): live events, announcements. */
  function broadcast(event) { for (const set of sockets.values()) for (const ws of set) sendRaw(ws, { ...event, at: Date.now() }); }

  const ping = setInterval(() => {
    for (const ws of wss.clients) {
      if (!ws.alive) { ws.terminate(); continue; }
      ws.alive = false;
      ws.ping();
    }
  }, PING_MS);
  ping.unref();

  // Push saved changes automatically: coin balances and new inbox items.
  const stopWatching = db.store.onCommit((changes) => {
    for (const c of changes.clubs || []) {
      if (!c.removed && c.accountId) toAccount(c.accountId, { t: 'coins', clubId: c.id, coins: c.coins });
    }
    for (const n of changes.notifications || []) {
      if (n.removed || n.readAt) continue;
      toAccount(n.accountId, { t: 'notification', notification: { id: n.id, kind: n.kind, title: n.title, body: n.body, link: n.link || null, createdAt: n.createdAt }, unread: db.notifications.unreadCount(n.accountId) });
    }
    for (const a of changes.accounts || []) {
      if (!a.removed && a.status === 'suspended') for (const ws of sockets.get(a.id) || []) ws.close(4003, 'suspended');
    }
  });

  const virtual = new Set();
  return {
    attach, toAccount, send, broadcast,
    on: (type, fn) => handlers.set(type, fn),
    onPresence: (fn) => presence.push(fn),
    isOnline: (accountId) => sockets.has(accountId) || virtual.has(accountId),
    /** AI managers have no page open: they say when they're "on" (in a session), so they show online like a person. */
    setVirtual: (accountId, on) => { if (on) virtual.add(accountId); else virtual.delete(accountId); },
    hasSocket: (accountId) => sockets.has(accountId),
    onlineCount: () => sockets.size,
    connectionCount: () => wss.clients.size,
    close() { clearInterval(ping); stopWatching(); for (const ws of wss.clients) ws.terminate(); wss.close(); },
  };
}

module.exports = { createLive };
