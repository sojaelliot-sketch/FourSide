// The social pages: News, Lounge chat, Leaderboard, a manager's profile, Friends (with challenges)
// and Groups.
(() => {
  'use strict';
  const { esc, fmt, api, act, toast, empty, page, tabs, ago } = FS;

  // ─── News ───
  page('news', {
    title: 'News',
    async render(el, [tab = 'top']) {
      const n = await api('/api/news?tab=' + encodeURIComponent(tab));
      const post = (p) => `<article class="fs-post" data-post="${esc(p.id)}">
        <header><a class="fs-link" href="#/manager/${esc(p.clubId)}"><b>${esc(p.club)}</b></a> <small>${ago(p.at)}</small></header>
        <p>${esc(p.text)}</p>
        ${p.poll ? `<div class="fs-poll">${p.poll.options.map((o, i) => `<button class="fs-pollopt ${p.poll.myVote === i ? 'on' : ''}" data-vote="${i}" ${p.poll.myVote != null ? 'disabled' : ''}><span style="width:${p.poll.myVote != null ? o.pct : 0}%"></span><b>${esc(o.text)}</b>${p.poll.myVote != null ? `<em>${o.pct}%</em>` : ''}</button>`).join('')}<small>${p.poll.total} votes</small></div>` : ''}
        <footer class="fs-btns"><button class="fs-btn fs-small ${p.hyped ? 'on' : ''}" data-hype ${p.hyped || p.mine ? 'disabled' : ''}>🔥 ${p.hypes}</button>
          <button class="fs-btn fs-small" data-replies>Replies ${p.replies}</button>
          ${p.mine ? '<button class="fs-btn fs-small" data-del>Delete</button>' : '<button class="fs-btn fs-small" data-report>Report</button>'}</footer>
        <div class="fs-replies" hidden></div></article>`;
      const ev = (e) => `<div class="fs-row"><span class="fs-grow"><b>${esc(e.name)}</b><small>${esc(e.about)} · ${e.state === 'on' ? 'on now' : e.state === 'later' ? 'at ' + new Date(e.startsAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : 'over'}${e.left != null ? ` · ${e.left} drops left` : ''}${e.winner ? ` · won by ${esc(e.winner)}` : ''}</small></span>
        ${e.kind === 'mystery_drop' && e.state === 'on' && e.claimed == null ? '<button class="fs-btn fs-small fs-go" data-drop>Claim</button>' : e.claimed != null ? `<span class="fs-tag">+${fmt(e.claimed)} MW</span>` : ''}</div>
        ${e.kind === 'quiz' && e.question ? `<div class="fs-sub"><p><b>${esc(e.question)}</b></p><div class="fs-btns">${e.options.map((o, i) => `<button class="fs-btn fs-small ${e.answer === i ? 'fs-go' : ''}" data-quiz="${i}" ${e.answered || e.state !== 'on' ? 'disabled' : ''}>${esc(o)}</button>`).join('')}</div></div>` : ''}`;
      el.innerHTML = `${tabs([['top', 'Top'], ['new', 'Latest'], ['mine', 'Mine']], tab)}
        <div class="fs-grid side">
          <div>
            <form class="fs-card" id="nw-f"><h2>Post to the news</h2><textarea class="fs-input" name="text" maxlength="${n.rules.max}" rows="3" placeholder="Big win? Hot take? Tell the game." required></textarea>
              <details><summary class="fs-muted">Add a poll</summary><input class="fs-input" name="o1" maxlength="40" placeholder="Option 1"><input class="fs-input" name="o2" maxlength="40" placeholder="Option 2"><input class="fs-input" name="o3" maxlength="40" placeholder="Option 3 (optional)"></details>
              <div class="fs-btns" style="justify-content:space-between"><small class="fs-muted">${n.rules.frontPageHypes} hypes puts a post on the front page and pays ${n.rules.frontPagePay} MW.</small><button class="fs-btn fs-go">Post</button></div></form>
            ${n.front ? `<div class="fs-card fs-front"><h2>Front page</h2>${post(n.front)}</div>` : ''}
            <div class="fs-card" id="nw-posts">${n.posts.length ? n.posts.map(post).join('') : empty(tab === 'mine' ? 'You haven\'t posted yet.' : 'No posts yet. Be the first.')}</div>
          </div>
          <div>
            <div class="fs-card"><h2>Today's events</h2>${n.events.map(ev).join('') || empty('No events today.')}</div>
            <div class="fs-card"><h2>Today in numbers</h2><dl class="fs-stats">${n.today.map((x) => FS.stat(x.k, fmt(x.v))).join('')}</dl></div>
            <div class="fs-card"><h2>The wire</h2>${n.wire.length ? n.wire.map((w) => `<div class="fs-row"><span class="fs-tag">${esc(w.k)}</span><span class="fs-grow"><small>${esc(w.x)}</small></span></div>`).join('') : empty('Big transfers, pulls and trophies show up here.')}</div>
          </div>
        </div>`;
      el.querySelector('.fs-tabs').onclick = (e) => { const b = e.target.closest('[data-tab]'); if (b) FS.go('news/' + b.dataset.tab); };
      el.querySelector('#nw-f').onsubmit = async (e) => {
        e.preventDefault();
        const f = e.target, poll = [f.o1.value, f.o2.value, f.o3.value].map((x) => x.trim()).filter(Boolean);
        if (poll.length === 1) { toast('A poll needs at least two options.'); return; }
        if (await act(f.querySelector('button'), () => api('/api/news', { text: f.text.value.trim(), poll: poll.length ? poll : undefined }, { idem: true }), 'Posted.')) FS.go('news/new');
      };
      el.onclick = async (e) => {
        const b = e.target.closest('button'); if (!b) return;
        const art = b.closest('[data-post]'), postId = art && art.dataset.post;
        if (b.hasAttribute('data-hype')) { const r = await act(b, () => api('/api/news/hype', { postId })); if (r) { b.textContent = `🔥 ${r.hypes}`; b.disabled = true; b.classList.add('on'); } }
        else if (b.dataset.vote) { if (await act(b, () => api('/api/news/vote', { postId, option: Number(b.dataset.vote) }))) FS.route(); }
        else if (b.hasAttribute('data-del')) { if (await FS.confirm({ title: 'Delete this post?', yes: 'Delete', danger: true }) && await act(b, () => api('/api/news/delete', { postId }), 'Deleted.')) art.remove(); }
        else if (b.hasAttribute('data-report')) VoltaUI.report({ targetType: 'post', targetId: postId, label: 'this post' });
        else if (b.hasAttribute('data-replies')) replies(art);
        else if (b.hasAttribute('data-drop')) { if (await act(b, () => api('/api/events/drop', {}, { idem: true }), (r) => `You got ${fmt(r.reward)} MW!`)) FS.route(); }
        else if (b.dataset.quiz) { const r = await act(b, () => api('/api/events/quiz', { option: Number(b.dataset.quiz) }, { idem: true })); if (r) { toast(r.right ? (r.won ? `Right! You won ${fmt(r.won)} MW.` : 'Right, but someone was quicker.') : 'Not this time.'); FS.route(); } }
      };
      async function replies(art) {
        const box = art.querySelector('.fs-replies');
        if (!box.hidden) { box.hidden = true; return; }
        box.hidden = false; box.innerHTML = '<p class="fs-muted">Loading…</p>';
        const show = async () => {
          const r = await api('/api/news/replies?postId=' + encodeURIComponent(art.dataset.post)).catch((x) => ({ error: x.message }));
          const list = r.replies || [];
          box.innerHTML = (r.error ? empty(r.error) : list.map((x) => `<div class="fs-row"><span class="fs-grow"><b>${esc(x.club)}</b> <small>${ago(x.at)}</small><small>${esc(x.text || 'removed')}</small></span></div>`).join('') || empty('No replies yet.'))
            + '<form class="fs-inline"><input class="fs-input" name="t" maxlength="300" placeholder="Reply…" required autocomplete="off"><button class="fs-btn">Reply</button></form>';
          box.querySelector('form').onsubmit = async (e) => { e.preventDefault(); if (await act(e.target.querySelector('button'), () => api('/api/news/reply', { postId: art.dataset.post, text: e.target.t.value.trim() }, { idem: true }))) show(); };
        };
        show();
      }
    },
  });

  // ─── Lounge chat ───
  let chatHook = false, onChat = null;
  page('lounge', {
    title: 'Lounge',
    async render(el, [room = 'general']) {
      const [rs, ch] = await Promise.all([api('/api/lounge/rooms'), api('/api/lounge/chat?room=' + encodeURIComponent(room))]);
      const msg = (m) => `<div class="fs-cmsg ${m.mine ? 'mine' : ''}" data-id="${esc(m.id)}"><b><a class="fs-link" href="#/manager/${esc(m.clubId)}">${esc(m.club)}</a></b> <small>${ago(m.at)}</small>${m.mine || m.removed ? '' : `<button class="fs-x" data-rep="${esc(m.id)}" title="Report" aria-label="Report message">⚑</button>`}<p>${m.removed ? '<i>removed by the referee</i>' : esc(m.text)}</p></div>`;
      el.innerHTML = `<div class="fs-grid side rev">
        <div class="fs-card fs-chat"><h2>${esc(ch.name)} <span class="fs-tag">${ch.here} here</span></h2>
          <div class="fs-chatlog" id="ch-log" aria-live="polite">${ch.messages.length ? ch.messages.map(msg).join('') : empty('Quiet in here. Say hello!')}</div>
          <form class="fs-inline" id="ch-f"><input class="fs-input" name="t" maxlength="300" placeholder="Message ${esc(ch.name)}" required autocomplete="off"><button class="fs-btn fs-go">Send</button></form>
          <p class="fs-note">Be kind. A referee bot hides abuse and mutes repeat offenders.</p></div>
        <div class="fs-card"><h2>Rooms</h2>${rs.rooms.map((r) => `<a class="fs-row ${r.id === room ? 'fs-me' : ''}" href="#/lounge/${esc(r.id)}"><span class="fs-grow"><b>${esc(r.name)}</b></span><span class="fs-tag">${r.here} here</span></a>`).join('')}
          ${ch.people.length ? `<h3>Here now</h3>${ch.people.map((p) => `<a class="fs-row" href="#/manager/${esc(p.clubId)}"><span class="fs-grow">${esc(p.club)}</span><span class="fs-tag">${esc(p.rank)}</span></a>`).join('')}` : ''}</div></div>`;
      const log = el.querySelector('#ch-log');
      log.scrollTop = log.scrollHeight;
      onChat = (e) => {
        if (e.room !== room || log.querySelector(`[data-id="${CSS.escape(e.message.id)}"]`)) return;
        const near = log.scrollHeight - log.scrollTop - log.clientHeight < 80;
        const em = log.querySelector('.fs-empty'); if (em) em.remove();
        log.insertAdjacentHTML('beforeend', msg(e.message));
        if (near) log.scrollTop = log.scrollHeight;
      };
      if (!chatHook) { chatHook = true; VoltaLive.on('chat', (e) => onChat && onChat(e)); }
      el.querySelector('#ch-f').onsubmit = async (e) => {
        e.preventDefault();
        const f = e.target, t = f.t.value.trim(); if (!t) return;
        const r = await act(f.querySelector('button'), () => api('/api/lounge/chat', { room, text: t }));
        if (r) { f.reset(); onChat({ room, message: r.message }); log.scrollTop = log.scrollHeight; f.t.focus(); }
      };
      log.onclick = (e) => { const b = e.target.closest('[data-rep]'); if (b) VoltaUI.report({ targetType: 'message', targetId: b.dataset.rep, label: 'this message' }); };
      // a light refresh in case the live link dropped for a while
      const poll = setInterval(async () => { if (document.hidden) return; const c = await api('/api/lounge/chat?room=' + encodeURIComponent(room)).catch(() => null); if (c) c.messages.forEach((m) => onChat({ room, message: m })); }, 20000);
      return () => { onChat = null; clearInterval(poll); };
    },
  });

  // ─── Leaderboard ───
  const BY = { rating: 'Rating', wins: 'Wins', goals: 'Goals', trophies: 'Trophies', ovr: 'Rating', value: 'Value', apps: 'Games' };
  page('board', {
    title: 'Leaderboard',
    async render(el, [kind = 'managers', by = '']) {
      const b = await api(`/api/leaderboard?kind=${encodeURIComponent(kind)}${by ? '&by=' + encodeURIComponent(by) : ''}`);
      el.innerHTML = `${tabs([['managers', 'Managers'], ['players', 'Players']], kind)}
        <div class="fs-card"><div class="fs-btns" style="margin-bottom:12px">${b.sorts.map((s) => `<a class="fs-btn fs-small ${s === b.by ? 'fs-go' : ''}" href="#/board/${kind}/${s}">${esc(BY[s] || s)}</a>`).join('')}</div>
        <div class="fs-scroll"><table class="fs-table"><thead><tr><th>#</th><th>${kind === 'managers' ? 'Club' : 'Player'}</th><th>${kind === 'managers' ? 'Rank' : 'Club'}</th><th>${esc(BY[b.by] || b.by)}</th></tr></thead><tbody>
        ${b.rows.map((r) => `<tr class="${r.you ? 'me' : ''}"><td>${r.pos}</td><td>${kind === 'managers' ? `<a class="fs-link" href="#/manager/${esc(r.clubId)}">${esc(r.club)}</a>` : `${esc(r.name)} <small>${esc(r.pos)}</small>`}</td><td>${kind === 'managers' ? esc(r.rank) : `<a class="fs-link" href="#/manager/${esc(r.clubId)}">${esc(r.club)}</a>`}</td><td><b>${fmt(r.v)}</b></td></tr>`).join('')}
        </tbody></table></div>${b.you && b.you.pos > b.rows.length ? `<p class="fs-note">You're ${FS.nth(b.you.pos)} of ${fmt(b.total)}.</p>` : ''}</div>`;
      el.querySelector('.fs-tabs').onclick = (e) => { const t = e.target.closest('[data-tab]'); if (t) FS.go('board/' + t.dataset.tab); };
    },
  });

  // ─── A manager's profile ───
  page('manager', {
    title: 'Manager',
    async render(el, [clubId]) {
      const p = await api('/api/profile?clubId=' + encodeURIComponent(clubId || ''));
      const fr = { none: '<button class="fs-btn fs-go" data-add>Add friend</button>', requested: '<span class="fs-tag">Request sent</span>', asked_you: '<a class="fs-btn fs-go" href="#/friends">Answer their request</a>', friends: `<span class="fs-tag">Friends</span>${p.status === 'Online' ? '<button class="fs-btn fs-go" data-ch>Challenge</button>' : ''}` };
      el.innerHTML = `<div class="fs-card"><h2>${esc(p.club)} <span class="fs-tag">${esc(p.voltaId)}</span></h2>
          <p class="fs-muted">${esc(p.rank)} · rating ${fmt(p.rating)} · ${esc(p.status)} · Division ${p.tier}${p.group ? ` · [${esc(p.group.tag)}] ${esc(p.group.name)}` : ''} · since ${new Date(p.since).toLocaleDateString()}</p>
          <dl class="fs-stats">${FS.stat('Won', p.record.wins)}${FS.stat('Drawn', p.record.draws)}${FS.stat('Lost', p.record.losses)}${FS.stat('Goals', p.goals)}</dl>
          ${p.you ? '' : `<div class="fs-btns" style="margin-top:12px">${fr[p.friend] || ''}<button class="fs-btn" data-rep>Report</button></div>`}
          ${p.headToHead ? `<p class="fs-note">You against them: won ${p.headToHead.won}, drew ${p.headToHead.drawn}, lost ${p.headToHead.lost}.</p>` : ''}</div>
        <div class="fs-grid two"><div class="fs-card"><h2>Squad</h2>${p.squad.map((x) => FS.playerRow(x)).join('')}</div>
        <div class="fs-card"><h2>Recent results</h2>${p.history.length ? p.history.map((m) => `<div class="fs-row"><span class="fs-grow"><b>vs ${esc(m.opponent)}</b><small>${esc(m.kind)} · ${ago(m.at)}</small></span><span class="fs-num">${m.score.join('–')}</span></div>`).join('') : empty('No matches yet.')}
          ${p.trophies.length ? `<h3>Trophies</h3>${p.trophies.map((t) => `<div class="fs-row"><span aria-hidden="true">🏆</span><span class="fs-grow">${esc(t.name)}</span></div>`).join('')}` : ''}</div></div>`;
      FS.$('#view-title').textContent = p.club;
      el.onclick = async (e) => {
        const b = e.target.closest('button'); if (!b) return;
        if (b.hasAttribute('data-add')) { if (await act(b, () => api('/api/friends/request', { clubId: p.clubId }), 'Friend request sent.')) FS.route(); }
        else if (b.hasAttribute('data-ch')) challenge(b, p.clubId, p.club);
        else if (b.hasAttribute('data-rep')) VoltaUI.report({ targetType: 'club', targetId: p.clubId, label: p.club });
      };
    },
  });

  // pick a match or a penalty shootout (with a stake), then send the challenge
  function chooser(title, html) {
    return new Promise((resolve) => {
      const d = document.createElement('dialog'); d.className = 'fs-confirm';
      d.innerHTML = `<form method="dialog"><h2>${esc(title)}</h2>${html}<p class="fs-msg" role="status"></p><div class="fs-actions"><button class="fs-btn" value="">Cancel</button><button class="fs-btn fs-go" value="ok">Send</button></div></form>`;
      document.body.appendChild(d);
      d.addEventListener('close', () => { const f = d.querySelector('form'); const out = d.returnValue === 'ok' ? Object.fromEntries(new FormData(f)) : null; d.remove(); resolve(out); });
      d.showModal();
    });
  }
  async function challenge(btn, clubId, name) {
    const v = await chooser(`Challenge ${name}`, `<div class="fs-choice">
        <label><input type="radio" name="mode" value="match" checked><span><b>Friendly match</b><small>A full match between your squads. Entry fee for both.</small></span></label>
        <label><input type="radio" name="mode" value="shootout"><span><b>Penalty shootout</b><small>Five kicks each, then sudden death. You pick where to shoot and where to dive. Winner takes the pot.</small></span></label></div>
      <label class="fs-field">Shootout stake<select class="fs-select" name="stake"><option value="50">50 MW each</option><option value="100" selected>100 MW each</option><option value="250">250 MW each</option></select></label>`);
    if (!v) return;
    const body = v.mode === 'shootout' ? { clubId, mode: 'shootout', stake: Number(v.stake) } : { clubId, mode: 'match' };
    const r = await act(btn, () => api('/api/challenge', body, { idem: true }));
    if (r) toast(`${v.mode === 'shootout' ? 'Shootout' : 'Challenge'} sent to ${name}. It starts when they accept.`);
  }

  async function gift(btn, clubId, name) {
    const [g, c] = await Promise.all([api('/api/gifts'), api('/api/club')]);
    const players = c.players.filter((p) => !p.inDeal).sort((a, b) => a.ovr - b.ovr);
    const v = await chooser(`Send a gift to ${name}`, `<p class="fs-muted" style="margin-top:0">You can send ${fmt(g.leftToday)} more MW today (${fmt(g.rules.COINS_MIN)} at least, ${g.rules.FEE_PCT}% fee) and ${g.playersLeft} more player${g.playersLeft === 1 ? '' : 's'}. You must have been friends ${g.rules.FRIENDS_FOR_DAYS} days, and both clubs ${g.rules.ACCOUNT_DAYS} days old.</p>
      <div class="fs-choice"><label><input type="radio" name="kind" value="coins" checked><span><b>MW</b></span></label><label><input type="radio" name="kind" value="player"><span><b>A player</b><small>Only when the transfer window is open.</small></span></label></div>
      <label class="fs-field">Amount (MW)<input class="fs-input" name="amount" type="number" inputmode="numeric" min="${g.rules.COINS_MIN}" max="${g.leftToday}" step="10" value="${Math.min(g.leftToday, 100)}"></label>
      <label class="fs-field">Player<select class="fs-select" name="playerId">${players.map((p) => `<option value="${esc(p.id)}">${esc(p.name)} · ${esc(p.pos)} ${p.ovr}</option>`).join('')}</select></label>`);
    if (!v) return;
    if (v.kind === 'player') {
      const p = players.find((x) => x.id === v.playerId);
      if (!p || !(await FS.confirm({ title: `Give ${p.name} to ${name}?`, text: 'He leaves your club for good. This can\'t be undone.', yes: 'Give him', danger: true }))) return;
      await act(btn, () => api('/api/gifts/player', { clubId, playerId: p.id }, { idem: true }), `${p.name} is on his way to ${name}.`);
    } else await act(btn, () => api('/api/gifts/coins', { clubId, amount: Math.round(Number(v.amount)) }, { idem: true }), (r) => `Sent${r && r.fee ? ` (fee ${fmt(r.fee)} MW)` : ''}.`);
    FS.refreshBar && FS.refreshBar();
  }

  // ─── the penalty shootout screen ───
  const ZONES = ['Top left', 'Top middle', 'Top right', 'Bottom left', 'Bottom middle', 'Bottom right'];
  const Shootout = {
    async open(id) {
      if (this.d) this.d.close();
      const d = document.createElement('dialog'); d.className = 'fs-confirm fs-so'; this.d = d;
      d.innerHTML = `<div class="fs-so-in"><div class="fs-so-head"><h2>Penalty shootout</h2><button class="fs-btn fs-small" data-x>Close</button></div>
        <div class="fs-so-score" aria-live="polite"></div><p class="fs-so-status" role="status"></p>
        <div class="fs-so-goal">${ZONES.map((z, i) => `<button type="button" class="fs-so-z" data-spot="${i}" aria-label="${z}"><span>${z}</span></button>`).join('')}<i class="fs-so-ball" hidden></i><i class="fs-so-gk" hidden></i></div>
        <div class="fs-so-log"></div><div class="fs-btns"><button class="fs-btn fs-small fs-danger" data-leave>Give up</button></div></div>`;
      document.body.appendChild(d); d.showModal();
      this.id = id; this.side = -1; this.picked = false;
      d.addEventListener('close', () => { d.remove(); if (this.d === d) { this.d = null; clearInterval(this.t); } });
      d.onclick = async (e) => {
        const b = e.target.closest('button'); if (!b) return;
        if (b.dataset.x !== undefined) d.close();
        if (b.dataset.leave !== undefined && await FS.confirm({ title: 'Give up the shootout?', text: 'It counts as a loss and your stake goes to them.', yes: 'Give up', danger: true })) act(b, () => api('/api/shootout/leave', { id }));
        if (b.dataset.spot && this.st && this.st.phase === 'pick' && !this.picked) {
          const r = await act(b, () => api('/api/shootout/pick', { id, spot: Number(b.dataset.spot) }));
          if (r) { this.picked = true; b.classList.add('on'); this.status(this.shooting() ? `You shoot ${ZONES[b.dataset.spot].toLowerCase()}. Waiting for their keeper…` : `You dive ${ZONES[b.dataset.spot].toLowerCase()}. Waiting for their shot…`); }
        }
      };
      const st = await api('/api/shootout?id=' + encodeURIComponent(id)).catch((e) => { toast(e.message); return null; });
      if (!st) { d.close(); return; }
      this.show(st);
      clearInterval(this.t);
      this.t = setInterval(() => { if (this.st && this.st.phase === 'pick' && this.until) { const s = Math.max(0, Math.ceil((this.until - Date.now()) / 1000)); const el = d.querySelector('.fs-so-clock'); if (el) el.textContent = s + 's'; } }, 250);
    },
    shooting() { return this.st && this.st.turn === this.side; },
    status(t) { if (this.d) this.d.querySelector('.fs-so-status').innerHTML = t; },
    show(st) {
      if (!this.d) return;
      if (st.side >= 0) this.side = st.side;
      this.st = { ...(this.st || {}), ...st };
      const s = this.st, d = this.d, me = this.side < 0 ? 0 : this.side;
      const dots = (k) => Array.from({ length: Math.max(5, k.length) }, (_, i) => `<i class="${k[i] === true ? 'g' : k[i] === false ? 'm' : ''}"></i>`).join('');
      if (s.kicks) d.querySelector('.fs-so-score').innerHTML = [me, 1 - me].map((i) => `<div><b>${esc(s.names[i])}${i === me ? ' (you)' : ''}</b><span class="fs-so-dots">${dots(s.kicks[i])}</span><em>${s.score[i]}</em></div>`).join('');
      else if (s.score) d.querySelector('.fs-so-score').innerHTML = [0, 1].map((i) => `<div><b>${esc(s.names[i])}</b><em>${s.score[i]}</em></div>`).join('');
      d.querySelectorAll('.fs-so-z').forEach((b) => { b.classList.remove('on'); b.disabled = s.status !== 'live' || s.phase !== 'pick'; });
      if (s.status && s.status !== 'live') { this.end({ won: s.winner === this.side, score: s.score, pot: s.pot, forfeit: s.forfeit }); return; }
      if (s.phase === 'countdown') this.status('Get ready…');
      else if (s.phase === 'pick') { this.picked = false; this.until = Date.now() + (s.leftMs || 10000); this.status(`${this.shooting() ? `<b>Your kick</b>: ${esc(s.taker)} steps up. Pick where to shoot.` : `<b>Save it</b>: ${esc(s.keeper)} in goal. Pick where to dive.`} <span class="fs-so-clock"></span>`); }
      d.querySelector('.fs-so-log').innerHTML = (s.log || []).slice(-6).reverse().map((k) => `<div class="fs-row"><span class="fs-grow">${esc(k.taker)} <small>${k.side === me ? 'you' : 'them'}</small></span><span class="fs-tag ${k.res === 'goal' ? 'fs-good' : ''}">${k.res === 'goal' ? 'Goal' : k.res === 'saved' ? 'Saved' : k.res === 'post' ? 'Off the post' : 'Missed'}</span></div>`).join('');
    },
    kick(e) {
      if (!this.d) return;
      const k = e.kick, d = this.d;
      this.st.log = [...(this.st.log || []), k];
      if (this.st.kicks) this.st.kicks[k.side] = [...this.st.kicks[k.side], k.res === 'goal'];
      this.st.score = e.score; this.st.phase = 'show';
      const ball = d.querySelector('.fs-so-ball'), gk = d.querySelector('.fs-so-gk');
      const pos = (z) => ({ left: `${[16.6, 50, 83.3][z % 3]}%`, top: z < 3 ? '28%' : '72%' });
      Object.assign(ball.style, pos(k.aim)); Object.assign(gk.style, pos(k.dive)); ball.hidden = gk.hidden = false;
      if (k.res === 'miss' || k.res === 'post') ball.style.top = k.aim < 3 ? '-6%' : ball.style.top;
      setTimeout(() => { ball.hidden = gk.hidden = true; }, 2200);
      const mine = k.side === this.side;
      this.status(`${esc(k.taker)}: <b>${k.res === 'goal' ? (mine ? 'Goal!' : 'They score.') : k.res === 'saved' ? (mine ? 'Saved by their keeper.' : 'Saved! Great dive.') : k.res === 'post' ? 'Off the post!' : 'Over the bar!'}</b>${k.rushed ? ' (ran out of time)' : ''}`);
      this.show({});
    },
    end(e) {
      if (!this.d) return;
      this.d.querySelectorAll('.fs-so-z').forEach((b) => { b.disabled = true; });
      this.d.querySelector('[data-leave]').hidden = true;
      this.status(`<b>${e.won ? 'You win the shootout!' : 'You lost the shootout.'}</b> ${e.score ? e.score.join('–') : ''}${e.won && e.pot ? ` · +${fmt(e.pot)} MW` : ''}${e.forfeit != null ? (e.won ? ' · they gave up' : ' · you left') : ''}`);
      FS.refreshBar && FS.refreshBar();
    },
  };
  FS.Shootout = Shootout;

  // ─── Friends and challenges ───
  page('friends', {
    title: 'Friends',
    async render(el) {
      const [f, ch, gh] = await Promise.all([api('/api/friends'), api('/api/challenges'), api('/api/gifts').catch(() => ({ history: [] }))]);
      const card = (c, extra) => `<div class="fs-row"><span class="fs-dot ${c.online ? 'on' : ''}" title="${c.online ? 'Online' : 'Offline'}"></span><span class="fs-grow"><a class="fs-link" href="#/manager/${esc(c.clubId)}"><b>${esc(c.name)}</b></a><small>${esc(c.voltaId)} · ${esc(c.rank)} · ${fmt(c.mmr)}</small></span>${extra}</div>`;
      el.innerHTML = `<div class="fs-card"><h2>Your Fourside ID <span class="fs-tag">${esc(f.me.voltaId)}</span></h2><p class="fs-muted">Friends can find you with this ID or your club name. Challenges are for friends only.</p>
          <form class="fs-inline" id="fr-s"><input class="fs-input" name="q" placeholder="Club name or ID like #ABC-1234" maxlength="30" autocomplete="off" required><button class="fs-btn fs-go">Find</button></form><div id="fr-res"></div></div>
        ${ch.incoming.length || ch.outgoing.length ? `<div class="fs-card"><h2>Challenges</h2>${ch.incoming.map((c) => card(c.from, `<span class="fs-btns"><span class="fs-tag">${c.mode === 'shootout' ? `Shootout · ${fmt(c.stake)} MW` : 'Match'}</span><button class="fs-btn fs-small fs-go" data-acc="${esc(c.id)}">Play now</button><button class="fs-btn fs-small" data-dec="${esc(c.id)}">No thanks</button></span>`)).join('')}${ch.outgoing.map((c) => card(c.to, `<span class="fs-btns"><span class="fs-tag">${c.mode === 'shootout' ? 'Shootout' : 'Match'} · waiting</span><button class="fs-btn fs-small" data-can="${esc(c.id)}">Cancel</button></span>`)).join('')}</div>` : ''}
        ${f.incoming.length ? `<div class="fs-card"><h2>Friend requests</h2>${f.incoming.map((r) => card(r.club, `<span class="fs-btns"><button class="fs-btn fs-small fs-go" data-yes="${esc(r.id)}">Accept</button><button class="fs-btn fs-small" data-no="${esc(r.id)}">Decline</button></span>`)).join('')}</div>` : ''}
        <div class="fs-card"><h2>Friends <span class="fs-tag">${f.friends.length}</span></h2>${f.friends.length ? f.friends.map((c) => card(c, `<span class="fs-btns">${c.online ? `<button class="fs-btn fs-small fs-go" data-ch="${esc(c.clubId)}" data-name="${esc(c.name)}">Challenge</button>` : ''}<button class="fs-btn fs-small" data-gift="${esc(c.clubId)}" data-name="${esc(c.name)}">Gift</button><button class="fs-btn fs-small" data-rm="${esc(c.clubId)}" data-name="${esc(c.name)}">Remove</button></span>`)).join('') : empty('No friends yet. Find someone above, or invite a friend from the menu.')}
          ${f.outgoing.length ? `<h3>Requests you sent</h3>${f.outgoing.map((r) => card(r.club, '<span class="fs-tag">Waiting</span>')).join('')}` : ''}</div>
        ${gh.history.length ? `<div class="fs-card"><h2>Gifts</h2>${gh.history.map((x) => `<div class="fs-row"><span class="fs-grow"><b>${x.out ? 'To' : 'From'} ${esc(x.club)}</b><small>${FS.ago(x.at)}</small></span><span class="fs-num">${x.kind === 'player' ? esc(x.player || 'a player') : fmt(x.amount) + ' MW'}</span></div>`).join('')}</div>` : ''}`;
      el.querySelector('#fr-s').onsubmit = async (e) => {
        e.preventDefault();
        const r = await act(e.target.querySelector('button'), () => api('/api/friends/search?q=' + encodeURIComponent(e.target.q.value.trim())));
        if (!r) return;
        const rel = { none: (c) => `<button class="fs-btn fs-small fs-go" data-add="${esc(c.clubId)}">Add</button>`, requested: () => '<span class="fs-tag">Sent</span>', asked_you: () => '<span class="fs-tag">Asked you</span>', friends: () => '<span class="fs-tag">Friends</span>' };
        el.querySelector('#fr-res').innerHTML = r.results.length ? r.results.map((c) => card(c, rel[c.relation](c))).join('') : empty('Nobody by that name or ID.');
      };
      el.onclick = async (e) => {
        const b = e.target.closest('button'); if (!b) return;
        const d = b.dataset;
        if (d.add) { if (await act(b, () => api('/api/friends/request', { clubId: d.add }), 'Request sent.')) b.outerHTML = '<span class="fs-tag">Sent</span>'; }
        else if (d.yes || d.no) { if (await act(b, () => api('/api/friends/respond', { id: d.yes || d.no, accept: !!d.yes }), d.yes ? 'You\'re friends now.' : 'Declined.')) FS.route(); }
        else if (d.rm) { if (await FS.confirm({ title: `Remove ${d.name}?`, yes: 'Remove', danger: true }) && await act(b, () => api('/api/friends/remove', { clubId: d.rm }))) FS.route(); }
        else if (d.ch) challenge(b, d.ch, d.name);
        else if (d.gift) gift(b, d.gift, d.name);
        else if (d.acc) { const r = await act(b, () => api('/api/challenge/accept', { id: d.acc }, { idem: true })); if (r) { if (r.mode === 'shootout') { FS.route(); Shootout.open(r.matchId); } else if (r.matchId && FS.Match) { FS.go('play'); setTimeout(() => FS.Match.open(r.matchId), 300); } else FS.route(); } }
        else if (d.dec) { if (await act(b, () => api('/api/challenge/decline', { id: d.dec }))) FS.route(); }
        else if (d.can) { if (await act(b, () => api('/api/challenge/cancel', { id: d.can }))) FS.route(); }
      };
    },
  });

  // ─── Groups ───
  page('groups', {
    title: 'Groups',
    async render(el) {
      const g = await api('/api/groups');
      const mine = g.mine[0];
      const gl = (x, extra = '') => `<div class="fs-row"><span class="fs-badge" style="background:${/^#[0-9a-f]{6}$/i.test(x.color || '') ? x.color : '#3F7A5A'}">${esc(x.tag)}</span><span class="fs-grow"><b>${esc(x.name)}</b><small>${x.count}/${x.max} members · level ${x.level} · avg rating ${fmt(x.rating)}${x.open ? '' : ' · ask to join'}${x.about ? ' · ' + esc(x.about) : ''}</small></span>${extra}</div>`;
      el.innerHTML = `${g.invites.length ? `<div class="fs-card"><h2>Invites</h2>${g.invites.map((i) => `<div class="fs-row"><span class="fs-grow"><b>[${esc(i.tag)}] ${esc(i.name)}</b></span><button class="fs-btn fs-small fs-go" data-join="${esc(i.id)}">Join</button></div>`).join('')}</div>` : ''}
        ${g.mine.map((x) => `<div class="fs-card"><h2>[${esc(x.tag)}] ${esc(x.name)} <span class="fs-tag">${esc(x.role)}</span></h2>
          <dl class="fs-stats">${FS.stat('Members', `${x.count}/${x.max}`)}${FS.stat('Level', x.level)}${FS.stat('Bank', fmt(x.bank) + ' MW')}${FS.stat('League', x.league.entered ? x.league.pts + ' pts' : 'not in')}</dl>
          <h3>Members</h3>${x.members.map((m) => `<div class="fs-row"><span class="fs-grow"><a class="fs-link" href="#/manager/${esc(m.clubId)}"><b>${esc(m.club)}</b></a><small>${esc(m.rank)} · ${fmt(m.rating)} · ${esc(m.status)}${m.owner ? ' · owner' : ''}</small></span>${x.role === 'Owner' && !m.owner ? `<button class="fs-btn fs-small fs-danger" data-kick="${esc(m.clubId)}" data-g="${esc(x.id)}" data-name="${esc(m.club)}">Remove</button>` : ''}</div>`).join('')}
          ${(x.invited || []).length ? `<p class="fs-note">Invited: ${x.invited.map((i) => esc(i.club)).join(', ')}</p>` : ''}
          <div class="fs-btns" style="margin-top:12px"><button class="fs-btn fs-go" data-inv="${esc(x.id)}">Invite a friend</button><button class="fs-btn" data-dep="${esc(x.id)}">Put MW in the bank</button>${x.role === 'Owner' ? `<button class="fs-btn" data-share="${esc(x.id)}" data-n="${x.count}">Share out the bank</button><button class="fs-btn" data-edit="${esc(x.id)}">Edit group</button>` : ''}${x.role === 'Owner' && !x.league.entered ? `<button class="fs-btn" data-lg="${esc(x.id)}">Enter the Group League</button>` : ''}${x.role === 'Owner' && !x.cup ? `<button class="fs-btn" data-cup="${esc(x.id)}">Enter next month's Group Cup</button>` : ''}<button class="fs-btn" data-leave="${esc(x.id)}" data-name="${esc(x.name)}">Leave</button></div>
          <h3>Group battles</h3>
          ${(x.battles || []).map((b) => `<div class="fs-row"><span class="fs-grow"><b>${b.size} v ${b.size} vs [${esc(b.vsTag || '')}] ${esc(b.vs || '')}</b><small>${fmt(b.stake)} MW from each bank · ${b.status === 'asked' ? (b.asked ? 'waiting for their answer' : 'they challenged you') : b.status === 'playing' ? `playing: ${b.games.filter((f) => f.status === 'done').length}/${b.games.length} games done` : b.status === 'done' ? `${b.result ? b.result.join('–') : ''} ${b.won ? '· you won' : b.won === false ? '· you lost' : '· draw'}` : esc(b.status)}</small></span>
            ${b.status === 'asked' && x.role === 'Owner' ? (b.asked ? `<button class="fs-btn fs-small" data-bans="${esc(b.id)}" data-yes="0">Call off</button>` : `<span class="fs-btns"><button class="fs-btn fs-small fs-go" data-bans="${esc(b.id)}" data-yes="1">Accept</button><button class="fs-btn fs-small" data-bans="${esc(b.id)}" data-yes="0">Decline</button></span>`) : ''}</div>`).join('') || empty('No battles yet.')}
          ${x.role === 'Owner' ? `<button class="fs-btn" data-battle="${esc(x.id)}" style="margin-top:8px">Challenge another group</button>` : ''}
          <p class="fs-note">A battle pairs your members against theirs, one match each. Most wins takes both stakes into the bank.</p></div>`).join('')}
        <div class="fs-grid two">
          <div class="fs-card"><h2>Find a group</h2>${g.browse.length ? g.browse.map((x) => gl(x, x.requested ? '<span class="fs-tag">Asked</span>' : `<button class="fs-btn fs-small fs-go" data-join="${esc(x.id)}">${x.open || x.invitedYou ? 'Join' : 'Ask'}</button>`)).join('') : empty('No groups yet. Start the first one.')}</div>
          <div class="fs-card"><h2>Start a group</h2>${!mine && g.create.canCreate ? `<form id="gr-new" class="fs-form">
              <label class="fs-field">Name<input class="fs-input" name="name" maxlength="24" required></label>
              <label class="fs-field">Tag (2 to 4)<input class="fs-input" name="tag" maxlength="4" required style="text-transform:uppercase"></label>
              <label class="fs-field">About<input class="fs-input" name="about" maxlength="120"></label>
              <label class="fs-field">Colour<input class="fs-input" type="color" name="color" value="#3F7A5A"></label>
              <label class="fs-field">Emblem<select class="fs-select" name="emblem">${g.create.emblems.map((m) => `<option>${esc(m)}</option>`).join('')}</select></label>
              <label class="fs-check"><input type="checkbox" name="open" checked> Anyone can join</label>
              <button class="fs-btn fs-go">Start for ${g.create.cost ? fmt(g.create.cost) + ' MW' : 'free'}</button></form>` : empty(mine ? 'You\'re in a group already.' : 'You can\'t start another group on your plan.')}
            <h3>Group competitions</h3>${g.comps.map((c) => `<div class="fs-row"><span class="fs-grow"><b>${esc(c.n)}</b><small>${esc(c.when)} · ${esc(c.about)}</small></span></div>`).join('')}</div></div>`;
      el.onclick = async (e) => {
        const b = e.target.closest('button'); if (!b) return;
        const d = b.dataset;
        if (d.join) { if (await act(b, () => api('/api/groups/join', { groupId: d.join }), (r) => (r && r.requested ? 'Asked. The owner decides.' : 'You\'re in.'))) FS.route(); }
        else if (d.leave) { if (await FS.confirm({ title: `Leave ${d.name}?`, yes: 'Leave', danger: true }) && await act(b, () => api('/api/groups/leave', { groupId: d.leave }), 'You left.')) FS.route(); }
        else if (d.lg) { if (await act(b, () => api('/api/groups/league', { groupId: d.lg }), 'Entered.')) FS.route(); }
        else if (d.cup) { if (await act(b, () => api('/api/groups/cup', { groupId: d.cup }), 'Entered.')) FS.route(); }
        else if (d.kick) { if (await FS.confirm({ title: `Remove ${d.name}?`, text: 'They leave the group.', yes: 'Remove', danger: true }) && await act(b, () => api('/api/groups/kick', { groupId: d.g, clubId: d.kick }), 'Removed.')) FS.route(); }
        else if (d.bans) { if (await act(b, () => api('/api/groups/battle/answer', { battleId: d.bans, accept: d.yes === '1' }, { idem: true }), d.yes === '1' ? 'Battle on! The games are in Competitions.' : 'Done.')) FS.route(); }
        else if (d.inv) {
          const f = await api('/api/friends');
          if (!f.friends.length) { toast('Add friends first (Friends page). The owner can also invite by club.'); return; }
          const v = await chooser('Invite a friend', `<label class="fs-field">Friend<select class="fs-select" name="clubId">${f.friends.map((c) => `<option value="${esc(c.clubId)}">${esc(c.name)}</option>`).join('')}</select></label>`);
          if (v && await act(b, () => api('/api/groups/invite', { groupId: d.inv, clubId: v.clubId }), 'Invite sent.')) FS.route();
        }
        else if (d.share) {
          const v = await FS.askText({ title: 'Share out the bank', text: `Split evenly between all ${d.n} members (at least 10 MW each).`, max: 7, yes: 'Share out' });
          const amount = v && Math.round(Number(v.replace(/[^0-9]/g, '')));
          if (amount && await act(b, () => api('/api/groups/share', { groupId: d.share, amount }, { idem: true }), 'Shared out.')) FS.route();
        }
        else if (d.edit) {
          const x = g.mine.find((m) => m.id === d.edit);
          const v = await chooser('Edit group', `<label class="fs-field">About<input class="fs-input" name="about" maxlength="120" value="${esc(x.about || '')}"></label><label class="fs-field">Colour<input class="fs-input" type="color" name="color" value="${esc(x.color || '#3F7A5A')}"></label><label class="fs-field">Emblem<select class="fs-select" name="emblem">${g.create.emblems.map((m) => `<option ${m === x.emblem ? 'selected' : ''}>${esc(m)}</option>`).join('')}</select></label><label class="fs-check"><input type="checkbox" name="open" ${x.open ? 'checked' : ''}> Anyone can join</label>`);
          if (v && await act(b, () => api('/api/groups/edit', { groupId: d.edit, about: v.about, color: v.color, emblem: v.emblem, open: v.open === 'on' }), 'Saved.')) FS.route();
        }
        else if (d.battle) {
          const others = g.browse.filter((o) => o.id !== d.battle);
          if (!others.length) { toast('There are no other groups to challenge yet.'); return; }
          const v = await chooser('Challenge a group', `<label class="fs-field">Group<select class="fs-select" name="opp">${others.map((o) => `<option value="${esc(o.id)}">[${esc(o.tag)}] ${esc(o.name)} · ${o.count} members</option>`).join('')}</select></label>
            <div class="fs-inline"><label class="fs-field">Size<select class="fs-select" name="size"><option value="3">3 v 3</option><option value="4">4 v 4</option><option value="5">5 v 5</option></select></label><label class="fs-field">Stake from the bank<select class="fs-select" name="stake">${[500, 1000, 2500, 5000].map((n) => `<option value="${n}">${fmt(n)} MW</option>`).join('')}</select></label></div>`);
          if (v && await act(b, () => api('/api/groups/battle', { groupId: d.battle, opponentGroupId: v.opp, size: Number(v.size), stake: Number(v.stake) }, { idem: true }), 'Challenge sent. Their owner decides.')) FS.route();
        }
        else if (d.dep) {
          const v = await FS.askText({ title: 'Put MW in the group bank', text: 'Only MW you earned can go in. Members share it out later.', max: 6, yes: 'Put in' });
          const amount = v && Math.round(Number(v.replace(/[^0-9]/g, '')));
          if (amount && await act(b, () => api('/api/groups/deposit', { groupId: d.dep, amount }, { idem: true }), 'Done.')) FS.route();
        }
      };
      const nf = el.querySelector('#gr-new');
      if (nf) nf.onsubmit = async (e) => {
        e.preventDefault();
        const f = e.target;
        if (await act(f.querySelector('button'), () => api('/api/groups', { name: f.name.value.trim(), tag: f.tag.value.trim().toUpperCase(), about: f.about.value.trim(), color: f.color.value, emblem: f.emblem.value, open: f.open.checked }, { idem: true }), 'Group started.')) FS.route();
      };
    },
  });
})();
