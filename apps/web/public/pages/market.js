// Transfers: the market (buy, watch), selling your players, packs, the item shop and offers.
(() => {
  'use strict';
  const { esc, fmt, api, act, toast, empty, page, tabs, playerRow } = FS;
  const TABS = [['buy', 'Buy'], ['sell', 'Sell'], ['packs', 'Packs'], ['shop', 'Shop'], ['auctions', 'Auctions'], ['offers', 'Offers'], ['watch', 'Watchlist']];
  const POS = ['all', 'GK', 'DEF', 'MID', 'FWD'];
  const RARS = ['all', 'Common', 'Rare', 'Elite', 'Legendary'];
  const SORTS = [['new', 'Newest'], ['cheap', 'Cheapest'], ['ovr', 'Best rating'], ['deals', 'Best deals'], ['ending', 'Ending soon']];
  let filters = { pos: 'all', rarity: 'all', sort: 'new', q: '', max: '' };

  page('market', {
    title: 'Transfers',
    async render(el, [tab = 'buy']) {
      el.innerHTML = tabs(TABS, tab) + '<div id="mk-body"></div>';
      el.querySelector('.fs-tabs').onclick = (e) => { const b = e.target.closest('[data-tab]'); if (b) FS.go('market/' + b.dataset.tab); };
      await (VIEWS[tab] || VIEWS.buy)(el.querySelector('#mk-body'));
    },
  });

  const windowNote = (w) => (w.open ? (w.deadlineDay ? '<p class="fs-note fs-warn">Deadline day: the window shuts tonight.</p>' : '')
    : `<div class="fs-card"><p class="fs-muted">The transfer window is shut${w.opensAt ? ` until ${new Date(w.opensAt).toLocaleString([], { weekday: 'long', hour: 'numeric', minute: '2-digit' })}` : ''}. You can still open packs and use the shop.</p></div>`);
  const listingRow = (l) => playerRow({ ...l, id: l.playerId }, `<span class="fs-price"><b>${fmt(l.price)}</b><small>${l.deal < 0 ? `<span class="fs-good">${-l.deal}% under value</span>` : l.deal > 0 ? `${l.deal}% over value` : 'fair price'}</small></span>
    <span class="fs-btns">${l.mine ? '<span class="fs-tag">Yours</span>' : `<button class="fs-btn fs-small fs-go" data-buy="${esc(l.id)}" data-name="${esc(l.name)}" data-price="${l.price}">Buy</button>`}
    <button class="fs-btn fs-small" data-watch="${esc(l.id)}" data-on="${l.watched ? 0 : 1}" aria-pressed="${!!l.watched}" title="Watch">${l.watched ? '★' : '☆'}</button></span>`)
    .replace('</small></span>', ` · ${esc(l.seller)} · ${FS.left(l.leftMs)} left</small></span>`);

  async function buyClick(b, after) {
    if (b.dataset.buy) {
      if (!(await FS.confirm({ title: `Buy ${b.dataset.name}?`, text: `${fmt(Number(b.dataset.price))} MW. He joins your squad straight away.`, yes: 'Buy' }))) return;
      const r = await act(b, () => api('/api/market/buy', { listingId: b.dataset.buy }, { idem: true }), `${b.dataset.name} signed.`);
      if (r) { FS.refreshBar && FS.refreshBar(); after(); }
    } else if (b.dataset.watch) {
      const r = await act(b, () => api('/api/market/watch', { listingId: b.dataset.watch, on: b.dataset.on === '1' }));
      if (r) after();
    }
  }

  const VIEWS = {
    async buy(el) {
      const qs = new URLSearchParams(Object.entries(filters).filter(([, v]) => v && v !== 'all'));
      const m = await api('/api/market?' + qs);
      const sel = (name, list) => `<select class="fs-select" name="${name}" aria-label="${name}">${list.map((x) => { const [k, l] = Array.isArray(x) ? x : [x, x === 'all' ? `All ${name === 'pos' ? 'positions' : 'rarities'}` : x]; return `<option value="${k}" ${filters[name] === k ? 'selected' : ''}>${esc(l)}</option>`; }).join('')}</select>`;
      el.innerHTML = `${windowNote(m.window)}
        <form class="fs-card fs-filters" id="mk-f">
          <input class="fs-input" name="q" placeholder="Search a name" value="${esc(filters.q)}" maxlength="30" autocomplete="off">
          ${sel('pos', POS)}${sel('rarity', RARS)}${sel('sort', SORTS)}
          <input class="fs-input" name="max" type="number" min="0" step="50" placeholder="Max price" value="${esc(filters.max)}">
          <button class="fs-btn fs-go">Search</button>
        </form>
        <div class="fs-card"><h2>For sale <span class="fs-tag">${fmt(m.count)} players · you have ${fmt(m.coins)} MW</span></h2>
          ${m.listings.length ? m.listings.map(listingRow).join('') : empty('Nobody fits that search. Try fewer filters.')}
        </div>
        ${m.owned.length ? `<div class="fs-card"><h2>At other clubs</h2><p class="fs-muted">Not for sale, but you can make the manager an offer.</p>${m.owned.map((p) => playerRow({ ...p, id: p.playerId }, `<span class="fs-btns"><span class="fs-tag">${esc(p.owner)}</span><button class="fs-btn fs-small" data-offer="${esc(p.playerId)}" data-club="${esc(p.ownerClubId)}" data-name="${esc(p.name)}">Make an offer</button></span>`)).join('')}</div>` : ''}`;
      el.querySelector('#mk-f').onsubmit = (e) => { e.preventDefault(); const f = e.target; filters = { q: f.q.value.trim(), pos: f.pos.value, rarity: f.rarity.value, sort: f.sort.value, max: f.max.value }; VIEWS.buy(el); };
      el.onclick = async (e) => {
        const b = e.target.closest('button'); if (!b) return;
        if (b.dataset.offer) return offerBox(b.dataset.club, b.dataset.offer, b.dataset.name);
        if (b.dataset.buy || b.dataset.watch) buyClick(b, () => VIEWS.buy(el));
      };
    },

    async sell(el) {
      const s = await api('/api/market/sell');
      el.innerHTML = `${windowNote(s.window)}
        <div class="fs-card"><h2>On the market <span class="fs-tag">${s.listings.length} / ${s.listingLimit}</span></h2>
          ${s.listings.length ? s.listings.map((l) => playerRow({ ...l, id: l.playerId }, `<span class="fs-price"><b>${fmt(l.price)}</b><small>${FS.left(l.leftMs)} left</small></span><button class="fs-btn fs-small" data-unlist="${esc(l.id)}">Take off</button>`)).join('') : empty('Nothing listed.')}
        </div>
        <div class="fs-card"><h2>Your players</h2><p class="fs-muted">Listing costs ${fmt(s.fee)} MW and stays up ${s.hours} hours. ${Math.round(s.tax * 100)}% goes to the league when he sells. Quick sell pays a little at once.</p>
          ${s.players.map((p) => playerRow(p, `<span class="fs-btns">${p.inDeal ? '<span class="fs-tag">Listed</span>' : `<button class="fs-btn fs-small fs-go" data-list="${esc(p.id)}" data-name="${esc(p.name)}" data-min="${p.min}" data-max="${p.max}" data-value="${p.value}">Sell</button><button class="fs-btn fs-small" data-qs="${esc(p.id)}" data-name="${esc(p.name)}" data-amt="${p.quickSell}">Quick sell ${fmt(p.quickSell)}</button>`}</span>`)).join('')}
        </div>`;
      el.onclick = async (e) => {
        const b = e.target.closest('button'); if (!b) return;
        if (b.dataset.unlist) { if (await act(b, () => api('/api/market/unlist', { listingId: b.dataset.unlist }), 'Taken off the market.')) VIEWS.sell(el); }
        else if (b.dataset.qs) {
          if (!(await FS.confirm({ title: `Quick sell ${b.dataset.name}?`, text: `You get ${fmt(Number(b.dataset.amt))} MW now and he goes to the free agents. This can't be undone.`, yes: 'Quick sell', danger: true }))) return;
          if (await act(b, () => api('/api/market/quick-sell', { playerId: b.dataset.qs }, { idem: true }), 'Sold.')) VIEWS.sell(el);
        } else if (b.dataset.list) {
          const v = await FS.askText({ title: `Sell ${b.dataset.name}`, text: `Pick a price from ${fmt(Number(b.dataset.min))} to ${fmt(Number(b.dataset.max))} MW. He's worth about ${fmt(Number(b.dataset.value))}.`, value: b.dataset.value, max: 7, yes: 'List him' });
          if (v == null) return;
          const price = Math.round(Number(v.replace(/[^0-9]/g, '')));
          if (!price) { toast('Type a price in MW.'); return; }
          if (await act(b, () => api('/api/market/list', { playerId: b.dataset.list, price }, { idem: true }), 'Listed. You\'ll get a message when he sells.')) VIEWS.sell(el);
        }
      };
    },

    async packs(el) {
      const k = await api('/api/packs');
      el.innerHTML = `<div class="fs-card"><p class="fs-muted">Every player in a pack comes from the free agents. No copies, ever: each player exists once. Room in your squad: ${k.room}.</p></div>
        <div class="fs-grid three">${k.packs.map((p) => `<div class="fs-card fs-pack"><h2>${esc(p.name)}</h2><p class="fs-muted">${p.count} players</p>
          <p class="fs-odds">${Object.entries(p.odds).filter(([, v]) => v).map(([r, v]) => `<span class="fs-r-${FS.RAR[r]}">${esc(r)} ${v}%</span>`).join(' · ')}</p>
          ${p.free ? `<button class="fs-btn fs-go fs-wide" data-pack="${esc(p.kind)}" data-free="1">Open free (${p.free})</button>` : ''}
          <button class="fs-btn ${p.free ? '' : 'fs-go'} fs-wide" data-pack="${esc(p.kind)}">Open for ${fmt(p.cost)} MW</button></div>`).join('')}</div>
        <div id="pk-out"></div>`;
      el.onclick = async (e) => {
        const b = e.target.closest("[data-pack]"); if (!b) return;
        const r = await act(b, () => api('/api/packs/open', { kind: b.dataset.pack, free: !!b.dataset.free }, { idem: true }));
        if (!r) return;
        FS.refreshBar && FS.refreshBar();
        const out = el.querySelector('#pk-out');
        out.innerHTML = `<div class="fs-card fs-reveal"><h2>You got</h2>${r.cards.map((p, i) => `<div style="animation-delay:${i * 260}ms">${playerRow(p, `<button class="fs-btn fs-small" data-qs="${esc(p.id)}" data-name="${esc(p.name)}" data-amt="${p.quickSell}">Quick sell ${fmt(p.quickSell)}</button>`)}</div>`).join('')}<a class="fs-btn" href="#/club/squad">See my squad</a></div>`;
        out.scrollIntoView({ behavior: 'smooth', block: 'start' });
        out.onclick = async (ev) => {
          const q = ev.target.closest('[data-qs]'); if (!q) return;
          ev.stopPropagation();
          if (!(await FS.confirm({ title: `Quick sell ${q.dataset.name}?`, text: `${fmt(Number(q.dataset.amt))} MW now. This can't be undone.`, yes: 'Quick sell', danger: true }))) return;
          if (await act(q, () => api('/api/market/quick-sell', { playerId: q.dataset.qs }, { idem: true }), 'Sold.')) q.closest('.fs-row').remove();
        };
      };
    },

    async shop(el) {
      const [s, c] = await Promise.all([api('/api/shop'), api('/api/club')]);
      const cats = {};
      for (const it of s.items) (cats[it.cat] = cats[it.cat] || []).push(it);
      const opts = c.players.map((p) => `<option value="${esc(p.id)}">${esc(p.name)} · ${esc(p.pos)} ${p.ovr}</option>`).join('');
      const item = (it) => `<div class="fs-row fs-wrap"><span class="fs-grow"><b>${esc(it.name)}</b><small>${esc(it.about)}</small></span>
        <button class="fs-btn fs-small fs-go" data-item="${esc(it.k)}" data-name="${esc(it.name)}" data-price="${it.price}" ${it.target ? 'data-target="1"' : ''}>${fmt(it.price)} MW</button></div>`;
      const owned = (kind, list, eqKey) => list.map((x) => `<div class="fs-row"><span class="fs-grow"><b>${esc(x.name)}</b><small>${esc(x.rar || '')}${x.about ? ' · ' + esc(x.about) : ''}</small></span>
        ${x.owned ? `<button class="fs-btn fs-small" data-equip="${kind}" data-k="${esc(x.k)}">Use</button>` : `<button class="fs-btn fs-small fs-go" data-item="${kind}:${esc(x.k)}" data-name="${esc(x.name)}" data-price="${x.price}">${fmt(x.price)} MW</button>`}</div>`).join('');
      const tactic = (kind, list) => list.map((x) => `<div class="fs-row"><span class="fs-grow"><b>${esc(x.name)}</b><small>${esc(x.about)}</small></span>${x.owned ? '<span class="fs-tag">Owned</span>' : `<button class="fs-btn fs-small fs-go" data-item="${kind}:${esc(x.key)}" data-name="${esc(x.name)}" data-price="${x.price}">${fmt(x.price)} MW</button>`}</div>`).join('');
      el.innerHTML = `${s.discountPct ? `<div class="fs-card"><p class="fs-good">Your plan takes ${s.discountPct}% off shop prices.</p></div>` : ''}
        <div class="fs-card"><label class="fs-field">Player for boosts<select class="fs-select" id="sh-p">${opts}</select></label></div>
        <div class="fs-grid two">${Object.entries(cats).map(([k, list]) => `<div class="fs-card"><h2>${esc(k)}</h2>${list.map(item).join('')}</div>`).join('')}
        <div class="fs-card"><h2>Formations</h2>${tactic('formation', s.formations)}</div>
        <div class="fs-card"><h2>Approaches</h2>${tactic('approach', s.approaches)}</div>
        <div class="fs-card"><h2>Styles</h2>${tactic('style', s.styles)}</div>
        <div class="fs-card"><h2>Match balls</h2>${owned('ball', s.balls)}</div>
        <div class="fs-card"><h2>Goal celebrations</h2>${owned('celebration', s.celebrations)}</div></div>`;
      el.onclick = async (e) => {
        const b = e.target.closest('button'); if (!b) return;
        if (b.dataset.equip) { await act(b, () => api('/api/club/equip', { [b.dataset.equip]: b.dataset.k }), 'Done. You\'ll see it in your next match.'); return; }
        if (!b.dataset.item) return;
        const body = { item: b.dataset.item };
        if (b.dataset.target) body.playerId = el.querySelector('#sh-p').value;
        if (b.dataset.item === 'pRename') { const n = await FS.askText({ title: 'Nickname', text: 'Give the player above a nickname (2 to 20 letters).', max: 20 }); if (!n) return; body.name = n; }
        if (!(await FS.confirm({ title: `Buy ${b.dataset.name}?`, text: `${fmt(Number(b.dataset.price))} MW${body.playerId ? ` for ${el.querySelector('#sh-p').selectedOptions[0].text.split(' · ')[0]}` : ''}.`, yes: 'Buy' }))) return;
        const r = await act(b, () => api('/api/shop/buy', body, { idem: true }), 'Bought.');
        if (r) { FS.refreshBar && FS.refreshBar(); if (b.dataset.item.includes(':')) VIEWS.shop(el); }
      };
    },

    async auctions(el) {
      const [d, c] = await Promise.all([api('/api/auctions'), api('/api/club')]);
      const perk = d.perk || {};
      const live = d.auctions.filter((a) => a.status === 'live'), gathering = d.auctions.filter((a) => a.status === 'gathering' && !a.mine), mine = d.auctions.filter((a) => a.mine);
      const pl = (a) => a.player || { name: 'Player', pos: '', ovr: 0 };
      const card = (a) => {
        const p = pl(a);
        let right = '';
        if (a.status === 'live') right = a.mine ? `<span class="fs-tag">Top bid ${fmt(a.bid || a.start)}</span>` : a.joined ? `<span class="fs-btns"><input class="fs-input fs-bid" type="number" inputmode="numeric" min="${a.nextBid}" step="${d.options.step}" value="${a.nextBid}" aria-label="Your bid"><button class="fs-btn fs-small fs-go" data-bid="${esc(a.id)}">Bid</button></span>` : '<span class="fs-tag">Bidding started</span>';
        else if (a.status === 'gathering') right = a.mine ? `<button class="fs-btn fs-small fs-danger" data-cancel="${esc(a.id)}">Call off</button>` : a.joined ? `<button class="fs-btn fs-small" data-leave="${esc(a.id)}">Leave</button>` : `<button class="fs-btn fs-small fs-go" data-join="${esc(a.id)}">Join</button>`;
        else right = `<span class="fs-tag">${a.status === 'sold' ? 'Sold' : a.status === 'cancelled' ? 'Called off' : 'Ended'}</span>`;
        const info = a.status === 'live' ? `${a.bid ? `${fmt(a.bid)} MW by ${a.leading ? '<b class="fs-good">you</b>' : esc(a.leader || '')}` : `Starts at ${fmt(a.start)} MW`} · <span data-ends="${esc(a.endsAt || '')}">${FS.left(a.leftMs)}</span> left`
          : a.status === 'gathering' ? `${a.joinedCount}/${a.need} managers joined · ${a.minutes} min of bidding once full · starts at ${fmt(a.start)} MW` : `${a.bid ? fmt(a.bid) + ' MW' : 'No bids'}`;
        return `<div class="fs-row fs-auc" data-aid="${esc(a.id)}"><span class="fs-grow"><b>${esc(p.name)} <span class="fs-tag">${esc(p.pos)} ${p.ovr}</span></b><small>${a.mine ? 'Your auction' : esc(a.seller)} · value ${fmt(p.value || 0)} · ${info}</small></span>${right}</div>`;
      };
      const free = c.players.filter((p) => !p.inDeal && !p.academy);
      el.innerHTML = `${perk.ok ? '' : `<div class="fs-card"><p class="fs-muted">Auctions need the Pro plan. ${esc(perk.reason || '')} <a class="fs-link" href="#/plans">See plans</a></p></div>`}
        <div class="fs-card"><h2>Live now <span class="fs-tag">${live.length}</span></h2>${live.map(card).join('') || empty('No auction is taking bids right now.')}
          <p class="fs-note">Your bid is held until someone outbids you, then it comes straight back. A late bid adds time so nobody snipes at the last second.</p></div>
        <div class="fs-card"><h2>Join one <span class="fs-tag">${gathering.length}</span></h2>${gathering.map(card).join('') || empty('No auctions are gathering managers. Start your own below.')}
          <p class="fs-note">Bidding starts when enough managers join. Only managers who joined can bid.</p></div>
        <div class="fs-grid two">
          <div class="fs-card"><h2>Your auctions</h2>${mine.map(card).join('') || empty('You have no auctions.')}</div>
          <div class="fs-card"><h2>Auction a player</h2><form id="auc-new">
            <label class="fs-field">Player<select class="fs-select" name="playerId">${free.map((p) => `<option value="${esc(p.id)}">${esc(p.name)} · ${esc(p.pos)} ${p.ovr} · value ${fmt(p.value)}</option>`).join('')}</select></label>
            <div class="fs-inline"><label class="fs-field">Managers needed<select class="fs-select" name="need">${d.options.need.map((n) => `<option>${n}</option>`).join('')}</select></label><label class="fs-field">Bidding time<select class="fs-select" name="minutes">${d.options.minutes.map((n) => `<option value="${n}">${n} min</option>`).join('')}</select></label></div>
            <label class="fs-field">Starting price (blank = fair start)<input class="fs-input" name="start" type="number" inputmode="numeric" min="0" step="10"></label>
            <button class="fs-btn fs-go fs-wide" ${perk.ok && free.length ? '' : 'disabled'}>Start auction</button>
            <p class="fs-note">The player is locked while it runs. If nobody bids he stays with you. The market tax comes off the final price.</p></form></div>
        </div>`;
      const again = () => FS.route();
      el.querySelector('#auc-new').onsubmit = async (e) => {
        e.preventDefault(); const f = e.target;
        const body = { playerId: f.playerId.value, need: Number(f.need.value), minutes: Number(f.minutes.value) };
        if (f.start.value) body.start = Number(f.start.value);
        const r = await act(f.querySelector('button'), () => api('/api/auctions', body, { idem: true }), (x) => `Auction started${x.freeTry ? ' (your free try)' : ''}. Waiting for managers to join.`);
        if (r) again();
      };
      el.onclick = async (e) => {
        const b = e.target.closest('button'); if (!b) return;
        if (b.dataset.join) act(b, () => api('/api/auctions/join', { auctionId: b.dataset.join }), (r) => (r.auction.status === 'live' ? 'Joined. Bidding is open!' : 'Joined. Bidding starts when it fills up.')).then((r) => r && again());
        if (b.dataset.leave) act(b, () => api('/api/auctions/leave', { auctionId: b.dataset.leave }), 'You left the auction.').then((r) => r && again());
        if (b.dataset.cancel && await FS.confirm({ title: 'Call off this auction?', yes: 'Call off', danger: true })) act(b, () => api('/api/auctions/cancel', { auctionId: b.dataset.cancel }), 'Auction called off.').then((r) => r && again());
        if (b.dataset.bid) {
          const amt = Number(b.closest('.fs-auc').querySelector('.fs-bid').value);
          if (await FS.confirm({ title: `Bid ${fmt(amt)} MW?`, text: 'The coins are held until you are outbid or win.', yes: 'Bid' })) act(b, () => api('/api/auctions/bid', { auctionId: b.dataset.bid, amount: amt }, { idem: true }), 'Bid placed. You lead!').then((r) => { if (r) { FS.refreshBar && FS.refreshBar(); again(); } });
        }
      };
      // count down live auctions; refresh when the server says something moved
      const tick = setInterval(() => { if (!el.isConnected) { clearInterval(tick); return; } el.querySelectorAll('[data-ends]').forEach((x) => { const ms = Date.parse(x.dataset.ends) - Date.now(); x.textContent = FS.left(Math.max(0, ms)); }); }, 1000);
      FS.onAuction = () => { if (el.isConnected) again(); };
    },

    async offers(el) {
      const o = await api('/api/offers');
      const pl = (list) => list.map((p) => (p.gone ? 'a player who has left' : `${esc(p.name)} (${esc(p.pos)} ${p.ovr})`)).join(', ') || 'nobody';
      const row = (x, inc) => `<div class="fs-row"><span class="fs-grow"><b>${inc ? esc(x.from) : 'To ' + esc(x.to)}</b><small>${inc ? 'They give' : 'You give'}: ${pl(x.give)}${x.coins ? ` + ${fmt(x.coins)} MW` : ''} · ${inc ? 'they want' : 'you want'}: ${pl(x.want)} · ${esc(x.status)}</small></span>
        ${x.status === 'open' ? (inc ? `<span class="fs-btns"><button class="fs-btn fs-small fs-go" data-accept="${esc(x.id)}">Accept</button><button class="fs-btn fs-small" data-decline="${esc(x.id)}">Decline</button></span>` : `<button class="fs-btn fs-small" data-cancel="${esc(x.id)}">Cancel</button>`) : ''}</div>`;
      el.innerHTML = `<div class="fs-card"><h2>Offers to you</h2>${o.incoming.length ? o.incoming.map((x) => row(x, true)).join('') : empty('No offers yet.')}</div>
        <div class="fs-card"><h2>Offers you sent</h2>${o.sent.length ? o.sent.map((x) => row(x, false)).join('') : empty('Search a player in Buy to make an offer to his manager.')}</div>`;
      el.onclick = async (e) => {
        const b = e.target.closest('button'); if (!b) return;
        if (b.dataset.accept) { if (await FS.confirm({ title: 'Accept this offer?', text: 'The players and MW swap straight away.', yes: 'Accept' }) && await act(b, () => api('/api/offers/accept', { offerId: b.dataset.accept }, { idem: true }), 'Deal done.')) VIEWS.offers(el); }
        else if (b.dataset.decline) { if (await act(b, () => api('/api/offers/decline', { offerId: b.dataset.decline }), 'Declined.')) VIEWS.offers(el); }
        else if (b.dataset.cancel) { if (await act(b, () => api('/api/offers/cancel', { offerId: b.dataset.cancel }), 'Cancelled.')) VIEWS.offers(el); }
      };
    },

    async watch(el) {
      const w = await api('/api/market/watchlist');
      el.innerHTML = `<div class="fs-card"><h2>Players you're watching</h2>${w.watchlist.length ? w.watchlist.map(listingRow).join('') : empty('Tap ☆ on a player in Buy to watch him.')}</div>`;
      el.onclick = (e) => { const b = e.target.closest('button'); if (b) buyClick(b, () => VIEWS.watch(el)); };
    },
  };

  async function offerBox(clubId, playerId, name) {
    const v = await FS.askText({ title: `Offer for ${name}`, text: 'How many MW do you offer? His manager can accept, decline or counter.', max: 7, yes: 'Send offer' });
    if (v == null) return;
    const coins = Math.round(Number(v.replace(/[^0-9]/g, '')));
    if (!coins) { toast('Type an amount in MW.'); return; }
    await act(null, () => api('/api/offers', { toClubId: clubId, want: [playerId], coins }, { idem: true }), 'Offer sent. You\'ll get a message when they answer.');
  }
})();
