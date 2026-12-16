// Plans (what each plan gives, buying, redeem codes, payment history) and Settings (password,
// music, invite link, retire the club, log out).
(() => {
  'use strict';
  const { esc, fmt, api, act, toast, empty, page } = FS;
  // what each plan gives (the server checks all of this; this table is only to read)
  const ROWS = [
    ['Monthly MW', ['–', '1,000', '3,000', '8,000']],
    ['Daily reward bonus', ['–', '+10%', '+20%', '+30%']],
    ['Spins a day', ['1', '2', '3', '4']],
    ['Training sessions a day', ['3', '4', '5', '6']],
    ['Market listings', ['8', '12', '16', '24']],
    ['Study opponent a day', ['3', '5', '8', 'Unlimited']],
    ['Shop discount', ['–', '–', '5%', '10%']],
    ['Plan C and extra squads', ['One try', '✓', '✓', '✓']],
    ['Full kit and badge designer', ['One try', '✓', '✓', '✓']],
    ['Auctions', ['One try', 'One try', '✓', '✓']],
    ['Match look (ball, celebration)', ['One try', 'One try', '✓', '✓']],
    ['Host tournaments, own 3 groups', ['–', '–', '–', '✓']],
    ['Free Study plans, Legendary styles', ['–', '–', '–', '✓']],
  ];
  const PLAN = ['Free', 'Club', 'Pro', 'Legend'];

  page('plans', {
    title: 'Plans',
    async render(el) {
      const [sh, hist] = await Promise.all([api('/api/pay/shop'), api('/api/pay/history').catch(() => null)]);
      const cur = sh.plan.tier;
      el.innerHTML = `${cur ? `<div class="fs-card"><p>You're on <b>${esc(sh.plan.name)}</b>${sh.plan.until ? ` until ${new Date(sh.plan.until).toLocaleDateString([], { day: 'numeric', month: 'long', year: 'numeric' })}` : ''}. Plans don't renew by themselves: we remind you 3 days before the end.</p></div>` : ''}
        ${!sh.open ? '<div class="fs-card fs-soft"><p><b>Payments open soon.</b> Everything in the game is free to play meanwhile, and codes still work below.</p></div>' : ''}
        <div class="fs-card"><h2>Plans</h2><p class="fs-muted">Normal play is free for everyone. A plan adds more of everything.</p>
          <div class="fs-scroll"><table class="fs-table fs-plans"><thead><tr><th></th>${PLAN.map((n, i) => `<th class="${i === cur ? 'me' : ''}">${n}${i === 2 ? '<small>Most picked</small>' : ''}</th>`).join('')}</tr></thead><tbody>
          ${ROWS.map(([k, v]) => `<tr><td>${esc(k)}</td>${v.map((x, i) => `<td class="${i === cur ? 'me' : ''}">${esc(x)}</td>`).join('')}</tr>`).join('')}
          <tr><td>Price</td><td class="${cur === 0 ? 'me' : ''}">Free</td>${sh.plans.map((p) => `<td class="${p.tier === cur ? 'me' : ''}"><button class="fs-btn fs-small fs-go" data-buy="plan:${p.tier}:month" ${sh.open && p.monthText ? '' : 'disabled'}>${esc(p.monthText || '–')} / month</button><button class="fs-btn fs-small" data-buy="plan:${p.tier}:year" ${sh.open && p.yearText ? '' : 'disabled'}>${esc(p.yearText || '–')} / year</button></td>`).join('')}</tr>
          </tbody></table></div></div>
        <div class="fs-grid two">
          <div class="fs-card"><h2>Metaworks (MW)</h2>${sh.bundles.map((b) => `<div class="fs-row"><span class="fs-grow"><b>${fmt(b.mw)} MW</b></span><button class="fs-btn fs-small fs-go" data-buy="${esc(b.id)}" ${sh.open ? '' : 'disabled'}>${esc(b.text)}</button></div>`).join('')}
            ${sh.choices && sh.choices.length > 1 ? `<label class="fs-field">Currency<select class="fs-select" id="pl-cur">${sh.choices.map((c) => `<option value="${esc(c.code)}" ${c.code === sh.currency ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select></label>` : ''}
            <p class="fs-note">${sh.open ? `Prices in ${esc(sh.currency)}. You pay on Paystack's secure page; we never see your card.` : 'Buying opens once payments are switched on.'}</p></div>
          <div class="fs-card"><h2>Redeem a code</h2><form class="fs-inline" id="pl-code"><input class="fs-input" name="code" placeholder="Code" maxlength="32" autocomplete="off" required><button class="fs-btn fs-go">Redeem</button></form>
            <h3>Your payments</h3>${hist && hist.items && hist.items.length ? hist.items.map((p) => `<div class="fs-row"><span class="fs-grow"><b>${esc(p.label)}</b><small>${new Date(p.at).toLocaleDateString()} · ${esc(p.status)}</small></span><span class="fs-num">${esc(p.price || '')}</span></div>`).join('') : empty('No payments yet.')}</div>
        </div>`;
      el.onclick = async (e) => {
        const b = e.target.closest('[data-buy]'); if (!b) return;
        const r = await act(b, () => api('/api/pay/start', { product: b.dataset.buy }, { idem: true }));
        if (r && r.url && /^https:\/\//.test(r.url)) location.assign(r.url);
      };
      const cs = el.querySelector('#pl-cur');
      if (cs) cs.onchange = async () => { if (await act(null, () => api('/api/pay/currency', { currency: cs.value }))) FS.route(); };
      el.querySelector('#pl-code').onsubmit = async (e) => {
        e.preventDefault();
        const r = await act(e.target.querySelector('button'), () => api('/api/redeem', { code: e.target.code.value.trim() }, { idem: true }));
        if (r) { toast(`Done: ${r.gave}.`); e.target.reset(); }
      };
    },
  });

  page('settings', {
    title: 'Settings',
    async render(el) {
      const [me, mu] = await Promise.all([api('/api/me'), api('/api/music').catch(() => null)]);
      const set = (mu && mu.settings) || {};
      const inv = `${location.origin}/signup?ref=${encodeURIComponent(me.club ? me.club.refCode : '')}`;
      el.innerHTML = `<div class="fs-grid two">
        <div class="fs-card"><h2>Account</h2><p class="fs-muted">Signed in as <b>${esc(me.account.email)}</b>.</p>
          <form id="st-pw" class="fs-form"><h3>Change password</h3>
            <label class="fs-field">Current password<input class="fs-input" type="password" name="current" autocomplete="current-password" required></label>
            <label class="fs-field">New password<input class="fs-input" type="password" name="next" autocomplete="new-password" minlength="8" maxlength="200" required></label>
            <button class="fs-btn fs-go">Change password</button><p class="fs-note">Changing it signs you out on your other devices.</p></form>
          <div class="fs-btns" style="margin-top:12px"><button class="fs-btn" id="st-out">Log out</button></div></div>
        <div class="fs-card"><h2>Invite friends</h2><p class="fs-muted">When a friend joins with your link and plays 5 matches, you get 500 MW and they get 250 MW.</p>
          <div class="fs-inline"><input class="fs-input" readonly value="${esc(inv)}" id="st-inv"><button class="fs-btn fs-go" id="st-copy">Copy</button></div>
          <h3>Music</h3>${mu ? `<label class="fs-check"><input type="checkbox" id="st-mus" ${set.on === false ? '' : 'checked'}> Play music in menus</label>
          <label class="fs-field">Volume<input type="range" min="0" max="100" value="${set.volume ?? 60}" id="st-vol" style="width:100%"></label>` : empty('Music isn\'t available.')}
          <h3>Help</h3><div class="fs-btns"><button class="fs-btn" id="st-tour">Take the tour again</button><button class="fs-btn" id="st-fb">Send feedback</button><a class="fs-btn" href="/terms" target="_blank" rel="noopener">Terms</a><a class="fs-btn" href="/privacy" target="_blank" rel="noopener">Privacy</a></div></div>
        <div class="fs-card fs-dangerzone"><h2>Retire your club</h2><p class="fs-muted">Your club closes for good. Your players go back to the free agents, and your email is freed so you can start again. Coins, plans and trophies are lost. This can't be undone.</p>
          <form id="st-ret" class="fs-form"><label class="fs-field">Password<input class="fs-input" type="password" name="password" autocomplete="current-password" required></label>
          <label class="fs-field">Type your club's name to confirm<input class="fs-input" name="confirm" autocomplete="off" required placeholder="${esc(me.club ? me.club.name : '')}"></label><button class="fs-btn fs-danger">Retire my club</button></form></div></div>`;
      const $ = (s) => el.querySelector(s);
      $('#st-pw').onsubmit = async (e) => {
        e.preventDefault();
        const f = e.target;
        if (await act(f.querySelector('button'), () => api('/api/password/change', { oldPassword: f.current.value, newPassword: f.next.value }), 'Password changed.')) f.reset();
      };
      $('#st-out').onclick = () => FS.logout();
      $('#st-copy').onclick = async () => { try { await navigator.clipboard.writeText(inv); toast('Link copied.'); } catch { $('#st-inv').select(); } };
      $('#st-tour').onclick = () => { FS.go(''); setTimeout(() => window.VoltaTour && VoltaTour.start(), 300); };
      $('#st-fb').onclick = () => VoltaUI.feedback();
      const save = () => VoltaMusic.set({ on: $('#st-mus').checked, volume: Number($('#st-vol').value), matchMusic: set.matchMusic !== false }).then(() => toast('Saved.')).catch((x) => toast(x.message));
      if ($('#st-mus')) { $('#st-mus').onchange = save; $('#st-vol').onchange = save; }
      $('#st-ret').onsubmit = async (e) => {
        e.preventDefault();
        const f = e.target;
        if (!(await FS.confirm({ title: 'Retire your club for good?', text: 'Last chance. This can\'t be undone.', yes: 'Retire', danger: true }))) return;
        if (await act(f.querySelector('button'), () => api('/api/club/retire', { password: f.password.value, clubName: f.confirm.value.trim() }))) location.replace('/?retired=1');
      };
    },
  });
})();
