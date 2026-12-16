// Play: today's league match, quick matches, the tutorial, Study opponent, recent results, and the
// live match itself (drawn from the frames the server sends about 10 times a second).
(() => {
  'use strict';
  const { esc, fmt, api, act, toast, empty, page, go } = FS;
  const DIFF = ['Easy', 'Medium', 'Hard'];
  const APPROACH = { attack: 'All-out attack', balanced: 'Balanced', bus: 'Park the bus', waste: 'Waste time', siege: 'Siege', mind: 'Mind games' };
  const TALK = { fire: 'Fire them up', demand: 'Demand more', calm: 'Calm them down', praise: 'Praise them' };

  page('play', {
    title: 'Play',
    async render(el, [arg]) {
      const [p, comps] = await Promise.all([api('/api/play'), api('/api/comps').catch(() => null)]);
      if (p.liveMatch && arg !== 'list') { Match.open(p.liveMatch); }
      const d = p.division;
      const myFx = comps && comps.fixtures ? comps.fixtures.find((f) => f.mine && f.status === 'open' && f.vsManager) : null;
      el.innerHTML = `
        ${!p.lineupOk ? `<div class="fs-card"><h2>Your lineup needs a fix</h2><p class="fs-muted">${esc(p.lineupProblem || 'Pick a keeper and three outfield players.')}</p><a class="fs-btn fs-go" href="#/club/squad">Fix my lineup</a></div>` : ''}
        ${p.liveMatch ? `<div class="fs-card"><h2>Your match is on</h2><button class="fs-btn fs-go" data-resume="${esc(p.liveMatch)}">Back to the match</button></div>` : ''}
        <div class="fs-grid two">
          <div class="fs-card">
            <h2>Today's league match <span class="fs-tag">${comps ? `Matchday ${comps.matchday} of ${comps.matchdays}` : 'Today'}</span></h2>
            ${d ? `<p class="fs-vs"><b>${esc(FS.state.clubName || 'You')}</b> <em>vs</em> <b>${esc(d.opponent)}</b></p>
              <div class="g-odds" aria-label="Chances"><span class="w" style="flex:${d.chances.win}"></span><span class="d" style="flex:${d.chances.draw}"></span><span class="l" style="flex:${d.chances.loss}"></span></div>
              <p class="fs-muted" style="margin-top:8px">Win ${d.chances.win}% · Draw ${d.chances.draw}% · Loss ${d.chances.loss}%${d.realManager ? ' · a real manager' : ''}</p>
              ${d.played ? '<p class="fs-muted">Played today. The next one opens tomorrow.</p>'
                : myFx ? `<p class="fs-muted">You play ${esc(myFx.side ? myFx.home : myFx.away)}, a real manager. Press ready; the match starts when you both are, or it's played for you by ${new Date(myFx.deadlineAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}.</p><div class="fs-btns"><button class="fs-btn fs-go" data-ready="${esc(myFx.id)}">I'm ready</button><button class="fs-btn" data-simulate="${esc(myFx.id)}">Let it play out</button></div>`
                : d.note ? `<p class="fs-muted">${esc(d.note)}</p>` : `<button class="fs-btn fs-go fs-wide" data-start="division">Play the league match</button>`}
              <p class="fs-note">Study opponent: ${p.study.limit === 'unlimited' ? 'unlimited' : Math.max(0, p.study.limit - p.study.used) + ' left'} today. <a href="#/play/study" class="fs-link">Study ${esc(d.opponent)}</a></p>` : empty('No league match today.')}
          </div>
          <div class="fs-card">
            <h2>Quick match <span class="fs-tag">${fmt(p.entryFee)} MW to play</span></h2>
            <p class="fs-muted">Play a computer side whenever you like. ${p.aiMatchesToday >= p.aiFullPay ? 'You\'ve had your full-pay matches today: rewards are smaller now.' : `Full rewards for ${Math.max(0, p.aiFullPay - p.aiMatchesToday)} more today.`}</p>
            <div class="fs-btns">${DIFF.map((x) => `<button class="fs-btn ${x === 'Medium' ? 'fs-go' : ''}" data-start="quick" data-diff="${x}">${x}</button>`).join('')}</div>
            ${!p.tutorialDone ? '<h3>New here?</h3><button class="fs-btn" data-start="tutorial">Play the free tutorial match</button>' : ''}
            <h3>Play a friend</h3><p class="fs-muted">Challenges are friends only. <a href="#/friends" class="fs-link">Go to Friends</a></p>
          </div>
        </div>
        <div class="fs-card"><h2>Recent matches</h2><div id="recent">${recent(p.recent)}</div></div>
        <div class="fs-card"><h2>Your team today</h2><dl class="fs-stats">${FS.stat('Team rating', p.rating.ovr)}${FS.stat('Chemistry', p.rating.chemistry)}${FS.stat('Captain', esc(p.rating.captain ? p.rating.captain.name : '–'))}${FS.stat('Strength', p.rating.strength)}</dl><a class="fs-btn" style="margin-top:12px" href="#/club/squad">Change lineup and tactics</a></div>`;

      if (arg === 'study' && d) study(d);
      el.onclick = async (e) => {
        const b = e.target.closest('button'); if (!b) return;
        if (b.dataset.start) {
          await act(b, async () => {
            const r = await api('/api/match/start', { kind: b.dataset.start, difficulty: b.dataset.diff }, { idem: true });
            if (r.swaps && r.swaps.length) toast(r.swaps.map((s) => (s.why === 'ban_waived' ? `${s.out} plays despite his ban: there's nobody to cover him` : `${s.in} in for ${s.out} (${s.why})`)).join('. '));
            Match.open(r.matchId, r);
          });
        } else if (b.dataset.resume) Match.open(b.dataset.resume);
        else if (b.dataset.ready) await act(b, () => api('/api/comps/ready', { fixtureId: b.dataset.ready }), 'Ready. The match starts as soon as your opponent is.');
        else if (b.dataset.simulate) { if (await FS.confirm({ title: 'Let it play out?', text: 'The match is played without you, using your lineup and plan.', yes: 'Play it out' })) await act(b, () => api('/api/comps/simulate', { fixtureId: b.dataset.simulate }), 'Done. See the result in Recent matches.').then(() => FS.route()); }
        else if (b.dataset.share) shareIt(b, { kind: b.dataset.share, matchId: b.dataset.match, goal: b.dataset.goal ? Number(b.dataset.goal) : undefined });
        else if (b.dataset.goals) goals(b);
      };
    },
  });

  function recent(list) {
    if (!list || !list.length) return empty('No matches yet. Play your first one above.');
    return list.map((m) => `<div class="fs-row"><span class="fs-res fs-res-${esc(m.result)}">${esc((m.result || '')[0] || '').toUpperCase()}</span>
      <span class="fs-grow"><b>${esc(m.opponent)} <span class="fs-num">${esc((m.score || []).join('–'))}</span></b><small>${esc({ quick: 'Quick match', division: 'League', online: 'Online', tutorial: 'Tutorial' }[m.kind] || m.kind)}${m.difficulty ? ` · ${esc(m.difficulty)}` : ''} · +${fmt(m.coins)} MW · ${FS.ago(m.at)}</small></span>
      <span class="fs-btns"><button class="fs-btn fs-small" data-share="score" data-match="${esc(m.id)}">Share</button>${m.replay && m.score && m.score[0] + m.score[1] > 0 ? `<button class="fs-btn fs-small" data-goals="${esc(m.id)}">Goals</button>` : ''}</span></div><div class="fs-sub" data-goals-for="${esc(m.id)}" hidden></div>`).join('');
  }
  async function goals(b) {
    const box = document.querySelector(`[data-goals-for="${b.dataset.goals}"]`);
    if (!box.hidden) { box.hidden = true; return; }
    box.hidden = false; box.innerHTML = '<p class="fs-muted">Loading goals…</p>';
    const g = await api('/api/share/goals?id=' + encodeURIComponent(b.dataset.goals)).catch(() => null);
    const mine = g ? g.goals.filter((x) => x.mine) : [];
    box.innerHTML = !g ? empty('Couldn\'t load the goals.') : !g.replay ? empty('The replay isn\'t kept any more.') : mine.length
      ? mine.map((x) => `<div class="fs-row"><span class="fs-grow"><b>${esc(x.scorer || 'Goal')} ${x.min}'</b></span><button class="fs-btn fs-small" data-share="goal" data-match="${esc(g.matchId)}" data-goal="${x.n}">Share goal</button></div>`).join('') : empty('No goals for you in this one.');
  }

  /** Make a share link, then the phone's share sheet, or WhatsApp / X / copy. */
  async function shareIt(btn, body) {
    const s = await act(btn, () => api('/api/share', body));
    if (!s) return;
    if (navigator.share) { try { await navigator.share({ title: s.title, text: s.text.replace(s.url, '').trim(), url: s.url }); return; } catch (e) { if (e && e.name === 'AbortError') return; } }
    const t = encodeURIComponent(s.text), u = encodeURIComponent(s.url);
    const d = document.createElement('dialog'); d.className = 'fs-confirm';
    d.innerHTML = `<form method="dialog"><h2>Share</h2><p>${esc(s.title)}</p><div class="fs-btns"><a class="fs-btn" target="_blank" rel="noopener" href="https://wa.me/?text=${t}">WhatsApp</a><a class="fs-btn" target="_blank" rel="noopener" href="https://twitter.com/intent/tweet?text=${t}">X</a><a class="fs-btn" target="_blank" rel="noopener" href="https://www.facebook.com/sharer/sharer.php?u=${u}">Facebook</a><button type="button" class="fs-btn" data-copy>Copy link</button></div><div class="fs-actions" style="margin-top:14px"><button class="fs-btn">Close</button></div></form>`;
    document.body.appendChild(d);
    d.querySelector('[data-copy]').onclick = async (e) => { try { await navigator.clipboard.writeText(s.url); e.target.textContent = 'Copied'; } catch { prompt('Copy this link', s.url); } };
    d.addEventListener('close', () => d.remove()); d.showModal();
  }
  FS.share = shareIt;

  async function study(d) {
    let pv;
    try { pv = await api('/api/study/preview'); } catch (e) { toast(e.message); return; }
    const dl = document.createElement('dialog'); dl.className = 'fs-confirm';
    dl.innerHTML = `<form method="dialog"><h2>Study ${esc(pv.opponent)}</h2><p>${esc(pv.formation)} · ${esc(APPROACH[pv.approach] || pv.approach)} · ${esc(pv.style)} · level ${pv.level}</p>
      <p>Win ${pv.chances.win}% · Draw ${pv.chances.draw}% · Loss ${pv.chances.loss}%</p><p class="fs-muted">A full study shows how they play and a plan to beat them, with Apply.</p>
      <div id="st-out"></div><div class="fs-actions"><button class="fs-btn">Close</button><button type="button" class="fs-btn fs-go" id="st-go">Full study</button></div></form>`;
    document.body.appendChild(dl); dl.addEventListener('close', () => { dl.remove(); if (location.hash === '#/play/study') history.replaceState(null, '', '#/play'); }); dl.showModal();
    dl.querySelector('#st-go').onclick = async (e) => {
      const r = await act(e.target, () => api('/api/study', {}, { idem: true }));
      if (!r) return;
      const rep = r;
      const li = (t, xs) => (xs && xs.length ? `<h3>${t}</h3>` + xs.map((x) => `<p class="fs-muted">• ${esc(x)}</p>`).join('') : '');
      dl.querySelector('#st-out').innerHTML = rep.pending ? '<p class="fs-muted">The report is still being made. Open Study again in a minute.</p>'
        : `<div class="fs-card" style="margin:0 0 12px">${li('Strengths', rep.strengths)}${li('Weaknesses', rep.weaknesses)}${li('Advice', rep.advice)}
        ${rep.keep ? `<p class="fs-good"><b>Keep your plan.</b> It already gives you the best chance: win ${rep.before.win}% · draw ${rep.before.draw}% · loss ${rep.before.loss}%.</p>`
          : `${rep.plan ? `<p><b>Better plan:</b> ${esc(APPROACH[rep.plan.approach] || rep.plan.approach || '')} · ${esc(rep.plan.style || '')}</p>` : ''}
        ${rep.before && rep.after ? `<p class="fs-muted">Win ${rep.before.win}% → <b class="fs-good">${rep.after.win}%</b> · loss ${rep.before.loss}% → ${rep.after.loss}%, from ${rep.after.sims || 10} test matches each.</p>` : ''}`}${rep.note && !rep.keep ? `<p class="fs-note">${esc(rep.note)}</p>` : ''}
        ${rep.applied ? '<p class="fs-muted">Plan applied.</p>' : rep.keep ? '' : `<button type="button" class="fs-btn fs-go" data-apply="${esc(rep.id)}">Use this plan${rep.applyCost ? ` (${fmt(rep.applyCost)} MW)` : ''}</button>`}</div>`;
      e.target.hidden = true;
      const ap = dl.querySelector('[data-apply]');
      if (ap) ap.onclick = () => act(ap, () => api('/api/study/apply', { reportId: ap.dataset.apply, slot: 'A' }, { idem: true }), 'Plan applied to your team.');
    };
  }

  // ─── the live match ───
  const Match = (() => {
    let d = null, st = null;
    const W = 1000, H = 620, P = { x: 60, y: 52, w: 880, h: 516 }, GH = 132;
    function open(id, first) {
      if (st && st.id === id) return;
      close(true);
      st = { id, logN: 0, frames: [], lines: [], head: null, side: 0, online: false, speed: 1, ended: null, raf: 0, ht: false };
      d = document.createElement('div');
      d.className = 'mv';
      d.setAttribute('role', 'dialog'); d.setAttribute('aria-modal', 'true'); d.setAttribute('aria-label', 'Live match');
      d.innerHTML = `<div class="mv-top"><div class="mv-score"><span class="mv-t" id="mv-h"></span><b id="mv-s">0 – 0</b><span class="mv-t" id="mv-a"></span></div><span class="mv-min" id="mv-min">0'</span></div>
        <div class="mv-pitch"><canvas width="${W}" height="${H}" id="mv-c" aria-label="The match"></canvas><div class="mv-banner" id="mv-banner" hidden></div></div>
        <p class="mv-cc" id="mv-cc" aria-live="polite"></p>
        <div class="mv-controls" id="mv-ctl"></div>
        <div class="mv-feed" id="mv-feed"></div>`;
      document.body.appendChild(d); document.body.classList.add('mv-on');
      d.addEventListener('click', onClick); d.addEventListener('change', onChange);
      const apply = (v) => { if (!st || st.id !== id) return; if (v.status === 'done') { loadResult(); return; } st.head = v.header; st.side = Math.max(0, v.side); st.online = v.online; st.speed = v.speed || 1; st.canSkip = v.canSkip; if (v.frame) push(v.frame); (v.log || []).slice(st.logN).forEach(addLine); st.logN = Math.max(st.logN, (v.log || []).length); st.ht = !!(v.frame && v.frame.htWait); draw(); controls(); };
      if (first && first.header) apply({ ...first, log: first.log || [] });
      api('/api/match/live?id=' + encodeURIComponent(id)).then(apply).catch((e) => { toast(e.message); close(); });
      loop();
    }
    async function loadResult() {
      const r = await api('/api/matches/one?id=' + encodeURIComponent(st.id)).catch(() => null);
      if (r && r.match) end({ score: st.side ? [r.match.score[1], r.match.score[0]] : r.match.score, result: r.match.result, rewards: r.match.rewards, motm: r.match.motm });
    }
    function push(f) { if (!st) return; f.at = performance.now(); st.frames.push(f); if (st.frames.length > 3) st.frames.shift(); }
    function addLine(l) {
      if (!d || !l || !l.text) return;
      const feed = d.querySelector('#mv-feed');
      const p = document.createElement('p'); p.className = 'mv-l mv-k-' + String(l.kind || 'x').replace(/[^a-z]/g, '');
      p.innerHTML = `<b>${esc(l.min || '')}</b> ${esc(l.text)}`;
      feed.prepend(p); while (feed.children.length > 40) feed.lastChild.remove();
    }
    function controls() {
      const c = d && d.querySelector('#mv-ctl'); if (!c || !st) return;
      if (st.ended) return;
      const bench = st.head ? st.head.teams[st.side].bench : [];
      const mine = st.head ? st.head.players.filter((p) => p.team === st.side) : [];
      c.innerHTML = st.ht ? `<div class="mv-ht"><h3>Half-time</h3>
          <label class="fs-field">Team talk<select class="fs-select" data-c="talk"><option value="">Pick a talk</option>${Object.entries(TALK).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></label>
          ${bench.length ? `<div class="fs-inline"><select class="fs-select" id="mv-out">${mine.map((p, i) => `<option value="${i}">${esc(p.short || p.name)} off</option>`).join('')}</select><select class="fs-select" id="mv-in">${bench.map((b, i) => `<option value="${i}">${esc(b.short || b.name)} on</option>`).join('')}</select><button class="fs-btn" data-c="sub">Sub</button></div>` : ''}
          <button class="fs-btn fs-go fs-wide" data-c="resume" style="margin-top:10px">Start the second half</button></div>`
        : `<label class="mv-ap">Approach <select class="fs-select" data-c="approach">${Object.entries(APPROACH).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></label>
          ${!st.online ? `<span class="mv-speed">${[1, 2, 4].map((x) => `<button class="fs-btn fs-small ${st.speed === x ? 'fs-go' : ''}" data-c="speed" data-v="${x}">${x}x</button>`).join('')}</span><button class="fs-btn fs-small" data-c="skip">Skip to the end</button>` : '<span class="fs-tag">Online: no skipping</span>'}
          <button class="fs-btn fs-small fs-danger" data-c="leave">Leave</button>`;
    }
    async function onChange(e) {
      const s = e.target.closest('[data-c]'); if (!s || !st) return;
      if (s.dataset.c === 'approach' || s.dataset.c === 'talk') {
        if (!s.value) return;
        try { await api('/api/match/control', { id: st.id, t: s.dataset.c, v: s.value }); toast(s.dataset.c === 'talk' ? 'Team talk given.' : `Now: ${APPROACH[s.value]}.`); } catch (x) { toast(x.message); }
      }
    }
    async function onClick(e) {
      const b = e.target.closest('button'); if (!b || !st) return;
      const c = b.dataset.c;
      if (c === 'speed') { await act(b, () => api('/api/match/control', { id: st.id, t: 'speed', v: Number(b.dataset.v) })); st.speed = Number(b.dataset.v); controls(); }
      else if (c === 'skip') { const r = await act(b, () => api('/api/match/control', { id: st.id, t: 'skip' })); if (r && r.result) end(r.result); }
      else if (c === 'leave') {
        if (!(await FS.confirm({ title: 'Leave the match?', text: st.online ? 'Leaving an online match counts as a loss.' : 'The rest of the match is played out without you.', yes: 'Leave', danger: true }))) return;
        const r = await act(b, () => api('/api/match/control', { id: st.id, t: 'leave' })); if (r && r.result) end(r.result);
      } else if (c === 'resume') { await act(b, () => api('/api/match/control', { id: st.id, t: 'resume' })); st.ht = false; controls(); }
      else if (c === 'sub') {
        await act(b, () => api('/api/match/control', { id: st.id, t: 'sub', out: Number(d.querySelector('#mv-out').value), bench: Number(d.querySelector('#mv-in').value) }), 'Sub made.');
        const v = await api('/api/match/live?id=' + encodeURIComponent(st.id)).catch(() => null); if (v && v.header) { st.head = v.header; controls(); }
      } else if (c === 'close') close();
      else if (c === 'again') { close(); FS.route(); }
      else if (c === 'share') shareIt(b, { kind: 'score', matchId: st.id });
    }
    function end(res) {
      if (!st || st.ended) return;
      const mineRes = res && res.sides ? res.sides[st.side] || res : res;
      st.ended = mineRes || {};
      const r = st.ended, sc = r.score || [0, 0];
      const word = r.result === 'win' ? 'You won' : r.result === 'draw' ? 'A draw' : r.result === 'loss' ? 'You lost' : 'Full time';
      const rw = r.rewards || {};
      d.querySelector('#mv-ctl').innerHTML = `<div class="mv-end"><p class="mv-word">${word}</p><p class="mv-big">${sc[0]} – ${sc[1]}</p>
        <p class="fs-muted">${rw.total != null ? `+${fmt(rw.total)} MW` : ''}${r.mmrDelta != null ? ` · rating ${r.mmrDelta >= 0 ? '+' : ''}${r.mmrDelta}` : ''}${r.motm ? ` · Man of the match: ${esc(r.motm.name || r.motm)}` : ''}</p>${rw.note ? `<p class="fs-note">${esc(rw.note)}</p>` : ''}
        <div class="fs-btns" style="justify-content:center"><button class="fs-btn fs-go" data-c="again">Done</button><button class="fs-btn" data-c="share">Share the score</button></div></div>`;
      if (window.VoltaUI) api('/api/me').catch(() => {});
    }
    function close(silent) {
      if (!d) return;
      cancelAnimationFrame(st && st.raf);
      d.remove(); d = null; document.body.classList.remove('mv-on');
      const was = st; st = null;
      if (!silent && was && !was.ended) toast('Your match carries on. Open Play to go back to it.');
    }
    // live events
    VoltaLive.on('match.frame', (e) => { if (!st || e.id !== st.id) return; push(e.f); (e.lines || []).forEach(addLine); st.logN += (e.lines || []).length; if (e.f.htWait && !st.ht) { st.ht = true; controls(); } });
    VoltaLive.on('match.halftime', (e) => { if (st && e.id === st.id) { st.ht = true; controls(); } });
    VoltaLive.on('match.end', (e) => { if (st && e.id === st.id) end(e.result); });
    VoltaLive.on('match.forfeit', (e) => { if (st && e.id === st.id) toast('The match ended early.'); });

    function loop() {
      if (!st) return;
      draw();
      st.raf = requestAnimationFrame(loop);
    }
    function draw() {
      if (!d || !st || !st.frames.length) return;
      const cv = d.querySelector('#mv-c'), x = cv.getContext('2d');
      const fs = st.frames, b = fs[fs.length - 1], a = fs.length > 1 ? fs[fs.length - 2] : b;
      const span = Math.max(60, b.at - a.at), t = Math.min(1, (performance.now() - b.at) / span);
      const L = (u, v) => u + (v - u) * t;
      // pitch
      for (let i = 0; i < 12; i++) { x.fillStyle = i % 2 ? '#2F5040' : '#2B4A3A'; x.fillRect(P.x + (P.w / 12) * i, P.y, P.w / 12 + 1, P.h); }
      x.fillStyle = '#1B2B24'; x.fillRect(0, 0, W, P.y); x.fillRect(0, P.y + P.h, W, H); x.fillRect(0, P.y, P.x, P.h); x.fillRect(P.x + P.w, P.y, P.x, P.h);
      x.strokeStyle = 'rgba(241,230,207,.55)'; x.lineWidth = 3; x.strokeRect(P.x, P.y, P.w, P.h);
      x.beginPath(); x.moveTo(P.x + P.w / 2, P.y); x.lineTo(P.x + P.w / 2, P.y + P.h); x.stroke();
      x.beginPath(); x.arc(P.x + P.w / 2, P.y + P.h / 2, 62, 0, Math.PI * 2); x.stroke();
      for (const [gx, dir] of [[P.x, 1], [P.x + P.w, -1]]) { x.strokeRect(dir > 0 ? gx : gx - 118, P.y + P.h / 2 - 125, 118, 250); x.fillStyle = 'rgba(241,230,207,.85)'; x.fillRect(dir > 0 ? gx - 10 : gx, P.y + P.h / 2 - GH / 2, 10, GH); }
      x.fillStyle = 'rgba(241,230,207,.25)'; x.font = '700 22px "Space Grotesk", sans-serif'; x.textAlign = 'center';
      for (let i = P.x + 80; i < P.x + P.w; i += 200) x.fillText('FOURSIDE', i, P.y - 16);
      const head = st.head;
      (b.p || []).forEach((pb, i) => {
        const pa = (a.p || [])[i] || pb;
        if (pb[2] & 1) return;   // off the pitch
        const px = L(pa[0], pb[0]), py = L(pa[1], pb[1]);
        const info = head ? head.players[i] : null, team = info ? info.team : i < 4 ? 0 : 1;
        const tm = head ? head.teams[team] : null;
        const kit = (info && info.role === 'GK' ? tm && tm.gkKit : tm && tm.kit) || { c1: team ? '#C9A27A' : '#3C5A99', trim: '#F1E6CF' };
        x.fillStyle = 'rgba(0,0,0,.25)'; x.beginPath(); x.ellipse(px + 3, py + 11, 21, 8, 0, 0, Math.PI * 2); x.fill();
        x.fillStyle = kit.c1 || '#3C5A99'; x.beginPath(); x.arc(px, py, 20, 0, Math.PI * 2); x.fill();
        x.lineWidth = 3; x.strokeStyle = pb[2] & 8 ? '#FFFFFF' : (kit.trim || '#F1E6CF'); x.stroke();
        if (pb[2] & 2) { x.fillStyle = pb[2] & 4 ? '#E24D4D' : '#F2C94C'; x.fillRect(px + 10, py - 22, 7, 10); }
        x.fillStyle = '#F7F5F0'; x.font = '600 24px Inter, sans-serif'; x.textAlign = 'center';
        x.fillText((b.names && b.names[i]) || '', px, py - 28);
      });
      const bx = L(a.ball[0], b.ball[0]), by = L(a.ball[1], b.ball[1]), bz = L(a.ball[2] || 0, b.ball[2] || 0);
      x.fillStyle = 'rgba(0,0,0,.3)'; x.beginPath(); x.ellipse(bx + 2, by + 3, 7, 3.5, 0, 0, Math.PI * 2); x.fill();
      x.fillStyle = '#FFFFFF'; x.beginPath(); x.arc(bx, by - bz * 0.6, 10 + Math.min(5, bz * 0.05), 0, Math.PI * 2); x.fill();
      // text around the pitch
      if (head) { d.querySelector('#mv-h').textContent = head.teams[0].name; d.querySelector('#mv-a').textContent = head.teams[1].name; }
      d.querySelector('#mv-s').textContent = `${b.score[0]} – ${b.score[1]}`;
      d.querySelector('#mv-min').textContent = b.htWait ? 'HT' : `${b.min}'`;
      const cc = d.querySelector('#mv-cc'); if (cc.textContent !== (b.cc || '')) cc.textContent = b.cc || '';
      const bn = d.querySelector('#mv-banner'); if (b.banner) { bn.hidden = false; bn.innerHTML = `<b>${esc(b.banner.text)}</b>${b.banner.sub ? `<small>${esc(b.banner.sub)}</small>` : ''}`; } else bn.hidden = true;
    }
    return { open, close };
  })();
  FS.Match = Match;
})();
