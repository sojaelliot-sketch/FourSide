// Competitions: your league (table, fixtures, top scorers), the Fourside Cup, tournaments,
// awards (Player of the Month vote) and honours.
(() => {
  'use strict';
  const { esc, fmt, api, act, toast, empty, page, tabs } = FS;
  const TABS = [['league', 'League'], ['predict', 'Predict'], ['cup', 'Cup'], ['tournaments', 'Tournaments'], ['awards', 'Awards'], ['honours', 'Honours']];
  const when = (iso) => new Date(iso).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' });

  page('comps', {
    title: 'Competitions',
    async render(el, [tab = 'league']) {
      el.innerHTML = tabs(TABS, tab) + '<div id="cp-body"></div>';
      el.querySelector('.fs-tabs').onclick = (e) => { const b = e.target.closest('[data-tab]'); if (b) FS.go('comps/' + b.dataset.tab); };
      const body = el.querySelector('#cp-body');
      await (VIEWS[tab] || VIEWS.league)(body);
      body.addEventListener('click', fixtureClick);
    },
  });

  const fxRow = (f) => {
    const sc = f.score ? `${f.score[0]}–${f.score[1]}${f.pens ? ` (${f.pens[0]}–${f.pens[1]} pens)` : ''}` : f.status === 'live' ? 'Live' : when(f.kickoffAt || f.deadlineAt);
    const can = f.mine && f.status === 'open' && f.vsManager;
    return `<div class="fs-row ${f.mine ? 'fs-me' : ''}"><span class="fs-grow"><b>${esc(f.home)} <span class="fs-num">${esc(sc)}</span> ${esc(f.away)}</b><small>${esc(f.name || (f.comp === 'league' ? `Matchday ${f.round}` : `Round ${f.round}`))}${f.vsManager ? ' · real manager' : ''}${f.how ? ' · ' + esc(f.how) : ''}</small></span>
      ${can ? `<span class="fs-btns"><button class="fs-btn fs-small fs-go" data-ready="${esc(f.id)}">I'm ready</button><button class="fs-btn fs-small" data-simulate="${esc(f.id)}">Play it out</button></span>` : f.mine && f.status === 'open' && f.comp === 'league' ? '<a class="fs-btn fs-small fs-go" href="#/play">Play</a>' : ''}</div>`;
  };
  async function fixtureClick(e) {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.ready) await act(b, () => api('/api/comps/ready', { fixtureId: b.dataset.ready }), 'Ready. It kicks off when your opponent is ready too.');
    else if (b.dataset.simulate) { if (await FS.confirm({ title: 'Play it out without you?', text: 'Your lineup and plan play the match now.', yes: 'Play it out' }) && await act(b, () => api('/api/comps/simulate', { fixtureId: b.dataset.simulate }), 'Played.')) FS.route(); }
  }

  const VIEWS = {
    async predict(el) {
      const c = await api('/api/comps');
      const games = c.today || [];
      const row = (f) => {
        const p = f.myPick || {}, open = f.status === 'open';
        return `<form class="fs-row fs-pred" data-fx="${esc(f.id)}"><span class="fs-grow"><b>${esc(f.home)} v ${esc(f.away)}</b><small>${f.score ? `Final ${f.score.join('–')}` : f.status === 'live' ? 'Playing now' : 'Kicks off ' + when(f.kickoffAt || f.deadlineAt)}${p.result ? ` · your pick: ${{ H: esc(f.home), D: 'draw', A: esc(f.away) }[p.result]}${p.score ? ' ' + p.score.join('–') : ''}` : ''}</small></span>
          ${open ? `<span class="fs-btns"><select class="fs-select fs-small" name="result" aria-label="Result"><option value="H" ${p.result === 'H' ? 'selected' : ''}>Home win</option><option value="D" ${p.result === 'D' ? 'selected' : ''}>Draw</option><option value="A" ${p.result === 'A' ? 'selected' : ''}>Away win</option></select><input class="fs-input fs-sc" name="h" type="number" min="0" max="15" inputmode="numeric" placeholder="–" value="${p.score ? p.score[0] : ''}" aria-label="Home goals"><input class="fs-input fs-sc" name="a" type="number" min="0" max="15" inputmode="numeric" placeholder="–" value="${p.score ? p.score[1] : ''}" aria-label="Away goals"><button class="fs-btn fs-small fs-go">${p.result ? 'Change' : 'Predict'}</button></span>` : '<span class="fs-tag">Closed</span>'}</form>`;
      };
      el.innerHTML = `<div class="fs-card"><h2>Predict today's games <span class="fs-tag">${fmt(c.predictPoints || 0)} points this week</span></h2>
        <p class="fs-muted">Pick the result of today's games in your league: 3 points for the right result, 2 more for the exact score (the score is optional). The week's top 3 win 1,000, 600 and 300 MW.</p>
        ${games.map(row).join('') || empty('No games to predict right now. Come back on the next matchday.')}</div>`;
      el.addEventListener('submit', (e) => {
        e.preventDefault();
        const f = e.target, h = f.h.value, a = f.a.value;
        const body = { fixtureId: f.dataset.fx, result: f.result.value };
        if (h !== '' && a !== '') body.score = [Number(h), Number(a)];
        act(f.querySelector('button'), () => api('/api/comps/predict', body), 'Prediction saved.').then((r) => r && FS.route());
      });
    },

    async league(el) {
      const c = await api('/api/comps');
      const lg = c.league;
      if (!lg) { el.innerHTML = `<div class="fs-card">${empty('You join a league with your first match. Play one and come back.')}<a class="fs-btn fs-go" href="#/play">Play</a></div>`; return; }
      const zone = { up: 'Promotion', down: 'Relegation' };
      el.innerHTML = `<div class="fs-card"><h2>${esc(lg.name)}${lg.sub ? ` · ${esc(lg.sub)}` : ''} <span class="fs-tag">Season ${c.season} · Matchday ${c.matchday} of ${c.matchdays}</span></h2>
          <p class="fs-muted">${esc(c.raceText || '')} The season ends ${when(c.endsAt)}. Prizes: ${(lg.prizes || []).map((p, i) => `${FS.nth(i + 1)} ${fmt(p)}`).join(', ')} MW. Golden Boot ${fmt(lg.boot)} MW.</p>
          <div class="fs-scroll"><table class="fs-table"><thead><tr><th>#</th><th>Club</th><th>P</th><th>W</th><th>D</th><th>L</th><th>GD</th><th>Pts</th><th class="fs-hide-s">Form</th></tr></thead><tbody>
          ${lg.table.map((r) => `<tr class="${r.you ? 'me' : ''} ${r.zone ? 'z-' + r.zone : ''}" title="${esc(zone[r.zone] || '')}"><td>${r.pos}</td><td>${r.ai ? esc(r.club) : `<a class="fs-link" href="#/manager/${esc(r.clubId)}">${esc(r.club)}</a>`}</td><td>${r.p}</td><td>${r.w}</td><td>${r.d}</td><td>${r.l}</td><td>${r.gd > 0 ? '+' : ''}${r.gd}</td><td><b>${r.pts}</b></td><td class="fs-hide-s">${(r.form || []).map((x) => `<span class="fs-res fs-res-${x === 'W' ? 'win' : x === 'L' ? 'loss' : 'draw'}">${esc(x)}</span>`).join('')}</td></tr>`).join('')}
          </tbody></table></div><p class="fs-note">Green: promotion. Red: relegation.</p></div>
        <div class="fs-grid two">
          <div class="fs-card"><h2>Today</h2>${(c.today || []).length ? c.today.map(fxRow).join('') : empty('No matches today.')}</div>
          <div class="fs-card"><h2>Top scorers</h2>${(lg.scorers || []).length ? lg.scorers.slice(0, 10).map((s, i) => `<div class="fs-row"><span class="fs-num">${i + 1}</span><span class="fs-grow"><b>${esc(s.name)}</b><small>${esc(s.club)}</small></span><span class="fs-num">${s.goals}</span></div>`).join('') : empty('No goals yet this season.')}</div>
        </div>
        <div class="fs-card"><h2>Your fixtures</h2>${lg.fixtures.filter((f) => f.mine).map(fxRow).join('') || empty('None yet.')}</div>`;
    },

    async cup(el) {
      const c = await api('/api/comps/cup');
      el.innerHTML = `<div class="fs-card"><h2>Fourside Cup #${c.n} <span class="fs-tag">${esc(c.status === 'entries' ? 'Entries open' : c.status === 'done' ? 'Finished' : 'Playing')}</span></h2>
          <p class="fs-muted">Entry ${fmt(c.entry)} MW. Prize pool ${fmt(c.pool)} MW: winner ${fmt(c.prizes.winner)}, runner-up ${fmt(c.prizes.runnerUp)}, semi-finals ${fmt(c.prizes.semi)}. ${c.status === 'entries' ? `The draw is ${when(c.drawAt)}. ${c.entries} clubs in so far.` : ''}</p>
          ${c.champion ? `<p><b>Champion: ${esc(c.champion)}</b></p>` : ''}
          ${c.status === 'entries' ? (c.entered ? '<p class="fs-good">You\'re in. Good luck!</p>' : `<button class="fs-btn fs-go" id="cup-in">Enter for ${fmt(c.entry)} MW</button>`) : ''}</div>
        ${c.rounds.map((r) => `<div class="fs-card"><h2>${esc(r.name || `Round ${r.round}`)}</h2>${r.ties.map(fxRow).join('')}</div>`).join('')}
        ${c.past.length ? `<div class="fs-card"><h2>Past winners</h2>${c.past.map((p) => `<div class="fs-row"><span class="fs-grow"><b>#${p.n} ${esc(p.champion || '')}</b><small>beat ${esc(p.runnerUp || '')} ${p.score ? p.score.join('–') : ''}</small></span></div>`).join('')}</div>` : ''}`;
      const b = el.querySelector('#cup-in');
      if (b) b.onclick = async () => { if (await act(b, () => api('/api/comps/cup/enter', {}, { idem: true }), 'You\'re in the cup.')) { FS.refreshBar && FS.refreshBar(); VIEWS.cup(el); } };
    },

    async tournaments(el) {
      const t = await api('/api/comps/tournaments');
      const tr = (x) => `<div class="fs-row"><span class="fs-grow"><b>${esc(x.name)}</b><small>${x.count}/${x.size} clubs · ${x.entry ? fmt(x.entry) + ' MW entry' : 'free'} · ${esc(x.mode === 'shootout' ? 'penalty shootouts' : 'matches')} · starts ${when(x.startsAt)} · by ${esc(x.host)}${x.code ? ` · code <b>${esc(x.code)}</b>` : ''}${x.champion ? ` · won by ${esc(x.champion)}` : ''}</small></span>
        ${x.status === 'joining' ? (x.joined ? `<button class="fs-btn fs-small" data-leave="${esc(x.id)}">Leave</button>` : `<button class="fs-btn fs-small fs-go" data-join="${esc(x.id)}">Join</button>`) : `<span class="fs-tag">${esc(x.status)}</span>`}</div>`;
      el.innerHTML = `${t.myTies.length ? `<div class="fs-card"><h2>Your ties</h2>${t.myTies.map(fxRow).join('')}</div>` : ''}
        <div class="fs-card"><h2>Open now</h2>${t.tournaments.length ? t.tournaments.map(tr).join('') : empty('Daily tournaments open 30 minutes before they start.')}
          <form class="fs-inline" id="t-code"><input class="fs-input" name="code" placeholder="Got a code?" maxlength="6" autocomplete="off"><button class="fs-btn">Join with code</button></form></div>
        <div class="fs-card"><h2>Host your own</h2>${t.host.ok ? `<form id="t-new" class="fs-form">
            <label class="fs-field">Name<input class="fs-input" name="name" maxlength="30" required placeholder="Friday Night Cup"></label>
            <label class="fs-field">Clubs<select class="fs-select" name="size">${t.options.sizes.map((s) => `<option>${s}</option>`).join('')}</select></label>
            <label class="fs-field">Entry (MW)<select class="fs-select" name="entry">${t.options.entries.map((s) => `<option value="${s}">${s ? fmt(s) : 'Free'}</option>`).join('')}</select></label>
            <label class="fs-field">Type<select class="fs-select" name="mode"><option value="match">Matches</option><option value="shootout">Penalty shootouts</option></select></label>
            <label class="fs-field">Starts in<select class="fs-select" name="startsInMin"><option value="30">30 minutes</option><option value="60">1 hour</option><option value="180">3 hours</option></select></label>
            <button class="fs-btn fs-go">Create${t.host.viaFreeTry ? ' (free try)' : ''}</button></form>` : `<p class="fs-muted">${esc(t.host.reason ? t.host.reason + ' to host tournaments.' : 'Hosting comes with a bigger plan.')}</p><a class="fs-btn" href="#/plans">See plans</a>`}</div>
        ${t.recent.length ? `<div class="fs-card"><h2>Recently finished</h2>${t.recent.map(tr).join('')}</div>` : ''}`;
      el.onclick = async (e) => {
        const b = e.target.closest('button[data-join],button[data-leave]'); if (!b) return;
        if (b.dataset.join) { if (await act(b, () => api('/api/comps/tournaments/join', { id: b.dataset.join }, { idem: true }), 'You\'re in.')) VIEWS.tournaments(el); }
        else if (await act(b, () => api('/api/comps/tournaments/leave', { id: b.dataset.leave }), 'You left.')) VIEWS.tournaments(el);
      };
      el.querySelector('#t-code').onsubmit = async (e) => { e.preventDefault(); const code = e.target.code.value.trim(); if (!code) return; if (await act(e.target.querySelector('button'), () => api('/api/comps/tournaments/join', { code }, { idem: true }), 'You\'re in.')) VIEWS.tournaments(el); };
      const nf = el.querySelector('#t-new');
      if (nf) nf.onsubmit = async (e) => {
        e.preventDefault();
        const f = e.target, body = { name: f.name.value.trim(), size: Number(f.size.value), entry: Number(f.entry.value), mode: f.mode.value, startsInMin: Number(f.startsInMin.value) };
        const r = await act(f.querySelector('button'), () => api('/api/comps/tournaments', body, { idem: true }));
        if (r) { toast(`Created. Share the code ${r.tournament.code} with friends.`); VIEWS.tournaments(el); }
      };
    },

    async awards(el) {
      const a = await api('/api/comps/awards');
      el.innerHTML = `<div class="fs-card"><h2>Player of the Month <span class="fs-tag">${fmt(a.prize)} MW prize</span></h2>
          <p class="fs-muted">${a.voteOpen ? 'Voting is open: one vote each, not for your own player.' : 'Points come from goals and ratings. Voting opens later in the month.'}</p>
          ${a.potm.length ? a.potm.map((p, i) => `<div class="fs-row"><span class="fs-num">${i + 1}</span><span class="fs-grow"><b>${esc(p.name)}</b><small>${esc(p.club)} · ${p.goals} goals in ${p.apps} games</small></span><span class="fs-num">${p.pts}</span>
            ${a.voteOpen ? (a.myVote === p.playerId ? '<span class="fs-tag">Your vote</span>' : a.myVote ? '' : `<button class="fs-btn fs-small" data-vote="${esc(p.playerId)}">Vote</button>`) : ''}</div>`).join('') : empty('Nobody has played this month yet.')}</div>
        <div class="fs-card"><h2>Season awards so far</h2>${a.season.length ? a.season.map((s) => `<div class="fs-row"><span class="fs-grow"><b>${esc(s.award)}</b><small>${esc(s.who)}</small></span><span class="fs-tag">${esc(s.v)}</span></div>`).join('') : empty('Play a league match to join a league.')}</div>`;
      el.onclick = async (e) => { const b = e.target.closest('[data-vote]'); if (b && await act(b, () => api('/api/comps/vote', { playerId: b.dataset.vote }), 'Vote in.')) VIEWS.awards(el); };
    },

    async honours(el) {
      const h = await api('/api/comps/honours');
      el.innerHTML = `<div class="fs-card"><h2>Your trophy cabinet</h2>${h.cabinet.length ? h.cabinet.map((t) => `<div class="fs-row"><span class="fs-trophy" aria-hidden="true">🏆</span><span class="fs-grow"><b>${esc(t.name)}</b><small>${new Date(t.at).toLocaleDateString()}</small></span></div>`).join('') : empty('No trophies yet. Win your league, the cup or a tournament.')}</div>
        <div class="fs-grid two"><div class="fs-card"><h2>Division 1 champions</h2>${h.champions.length ? h.champions.map((c) => `<div class="fs-row"><span class="fs-grow"><b>${esc(c.champion || '—')}</b><small>Season ${c.season}</small></span></div>`).join('') : empty('The first season is still on.')}</div>
        <div class="fs-card"><h2>Cup winners</h2>${h.cups.length ? h.cups.map((c) => `<div class="fs-row"><span class="fs-grow"><b>${esc(c.champion || '—')}</b><small>Cup #${c.n}</small></span></div>`).join('') : empty('No cup finals yet.')}</div></div>`;
    },
  };
})();
