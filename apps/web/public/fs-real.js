// the saved site theme, before the page draws (no flash of the classic look)
try { const t = localStorage.getItem('fs.theme'); if (t && t !== 'classic') document.documentElement.dataset.theme = t; } catch (e) { /* private mode */ }
// FS_REAL: what the Fourside page (built from design/source/main) uses on the real site.
// The page's logic checks REAL: when it is set, data comes from the server instead of the samples.
//   REAL.api(path[, body])   GET, or POST with a JSON body (a 401 sends you to the login page)
//   REAL.live({ type: fn })  live events (coins, notification ...); returns a function that stops them
//   REAL.route(link)         a server link (/comps?tab=cup) as the page's state ({ page, tab ... })
//   REAL.badgeIn(b, base)    a badge from the server in the page's badge shape
//   REAL.toast(text), REAL.feedback(), REAL.report({...}), REAL.ago(iso), REAL.icon(notification)
(() => {
  'use strict';
  const key = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now() + '-' + Math.random().toString(36).slice(2));

  async function api(path, body, { idem = false } = {}) {
    const opt = body === undefined ? { credentials: 'same-origin' }
      : { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', ...(idem ? { 'Idempotency-Key': key() } : {}) }, body: JSON.stringify(body || {}) };
    let r;
    // never wait forever: a request that hangs is given up after 30 s (a Study needs up to 15 s), so buttons free up again
    const ctl = window.AbortController ? new AbortController() : null, tm = ctl ? setTimeout(() => ctl.abort(), 30_000) : null;
    if (ctl) opt.signal = ctl.signal;
    if (opt.body && opt.body.length < 60000) opt.keepalive = true;   // finishes even if the page is closed or refreshed
    try { r = await fetch(path, opt); } catch (e) { throw new Error(e && e.name === 'AbortError' ? 'The server is taking too long. Try again in a moment.' : 'No connection. Check your internet and try again.'); } finally { if (tm) clearTimeout(tm); }
    if (r.status === 401) { location.replace('/login'); throw new Error('Signed out.'); }
    const data = await r.json().catch(() => ({}));
    if (!r.ok) { const e = new Error(data.error || 'Something went wrong. Try again.'); e.code = data.code; e.status = r.status; if (data.code === 'not_enough_coins') { try { window.dispatchEvent(new CustomEvent('fs:nomw', { detail: e.message })); } catch (x) { /* old browser */ } } throw e; }
    return data;
  }

  // any error a tap causes is caught here: the player gets a short note instead of a page that stops working
  let lastNote = 0;
  const oops = (e) => { try { console.error('[fourside]', e); if (Date.now() - lastNote > 4000 && window.VoltaUI) { lastNote = Date.now(); window.VoltaUI.toast('Something went wrong there. Try again.'); } } catch (x) { /* never throw from here */ } };
  window.addEventListener('error', (ev) => { if (ev && ev.error) oops(ev.error); });
  window.addEventListener('unhandledrejection', (ev) => { const r = ev && ev.reason; if (r && /Signed out/.test(r.message || '')) return; oops(r); });

  let connected = false;
  function live(map) {
    let on = true;
    for (const [type, fn] of Object.entries(map)) window.VoltaLive.on(type, (e) => { if (on) fn(e); });
    if (!connected) { connected = true; window.VoltaLive.connect(); }
    return () => { on = false; };
  }

  // server links ("/comps?tab=cup", "/play?match=…") → the page's own state
  const PAGE = { play: 'play', club: 'club', comps: 'comps', competitions: 'comps', transfers: 'transfers', market: 'transfers', news: 'news', lounge: 'lounge', leaderboard: 'leaders', plans: 'plans' };
  function route(link) {
    if (!link || typeof link !== 'string' || !link.startsWith('/') || link.startsWith('//')) return null;
    if (link.startsWith('/owner') || link.startsWith('/s/')) return { href: link };
    const u = new URL(link, location.origin), [, p, sub] = u.pathname.split('/'), tab = u.searchParams.get('tab');
    const page = PAGE[p];
    if (!page) return null;
    if (page === 'club') return { page, tab: sub === 'finances' ? 'money' : sub || 'overview' };
    if (page === 'lounge') return { page, lgTab: { friends: 'friends', groups: 'groups', offers: 'offers', chat: 'chat', auctions: 'auctions' }[tab] || 'chat' };
    if (page === 'comps') return { page, cpTab: { cup: 'cup', tourn: 'tourn' }[tab] || 'division' };
    if (p === 'market') return { page, tfTab: { offers: 'market', sell: 'sell', packs: 'packs', shop: 'shop' }[tab] || 'market' };
    return { page };
  }

  // the server keeps c1/c2/c3/est; the page's badge calls the third colour "trim" and the year "year"
  function badgeIn(b, base = {}) {
    return { ...base, shape: b.shape, pattern: b.pattern, emblem: b.emblem || 'none', c1: b.c1, c2: b.c2, trim: b.c3 || b.c1, letters: b.letters || '', font: b.font || 'modern', layout: b.layout || 'letters-emblem', outline: b.outline || 'none', stars: b.stars || 0, year: b.est ? String(b.est) : '', ribbon: !!b.est };
  }
  function badgeOut(d) {
    return { shape: d.shape, pattern: d.pattern, emblem: d.emblem, c1: d.c1, c2: d.c2, c3: d.trim, letters: d.letters, font: d.font, layout: d.layout, outline: d.outline, stars: d.stars, est: d.ribbon && d.year ? Number(d.year) : null };
  }

  const ago = (iso) => {
    if (!iso) return '';
    const s = (Date.now() - Date.parse(iso)) / 1000;
    if (s < 60) return 'Now';
    if (s < 3600) return Math.floor(s / 60) + ' min ago';
    const d = new Date(iso), today = new Date();
    if (d.toDateString() === today.toDateString()) return d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    if (s < 172800) return 'Yesterday';
    return d.toLocaleDateString([], { day: 'numeric', month: 'short' });
  };
  // which of the inbox's icons (its ICONS keys) fits a notification
  function icon(n) {
    const t = ((n.kind || n.type || '') + ' ' + (n.link || '') + ' ' + (n.title || '')).toLowerCase();
    const P = { ball: 'ball', gift: 'gift', tag: 'tag', bolt: 'bolt', swords: 'swords', person: 'person', coins: 'coins' };
    if (/challeng|shootout/.test(t)) return P.swords;
    if (/friend|invite/.test(t)) return P.person;
    if (/offer|market|sold|listing|auction|bid/.test(t)) return P.coins;
    if (/gift|reward|spin|daily|prize|drop/.test(t)) return P.gift;
    if (/match|league|cup|fixture|play|\bwon\b|\blost\b|\bdrew\b|sent off/.test(t)) return P.ball;
    if (/event|golden|flash|quiz|news/.test(t)) return P.bolt;
    return P.tag;
  }

  const toast = (t) => { if (window.FSfx) window.FSfx(/did not|not sent|failed|can't|cannot|need/i.test(String(t)) ? 'error' : 'notify'); return window.VoltaUI && window.VoltaUI.toast(t); };

  window.FS_REAL = {
    api, live, route, badgeIn, badgeOut, ago, icon, toast,
    feedback: () => window.VoltaUI && window.VoltaUI.feedback(),
    report: (o) => window.VoltaUI && window.VoltaUI.report(o),
  };

  // music starts after the first tap (browsers only allow sound after the player touches the page)
  document.addEventListener('pointerdown', () => window.VoltaMusic && window.VoltaMusic.start(), { once: true });
})();
