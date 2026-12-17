    // lounge
    const myOut = PLAYERS.filter((p) => p.pos !== 'GK');
    const cmpOf = (a, bArr) => { const bStats = bArr[4]; return { aName: a.name, aOvr: a.ovr, bName: bArr[0], bOvr: bArr[2], rows: STAT_KEYS.map((k, i) => { const av = a.stats[i][1], bv = bStats[i]; return { k, a: av, b: bv, aCol: av >= bv ? '#F1E6CF' : 'rgba(241,230,207,.4)', bCol: bv >= av ? '#A9C1E8' : 'rgba(169,193,232,.4)' }; }) }; };
    const AUC_BASE = [
      { id: 'a1', player: 'Paolo Ricci', pos: 'FWD', rarity: 'Elite', ovr: 81, style: 'Poacher', seller: 'Kemi · Northside Rovers', start: 2200, need: 6, joined: 4 },
      { id: 'a2', player: 'Leo Martins', pos: 'FWD', rarity: 'Legendary', ovr: 87, style: 'Inside forward', seller: 'Zara · Coastline FC', start: 5200, need: 8, joined: 8, bid: 6100, top: 'Tobi', ends: '3m 12s left' },
      { id: 'a3', player: 'Seyi Ade', pos: 'DEF', rarity: 'Rare', ovr: 73, style: 'Wall', seller: 'Amara · Eko City', start: 900, need: 4, joined: 2 },
    ].concat(s.myAuctions);
    const auctions = AUC_BASE.map((a) => {
      const iJoined = !!s.aucJoined[a.id] || a.mine; const joined = a.joined + (s.aucJoined[a.id] ? 1 : 0);
      const live = joined >= a.need; const myBid = s.aucBids[a.id]; const bid = myBid || a.bid || a.start; const top = myBid ? 'You' : a.top;
      const raise = (n) => () => { if (a.mine) { this.setState({ lgMsg: "You can't bid on your own auction." }); return; } if (!iJoined && !a.bid) return; if (s.balance < bid + n) { this.setState({ lgMsg: 'Not enough MW for that bid. Tap + to top up.' }); return; } this.setState({ aucBids: { ...s.aucBids, [a.id]: bid + n }, lgMsg: 'You lead ' + a.player + ' at ' + fmt(bid + n) + ' MW. Your coins are held until someone outbids you.' }); };
      return { ...a, rc: RC[a.rarity], start: fmt(a.start), joined, pct: Math.round((joined / a.need) * 100), gathering: !live, live, bid: fmt(bid), ends: a.ends || (a.len || 15) + 'm left', leadText: top ? (top === 'You' ? 'You are winning' : 'Top bid: ' + top) : 'No bids yet', leadColor: top === 'You' ? '#F1E6CF' : '#A7B0C2', border: live ? 'rgba(241,230,207,.45)' : 'rgba(255,255,255,.08)', stText: live ? 'Live' : 'Gathering', stColor: live ? '#F1E6CF' : '#A7B0C2',
        joinText: a.mine ? 'Your auction' : iJoined ? 'Joined · leave' : 'Join', join: () => { if (a.mine) return; if (!iJoined && s.subTier < 2) { if (s.tried.auction) { this.setState({ upsell: { text: 'Auctions come with Pro and Legend. Your free try is used.', need: 2 } }); return; } this.setState({ tried: { ...s.tried, auction: true }, upsell: { text: 'Free try of auctions used. Pro and Legend can join and host as many as they like.', need: 2, soft: true } }); } this.setState({ aucJoined: { ...s.aucJoined, [a.id]: !s.aucJoined[a.id] }, lgMsg: !s.aucJoined[a.id] && joined + 1 >= a.need ? 'Enough managers are in. Bidding has started.' : '' }); }, bid50: raise(50), bid200: raise(200) };
    });
    const aucP = PLAYERS.find((p) => p.id === s.aucPick) || PLAYERS[0];
    const aucStartV = Math.round(Number(String(aucP.value).replace(/,/g, '')) * 0.8 / 10) * 10;
    const OFFERS = [
      { id: 'o1', from: 'Coastline FC · AI club', text: '1,150 MW for Ravi Kahn', money: 1150, player: 'p5' },
      { id: 'o2', from: 'Tobi · Lagos Lions', text: '2,000 MW for Ilan Duarte', money: 2000, player: 'p3' },
      { id: 'o3', from: 'Amara · Eko City', text: 'Kalu Obi for your Kofi Mensah, straight swap', swap: ['Kalu Obi', 'MID', 79, 'Elite', [74, 84, 72, 78, 80]], player: 'p2' },
    ];
    const offers = OFFERS.map((o) => {
      const st = s.offerState[o.id]; const mine = PLAYERS.find((p) => p.id === o.player);
      const theirs = o.swap || ['Their offer', '', Math.round(o.money / 40), '', [0, 0, 0, 0, 0]];
      return { ...o, open: !st, closed: !!st, result: st === 'accepted' ? 'Accepted. ' + (o.money ? fmt(o.money) + ' MW is in your wallet.' : 'Kalu Obi has joined your squad.') : st === 'declined' ? 'Declined.' : 'Counter sent: ' + fmt(Math.round((o.money || 0) * 1.2)) + ' MW. Waiting for their answer.', resColor: st === 'accepted' ? '#F1E6CF' : '#A7B0C2',
        showCmp: !st && !!s.cmpOpen[o.id] && !!o.swap, cmpText: o.swap ? (s.cmpOpen[o.id] ? 'Hide compare' : 'Compare') : 'See ' + mine.short, cmp: cmpOf(mine, theirs),
        compare: () => (o.swap ? this.setState({ cmpOpen: { ...s.cmpOpen, [o.id]: !s.cmpOpen[o.id] } }) : this.setState({ tab: 'squad', sel: o.player })),
        accept: () => this.setState({ offerState: { ...s.offerState, [o.id]: 'accepted' }, balance: s.balance + (o.money || 0) }),
        decline: () => this.setState({ offerState: { ...s.offerState, [o.id]: 'declined' } }),
        counter: () => (o.money ? this.setState({ offerState: { ...s.offerState, [o.id]: 'countered' } }) : this.setState({ lgMsg: 'For swaps, add coins with "Make an offer" below.' })) };
    });
    const ofM = ALL_MANAGERS.find((m) => m.id === s.ofMgr) || ALL_MANAGERS[0];
    const room = ROOMS.find((r) => r[0] === s.room);
    const ME = { id: 'me', name: 'You', club: s.clubName, rating: '1,412', ratingN: 1412, div: 'Division 2', status: 'Online', form: 'W W D L W', h2h: '—', badge: s.badge, wins: 38, draws: 9, losses: 11, goals: 112, gf: 112, ga: 61, money: s.balance, streak: '6 wins', joined: 'Season 1', players: [],
      recent: ['W', 'W', 'D', 'L', 'W'].map((res, k) => ({ res, opp: ['Kestrel Town', 'Eko City', 'Port City', 'Coastline FC', 'Lagos Lions'][k], score: res === 'W' ? '2-1' : res === 'D' ? '1-1' : '0-2', kind: ['League', 'PvP', 'League', 'Cup', 'League'][k], bg: RES_BG[res][0], fg: RES_BG[res][1] })),
      records: [{ name: 'League', wdl: '24W 6D 7L', pct: '65%' }, { name: 'Cup', wdl: '6W 0D 2L', pct: '75%' }, { name: 'PvP', wdl: '8W 3D 2L', pct: '62%' }],
      trophyList: [{ name: 'Division 3 title', when: 'Season 3' }, { name: 'Fourside Cup', when: 'Week 31' }],
      squad: PLAYERS.map((p) => ({ name: p.name, pos: p.pos, ovr: p.ovr, rarity: p.rarity, rc: RC[p.rarity], value: p.value })) };
    const mgrOpen = s.mgrOpenId === 'me' ? ME : ALL_MANAGERS.find((m) => m.id === s.mgrOpenId);
    const openMgr = (id) => () => this.setState({ mgrOpenId: id, mcCmp: false, mcNote: '', mcTheirSel: 0, mcTab: 'history' });
    const sendChat = () => { const t = s.chatDraft.trim(); if (!t) return; this.setState({ chatDraft: '', chatExtra: { ...s.chatExtra, [s.room]: [...(s.chatExtra[s.room] || []), t] } }); };
    const q = s.mgrQuery.trim().toLowerCase();
    const lounge = {
      isLounge: s.page === 'lounge', lgMsg: s.lgMsg,
      lgTabs: [['auctions', 'Auctions'], ['offers', 'Offers'], ['chat', 'Chat rooms'], ['managers', 'Managers'], ['friends', 'Friends'], ['groups', 'Groups']].map(([k, name]) => ({ name: k === 'offers' ? name + ' · ' + offers.filter((o) => o.open).length : k === 'friends' && s.frIn.length ? name + ' · ' + s.frIn.length : name, cls: s.lgTab === k ? 'btn small solid' : 'btn small', pick: () => this.setState({ lgTab: k, lgMsg: '' }) })),
      lgAuctions: s.lgTab === 'auctions', lgOffers: s.lgTab === 'offers', lgChat: s.lgTab === 'chat', lgManagers: s.lgTab === 'managers', lgFriends: s.lgTab === 'friends', lgGroups: s.lgTab === 'groups',
      auctions, aucStart: fmt(aucStartV),
      aucPlayers: PLAYERS.filter((p) => !s.lineup.includes(p.id)).map((p) => ({ name: p.short, ovr: p.ovr, cls: s.aucPick === p.id ? 'btn small solid' : 'btn small', pick: () => this.setState({ aucPick: p.id }) })),
      aucNeedOpts: [3, 5, 8, 10].map((n) => ({ name: String(n), cls: s.aucNeed === n ? 'btn small solid' : 'btn small', pick: () => this.setState({ aucNeed: n }) })),
      aucLenOpts: [5, 15, 30].map((n) => ({ name: n + ' min', cls: s.aucLen === n ? 'btn small solid' : 'btn small', pick: () => this.setState({ aucLen: n }) })),
      startAuction: () => { if (s.myAuctions.some((a) => a.pid === aucP.id)) { this.setState({ lgMsg: aucP.name + ' is already up for auction.' }); return; } if (s.subTier < 2) { if (s.tried.auction) { this.setState({ upsell: { text: 'Hosting auctions comes with Pro and Legend. Your free try is used.', need: 2 } }); return; } this.setState({ tried: { ...s.tried, auction: true }, upsell: { text: 'Free try of auctions used. Pro and Legend can host as many as they like.', need: 2, soft: true } }); } this.setState({ myAuctions: [...s.myAuctions, { id: 'my' + aucP.id, pid: aucP.id, mine: true, player: aucP.name, pos: aucP.pos, rarity: aucP.rarity, ovr: aucP.ovr, style: aucP.style, seller: 'You', start: aucStartV, need: s.aucNeed, joined: 1, len: s.aucLen }], lgMsg: aucP.name + ' is up for auction. It starts when ' + s.aucNeed + ' managers have joined.' }); },
      offers,
      ofMgrOpts: ALL_MANAGERS.map((m) => ({ name: m.name, cls: s.ofMgr === m.id ? 'btn small solid' : 'btn small', pick: () => this.setState({ ofMgr: m.id, ofTheir: 0 }) })),
      ofTheirOpts: ofM.players.map((p, i) => ({ name: p[0] + ' · ' + p[2], cls: s.ofTheir === i ? 'btn small solid' : 'btn small', pick: () => this.setState({ ofTheir: i }) })),
      ofCoins: s.ofCoins, setOfCoins: (e) => this.setState({ ofCoins: e.target.value.replace(/[^0-9]/g, '').slice(0, 6) }),
      ofMineOpts: [[null, 'No player']].concat(myOut.filter((p) => !s.lineup.includes(p.id)).map((p) => [p.id, p.short])).map(([id, name]) => ({ name, cls: s.ofMine === id ? 'btn small solid' : 'btn small', pick: () => this.setState({ ofMine: id }) })),
      sendOffer: () => { const coins = Number(s.ofCoins || 0); const give = s.ofMine ? PLAYERS.find((p) => p.id === s.ofMine).short : ''; if (!coins && !give) { this.setState({ lgMsg: 'Add some coins or a player to your offer.' }); return; } this.setState({ sent: [...s.sent, { state: 'Waiting', text: (coins ? fmt(coins) + ' MW' : '') + (coins && give ? ' + ' : '') + give + ' to ' + ofM.name + ' for ' + ofM.players[s.ofTheir][0] }], lgMsg: 'Offer sent to ' + ofM.name + '. You will hear back here and on WhatsApp.' }); },
      hasSent: s.sent.length > 0, sentOffers: s.sent,
      rooms: ROOMS.map(([k, name, online]) => ({ name, online, cls: s.room === k ? 'nav on' : 'nav', pick: () => this.setState({ room: k }) })),
      roomName: room[1], roomOnline: room[2],
      chatMsgs: room[3].map(([who, text]) => ({ who, text, align: 'flex-start', bg: 'rgba(255,255,255,.06)', fg: '#EDEFF3' })).concat((s.chatExtra[s.room] || []).map((text) => ({ who: 'You', text, align: 'flex-end', bg: '#F1E6CF', fg: '#141A26' }))),
      chatDraft: s.chatDraft, setChatDraft: (e) => this.setState({ chatDraft: e.target.value }), sendChat, chatKey: (e) => { if (e.key === 'Enter') sendChat(); },
      roomPeople: MANAGERS.filter((m, i) => (s.room === 'general' ? true : i % 2 === (s.room === 'div2' ? 0 : 1) || i < 2)).map((m) => ({ name: m.name, club: m.club, dot: STATUS_DOT[m.status], open: openMgr(m.id) })),
      mgrQuery: s.mgrQuery, setMgrQuery: (e) => this.setState({ mgrQuery: e.target.value }),
      mgrList: ALL_MANAGERS.filter((m) => !q || (m.name + ' ' + m.club).toLowerCase().includes(q)).map((m) => ({ ...m, uid: 'ml-' + m.id, dot: STATUS_DOT[m.status], open: openMgr(m.id) })),
      mgrOpen: !!mgrOpen, closeMgr: () => this.setState({ mgrOpenId: null }),
      mc: mgrOpen ? { ...mgrOpen, dot: STATUS_DOT[mgrOpen.status], noTrophies: !mgrOpen.trophyList.length } : { badge: null, records: [], recent: [], squad: [], trophyList: [] },
      mcNotMe: s.mgrOpenId !== 'me',
      mcTabs: [['history', 'History'], ['squad', 'Squad'], ['trophies', 'Trophies']].map(([k, name]) => ({ name, cls: s.mcTab === k ? 'btn small solid' : 'btn small', pick: () => this.setState({ mcTab: k }) })),
      mcShowHistory: s.mcTab === 'history', mcShowSquad: s.mcTab === 'squad', mcShowTrophies: s.mcTab === 'trophies',
      mcNote: s.mcNote, mcCmpOn: s.mcCmp && !!mgrOpen,
      mcChallenge: () => !mgrOpen || !s.friends.includes(mgrOpen.id) ? this.setState({ mcNote: 'You can only challenge friends. Send ' + (mgrOpen ? mgrOpen.name : 'them') + ' a friend request first, and challenge them once they accept.' }) : this.setState({ mcNote: mgrOpen && mgrOpen.status === 'Offline' ? mgrOpen.name + ' is offline. Your challenge will wait for them.' : 'Challenge sent to ' + (mgrOpen ? mgrOpen.name : '') + '. You will get a match invite when they accept.' }),
      mcOffer: () => this.setState({ mgrOpenId: null, page: 'lounge', lgTab: 'offers', ofMgr: s.mgrOpenId, ofTheir: 0 }),
      mcCompareToggle: () => { const on = !s.mcCmp; this.setState({ mcCmp: on }); if (on) setTimeout(() => { const el = document.getElementById('mc-compare'); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' }); }, 60); },
      mcCmpBtn: s.mcCmp ? 'Hide compare' : 'Compare players', mcCmpBtnCls: s.mcCmp ? 'btn small solid' : 'btn small',
      mcMine: myOut.map((p) => ({ name: p.short, cls: s.mcMineSel === p.id ? 'btn small solid' : 'btn small', pick: () => this.setState({ mcMineSel: p.id }) })),
      mcTheirs: mgrOpen && mgrOpen.players.length ? mgrOpen.players.map((p, i) => ({ name: p[0], cls: s.mcTheirSel === i ? 'btn small solid' : 'btn small', pick: () => this.setState({ mcTheirSel: i }) })) : [],
      mcCmp: mgrOpen && mgrOpen.players.length ? cmpOf(PLAYERS.find((p) => p.id === s.mcMineSel), mgrOpen.players[s.mcTheirSel]) : { rows: [] },
    };

