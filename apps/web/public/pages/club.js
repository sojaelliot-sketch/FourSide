// My Club: squad and lineup, tactics, training, academy, stadium, identity (name, kits, badge),
// finances, and the daily reward, spin and missions.
(() => {
  'use strict';
  const { esc, fmt, api, act, toast, empty, page, tabs, stat, playerRow } = FS;
  const K_PATTERNS = ['plain', 'stripes', 'pinstripes', 'hoops', 'halves', 'sash', 'chevrons', 'check', 'split', 'band', 'panels'];
  const B_SHAPES = ['shield', 'heater', 'crest', 'round', 'diamond', 'hexagon', 'square', 'star'];
  const B_PATTERNS = ['plain', 'stripes', 'pinstripes', 'hoops', 'halves', 'sash', 'chevrons', 'check', 'quarters'];
  const B_EMBLEMS = ['none', 'ball', 'star', 'crown', 'anchor', 'bolt', 'wave', 'castle', 'tree', 'flame'];
  const BASIC = 4;
  const cap = (x) => String(x).replace(/^\w/, (m) => m.toUpperCase()).replace(/-/g, ' then ');
  const optList = (list, sel, paid) => list.map((x, i) => `<option value="${x}" ${x === sel ? 'selected' : ''}>${cap(x)}${paid && i >= BASIC ? ' ★' : ''}</option>`).join('');
  const SLIDERS = [['mentality', 'Mentality', 'Defend', 'Attack'], ['press', 'Pressing', 'Sit off', 'Press high'], ['tempo', 'Tempo', 'Slow', 'Fast'], ['width', 'Width', 'Narrow', 'Wide'], ['line', 'Defensive line', 'Deep', 'High'], ['passing', 'Passing', 'Short', 'Long']];
  const TALK = { praise: 'Praise', calm: 'Calm', demand: 'Demand more', promise: 'Promise a start' };
  let PS = null;   // PlayStyle names
  const psName = (k) => { const x = PS && PS.playstyles.find((p) => p.key === String(k).replace(/\+$/, '')); return x ? x.name + (String(k).endsWith('+') ? '+' : '') : k; };

  page('club', {
    title: 'My Club',
    async render(el, [tab = 'overview']) {
      if (!PS) PS = await api('/api/playstyles').catch(() => ({ playstyles: [], traits: [] }));
      const c = await api('/api/club');
      // the sections are in the side menu (chips on phone), from shell.js
      el.innerHTML = '<div id="club-body" class="fs-grid"></div>';
      const body = el.querySelector('#club-body');
      await (VIEWS[tab] || VIEWS.overview)(body, c);
    },
  });

  // ─── squad and lineup ───
  const VIEWS = {
    async squad(el, c) {
      const byId = new Map(c.players.map((p) => [p.id, p]));
      const saved = c.lineup || { outfield: [], bench: [] };
      // an injured or banned starter: suggest the best fit player of his kind in his place
      const unfit = (p) => !p || p.injuredUntil || p.suspended > 0;
      const lu = { ...saved, outfield: [...(saved.outfield || [])] };
      const taken = new Set([lu.gk, ...lu.outfield]);
      const cover = (keeper) => c.players.filter((p) => !taken.has(p.id) && !unfit(p) && (p.role === 'goalkeeper') === keeper).sort((a, b) => b.ovr - a.ovr)[0];
      const notes = [];
      const fix = (id, keeper, set) => { const p = byId.get(id); if (!unfit(p)) return; const s = cover(keeper); if (s) { taken.add(s.id); set(s.id); notes.push(`${p ? p.name : 'A starter'} is ${p && p.injuredUntil ? 'injured' : 'banned'}: ${s.name} is picked instead. Save to keep it.`); } else if (p) notes.push(`${p.name} is ${p.injuredUntil ? 'injured' : 'banned'} and nobody can take his place. ${p.injuredUntil ? 'Sign a player in Transfers.' : 'He plays anyway and serves the ban.'}`); };
      fix(lu.gk, true, (v) => { lu.gk = v; });
      lu.outfield.forEach((id, i) => fix(id, false, (v) => { lu.outfield[i] = v; }));
      const starters = [lu.gk, ...(lu.outfield || [])];
      const keepers = c.players.filter((p) => p.role === 'goalkeeper'), outs = c.players.filter((p) => p.role !== 'goalkeeper');
      const opt = (list, sel) => list.map((p) => `<option value="${esc(p.id)}" ${p.id === sel ? 'selected' : ''}>${esc(p.name)} · ${esc(p.pos)} ${p.ovr}${p.injuredUntil ? ' (injured)' : ''}</option>`).join('');
      const sq = c.squads || { slots: 1, list: [] };
      const switcher = sq.list.length > 1 ? `<div class="fs-card"><h2>Your squads <span class="fs-tag">${sq.list.length} of ${sq.slots}</span></h2>
        <div class="fs-btns">${sq.list.map((s) => `<button class="fs-btn ${s.index === sq.active ? 'fs-go' : ''}" data-sq="${s.index}" ${sq.usable.includes(s.index) ? '' : 'disabled title="Needs a bigger plan"'}>${esc(s.name)}${s.index === sq.active ? ' (in use)' : ''}</button>`).join('')}<button class="fs-btn fs-small" id="sq-rn">Rename this squad</button></div>
        <p class="fs-note">Each squad keeps its own lineup and game plans. The one in use plays your matches.</p></div>` : '';
      el.innerHTML = switcher + `<div class="fs-grid side">
        <div class="fs-card"><h2>Starting four <span class="fs-tag">Rating ${c.team.ovr} · Chemistry ${c.team.chemistry}</span></h2>
          ${notes.map((n) => `<p class="fs-warn" style="font-size:13.5px;margin:0 0 10px">${esc(n)}</p>`).join('')}
          <form id="lineup">
            <label class="fs-field">Keeper<select class="fs-select" name="gk">${opt(keepers, lu.gk)}</select></label>
            ${[0, 1, 2].map((i) => `<label class="fs-field">Outfield ${i + 1}<select class="fs-select" name="o${i}">${opt(outs, (lu.outfield || [])[i])}</select></label>`).join('')}
            <label class="fs-field">Captain<select class="fs-select" name="captain">${starters.filter((id) => byId.has(id)).map((id) => `<option value="${esc(id)}" ${id === lu.captain ? 'selected' : ''}>${esc(byId.get(id).name)}</option>`).join('')}</select></label>
            <button class="fs-btn fs-go fs-wide">Save lineup</button>
            <p class="fs-note">Everyone else sits on the bench (up to 4), best first. Chemistry grows as players play together, and with players from the same country.</p>
          </form>
        </div>
        <div class="fs-card"><h2>Squad <span class="fs-tag">${c.players.length} players · wages ${fmt(c.wages)}/week</span></h2>
          ${c.players.slice().sort((a, b) => (starters.includes(b.id) - starters.includes(a.id)) || b.ovr - a.ovr).map((p) => playerRow({ ...p, captain: p.id === lu.captain }, `<span class="fs-tag">${starters.includes(p.id) ? 'Starter' : 'Bench'}</span>`)).join('')}
          <p class="fs-note">Tap a player to train him, talk to him, renew or release.</p>
        </div></div>`;
      el.querySelector('#lineup').onsubmit = async (e) => {
        e.preventDefault();
        const f = e.target, gk = f.gk.value, outfield = [f.o0.value, f.o1.value, f.o2.value];
        if (new Set(outfield).size < 3) { toast('Pick three different outfield players.'); return; }
        let captain = f.captain.value; if (![gk, ...outfield].includes(captain)) captain = outfield[0];
        const bench = c.players.filter((p) => ![gk, ...outfield].includes(p.id) && !p.injuredUntil).sort((a, b) => b.ovr - a.ovr).slice(0, 4).map((p) => p.id);
        const r = await act(f.querySelector('button'), () => api('/api/club/lineup', { lineup: { gk, outfield, bench, captain } }), 'Lineup saved.');
        if (r) FS.route();
      };
      el.onclick = async (e) => {
        const q = e.target.closest('[data-sq]');
        if (q) { if (Number(q.dataset.sq) !== sq.active) act(q, () => api('/api/club/squads/switch', { to: Number(q.dataset.sq) }), 'Squad switched.').then((r) => r && FS.route()); return; }
        if (e.target.id === 'sq-rn') { const cur = sq.list.find((s) => s.index === sq.active); const v = await FS.askText({ title: 'Rename this squad', value: cur ? cur.name : '', max: 20 }); if (v) act(e.target, () => api('/api/club/squads/rename', { index: sq.active, name: v }), 'Squad renamed.').then((r) => r && FS.route()); return; }
        const r = e.target.closest('[data-player]'); if (r) playerCard(byId.get(r.dataset.player), c);
      };
    },

    async overview(el, c) {
      const byId = new Map(c.players.map((p) => [p.id, p]));
      const lu = c.lineup || { outfield: [] };
      const xi = [lu.gk, ...(lu.outfield || [])].map((id) => byId.get(id)).filter(Boolean);
      const hurt = c.players.filter((p) => p.injuredUntil || p.suspended > 0);
      const expiring = c.players.filter((p) => p.contract && p.contract.seasons <= 1);
      const tired = c.players.filter((p) => (p.condition ?? 100) < 50);
      const m = c.missions && c.missions.list || [];
      const todo = [];
      if (c.daily.canClaim) todo.push(['club/daily', 'Claim your daily reward']);
      if (c.daily.spinsLeft > 0) todo.push(['club/daily', `Spin the wheel (${c.daily.spinsLeft} left)`]);
      if (expiring.length) todo.push(['club/contracts', `${expiring.length} contract${expiring.length > 1 ? 's' : ''} end this season`]);
      if (hurt.length) todo.push(['club/squad', `${hurt.length} player${hurt.length > 1 ? 's' : ''} injured or banned`]);
      if (c.ground.dormant) todo.push(['club/finances', 'Stadium upkeep unpaid']);
      const trainable = c.players.filter((p) => p.nextStat && p.trainedToday < c.training.perDay && (p.condition ?? 100) >= c.training.minCondition && !p.injuredUntil).length;
      if (trainable) todo.push(['club/training', `${trainable} player${trainable > 1 ? 's' : ''} can still train today`]);
      el.innerHTML = `<div class="fs-card fs-ov-head">
          <div class="fs-ov-crest">${FSArt.badge(c.badge || { shape: 'shield', pattern: 'halves', c1: '#1E2738', c2: '#2F4B8A', c3: '#F1E6CF', emblem: 'star', letters: (c.club.name || '').replace(/[^A-Za-z]/g, '').slice(0, 3).toUpperCase() }, 74)}</div>
          <div class="fs-grow"><h2 style="margin:0 0 4px">${esc(c.club.name)}</h2><p class="fs-muted" style="margin:0">${esc(c.plan.name)} plan · ${esc(c.ground.name)} · ${fmt(c.club.coins)} MW</p></div>
          <div class="fs-ov-kits">${FSArt.kit((c.kits && c.kits.home) || { c1: '#1E2738', c2: '#2F4B8A', trim: '#F1E6CF', pattern: 'stripes' }, 58)}${FSArt.kit((c.kits && c.kits.away) || { c1: '#F1E6CF', c2: '#1E2738', trim: '#1E2738', pattern: 'plain' }, 58)}</div></div>
        <dl class="fs-stats">${stat('Team rating', c.team.ovr)}${stat('Chemistry', c.team.chemistry)}${stat('Captain', c.team.captain ? esc(c.team.captain.name) : '–')}${stat('Squad', c.players.length + ' players')}${stat('Wages', fmt(c.wages) + ' MW', 'a week')}${stat('Streak', c.daily.streak.n + ' days')}</dl>
        <div class="fs-grid two">
          <div class="fs-card"><h2>Starting four <a class="fs-link" href="#/club/squad">Change</a></h2>${xi.map((p) => playerRow({ ...p, captain: p.id === lu.captain })).join('') || empty('Pick your lineup in Squad.')}</div>
          <div class="fs-card"><h2>To do</h2>${todo.map(([to, t]) => `<a class="fs-row fs-rowlink" href="#/${to}"><span class="fs-grow"><b>${esc(t)}</b></span><span aria-hidden="true">›</span></a>`).join('') || empty('All done for now. Play a match!')}
            ${m.length ? `<h3>Missions</h3>${m.map((x) => `<div class="fs-row"><span class="fs-grow"><b>${esc(x.text)}${x.done ? ' <span class="fs-good">✓</span>' : ''}</b><div class="fs-bar"><i style="width:${Math.min(100, (x.progress / x.target) * 100)}%"></i></div></span><span class="fs-num">${fmt(x.reward)}</span></div>`).join('')}` : ''}</div>
        </div>
        ${tired.length ? `<div class="fs-card"><h2>Needs rest</h2>${tired.map((p) => playerRow(p, `<span class="fs-tag">${p.condition}%</span>`)).join('')}<p class="fs-note">Condition comes back a little every hour. Energy drinks in the shop help.</p></div>` : ''}`;
      el.onclick = (e) => { const r = e.target.closest('[data-player]'); if (r) playerCard(byId.get(r.dataset.player), c); };
    },

    async training(el, c) {
      const t = c.training;
      const rows = c.players.slice().sort((a, b) => b.ovr - a.ovr).map((p) => {
        const left = Math.max(0, t.perDay - p.trainedToday);
        const why = !p.nextStat ? 'At his ceiling' : p.injuredUntil ? 'Injured' : (p.condition ?? 100) < t.minCondition ? `Too tired (${p.condition}%)` : !left ? 'Done for today' : '';
        return `<div class="fs-row fs-train" data-pid="${esc(p.id)}"><span class="fs-grow" data-player="${esc(p.id)}"><b>${esc(p.name)} <span class="fs-tag">${esc(p.pos)} ${p.ovr}</span></b><small>${p.nextStat ? `Best stat to train: ${esc(p.nextStat)} ${p.stats[p.nextStat]}/${p.ceiling}` : 'Maxed out'} · condition ${p.condition}% · ${left}/${t.perDay} sessions left</small></span>
          ${why ? `<span class="fs-tag">${esc(why)}</span>` : `<span class="fs-btns"><button class="fs-btn fs-small fs-go" data-tr="0">Train ${fmt(p.trainCost)}</button><button class="fs-btn fs-small" data-tr="1" title="Bigger gain, never zero">Elite ${fmt(p.eliteCost)}</button></span>`}</div>`;
      }).join('');
      el.innerHTML = `<div class="fs-card"><h2>Training ground <span class="fs-tag">${t.perDay} sessions a player a day</span></h2>
        <p class="fs-muted">Each session trains the stat that lifts his rating most. Elite sessions cost more and always add at least 1. Every session costs ${t.tire}% condition; under ${t.minCondition}% he rests.</p>
        <p class="fs-msg" id="tr-msg" role="status"></p>${rows}
        <p class="fs-note">To pick a stat yourself, tap the player's name. A bigger stadium trains faster. More sessions a day come with higher plans.</p></div>`;
      const byId = new Map(c.players.map((p) => [p.id, p]));
      el.onclick = async (e) => {
        const b = e.target.closest('[data-tr]');
        if (b) { const pid = b.closest('[data-pid]').dataset.pid; const r = await act(b, () => api('/api/club/train', { playerId: pid, elite: b.dataset.tr === '1' }, { idem: true })); if (r) { el.querySelector('#tr-msg').textContent = `${byId.get(pid).name}: ${r.verdict} ${r.stat} ${r.before} → ${r.before + r.gain}${r.ovrAfter > r.ovrBefore ? ` · rating ${r.ovrBefore} → ${r.ovrAfter}` : ''} (−${fmt(r.cost)} MW)`; setTimeout(() => FS.route(), 1400); } return; }
        const r = e.target.closest('[data-player]'); if (r) playerCard(byId.get(r.dataset.player), c);
      };
    },

    async contracts(el, c) {
      const list = c.players.slice().sort((a, b) => ((a.contract || {}).seasons || 0) - ((b.contract || {}).seasons || 0) || b.ovr - a.ovr);
      el.innerHTML = `<div class="fs-card"><h2>Contracts <span class="fs-tag">Wages ${fmt(c.wages)} MW a week</span></h2>
        <p class="fs-muted">A season is one week. When a contract runs out the player leaves for free, so renew the ones you want to keep. Unhappy players (morale under 30) won't sign.</p>
        ${list.map((p) => { const s = (p.contract || {}).seasons || 0, room = 3 - s; return `<div class="fs-row" data-pid="${esc(p.id)}"><span class="fs-grow" data-player="${esc(p.id)}"><b>${esc(p.name)} <span class="fs-tag">${esc(p.pos)} ${p.ovr}</span></b><small>${s ? `${s} season${s > 1 ? 's' : ''} left` : 'No contract'} · ${fmt((p.contract || {}).wage || 0)} MW a week · morale ${p.morale}</small></span>
          ${s <= 1 ? '<span class="fs-tag fs-warn">Ends soon</span>' : ''}${room > 0 ? `<select class="fs-select fs-small" aria-label="Seasons to add">${[1, 2, 3].filter((n) => n <= room).map((n) => `<option value="${n}">+${n} (${fmt(p.renewFee[n - 1])} MW)</option>`).join('')}</select><button class="fs-btn fs-small fs-go" data-renew>Renew</button>` : '<span class="fs-tag">Signed up</span>'}</div>`; }).join('')}
        <p class="fs-note">New wage after renewing is based on his value now.</p></div>`;
      const byId = new Map(c.players.map((p) => [p.id, p]));
      el.onclick = (e) => {
        const b = e.target.closest('[data-renew]');
        if (b) { const row = b.closest('[data-pid]'); act(b, () => api('/api/club/renew', { playerId: row.dataset.pid, seasons: Number(row.querySelector('select').value) }, { idem: true }), (r) => `Renewed: ${r.contract.seasons} seasons, ${fmt(r.fee)} MW.`).then((r) => r && FS.route()); return; }
        const r = e.target.closest('[data-player]'); if (r && !e.target.closest('select')) playerCard(byId.get(r.dataset.player), c);
      };
    },

    async tactics(el, c) {
      const shop = await api('/api/shop');
      const own = (list) => list.filter((x) => x.owned);
      const cur = c.plans[c.activePlan] || c.plans.A;
      const slots = ['A', 'B', 'C'];
      el.innerHTML = `<div class="fs-card"><h2>Game plan</h2>
        ${FS.tabs(slots.map((s) => [s, `Plan ${s}${c.activePlan === s ? ' (in use)' : ''}`]), c.activePlan, 'data-slot')}
        <form id="plan">
          <label class="fs-field">Formation<select class="fs-select" name="formation">${own(shop.formations).map((x) => `<option value="${esc(x.key)}">${esc(x.name)} (${esc(x.key)})</option>`).join('')}</select></label>
          <label class="fs-field">Approach<select class="fs-select" name="approach">${own(shop.approaches).map((x) => `<option value="${esc(x.key)}">${esc(x.name)}</option>`).join('')}</select></label>
          <label class="fs-field">Play style<select class="fs-select" name="style">${own(shop.styles).map((x) => `<option value="${esc(x.key)}">${esc(x.name)}</option>`).join('')}</select></label>
          ${SLIDERS.map(([k, n, lo, hi]) => `<label class="fs-field">${n} <span class="fs-range"><small>${lo}</small><input type="range" min="0" max="4" step="1" name="${k}"><small>${hi}</small></span></label>`).join('')}
          <div class="fs-btns"><button class="fs-btn fs-go" name="save">Save plan</button><button type="button" class="fs-btn" id="use">Use this plan</button></div>
          <p class="fs-note">More formations, approaches and styles are in the shop (Transfers → Shop). Plan C needs the Club plan (one free try).</p>
        </form></div>`;
      let slot = c.activePlan;
      const f = el.querySelector('#plan');
      const fill = (p) => { p = p || cur; f.formation.value = p.formation; f.approach.value = p.approach; f.style.value = p.style; SLIDERS.forEach(([k]) => { f[k].value = (p.sliders || {})[k] ?? 2; }); };
      fill(c.plans[slot]);
      el.querySelector('.fs-tabs').onclick = (e) => { const b = e.target.closest('[data-slot]'); if (!b) return; slot = b.dataset.slot; el.querySelectorAll('[data-slot]').forEach((x) => x.setAttribute('aria-selected', x === b)); fill(c.plans[slot]); };
      f.onsubmit = async (e) => {
        e.preventDefault();
        const plan = { formation: f.formation.value, approach: f.approach.value, style: f.style.value, sliders: Object.fromEntries(SLIDERS.map(([k]) => [k, Number(f[k].value)])) };
        const r = await act(f.querySelector('[name=save]'), () => api('/api/club/plan', { slot, plan }), `Plan ${slot} saved.`);
        if (r) c.plans[slot] = r.plan;
      };
      el.querySelector('#use').onclick = (e) => act(e.target, () => api('/api/club/plan/use', { slot }), `Plan ${slot} is now in use.`).then((r) => { if (r) FS.route(); });
    },

    async daily(el, c) {
      const d = c.daily, m = c.missions;
      el.innerHTML = `<div class="fs-grid two">
        <div class="fs-card"><h2>Daily reward <span class="fs-tag">Streak ${d.streak.n} · best ${d.streak.best}</span></h2>
          <p class="fs-muted">Come back every day: the reward grows with your streak, and day 7 adds a Starter pack.</p>
          <button class="fs-btn fs-go fs-wide" id="claim" ${d.canClaim ? '' : 'disabled'}>${d.canClaim ? 'Claim today\'s reward' : 'Claimed today. Back tomorrow'}</button></div>
        <div class="fs-card"><h2>Daily spin <span class="fs-tag">${d.spinsLeft} left</span></h2>
          <p class="fs-muted">Spin for MW, packs, boosts and more.</p><button class="fs-btn fs-go fs-wide" id="spin" ${d.spinsLeft > 0 ? '' : 'disabled'}>Spin</button><p class="fs-msg" id="spin-msg" role="status"></p></div>
      </div>
      <div class="fs-card"><h2>Today's missions</h2>
        ${(m.list || []).map((x, i) => `<div class="fs-row"><span class="fs-grow"><b>${esc(x.text)}${x.done ? ' <span class="fs-good">✓</span>' : ''}</b><small>${esc(x.how || '')}</small><div class="fs-bar"><i style="width:${Math.min(100, (x.progress / x.target) * 100)}%"></i></div></span><span class="fs-num">${fmt(x.reward)} MW</span>${!x.done ? `<button class="fs-btn fs-small" data-reroll="${i}">Swap</button>` : ''}</div>`).join('')}
        <p class="fs-note">Missions pay as soon as they're done. Finish all of them for a bonus.</p></div>`;
      el.querySelector('#claim').onclick = (e) => act(e.target, () => api('/api/club/daily', {}, { idem: true }), (r) => `+${fmt(r.coins)} MW. Streak ${r.streak ? r.streak.n || r.streak : ''}`).then((r) => r && FS.route());
      el.querySelector('#spin').onclick = async (e) => {
        const r = await act(e.target, () => api('/api/club/spin', {}, { idem: true }));
        if (r) { el.querySelector('#spin-msg').textContent = `You won: ${r.prize ? (r.prize.label || r.prize.name || r.prize.kind) : r.label || 'a prize'}`; setTimeout(() => FS.route(), 1800); }
      };
      el.onclick = (e) => { const b = e.target.closest('[data-reroll]'); if (b) act(b, () => api('/api/club/missions/reroll', { index: Number(b.dataset.reroll) }), 'Mission swapped.').then((r) => r && FS.route()); };
    },

    async academy(el, c) {
      const a = c.academy;
      el.innerHTML = `<div class="fs-card"><h2>Academy <span class="fs-tag">Level ${a.level} · ${a.prospects.length}/${a.slots} places</span></h2>
        <p class="fs-muted">Scout young players. They grow each week and can join your first team at 16.</p>
        <div class="fs-btns"><button class="fs-btn fs-go" id="scout">Scout a prospect (${fmt(a.scoutCost)} MW)</button>${a.nextCost ? `<button class="fs-btn" id="up">Upgrade academy (${fmt(a.nextCost)} MW)</button>` : ''}</div>
        <h3>Prospects</h3>${a.prospects.length ? a.prospects.map((p) => playerRow(p, `<span class="fs-btns"><button class="fs-btn fs-small" data-promote="${esc(p.id)}">Promote</button><button class="fs-btn fs-small fs-danger" data-arel="${esc(p.id)}">Release</button></span>`)).join('') : empty('No prospects yet. Scout one.')}</div>`;
      el.querySelector('#scout').onclick = (e) => act(e.target, () => api('/api/club/academy/scout', {}, { idem: true }), (r) => `${r.prospect.name} joins your academy${r.wonderkid ? '. A wonderkid!' : '.'}`).then((r) => r && FS.route());
      const up = el.querySelector('#up'); if (up) up.onclick = () => act(up, () => api('/api/club/academy/upgrade', {}, { idem: true }), 'Academy upgraded.').then((r) => r && FS.route());
      el.onclick = async (e) => {
        const b = e.target.closest('button'); if (!b) return;
        if (b.dataset.promote) act(b, () => api('/api/club/academy/promote', { playerId: b.dataset.promote }), (r) => `${r.promoted} joins the first team.`).then((r) => r && FS.route());
        if (b.dataset.arel && await FS.confirm({ title: 'Release this prospect?', yes: 'Release', danger: true })) act(b, () => api('/api/club/academy/release', { playerId: b.dataset.arel }), 'Released.').then((r) => r && FS.route());
      };
    },

    async stadium(el, c) {
      const g = c.ground, n = g.next, decos = g.decos || [], u = g.ultras || null;
      el.innerHTML = `<div class="fs-card"><h2>${esc(g.name)} <span class="fs-tag">Tier ${g.tier} · ${esc((g.tiers[g.tier] || {}).name || '')}</span></h2>
        <dl class="fs-stats">${stat('Capacity', fmt((g.tiers[g.tier] || {}).capacity || 0))}${stat('Upkeep', fmt(g.upkeep) + ' MW', 'a week')}${stat('Training', '×' + ((g.tiers[g.tier] || {}).train || '1.0'))}${stat('Home pay', '+' + ((g.tiers[g.tier] || {}).coins || 0) + '%')}</dl>
        ${g.dormant ? '<p class="fs-bad">Upkeep is unpaid: your stadium perks are paused until you have the MW.</p>' : ''}
        <div class="fs-btns" style="margin-top:12px">${n && n.ok ? `<button class="fs-btn fs-go" id="up">Build ${esc(n.name)} (${fmt(n.cost)} MW)</button>` : ''}<button class="fs-btn" id="rn">Rename ground</button></div>
        <p class="fs-note">Bigger grounds train faster, help players recover and pay more at home. Upkeep is taken each week; miss it and the bonuses pause.</p></div>
      <div class="fs-grid two">
        <div class="fs-card"><h2>Decorations</h2><p class="fs-muted" style="margin-top:0">Bought once, yours in every stadium you build.</p>
          ${g.decorations.map((d) => `<div class="fs-row"><span class="fs-grow"><b>${esc(d.name)}${decos.includes(d.key) ? ' <span class="fs-good">✓</span>' : ''}</b><small>${esc(d.about)}</small></span>${decos.includes(d.key) ? '<span class="fs-tag">Yours</span>' : `<button class="fs-btn fs-small" data-deco="${esc(d.key)}" data-name="${esc(d.name)}" data-price="${d.price}">${fmt(d.price)} MW</button>`}</div>`).join('')}</div>
        <div class="fs-card"><h2>Pitch and seats</h2>
          <h3>Mowing pattern</h3><div class="fs-btns">${g.pitches.map((x) => `<button class="fs-btn fs-small ${x.key === g.pitch ? 'fs-go' : ''}" data-pitch="${esc(x.key)}" data-price="${x.owned ? 0 : x.price}">${esc(x.name)}${x.owned ? '' : ` · ${fmt(x.price)}`}</button>`).join('')}</div>
          <h3>Seat colour</h3><form id="seats" class="fs-inline"><input type="color" name="colour" value="${esc(g.seats || '#2F4B8A')}" aria-label="Seat colour"><button class="fs-btn fs-small">Paint the seats</button></form>
          <h3>Ultras</h3>${decos.includes('ultras') ? `<form id="ultras">
            <label class="fs-field">Group name<input class="fs-input" name="name" maxlength="24" value="${esc((u && u.name) || 'The Ultras')}"></label>
            <div class="fs-inline"><label class="fs-field">Size<select class="fs-select" name="size">${optList(['small', 'medium', 'big'], (u && u.size) || 'medium')}</select></label><label class="fs-field">Display<select class="fs-select" name="display">${optList(['scarves', 'flags', 'mosaic', 'smoke'], (u && u.display) || 'scarves')}</select></label></div>
            <div class="fs-inline"><label class="fs-field">Colour 1<input type="color" name="c1" value="${esc(((u && u.colours) || [])[0] || '#F1E6CF')}"></label><label class="fs-field">Colour 2<input type="color" name="c2" value="${esc(((u && u.colours) || [])[1] || '#1E2738')}"></label></div>
            <button class="fs-btn fs-go">Save the ultras</button><p class="fs-note">Smoke needs the flares decoration.</p></form>` : '<p class="fs-muted">Buy the Ultras section to set up your home end.</p>'}
        </div></div>
      <div class="fs-card"><h2>All stadiums</h2>${g.tiers.map((t) => `<div class="fs-row ${t.tier === g.tier ? 'fs-me' : ''}"><span class="fs-grow"><b>${esc(t.name)}${t.tier === g.tier ? ' · yours' : ''}</b><small>Capacity ${fmt(t.capacity)} · training ×${t.train} · home pay +${t.coins}% · upkeep ${fmt(t.upkeep)} a week</small></span><span class="fs-num">${t.cost ? fmt(t.cost) + ' MW' : 'Free'}</span></div>`).join('')}<p class="fs-note">You build one tier at a time.</p></div>`;
      const up = el.querySelector('#up'); if (up) up.onclick = async () => { if (await FS.confirm({ title: `Build ${n.name}?`, text: `${fmt(n.cost)} MW. Upkeep goes up too.`, yes: 'Build' })) act(up, () => api('/api/club/stadium/upgrade', {}, { idem: true }), 'Stadium upgraded.').then((r) => r && FS.route()); };
      el.querySelector('#rn').onclick = async (e) => { const v = await FS.askText({ title: 'Rename your ground', value: g.name, max: 28 }); if (v) act(e.target, () => api('/api/club/stadium/rename', { name: v }, { idem: true }), 'Renamed.').then((r) => r && FS.route()); };
      el.querySelector('#seats').onsubmit = (e) => { e.preventDefault(); act(e.target.querySelector('button'), () => api('/api/club/stadium/seats', { colour: e.target.colour.value }), 'Seats painted.'); };
      const uf = el.querySelector('#ultras');
      if (uf) uf.onsubmit = (e) => { e.preventDefault(); act(uf.querySelector('button'), () => api('/api/club/stadium/ultras', { name: uf.name.value, size: uf.size.value, display: uf.display.value, colours: [uf.c1.value, uf.c2.value] }), 'Ultras saved.'); };
      el.onclick = async (e) => {
        const b = e.target.closest('button'); if (!b) return;
        if (b.dataset.deco && await FS.confirm({ title: `Buy ${b.dataset.name}?`, text: `${fmt(Number(b.dataset.price))} MW.`, yes: 'Buy' })) act(b, () => api('/api/club/stadium/decoration', { key: b.dataset.deco }, { idem: true }), 'Bought.').then((r) => r && FS.route());
        if (b.dataset.pitch && b.dataset.pitch !== g.pitch) { const price = Number(b.dataset.price); if (!price || await FS.confirm({ title: 'Buy this pattern?', text: `${fmt(price)} MW, then it's yours.`, yes: 'Buy' })) act(b, () => api('/api/club/stadium/pitch', { key: b.dataset.pitch }, { idem: true }), 'Pitch mowed.').then((r) => r && FS.route()); }
      };
    },

    async identity(el, c) {
      const free = c.plan.tier < 1, tryLeft = !(c.plan.tried || []).includes('advancedBadgeKit');
      const DEF = { home: { c1: '#1E2738', c2: '#2F4B8A', trim: '#F1E6CF', pattern: 'stripes' }, away: { c1: '#F1E6CF', c2: '#1E2738', trim: '#1E2738', pattern: 'plain' }, gk: { c1: '#3F7A5A', c2: '#2E4A3C', trim: '#F7F5F0', pattern: 'plain' } };
      const kits = {}; for (const k of ['home', 'away', 'gk']) kits[k] = { collar: 'crew', sleeves: 'short', sleeve: 'c1', cuffs: false, sponsor: 'FOURSIDE', sponsorOn: true, badgeOn: true, ...DEF[k], ...((c.kits || {})[k] || {}) };
      const bd = { shape: 'shield', pattern: 'plain', emblem: 'star', c1: '#1E2738', c2: '#F1E6CF', c3: '#F1E6CF', letters: (c.club.name || '').replace(/[^A-Za-z]/g, '').slice(0, 3).toUpperCase(), font: 'modern', layout: 'letters-emblem', outline: 'none', stars: 0, est: '', ...(c.badge || {}) };
      let side = 'home';
      const paidNote = free ? `<p class="fs-note">Options marked ★ (and your own sponsor) need the Club plan. ${tryLeft ? 'You have one free try to save a ★ design.' : 'Your free try is used.'} <a class="fs-link" href="#/plans">See plans</a></p>` : '';
      el.innerHTML = `<div class="fs-card"><h2>Club name</h2><div class="fs-row"><span class="fs-grow"><b>${esc(c.club.name)}</b><small>The first rename is free, then 1,500 MW.</small></span><button class="fs-btn" id="rename">Rename club</button></div></div>
      <div class="fs-grid two">
        <div class="fs-card"><h2>Kits</h2>${tabs([['home', 'Home'], ['away', 'Away'], ['gk', 'Keeper']], side, 'data-side')}
          <form id="kit" class="fs-kit">
            <div class="fs-art-prev" id="kprev"></div>
            <div class="fs-inline"><label class="fs-field">Main<input type="color" name="c1"></label><label class="fs-field">Second<input type="color" name="c2"></label><label class="fs-field">Trim<input type="color" name="trim"></label></div>
            <div class="fs-inline"><label class="fs-field">Pattern<select class="fs-select" name="pattern">${optList(K_PATTERNS, '', free)}</select></label><label class="fs-field">Collar<select class="fs-select" name="collar">${optList(['crew', 'vneck', 'polo'], '')}</select></label></div>
            <div class="fs-inline"><label class="fs-field">Sleeves<select class="fs-select" name="sleeves">${optList(['short', 'long'], '')}</select></label><label class="fs-field">Sleeve colour<select class="fs-select" name="sleeve"><option value="c1">Main</option><option value="c2">Second</option><option value="trim">Trim</option></select></label></div>
            <label class="fs-field">Sponsor${free ? ' ★' : ''}<input class="fs-input" name="sponsor" maxlength="14"></label>
            <div class="fs-checks"><label><input type="checkbox" name="sponsorOn"> Show sponsor${free ? ' (hiding it is ★)' : ''}</label><label><input type="checkbox" name="badgeOn"> Show badge</label><label><input type="checkbox" name="cuffs"> Trim cuffs</label></div>
            <button class="fs-btn fs-go fs-wide">Save all three kits</button></form>${paidNote}</div>
        <div class="fs-card"><h2>Badge</h2><form id="badge">
            <div class="fs-art-prev" id="bprev"></div>
            <div class="fs-inline"><label class="fs-field">Shape<select class="fs-select" name="shape">${optList(B_SHAPES, bd.shape, free)}</select></label><label class="fs-field">Pattern<select class="fs-select" name="pattern">${optList(B_PATTERNS, bd.pattern, free)}</select></label></div>
            <div class="fs-inline"><label class="fs-field">Colour 1<input type="color" name="c1" value="${esc(bd.c1)}"></label><label class="fs-field">Colour 2<input type="color" name="c2" value="${esc(bd.c2)}"></label><label class="fs-field">Details<input type="color" name="c3" value="${esc(bd.c3 || bd.c2)}"></label></div>
            <div class="fs-inline"><label class="fs-field">Emblem<select class="fs-select" name="emblem">${optList(B_EMBLEMS, bd.emblem)}</select></label><label class="fs-field">Letters<input class="fs-input" name="letters" maxlength="4" value="${esc(bd.letters || '')}"></label></div>
            <div class="fs-inline"><label class="fs-field">Lettering<select class="fs-select" name="font">${optList(['modern', 'classic', 'athletic'], bd.font)}</select></label><label class="fs-field">Layout<select class="fs-select" name="layout">${optList(['letters-emblem', 'emblem-letters', 'letters', 'emblem'], bd.layout)}</select></label></div>
            <div class="fs-inline"><label class="fs-field">Outline<select class="fs-select" name="outline">${optList(['none', 'thin', 'bold', 'double'], bd.outline)}</select></label><label class="fs-field">Stars<select class="fs-select" name="stars">${[0, 1, 2, 3].map((n) => `<option ${n === Number(bd.stars) ? 'selected' : ''}>${n}</option>`).join('')}</select></label><label class="fs-field">Founded<input class="fs-input" name="est" inputmode="numeric" maxlength="4" placeholder="2026" value="${esc(bd.est || '')}"></label></div>
            <button class="fs-btn fs-go fs-wide">Save badge</button><p class="fs-note">Your first badge is free, then each change is 200 MW.</p></form>${paidNote}</div>
      </div>`;
      const kf = el.querySelector('#kit'), bf = el.querySelector('#badge');
      const readBadge = () => ({ shape: bf.shape.value, pattern: bf.pattern.value, emblem: bf.emblem.value, c1: bf.c1.value, c2: bf.c2.value, c3: bf.c3.value, letters: bf.letters.value, font: bf.font.value, layout: bf.layout.value, outline: bf.outline.value, stars: Number(bf.stars.value), est: /^\d{4}$/.test(bf.est.value) ? Number(bf.est.value) : null });
      const fillKit = () => { const k = kits[side]; ['c1', 'c2', 'trim', 'pattern', 'collar', 'sleeves', 'sleeve', 'sponsor'].forEach((n) => { kf[n].value = k[n]; }); kf.sponsorOn.checked = k.sponsorOn; kf.badgeOn.checked = k.badgeOn; kf.cuffs.checked = !!k.cuffs; };
      const readKit = () => { const k = kits[side]; ['c1', 'c2', 'trim', 'pattern', 'collar', 'sleeves', 'sleeve'].forEach((n) => { k[n] = kf[n].value; }); k.sponsor = kf.sponsor.value.trim() || 'FOURSIDE'; k.sponsorOn = kf.sponsorOn.checked; k.badgeOn = kf.badgeOn.checked; k.cuffs = kf.cuffs.checked; };
      const draw = () => { const crest = FSArt.badge(readBadge(), 100); el.querySelector('#kprev').innerHTML = FSArt.kit(kits[side], 150, crest); el.querySelector('#bprev').innerHTML = FSArt.badge(readBadge(), 120); };
      fillKit(); draw();
      kf.oninput = () => { readKit(); draw(); };
      bf.oninput = draw;
      el.querySelector('.fs-tabs').onclick = (e) => { const t = e.target.closest('[data-side]'); if (!t) return; readKit(); side = t.dataset.side; el.querySelectorAll('[data-side]').forEach((x) => x.setAttribute('aria-selected', x === t)); fillKit(); draw(); };
      kf.onsubmit = (e) => { e.preventDefault(); readKit(); act(kf.querySelector('button'), () => api('/api/club/kits', { kits }), (r) => (r.freeTryUsed ? 'Kits saved (your free try).' : 'Kits saved.')); };
      bf.onsubmit = (e) => { e.preventDefault(); act(bf.querySelector('button'), () => api('/api/club/badge', { badge: readBadge() }, { idem: true }), (r) => `Badge saved${r.price ? ` (−${fmt(r.price)} MW)` : ''}.`); };
      el.querySelector('#rename').onclick = async (e) => { const v = await FS.askText({ title: 'Rename your club', value: c.club.name, max: 24 }); if (v && v !== c.club.name) act(e.target, () => api('/api/club/rename', { name: v }, { idem: true }), 'Club renamed.').then((r) => r && FS.route()); };
    },

    async finances(el) {
      const f = await api('/api/club/finances');
      const nice = (k) => String(k).replace(/[:_]/g, ' ').replace(/^\w/, (x) => x.toUpperCase());
      el.innerHTML = `<div class="fs-card"><h2>Finances</h2><dl class="fs-stats">${stat('Balance', fmt(f.coins) + ' MW')}${stat('This week', `<span class="fs-good">+${fmt(f.week.in)}</span> / <span class="fs-bad">-${fmt(f.week.out)}</span>`)}${stat('Wages', fmt(f.wages) + ' MW', 'a week')}${stat('Squad value', fmt(f.squadValue) + ' MW')}</dl></div>
        <div class="fs-grid two"><div class="fs-card"><h2>This month by type</h2>${Object.entries(f.month.byReason).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1])).map(([k, v]) => `<div class="fs-row"><span class="fs-grow">${esc(nice(k))}</span><span class="fs-num ${v < 0 ? 'fs-bad' : 'fs-good'}">${v > 0 ? '+' : ''}${fmt(v)}</span></div>`).join('') || empty('Nothing yet.')}</div>
        <div class="fs-card"><h2>Latest</h2>${f.recent.map((r) => `<div class="fs-row"><span class="fs-grow"><b>${esc(nice(r.reason))}</b><small>${FS.ago(r.at)}</small></span><span class="fs-num ${r.delta < 0 ? 'fs-bad' : 'fs-good'}">${r.delta > 0 ? '+' : ''}${fmt(r.delta)}</span></div>`).join('') || empty('Nothing yet.')}</div></div>`;
    },
  };

  // ─── one player ───
  function playerCard(p, c) {
    if (!p) return;
    const d = document.createElement('dialog'); d.className = 'fs-confirm fs-pcard';
    const bars = Object.entries(p.stats || {}).map(([k, v]) => `<div class="fs-statrow"><span>${esc(k)}</span><div class="fs-bar"><i style="width:${v}%"></i></div><b>${v}</b><button type="button" class="fs-btn fs-small" data-train="${esc(k)}">Train</button></div>`).join('');
    d.innerHTML = `<form method="dialog"><h2>${esc(p.name)} <span class="fs-tag">${esc(p.pos)} · ${p.ovr}</span></h2>
      <p>${esc(p.rarity)} · age ${p.age} · ${esc(p.country)} · level ${p.level} · condition ${p.condition}% · ${esc(p.mood || '')} (${p.morale}) · form ${esc(p.form)}</p>
      ${bars}<p class="fs-note">Ceiling ${p.ceiling}. Training costs MW and a little condition.</p>
      ${(p.playstyles || []).length ? `<h3>PlayStyles</h3><div class="fs-chips">${p.playstyles.map((k) => `<span class="fs-chip">${esc(psName(k))}</span>`).join('')}</div>` : ''}
      ${(p.traits || []).length ? `<h3>Behaviour</h3><div class="fs-chips">${p.traits.map((k) => `<span class="fs-chip">${esc(k)}</span>`).join('')}</div>` : ''}
      <h3>Talk to him</h3><div class="fs-btns">${Object.entries(TALK).map(([k, v]) => `<button type="button" class="fs-btn fs-small" data-talk="${k}">${v}</button>`).join('')}</div>
      <h3>Contract</h3><p>${p.contract ? `${p.contract.seasons} season${p.contract.seasons === 1 ? '' : 's'} left · ${fmt(p.contract.wage)} MW a week` : 'No contract'}</p>
      <div class="fs-btns"><button type="button" class="fs-btn fs-small" data-renew="1">Renew 1 season</button><button type="button" class="fs-btn fs-small fs-danger" data-release>Release</button></div>
      <p class="fs-msg" role="status"></p><div class="fs-actions"><button class="fs-btn">Close</button></div></form>`;
    document.body.appendChild(d);
    let changed = false;
    d.addEventListener('close', () => { d.remove(); if (changed) FS.route(); });
    const msg = d.querySelector('.fs-msg');
    d.onclick = async (e) => {
      const b = e.target.closest('button[type=button]'); if (!b) return;
      let r;
      if (b.dataset.train) { r = await act(b, () => api('/api/club/train', { playerId: p.id, stat: b.dataset.train }, { idem: true })); if (r) { msg.textContent = r.gain ? `${b.dataset.train} +${r.gain} (−${fmt(r.cost)} MW)` : `No gain this time (−${fmt(r.cost)} MW). Keep going.`; changed = true; } }
      else if (b.dataset.talk) { r = await act(b, () => api('/api/club/talk', { playerId: p.id, kind: b.dataset.talk })); if (r) { msg.textContent = `Morale now ${r.morale} (${r.mood}).`; changed = true; } }
      else if (b.dataset.renew) { r = await act(b, () => api('/api/club/renew', { playerId: p.id, seasons: 1 }, { idem: true })); if (r) { msg.textContent = 'Contract renewed.'; changed = true; } }
      else if (b.dataset.release !== undefined) {
        if (!(await FS.confirm({ title: `Release ${p.name}?`, text: 'He goes to the free agents and you get nothing for him. Selling him on the market pays.', yes: 'Release', danger: true }))) return;
        r = await act(b, () => api('/api/club/release', { playerId: p.id })); if (r) { changed = true; d.close(); toast(`${p.name} released.`); }
      }
    };
    d.showModal();
  }
  FS.playerCard = playerCard;
})();
