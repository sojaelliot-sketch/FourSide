// Fourside pages: the small toolkit every game page uses, and the router that swaps the game menu
// for a full page (#/play, #/club, #/market ...). Each page registers itself with FS.page(name, {...}).
(() => {
  'use strict';
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmt = (n) => (n == null || Number.isNaN(Number(n)) ? '–' : Number(n).toLocaleString('en'));
  const nth = (n) => n + ([, 'st', 'nd', 'rd'][(n % 100 >> 3 ^ 1) && n % 10] || 'th');
  const ago = (iso) => { if (!iso) return ''; const s = (Date.now() - Date.parse(iso)) / 1000; return s < 45 ? 'just now' : s < 3600 ? `${Math.round(s / 60)} min ago` : s < 86400 ? `${Math.round(s / 3600)} h ago` : new Date(iso).toLocaleDateString([], { day: 'numeric', month: 'short' }); };
  const left = (ms) => { if (ms <= 0) return 'ended'; const m = Math.floor(ms / 60000); return m < 60 ? `${m} min` : m < 1440 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${Math.floor(m / 1440)} d ${Math.floor((m % 1440) / 60)} h`; };
  const key = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now() + '-' + Math.random().toString(36).slice(2));

  /** GET or POST to the server. A POST with { idem: true } carries a one-time key so a double tap only counts once. */
  async function api(path, body, { idem = false } = {}) {
    const opt = body === undefined ? { credentials: 'same-origin' }
      : { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', ...(idem ? { 'Idempotency-Key': key() } : {}) }, body: JSON.stringify(body || {}) };
    let r;
    try { r = await fetch(path, opt); } catch { throw new Error('No connection. Check your internet and try again.'); }
    if (r.status === 401) { location.replace('/login'); throw new Error('Signed out.'); }
    const data = await r.json().catch(() => ({}));
    if (!r.ok) { const e = new Error(data.error || 'Something went wrong. Try again.'); e.code = data.code; e.status = r.status; throw e; }
    return data;
  }
  const toast = (t) => (window.VoltaUI ? VoltaUI.toast(t) : alert(t));

  /** A button that does one thing: disables itself while working, shows the error as a toast. */
  async function act(btn, fn, okText) {
    if (btn && btn.disabled) return;
    const was = btn ? btn.innerHTML : '';
    if (btn) { btn.disabled = true; btn.setAttribute('aria-busy', 'true'); }
    try { const r = await fn(); if (okText) toast(typeof okText === 'function' ? okText(r) : okText); return r; }
    catch (e) { toast(e.message); return null; }
    finally { if (btn && btn.isConnected) { btn.disabled = false; btn.removeAttribute('aria-busy'); btn.innerHTML = was; } }
  }

  function confirmBox({ title, text, yes = 'Yes', no = 'Cancel', danger = false }) {
    return new Promise((resolve) => {
      const d = document.createElement('dialog');
      d.className = 'fs-confirm';
      d.innerHTML = `<form method="dialog"><h2>${esc(title)}</h2>${text ? `<p>${esc(text)}</p>` : ''}<div class="fs-actions"><button value="no" class="fs-btn">${esc(no)}</button><button value="yes" class="fs-btn ${danger ? 'fs-danger' : 'fs-go'}">${esc(yes)}</button></div></form>`;
      document.body.appendChild(d);
      d.addEventListener('close', () => { resolve(d.returnValue === 'yes'); d.remove(); });
      d.showModal();
    });
  }
  function askText({ title, text, value = '', max = 40, yes = 'Save', placeholder = '' }) {
    return new Promise((resolve) => {
      const d = document.createElement('dialog');
      d.className = 'fs-confirm';
      d.innerHTML = `<form method="dialog"><h2>${esc(title)}</h2>${text ? `<p>${esc(text)}</p>` : ''}<input class="fs-input" name="v" maxlength="${max}" value="${esc(value)}" placeholder="${esc(placeholder)}" autocomplete="off"><div class="fs-actions"><button value="no" class="fs-btn" formnovalidate>Cancel</button><button value="yes" class="fs-btn fs-go">${esc(yes)}</button></div></form>`;
      document.body.appendChild(d);
      d.addEventListener('close', () => { resolve(d.returnValue === 'yes' ? d.querySelector('input').value.trim() : null); d.remove(); });
      d.showModal(); d.querySelector('input').select();
    });
  }

  // ─── small pieces of markup ───
  const RAR = { Common: 'c', Rare: 'r', Elite: 'e', Legendary: 'l' };
  const playerRow = (p, extra = '') => `<div class="fs-row fs-player" data-player="${esc(p.id || p.playerId)}">
      <span class="fs-ovr fs-r-${RAR[p.rarity] || 'c'}">${fmt(p.ovr)}</span>
      <span class="fs-grow"><b>${esc(p.name)}${p.captain ? ' <span class="fs-c">C</span>' : ''}</b><small>${esc(p.pos)} · ${esc(p.rarity || '')}${p.age ? ` · ${p.age}` : ''}${p.injuredUntil ? ' · <span class="fs-bad">injured</span>' : ''}${p.suspended ? ' · <span class="fs-bad">suspended</span>' : ''}${(p.playstyles || []).length ? ` · ${p.playstyles.length} PlayStyle${p.playstyles.length > 1 ? 's' : ''}` : ''}</small></span>${extra}</div>`;
  const tabs = (list, cur, attr = 'data-tab') => `<div class="fs-tabs" role="tablist">${list.map(([k, l]) => `<button type="button" role="tab" ${attr}="${k}" aria-selected="${k === cur}">${esc(l)}</button>`).join('')}</div>`;
  const empty = (t) => `<p class="fs-empty">${esc(t)}</p>`;
  const stat = (k, v, sub = '') => `<div class="fs-stat"><dt>${esc(k)}</dt><dd>${v}</dd>${sub ? `<small>${sub}</small>` : ''}</div>`;

  // ─── router: #/page/arg ... with a fade between pages ───
  const pages = {};
  let current = null, cleanup = null, token = 0, lastHash = null;
  function page(name, def) { pages[name] = def; }
  function go(path) { location.hash = path ? '#/' + path : ''; }
  async function route() {
    const h = location.hash.replace(/^#\/?/, '');
    const [name, ...rest] = h.split('/');
    if (!name || !pages[name]) { history.replaceState(null, '', '#/club/overview'); return route(); }
    const my = ++token;
    if (cleanup) { try { cleanup(); } catch { /* page gone */ } cleanup = null; }
    const samePage = current === name, refresh = h === lastHash;
    lastHash = h;
    current = name;
    const def = pages[name], args = rest.map(decodeURIComponent);
    if (window.FS.onRoute) window.FS.onRoute(name, args, def);
    $('#view-title').textContent = def.title;
    document.title = `Fourside · ${def.title}`;
    const body = $('#view-body'), M = window.FSMotion;
    if (M && !refresh) await M.leave(body);
    if (my !== token) return;
    if (!refresh) body.innerHTML = M ? M.skeleton() : '<div class="fs-loading" aria-busy="true"><span></span><span></span><span></span></div>';
    if (!samePage) window.scrollTo({ top: 0 });
    try { const c = await def.render(body, args); if (my === token) cleanup = c || null; else if (c) c(); }
    catch (e) { if (my === token) { body.innerHTML = `<div class="fs-card">${empty(e.message || 'Couldn\'t load this page.')}<button class="fs-btn" data-reload>Try again</button></div>`; const rb = body.querySelector('[data-reload]'); if (rb) rb.addEventListener('click', () => location.reload()); } }
    if (my !== token) return;
    if (M && !refresh) { M.enter(body); M.animate(body); }
    body.focus({ preventScroll: true });
  }
  window.addEventListener('hashchange', route);
  const isOn = (name) => current === name;

  window.FS = { state: {}, $, $$, esc, fmt, nth, ago, left, api, act, toast, confirm: confirmBox, askText, playerRow, tabs, empty, stat, page, go, route, isOn, RAR };
})();
