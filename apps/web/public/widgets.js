// Shared small pieces for every signed-in page:
//   VoltaUI.mountBar()            MW balance (updates live), the bell with the inbox, a Feedback button
//   VoltaUI.report({ targetType, targetId, label })   opens the Report dialog for anything reportable
//   VoltaUI.feedback()            opens the Feedback dialog
//   VoltaUI.toast(text)
(() => {
  const api = async (path, body) => {
    const r = await fetch(path, body ? { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : { credentials: 'same-origin' });
    const data = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(data.error || 'Something went wrong. Try again.');
    return data;
  };
  const el = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstChild; };
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const ago = (iso) => { const s = (Date.now() - Date.parse(iso)) / 1000; return s < 60 ? 'just now' : s < 3600 ? `${Math.floor(s / 60)} min ago` : s < 86400 ? `${Math.floor(s / 3600)} h ago` : new Date(iso).toLocaleDateString(); };

  function toast(text) {
    const t = el(`<div class="vw-toast" role="status">${esc(text)}</div>`);
    document.body.appendChild(t);
    requestAnimationFrame(() => t.classList.add('show'));
    setTimeout(() => { t.classList.remove('show'); setTimeout(() => t.remove(), 400); }, 3200);
  }

  // ─── the bar ───
  function mountBar(me) {
    // the game page has its own top bar (#ap-bar); other signed-in pages get the small floating one
    let bar = document.getElementById('ap-bar'), mw, dot, live, num;
    if (bar) {
      mw = bar.querySelector('.ap-mw'); dot = bar.querySelector('.inbox-badge'); live = bar.querySelector('.live-dot'); num = bar.querySelector('#ap-coins');
      num.textContent = (me.club ? me.club.coins : 0).toLocaleString();
      dot.textContent = me.unread; dot.hidden = !me.unread;
    } else {
      bar = el(`<div class="vw-bar">
      <span class="vw-live" title="Live connection"></span>
      <button type="button" class="vw-chip vw-fb" aria-label="Feedback">Feedback</button>
      <span class="vw-chip vw-mw" title="Metaworks"><strong>${(me.club ? me.club.coins : 0).toLocaleString()}</strong> MW</span>
      <button type="button" class="vw-chip vw-bell" aria-label="Inbox">Inbox <span class="vw-dot" ${me.unread ? '' : 'hidden'}>${me.unread}</span></button>
    </div>`);
      document.body.appendChild(bar);
      mw = bar.querySelector('.vw-mw'); dot = bar.querySelector('.vw-dot'); live = bar.querySelector('.vw-live'); num = mw.querySelector('strong');
      bar.querySelector('.vw-fb').onclick = feedback;
    }
    let coins = me.club ? me.club.coins : 0;
    const setUnread = (n) => { const was = Number(dot.textContent) || 0; dot.textContent = n; dot.hidden = !n; if (n > was) { dot.classList.remove('pop'); void dot.offsetWidth; dot.classList.add('pop'); } };
    bar.querySelector('.vw-bell').onclick = () => togglePanel(setUnread);
    const float = (d) => {
      if (!d || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      const f = el(`<span class="ap-float ${d > 0 ? 'up' : 'down'}">${d > 0 ? '+' : '−'}${Math.abs(d).toLocaleString()}</span>`);
      mw.appendChild(f); setTimeout(() => f.remove(), 1300);
    };

    VoltaLive
      .on('status', (s) => live.classList.toggle('on', s.online))
      .on('coins', (e) => {
        mw.classList.remove('up', 'down');
        void mw.offsetWidth;
        mw.classList.add(e.coins >= coins ? 'up' : 'down');
        float(e.coins - coins);
        countTo(num, coins, e.coins);
        coins = e.coins;
        setTimeout(() => mw.classList.remove('up', 'down'), 1200);
      })
      .on('notification', (e) => { setUnread(e.unread); toast(e.notification.title); if (panel) loadPanel(setUnread); })
      .on('announce', (e) => toast(e.text))
      .on('resync', () => api('/api/me').then((m) => { setUnread(m.unread); if (m.club) { coins = m.club.coins; num.textContent = coins.toLocaleString(); } }).catch(() => {}))
      .connect();
  }

  function countTo(node, from, to) {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) { node.textContent = to.toLocaleString(); return; }
    const t0 = performance.now(), d = 700;
    const step = (t) => { const k = Math.min(1, (t - t0) / d); node.textContent = Math.round(from + (to - from) * (1 - (1 - k) ** 3)).toLocaleString(); if (k < 1) requestAnimationFrame(step); };
    requestAnimationFrame(step);
  }

  let panel = null;
  function togglePanel(setUnread) {
    if (panel) { panel.remove(); panel = null; return; }
    panel = el(`<section class="vw-panel" aria-label="Inbox"><header><strong>Inbox</strong><button type="button">Mark all read</button></header><div class="vw-list"><div class="vw-empty">Loading…</div></div></section>`);
    document.body.appendChild(panel);
    panel.querySelector('header button').onclick = () => api('/api/inbox/read', { all: true }).then((r) => { setUnread(r.unread); loadPanel(setUnread); }).catch((e) => toast(e.message));
    loadPanel(setUnread);
  }
  function loadPanel() {
    api('/api/inbox').then((d) => {
      if (!panel) return;
      panel.querySelector('.vw-list').innerHTML = d.items.length
        ? d.items.map((n) => { const to = route(n.link); return `<${to ? `a href="${esc(to)}"` : 'div'} class="vw-item ${n.read ? '' : 'unread'}" data-id="${esc(n.id)}"><b>${esc(n.title)}</b>${n.body ? `<p>${esc(n.body)}</p>` : ''}<time>${ago(n.createdAt)}</time></${to ? 'a' : 'div'}>`; }).join('')
        : '<div class="vw-empty">Nothing here yet.</div>';
    }).catch(() => {});
  }
  // Inbox links from the server ("/comps?tab=cup", "/play?match=…") open the matching game page.
  function route(link) {
    if (!link || typeof link !== 'string' || !link.startsWith('/') || link.startsWith('//')) return null;
    if (link.startsWith('/owner')) return link;
    const u = new URL(link, location.origin), [, page, sub] = u.pathname.split('/'), tab = u.searchParams.get('tab');
    let r = null;
    if (page === 'play') r = u.searchParams.has('challenge') ? 'friends' : 'play';
    else if (page === 'club') r = 'club' + (sub ? '/' + sub : '');
    else if (page === 'comps') r = 'comps' + ({ cup: '/cup', tourn: '/tournaments' }[tab] || '');
    else if (page === 'lounge') r = { friends: 'friends', groups: 'groups', offers: 'market/offers' }[tab] || 'lounge';
    else if (page === 'news' || page === 'plans') r = page;
    return r ? (location.pathname === '/game' ? '' : '/game') + '#/' + r : null;
  }
  document.addEventListener('click', (e) => {
    const a = panel && e.target.closest('.vw-item[data-id]');
    if (a && !a.classList.contains('read')) api('/api/inbox/read', { ids: [a.dataset.id] }).catch(() => {});
    if (a && a.tagName === 'A') { panel.remove(); panel = null; return; }
    if (panel && !panel.contains(e.target) && !e.target.closest('.vw-bell')) { panel.remove(); panel = null; }
  });

  addEventListener('hashchange', () => { if (panel) { panel.remove(); panel = null; } });

  // ─── dialogs ───
  function dialog({ title, sub, options, name, placeholder, required, submit, onSend }) {
    const d = el(`<dialog class="vw-dialog"><form class="vw-card" method="dialog">
      <h2>${esc(title)}</h2><p class="sub">${esc(sub)}</p>
      <div class="vw-opts" role="radiogroup">${options.map(([v, l], i) => `<label><input type="radio" name="${name}" value="${v}" ${i === 0 ? 'checked' : ''}><span>${esc(l)}</span></label>`).join('')}</div>
      <textarea name="text" maxlength="${name === 'reason' ? 500 : 2000}" placeholder="${esc(placeholder)}" ${required ? 'required minlength="5"' : ''}></textarea>
      <p class="vw-err" aria-live="polite"></p>
      <div class="vw-actions"><button type="button" class="no">Cancel</button><button type="submit" class="go">${esc(submit)}</button></div>
    </form></dialog>`);
    document.body.appendChild(d);
    const f = d.querySelector('form'), go = f.querySelector('.go'), err = f.querySelector('.vw-err');
    f.querySelector('.no').onclick = () => d.close();
    d.addEventListener('close', () => d.remove());
    f.onsubmit = async (e) => {
      e.preventDefault();
      go.disabled = true; err.textContent = '';
      try { await onSend(f.elements[name].value, f.elements.text.value.trim()); d.close(); } catch (x) { err.textContent = x.message; go.disabled = false; }
    };
    d.showModal();
  }

  function feedback() {
    dialog({
      title: 'Send feedback', sub: 'Found a bug or have an idea? We read every message.', name: 'kind',
      options: [['bug', 'Bug'], ['idea', 'Idea'], ['other', 'Other']], placeholder: 'What happened, or what would make Fourside better?', required: true, submit: 'Send',
      onSend: (kind, text) => api('/api/feedback', { kind, text, page: (location.pathname + location.hash).slice(0, 120) }).then(() => toast('Thanks! Feedback sent.')),
    });
  }

  function report({ targetType, targetId, label = 'this' }) {
    dialog({
      title: `Report ${label}`, sub: 'Our referee bot checks every report straight away. Your name is never shown.', name: 'reason',
      options: [['abuse', 'Abuse'], ['cheating', 'Cheating'], ['spam', 'Spam'], ['offensive_name', 'Offensive name'], ['other', 'Other']],
      placeholder: 'Anything else we should know? (optional)', required: false, submit: 'Report',
      onSend: (reason, note) => api('/api/reports', { targetType, targetId, reason, note: note || null }).then((r) => toast(r.message)),
    });
  }

  window.VoltaUI = { mountBar, feedback, report, toast, api };
})();
