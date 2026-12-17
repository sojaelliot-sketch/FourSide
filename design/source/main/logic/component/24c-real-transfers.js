    /* ── Transfers, the shop and the Lounge's Auctions and Offers on the real site: the market server's lists and deals ── */
    let tfReal = {};
    if (REAL) {
      const mk = s.rMk, sv = s.rSell, dl = s.rDl, pks = s.rPacks, ag = s.rAgent, shp = s.rShop, auc = s.rAuc, ofs = s.rOffers, cl = s.rClub;
      const cap = (k) => (k ? k[0].toUpperCase() + k.slice(1) : '');
      const leftT = (ms) => { if (ms == null) return ''; const m = Math.max(0, Math.round(ms / 60000)); return m >= 60 ? Math.floor(m / 60) + 'h' : m + 'm'; };
      const say = (t) => this.setState({ tfMsg: t });
      const lsay = (t) => this.setState({ lgMsg: t });
      const ssay = (t) => this.setState({ shopMsg: t });
      const dealOf = (d) => (d > 0 ? d + '% under value' : d < 0 ? -d + '% over value' : 'At value');
      const win = (mk && mk.window) || (dl && dl.window) || (sv && sv.window) || null;
      const DAY = (iso) => new Date(iso).toLocaleString('en-GB', { weekday: 'long' });
      const HOUR = (iso) => new Date(iso).toLocaleString('en-US', { hour: 'numeric', minute: '2-digit' }).replace(':00', '');
      // the market list and the buy sheet
      const listings = mk ? mk.listings : [];
      const watched = s.rWatch ? s.rWatch.watchlist : [];
      const buyL = listings.find((x) => x.id === s.buyId) || watched.find((x) => x.id === s.buyId);
      const watch = (x) => () => REAL.api('/api/market/watch', { listingId: x.id, on: !x.watched }).then(() => this.realTf('market'), (e) => say(e.message));
      const STAT = { pace: 'Pace', skill: 'Skill', shooting: 'Shooting', passing: 'Passing', stamina: 'Stamina', defending: 'Defending', composure: 'Composure', reflex: 'Reflex', positioning: 'Positioning', anticipation: 'Anticipation', strength: 'Strength' };
      const aP = ag && ag.player;
      // packs
      const pr = s.packRes && s.packRes.real ? s.packRes : null;
      const prCommons = pr ? pr.cards.filter((c) => c.rarity === 'Common' && !c.sold) : [];
      // sell
      const sellList = sv ? sv.players : [];
      const myL = sv ? sv.listings : [];
      const listedIds = myL.map((l) => l.playerId);
      const spx = sellList.find((p) => p.id === s.sellSel) || sellList[0] || null;
      const listPrice = spx ? Math.min(spx.max, Math.max(spx.min, Math.round((spx.value * s.sellRatio) / 5) * 5)) : 0;
      const limit = sv ? sv.listingLimit : 8;
      // deadline clock
      const target = win ? (win.open ? win.deadlineAt : win.opensAt) : null;
      const leftMs = target ? Math.max(0, Date.parse(target) - s.now) : 0;
      // shop
      const inv = (cl && cl.inventory) || {};
      const eq = (cl && cl.equipped) || { ball: 'classic', celebration: 'classic' };
      const buyItem = (item, body, done) => this.tfDo('/api/shop/buy', { item, ...body }, done, 'shop', 'shopMsg');
      const styleR = (kind) => (it) => {
        const key = kind === 'ball' ? 'ball' : 'celebration', on = eq[key] === it.k, base = (kind === 'ball' ? BALLS : CELEBS).find((b) => b.k === it.k) || {};
        const equip = () => this.tfDo('/api/club/equip', { [key]: it.k }, () => ssay(it.name + ' equipped. You will see it in your next match.'), 'shop', 'shopMsg');
        return { name: it.name, rar: it.rar, rc: RAR_C[it.rar] || '#A7B0C2', c: base.c || '#F1E6CF', about: it.about || (it.legend ? 'Legendary ball. Comes with Legend.' : 'A match ball for your games.'), isBall: kind === 'ball',
          price: it.legend ? (it.owned ? 'Yours with Legend' : 'Legend only') : it.price ? (it.owned ? 'Owned' : fmt(it.price) + ' MW') : 'Free', cardCls: on ? 'card style-card on' : 'card style-card',
          cta: on ? 'Equipped' : it.owned ? 'Equip' : it.legend ? 'See Legend' : 'Buy', ctaCls: on ? 'btn small solid' : 'btn small',
          go: () => {
            if (on) return;
            if (it.owned) { equip(); return; }
            if (it.legend) { this.setState({ upsell: { text: it.name + ' is a Legendary ' + (kind === 'ball' ? 'ball' : 'celebration') + '. Every Legendary style comes free with Legend.', need: 3 } }); return; }
            buyItem(key + ':' + it.k, {}, () => { ssay(it.name + ' bought and equipped.'); REAL.api('/api/club/equip', { [key]: it.k }).then(() => this.realLoad(), () => {}); });
          } };
      };
      // auctions
      const aucs = auc ? auc.auctions : [];
      const perk = auc ? auc.perk : { ok: true };
      const aucPx = PLAYERS.find((p) => p.id === s.aucPick) || PLAYERS.find((p) => !s.lineup.includes(p.id));
      const aucStartV = aucPx ? Math.max(10, Math.round(Number(String(aucPx.value).replace(/,/g, '')) * 0.8 / 10) * 10) : 0;
      const lounged = (path, body, ok) => this.tfDo(path, body, ok, 'lounge', 'lgMsg');
      const perkGate = (kind) => {
        if (kind === 'host' && !perk.ok) { this.setState({ upsell: { text: 'Hosting auctions comes with Club and above: Club 3 a day, Pro 10, Legend as many as you like.', need: 1 } }); return true; }
        if (kind === 'host' && perk.hostLeft === 0) { lsay('You have hosted ' + perk.host + ' auctions today, the most on your plan. More tomorrow.'); return true; }
        if (kind === 'join' && perk.joinLeft === 0) { if (perk.join === 1) this.setState({ upsell: { text: 'Free managers join one auction a day. Club joins 3, Pro 10, Legend as many as they like.', need: 1 } }); else lsay('You have joined ' + perk.join + ' auctions today, the most on your plan. More tomorrow.'); return true; }
        return false;
      };
      // offers
      const names = (xs) => xs.map((p) => (p.gone ? 'a player who left' : p.name)).join(' + ');
      const offerText = (o, incoming) => {
        if (o.ask) return incoming ? names(o.give) + ' for ' + fmt(o.ask) + ' MW from you' : 'Your ' + names(o.give) + ' to ' + o.to + ' for ' + fmt(o.ask) + ' MW';
        const theirs = incoming ? o.give : o.want, mine = incoming ? o.want : o.give;
        const pay = [o.coins ? fmt(o.coins) + ' MW' : '', names(incoming ? theirs : mine)].filter(Boolean).join(' + ');
        return incoming ? (pay || 'Nothing') + ' for your ' + names(mine) : (pay || 'Nothing') + ' to ' + o.to + ' for ' + names(theirs);
      };
      const ST = { accepted: 'Accepted.', declined: 'Declined.', countered: 'You sent a counter-offer.', cancelled: 'Cancelled.', expired: 'Ran out.', failed: 'Off: one of the players moved or the coins ran out.' };
      const inc = ofs ? ofs.incoming : [];
      const openIn = inc.filter((o) => o.status === 'open');
      const mgrs = s.rMgrs ? s.rMgrs.managers : [];
      const ofClub = s.ofMgr && !String(s.ofMgr).startsWith('m') ? s.ofMgr : (mgrs[0] || {}).clubId;
      const prof = ofClub ? (s.rProf || {})[ofClub] : null;
      if (ofClub && !prof) setTimeout(() => this.realProfile(ofClub), 0);
      const theirSq = prof ? prof.squad : [];
      const theirSel = theirSq.find((p) => p.id === s.ofTheir) || theirSq[0];
      const mgrList = mgrs.slice(0, 12);
      if (prof && !mgrList.some((m) => m.clubId === ofClub)) mgrList.unshift({ clubId: ofClub, club: prof.club, name: prof.club });

      tfReal = {
        // header and market
        tfWindowLine: !win ? 'Loading the market…' : win.open ? (win.deadlineDay ? 'Deadline day. The window shuts at ' + HOUR(win.deadlineAt) + '.' : 'The window is open. Deadline day is ' + DAY(win.deadlineAt) + ' at ' + HOUR(win.deadlineAt) + '.') : 'The window is shut. It opens ' + DAY(win.opensAt) + ' at ' + HOUR(win.opensAt) + '.',
        mkMax: [[0, 'Any price'], [100, 'Under 100'], [250, 'Under 250'], [500, 'Under 500']].map(([k, n]) => ({ name: n, cls: s.mkMax === k ? 'btn small solid' : 'btn small', pick: () => this.setState({ mkMax: k }) })),
        mkCount: mk ? mk.count + (mk.count === 1 ? ' player listed' : ' players listed') : 'Loading…', mkEmpty: !!mk && !listings.length,
        mkRows: listings.map((x) => ({ ...x, psText: (x.psNames || []).join(' · '), rc: RC[x.rarity], sellerName: x.mine ? 'Your listing' : x.house ? 'Fourside market' : x.seller, left: leftT(x.leftMs), priceT: fmt(x.price), deal: dealOf(x.deal), dealC: x.deal >= 8 ? '#9CCB9F' : x.deal < 0 ? '#A7B0C2' : '#EDEFF3', star: x.watched ? '★' : '☆', starC: x.watched ? '#E2CB95' : '#7D879A', toggleWatch: watch(x), open: () => (x.mine ? this.setState({ tfTab: 'sell', sellSel: x.playerId, tfMsg: 'That one is yours. Unlist him here.' }) : this.setState({ buyId: x.id })) })),
        mkOwned: (mk ? mk.owned : []).slice(0, 4).map((o) => ({ name: o.name, pos: o.pos, ovr: o.ovr, rarity: o.rarity, rc: RC[o.rarity], owner: o.owner, offer: () => this.setState({ page: 'lounge', lgTab: 'offers', ofMgr: o.ownerClubId, ofTheir: o.playerId, lgMsg: '' }) })),
        mkHasOwned: !!mk && mk.owned.length > 0,
        agentOpen: !!ag && ag.status === 'open' && !!aP, agentDoneText: !ag ? '' : ag.status === 'signed' ? 'Signed. A new report from your agent comes tomorrow.' : ag.status === 'passed' ? 'You passed. A new report comes tomorrow.' : ag.status !== 'open' ? 'Your agent has nobody for you today. A new report comes tomorrow.' : '',
        agentName: aP ? aP.name : '', agentRar: aP ? aP.rarity : '', agentRc: aP ? RC[aP.rarity] : '#A7B0C2',
        agentLine: aP ? aP.pos + ' · ' + aP.ovr + ' OVR · age ' + aP.age + ' · value ' + fmt(ag.value) + ' MW. "' + (ag.price < ag.value ? 'I got his price under his value. Sign him or walk.' : 'He fits your side. Sign him or walk.') + '"' : '',
        agentSignText: ag ? 'Sign for ' + fmt(ag.price) + ' MW' : '',
        agentSign: () => this.tfDo('/api/agent', { action: 'sign' }, () => say(aP.name + ' signed for ' + fmt(ag.price) + ' MW. He joins your squad.'), 'market'),
        agentPass: () => this.tfDo('/api/agent', { action: 'pass' }, () => say('You passed on ' + aP.name + '. A new report comes tomorrow.'), 'market'),
        buyOpen2: !!buyL, closeBuy2: () => this.setState({ buyId: null }),
        bp: buyL ? { ...buyL, rc: RC[buyL.rarity], sellerName: buyL.house ? 'Fourside market' : buyL.seller, left: leftT(buyL.leftMs), priceT: fmt(buyL.price), valueT: fmt(buyL.value), after: fmt(s.balance - buyL.price), short: s.balance < buyL.price, ok: s.balance >= buyL.price, deal: buyL.deal > 0 ? buyL.deal + '% under his value' : buyL.deal < 0 ? -buyL.deal + '% over his value' : 'Priced at his value', bars: Object.entries(buyL.stats).map(([k, v]) => ({ k: STAT[k] || cap(k), v, w: v + '%' })) } : { bars: [] },
        confirmBuy: () => { if (!buyL) return; const L = buyL; this.setState({ buyId: null }); this.tfDo('/api/market/buy', { listingId: L.id }, (r) => say(r.bought + ' signed for ' + fmt(r.price) + ' MW. He joins your squad.'), 'market'); },
        watchRows: watched.map((x) => ({ name: x.name, ovr: x.ovr, pos: x.pos, price: fmt(x.price), left: leftT(x.leftMs), open: () => this.setState({ buyId: x.id }) })),
        // packs
        packs: (pks ? pks.packs : []).map((p) => { const pk = PK[p.kind] || PK.pro; return { name: p.name, cost: fmt(p.cost), count: p.count + ' players', note: pk.note + (p.odds.Legendary && pks.legend ? ' Legendary left today: ' + pks.legend.left + ' of ' + pks.legend.cap + '.' : ''), tone: pk.tone,
          cta: p.free > 0 ? 'Open free · ' + p.free + ' left' : 'Open for ' + fmt(p.cost) + ' MW',
          open: () => { if (pks.room < p.count) { say('Your squad has room for ' + pks.room + ' more. Sell someone first.'); return; } this.tfDo('/api/packs/open', { kind: p.kind, free: p.free > 0 }, (r) => { if (window.FSfx) window.FSfx('pack'); return this.setState({ packRes: { real: true, kind: p.kind, name: p.name, cards: r.cards, sold: false }, tfMsg: '' }); }, 'packs'); },
          odds: Object.entries(p.odds).map(([r, w]) => ({ r, w: w + '%', bar: Math.max(w, w ? 2 : 0) + '%', c: RC[r] })) }; }),
        ...(pr ? {
          packOpen: true, packName: pr.name,
          packCards: pr.cards.filter((c) => !c.sold).map((c, i) => ({ ...c, rc: RC[c.rarity], valueT: fmt(c.value), delay: (0.25 + i * 0.45).toFixed(2) + 's', anim: c.rarity === 'Legendary' ? 'cardin .7s cubic-bezier(.2,.7,.2,1) both, legglow 2.4s ease-in-out 1.5s infinite' : 'cardin .7s cubic-bezier(.2,.7,.2,1) both', border: c.rarity === 'Legendary' || c.rarity === 'Elite' ? RC[c.rarity] : 'rgba(255,255,255,.12)' })),
          packBest: (() => { const b = pr.cards[pr.cards.length - 1]; return 'Best pull: ' + b.name + ', ' + b.rarity + ' ' + b.ovr; })(),
          packCanQs: prCommons.length > 0, packQsText: 'Quick-sell ' + prCommons.length + ' Common' + (prCommons.length === 1 ? '' : 's') + ' · +' + fmt(prCommons.reduce((a, c) => a + c.quickSell, 0)) + ' MW',
          packQs: async () => {
            let got = 0; const sold = [];
            for (const c of prCommons) { try { const r = await REAL.api('/api/market/quick-sell', { playerId: c.id }, { idem: true }); got += r.amount; sold.push(c.id); } catch (e) { say(e.message); break; } }
            this.setState({ packRes: { ...pr, cards: pr.cards.map((c) => (sold.includes(c.id) ? { ...c, sold: true } : c)) }, tfMsg: got ? 'Sold ' + sold.length + ' to the house for ' + fmt(got) + ' MW.' : s.tfMsg });
            this.realLoad();
          },
          packKeep: () => { this.setState({ packRes: null, tfMsg: 'New players added to your squad.' }); this.realTf('packs'); },
        } : {}),
        // sell
        sellPlayers: sellList.map((p) => ({ name: p.name, pos: p.pos, ovr: p.ovr, rarity: p.rarity, rc: RC[p.rarity], value: fmt(p.value), cls: spx && spx.id === p.id ? 'pick on' : 'pick', tag: p.starter ? 'Starter' : listedIds.includes(p.id) ? 'Listed' : p.inDeal ? 'In a deal' : '', pick: () => this.setState({ sellSel: p.id, sellRatio: 1, qsArm: null }) })),
        sp: spx ? { ...spx, rc: RC[spx.rarity], valueT: fmt(spx.value), qs: fmt(spx.quickSell), isStarter: !!spx.starter, listed: listedIds.includes(spx.id) } : { name: 'Loading…', pos: '', rarity: '', ovr: '', valueT: '0', qs: '0' },
        listPriceT: fmt(listPrice), sellCanList: !!spx && !listedIds.includes(spx.id) && myL.length < limit,
        sellFeeLine: 'Fee 10 MW · 5% tax when he sells · up to ' + limit + ' listings',
        doList: () => { if (!spx) return; this.tfDo('/api/market/list', { playerId: spx.id, price: listPrice }, (r) => say(spx.name + ' is listed for ' + fmt(r.price) + ' MW for 24 hours. You get ' + fmt(r.youGet) + ' MW if he sells.'), 'sell'); },
        doQs: () => {
          if (!spx) return;
          if (s.qsArm !== spx.id) { this.setState({ qsArm: spx.id, tfMsg: 'Tap Quick-sell again to sell ' + spx.name + ' to the house for ' + fmt(spx.quickSell) + ' MW. This can\'t be undone.' }); return; }
          this.setState({ qsArm: null });
          this.tfDo('/api/market/quick-sell', { playerId: spx.id }, (r) => say(r.sold + ' sold to the house for ' + fmt(r.amount) + ' MW.'), 'sell');
        },
        myListings: myL.map((l) => ({ name: l.name, ovr: l.ovr, pos: l.pos, price: fmt(l.price), left: leftT(l.leftMs) + ' left', views: (l.views || 0) + ' views', unlist: () => this.tfDo('/api/market/unlist', { listingId: l.id }, () => say(l.name + ' is off the market.'), 'sell') })),
        listCount: myL.length + ' of ' + limit + ' listings', hasListings: myL.length > 0,
        // deadline day
        dlTitle: !win ? '…' : win.open ? DAY(win.deadlineAt) + ', ' + HOUR(win.deadlineAt) : 'Opens ' + DAY(win.opensAt) + ', ' + HOUR(win.opensAt),
        dlAbout: !win || win.open ? 'After the deadline the window shuts for a while. Listings stay up, but no new deals go through.' + (dl ? ' ' + dl.counts.dealsToday + ' deals today, ' + dl.counts.dealsWeek + ' this week.' : '') : 'The window is shut. Listings stay up, and deals go through again when it opens.',
        dlClock: [[Math.floor(leftMs / 86400000), 'days'], [Math.floor(leftMs / 3600000) % 24, 'hours'], [Math.floor(leftMs / 60000) % 60, 'mins']].map(([v, k]) => ({ v: String(v), k })),
        rumours: dl && dl.rumours.length ? dl.rumours : [{ who: 'Market', text: 'Quiet so far. Rumours show up here as deals happen.' }],
        dealsDone: dl ? dl.deals.slice(0, 8).map((d) => ({ p: d.player, from: d.from, to: d.to, price: fmt(d.price) })) : [],
        // shop
        ...(shp ? {
          shopDisc: shp.discountPct ? planName + ' discount: ' + shp.discountPct + '% off everything here.' : 'Pro gets 5% off the shop, Legend 10%.',
          shopItems: shp.items.filter((it) => it.cat === s.shopCat).map((it) => ({
            name: it.name, about: it.about, price: fmt(it.price) + ' MW', was: it.basePrice !== it.price ? fmt(it.basePrice) : '', hasWas: it.basePrice !== it.price, botTag: it.bot ? 'Bot price' : '', picking: s.shopFor === it.k,
            cta: it.k === 'cRename' || it.k === 'sRename' ? 'Go there' : it.target ? (s.shopFor === it.k ? 'Pick a player below' : 'Buy for a player') : 'Buy',
            buy: () => {
              if (it.k === 'cRename') { this.setState({ page: 'club', tab: 'identity' }); return; }
              if (it.k === 'sRename') { this.setState({ page: 'club', tab: 'stadium' }); return; }
              if (s.balance < it.price) { ssay('You need ' + fmt(it.price) + ' MW. Tap + to top up.'); return; }
              if (it.target) { this.setState({ shopFor: s.shopFor === it.k ? null : it.k, shopMsg: '' }); return; }
              buyItem(it.k, {}, () => ssay(it.name + ' bought for ' + fmt(it.price) + ' MW.'));
            },
            players: s.shopFor === it.k ? PLAYERS.map((p) => ({ name: p.short + ' · ' + (it.k === 'energy' ? p.fit + '%' : it.k === 'surgery' ? (p.injured ? 'injured' : 'fit') : it.k === 'morale' ? p.mood : it.k === 'contract' ? p.seasons + ' seasons' : p.form),
              use: () => {
                let body = { playerId: p.id };
                if (it.k === 'pRename') { const n = window.prompt('A nickname for ' + p.name + ' (2 to 20 letters)', p.short); if (!n) return; body = { ...body, name: n }; }
                this.setState({ shopFor: null });
                buyItem(it.k, body, () => ssay(it.name + ' used on ' + p.name + ' for ' + fmt(it.price) + ' MW.'));
              } })) : [],
          })),
          styleBalls: shp.balls.map(styleR('ball')), styleCels: shp.celebrations.map(styleR('cel')),
        } : {}),
        invLine: 'Your items: ' + (inv.scoutReports || 0) + ' scout reports · ' + (inv.agentPicks || 0) + ' agent tips · ' + ((cl && cl.daily && cl.daily.extraSpins) || 0) + ' extra spins · ' + (inv.rerolls || 0) + ' rerolls · ' + ((cl && cl.daily && cl.daily.savers) || 0) + ' streak savers',
        // Metaworks: payments are not switched on yet
        payText: 'Buying Metaworks is coming soon',
        payBuy: () => this.setState({ buyNote: 'Coming soon. For now, earn MW free: daily reward, hustle, matches and selling players.' }),
        // Lounge: auctions
        auctions: aucs.map((a) => {
          const p = a.player || { name: 'A player who left', pos: '', rarity: 'Common', ovr: '' }, live = a.status === 'live', bidNow = a.bid || a.start;
          const raise = (n) => () => {
            if (a.mine) { lsay("You can't bid on your own auction."); return; }
            if (!live) { lsay('Bidding starts when ' + a.need + ' managers have joined.'); return; }
            const amount = Math.max(a.nextBid || 0, bidNow + n);
            if (s.balance < amount) { lsay('Not enough MW for that bid. Tap + to top up.'); return; }
            lounged('/api/auctions/bid', { auctionId: a.id, amount }, () => lsay('You lead ' + p.name + ' at ' + fmt(amount) + ' MW. Your coins are held until someone outbids you.'));
          };
          return { psList: (p.psNames || []).map((n) => ({ n })), hasPs: !!(p.psNames && p.psNames.length), id: a.id, player: p.name, pos: p.pos, rarity: p.rarity, ovr: p.ovr, rc: RC[p.rarity], style: 'age ' + (p.age || '?'), seller: a.mine ? 'You' : a.seller, start: fmt(a.start), need: a.need, joined: a.joinedCount, pct: Math.min(100, Math.round((a.joinedCount / a.need) * 100)),
            gathering: a.status === 'gathering', live, bid: fmt(bidNow), ends: live ? leftT(a.leftMs) + ' left' : a.status === 'gathering' ? a.minutes + 'm once live' : cap(a.status),
            leadText: a.leading ? 'You are winning' : a.leader ? 'Top bid: ' + a.leader : 'No bids yet', leadColor: a.leading ? '#F1E6CF' : '#A7B0C2', border: live ? 'rgba(241,230,207,.45)' : 'rgba(255,255,255,.08)', stText: live ? 'Live' : a.status === 'gathering' ? 'Gathering' : cap(a.status), stColor: live ? '#F1E6CF' : '#A7B0C2',
            joinText: a.mine ? (a.status === 'gathering' ? 'Your auction · call off' : 'Your auction') : a.joined ? 'Joined · leave' : 'Join',
            join: () => {
              if (a.mine) { if (a.status === 'gathering') lounged('/api/auctions/cancel', { auctionId: a.id }, () => lsay('Auction called off. ' + p.name + ' stays with you.')); return; }
              if (a.joined) { lounged('/api/auctions/leave', { auctionId: a.id }, () => lsay('You left the auction for ' + p.name + '.')); return; }
              if (perkGate('join')) return;
              lounged('/api/auctions/join', { auctionId: a.id }, (r) => { lsay(r.auction.status === 'live' ? 'Enough managers are in. Bidding has started.' : 'You joined. Bidding starts when ' + a.need + ' managers are in.'); });
            },
            bid50: raise(auc.options.step || 50), bid200: raise(200) };
        }),
        aucStart: fmt(aucStartV),
        aucPlayers: PLAYERS.filter((p) => !s.lineup.includes(p.id) && !p.inDeal).map((p) => ({ name: p.short, ovr: p.ovr, cls: aucPx && aucPx.id === p.id ? 'btn small solid' : 'btn small', pick: () => this.setState({ aucPick: p.id }) })),
        ...(auc ? {
          aucNeedOpts: auc.options.need.map((n) => ({ name: String(n), cls: s.aucNeed === n ? 'btn small solid' : 'btn small', pick: () => this.setState({ aucNeed: n }) })),
          aucLenOpts: auc.options.minutes.map((n) => ({ name: n + ' min', cls: s.aucLen === n ? 'btn small solid' : 'btn small', pick: () => this.setState({ aucLen: n }) })),
        } : {}),
        startAuction: () => {
          if (!aucPx) { lsay('Pick a player who is not in your starting four.'); return; }
          if (perkGate('host')) return;
          const need = auc && auc.options.need.includes(s.aucNeed) ? s.aucNeed : auc ? auc.options.need[0] : s.aucNeed, minutes = auc && auc.options.minutes.includes(s.aucLen) ? s.aucLen : auc ? auc.options.minutes[0] : s.aucLen;
          lounged('/api/auctions', { playerId: aucPx.id, need, minutes, start: aucStartV }, () => { lsay(aucPx.name + ' is up for auction. It starts when ' + need + ' managers have joined.'); });
        },
        // Lounge: offers
        offers: inc.slice(0, 12).map((o) => {
          const open = o.status === 'open', mine = o.want[0] && PLAYERS.find((p) => p.id === o.want[0].id);
          return { id: o.id, from: o.from, text: offerText(o, true), open, closed: !open, result: ST[o.status] || cap(o.status), resColor: o.status === 'accepted' ? '#F1E6CF' : '#A7B0C2',
            showCmp: false, cmpText: mine ? 'See ' + mine.short : 'See squad', cmp: { aName: '', aOvr: '', bName: '', bOvr: '', rows: [] },
            compare: () => this.setState({ page: 'club', tab: 'squad', ...(mine ? { sel: mine.id } : {}) }),
            accept: () => lounged('/api/offers/accept', { offerId: o.id }, () => lsay('Deal done with ' + o.from + '.' + (o.coins ? ' The coins are in your wallet (5% tax).' : ''))),
            decline: () => lounged('/api/offers/decline', { offerId: o.id }, () => lsay('You turned down ' + o.from + '.')),
            counter: () => {
              if (!o.coins) { lsay('For swaps, send your own terms with "Make an offer" below.'); this.setState({ ofMgr: o.fromClubId, ofTheir: (o.give[0] || {}).id }); return; }
              const coins = Math.round((o.coins * 1.2) / 10) * 10;
              // the counter goes back the other way: your players for 20% more of their coins
              lounged('/api/offers/counter', { offerId: o.id, give: o.want.map((p) => p.id), ask: coins }, () => lsay('Counter sent to ' + o.from + ': ' + fmt(coins) + ' MW. Waiting for their answer.'));
            } };
        }),
        lgTabs: [['auctions', 'Auctions'], ['offers', 'Offers'], ['chat', 'Chat rooms'], ['managers', 'Managers'], ['friends', 'Friends'], ['groups', 'Groups']].map(([k, name]) => ({ name: k === 'offers' ? name + ' · ' + openIn.length : k === 'friends' && s.frIn.length ? name + ' · ' + s.frIn.length : name, cls: s.lgTab === k ? 'btn small solid' : 'btn small', pick: () => this.setState({ lgTab: k, lgMsg: '' }) })),
        ofMgrOpts: mgrList.map((m) => ({ name: m.club, cls: ofClub === m.clubId ? 'btn small solid' : 'btn small', pick: () => { this.setState({ ofMgr: m.clubId, ofTheir: null }); this.realProfile(m.clubId); } })),
        ofTheirOpts: theirSq.map((p) => ({ name: p.name + ' · ' + p.ovr, cls: theirSel && theirSel.id === p.id ? 'btn small solid' : 'btn small', pick: () => this.setState({ ofTheir: p.id, ofCoins: String(p.value || '') }) })),
        sendOffer: () => {
          const coins = Number(s.ofCoins || 0);
          if (!ofClub || !theirSel) { lsay('Pick a manager and one of their players.'); return; }
          if (!coins && !s.ofMine) { lsay('Add some coins or a player to your offer.'); return; }
          lounged('/api/offers', { toClubId: ofClub, give: s.ofMine ? [s.ofMine] : [], want: [theirSel.id], coins }, () => lsay('Offer sent to ' + (prof ? prof.club : 'them') + '. You hear back here and in your inbox.'));
        },
        hasSent: !!ofs && ofs.sent.length > 0,
        sentOffers: (ofs ? ofs.sent : []).slice(0, 8).map((o) => ({ text: offerText(o, false), state: o.status === 'open' ? 'Waiting' : { accepted: 'Accepted', declined: 'Declined', countered: 'They countered', cancelled: 'Cancelled', expired: 'Ran out', failed: 'Off' }[o.status] || cap(o.status) })),
      };
    }
