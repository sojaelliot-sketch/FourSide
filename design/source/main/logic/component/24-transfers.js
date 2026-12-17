    // transfers
    const SELLERS = { house: 'Fourside market', atlas: 'Atlas FC (AI club)', meridian: 'Meridian SC (AI club)' };
    const MK = [
      ['k1', 'Emeka Nwankwo', 'FWD', 84, 'Elite', 22, 3400, 3100, 'house', '14h', [88, 82, 86, 70, 78]],
      ['k2', 'Rui Pereira', 'MID', 79, 'Elite', 26, 2650, 3000, 'm4', '6h', [74, 84, 72, 80, 82]],
      ['k3', 'Yaw Asante', 'GK', 81, 'Elite', 28, 2900, 3050, 'house', '22h', [84, 80, 78, 74, 80]],
      ['k4', 'Luca Moreau', 'DEF', 76, 'Rare', 25, 1600, 1500, 'atlas', '9h', [70, 64, 52, 86, 76]],
      ['k5', 'Bayo Adeyemi', 'FWD', 73, 'Rare', 20, 1250, 1450, 'm9', '3h', [84, 72, 76, 64, 62]],
      ['k6', 'Omar Haddad', 'MID', 68, 'Common', 23, 520, 450, 'house', '30h', [66, 72, 60, 70, 66]],
      ['k7', 'Theo Keita', 'DEF', 71, 'Rare', 29, 1100, 1350, 'meridian', '11h', [64, 60, 50, 82, 78]],
      ['k8', 'Dayo Okon', 'FWD', 90, 'Legendary', 24, 6800, 5600, 'house', '35h', [94, 88, 92, 78, 86]],
      ['k9', 'Kwame Diallo', 'MID', 74, 'Rare', 21, 1420, 1500, 'm6', '19h', [72, 78, 68, 74, 72]],
      ['k10', 'Noah Costa', 'GK', 65, 'Common', 31, 380, 420, 'atlas', '8h', [68, 64, 60, 62, 70]],
      ['k11', 'Ike Obi', 'DEF', 82, 'Elite', 27, 3300, 3150, 'm10', '2h', [76, 66, 58, 90, 84]],
      ['k12', 'Femi Bello', 'MID', 62, 'Common', 19, 300, 400, 'house', '26h', [64, 66, 56, 68, 60]],
    ].map(([id, name, pos, ovr, rarity, age, price, value, seller, left, st]) => ({ id, name, pos, ovr, rarity, age, price, value, left, stats: st, seller, sellerName: SELLERS[seller] || (mmF(seller).name + ' · ' + mmF(seller).club) }));
    const POSF = [['all', 'All'], ['GK', 'GK'], ['DEF', 'DEF'], ['MID', 'MID'], ['FWD', 'FWD']];
    const RARF = [['all', 'Any rarity'], ['Common', 'Common'], ['Rare', 'Rare'], ['Elite', 'Elite'], ['Legendary', 'Legendary']];
    const MAXF = [[0, 'Any price'], [1000, 'Under 1k'], [2000, 'Under 2k'], [3500, 'Under 3.5k']];
    const SORTF = [['new', 'Newest'], ['cheap', 'Cheapest'], ['ovr', 'Best OVR'], ['deals', 'Best deals']];
    const mq = s.mkQuery.trim().toLowerCase();
    let mk = MK.filter((x) => !s.bought.includes(x.id) && (s.mkPos === 'all' || x.pos === s.mkPos) && (s.mkRar === 'all' || x.rarity === s.mkRar) && (!s.mkMax || x.price < s.mkMax) && (!mq || x.name.toLowerCase().includes(mq)));
    if (s.mkSort === 'cheap') mk = mk.slice().sort((a, b) => a.price - b.price);
    if (s.mkSort === 'ovr') mk = mk.slice().sort((a, b) => b.ovr - a.ovr);
    if (s.mkSort === 'deals') mk = mk.slice().sort((a, b) => a.price / a.value - b.price / b.value);
    const owned = mq.length > 1 ? ALL_MANAGERS.flatMap((m) => m.players.filter((pl) => pl[0].toLowerCase().includes(mq)).map((pl) => ({ name: pl[0], pos: pl[1], ovr: pl[2], rarity: pl[3], rc: RC[pl[3]], owner: m.name + ' · ' + m.club, offer: () => this.setState({ page: 'lounge', lgTab: 'offers', ofMgr: m.id, ofTheir: m.players.indexOf(pl) }) }))) : [];
    const dealPct = (x) => Math.round((1 - x.price / x.value) * 100);
    const chipsOf = (list, cur, key) => list.map(([k, n]) => ({ name: n, cls: cur === k ? 'btn small solid' : 'btn small', pick: () => this.setState({ [key]: k }) }));
    const buyP = MK.find((x) => x.id === s.buyId);
    const STATN = ['Pace', 'Skill', 'Shooting', 'Defending', 'Composure'];
    const GKN = ['Reflex', 'Positioning', 'Anticipation', 'Strength', 'Composure'];
    const PK = {
      starter: { name: 'Starter pack', cost: 350, count: 4, w: { Common: 70, Rare: 25, Elite: 5, Legendary: 0 }, tone: 'linear-gradient(160deg,#2A3550,#1A2233)', note: 'Good for filling the bench.' },
      pro: { name: 'Pro pack', cost: 800, count: 4, w: { Common: 40, Rare: 40, Elite: 18, Legendary: 2 }, tone: 'linear-gradient(160deg,#3A4A68,#1E2738)', note: 'The best value for most managers.' },
      elite: { name: 'Elite pack', cost: 2000, count: 5, w: { Common: 10, Rare: 40, Elite: 38, Legendary: 12 }, tone: 'linear-gradient(160deg,#5A4A2A,#1E2738)', note: 'The best shot at a Legendary.' },
    };
    const OVR_R = { Common: [52, 66], Rare: [66, 77], Elite: [77, 86], Legendary: [87, 94] };
    const VAL_R = { Common: 420, Rare: 1450, Elite: 3000, Legendary: 5400 };
    const FIRSTN = ['Sadiq', 'Tomi', 'Kwame', 'Joao', 'Musa', 'Yaw', 'Luca', 'Femi', 'Ike', 'Noah', 'Bayo', 'Rui', 'Kelechi', 'Omar', 'Theo', 'Amadou'];
    const LASTN = ['Lawal', 'Asante', 'Silva', 'Bello', 'Okafor', 'Rossi', 'Okon', 'Diallo', 'Eze', 'Costa', 'Adeyemi', 'Keita', 'Pereira', 'Obi', 'Haddad', 'Moreau'];
    const rnd = (a) => a[Math.floor(Math.random() * a.length)];
    const openPack = (k) => () => {
      const pk = PK[k];
      if (s.balance < pk.cost) { this.setState({ tfMsg: 'You need ' + fmt(pk.cost) + ' MW for the ' + pk.name + '. Tap + to top up.' }); return; }
      const cards = Array.from({ length: pk.count }, () => {
        let r = Math.random() * 100, rar = 'Common';
        for (const [name, w] of Object.entries(pk.w)) { r -= w; if (r < 0) { rar = name; break; } }
        const [lo, hi] = OVR_R[rar], ovr = lo + Math.floor(Math.random() * (hi - lo + 1));
        return { name: rnd(FIRSTN) + ' ' + rnd(LASTN), pos: rnd(['GK', 'DEF', 'MID', 'MID', 'FWD', 'FWD']), ovr, rarity: rar, value: Math.round((VAL_R[rar] * (0.85 + Math.random() * 0.3)) / 10) * 10 };
      }).sort((a, b) => a.ovr - b.ovr);
      this.setState({ balance: s.balance - pk.cost, packRes: { kind: k, cards, sold: false }, tfMsg: '' });
    };
    const pr = s.packRes;
    const commons = pr ? pr.cards.filter((c) => c.rarity === 'Common') : [];
    const qsCommons = commons.reduce((a, c) => a + Math.round(c.value * 0.35), 0);
    const pvalue = (p) => Number(String(p.value).replace(/,/g, ''));
    const sp2 = PLAYERS.find((p) => p.id === s.sellSel) || PLAYERS[0];
    const sv = pvalue(sp2);
    const listPrice = Math.round((sv * s.sellRatio) / 10) * 10;
    const listedIds = s.listings.map((l) => l.pid);
    const transfers = {
      isTransfers: s.page === 'transfers', tfMsg: s.tfMsg,
      tfWindowLine: 'The window is open. Deadline day is Sunday at 9 PM.', sellFeeLine: 'Fee 10 MW · up to 8 listings',
      agentName: 'Sadiq Lawal', agentRar: 'Rare', agentRc: '#A9C1E8', agentLine: 'MID · 74 OVR · age 20 · value 1,400 MW. "He\'s quick, cheap, and his club wants him gone. Sign him or walk."', agentSignText: 'Sign for 1,200 MW',
      dlTitle: 'Sunday, 9 PM', dlAbout: 'After the deadline the window shuts for a week. Listings stay up, but no new deals go through.',
      tfTabs: [['market', 'Market'], ['shop', 'Shop'], ['packs', 'Packs'], ['sell', 'Sell'], ['deadline', 'Deadline day']].map(([k, n]) => ({ name: n, cls: s.tfTab === k ? 'btn small solid' : 'btn small', pick: () => this.setState({ tfTab: k, tfMsg: '' }) })),
      tfMarket: s.tfTab === 'market', tfPacks: s.tfTab === 'packs', tfSell: s.tfTab === 'sell', tfDeadline: s.tfTab === 'deadline',
      mkQuery: s.mkQuery, setMkQuery: (e) => this.setState({ mkQuery: e.target.value }),
      mkPos: chipsOf(POSF, s.mkPos, 'mkPos'), mkRar: chipsOf(RARF, s.mkRar, 'mkRar'), mkMax: chipsOf(MAXF, s.mkMax, 'mkMax'), mkSort: chipsOf(SORTF, s.mkSort, 'mkSort'),
      mkCount: mk.length + (mk.length === 1 ? ' player listed' : ' players listed'), mkEmpty: !mk.length,
      mkRows: mk.map((x) => { const d = dealPct(x); return { ...x, rc: RC[x.rarity], priceT: fmt(x.price), valueT: fmt(x.value), deal: d > 0 ? d + '% under value' : d < 0 ? -d + '% over value' : 'At value', dealC: d >= 8 ? '#9CCB9F' : d < 0 ? '#A7B0C2' : '#EDEFF3', star: s.watch[x.id] ? '★' : '☆', starC: s.watch[x.id] ? '#E2CB95' : '#7D879A', toggleWatch: () => this.setState({ watch: { ...s.watch, [x.id]: !s.watch[x.id] } }), open: () => this.setState({ buyId: x.id }) }; }),
      mkOwned: owned.slice(0, 4), mkHasOwned: owned.length > 0,
      agentOpen: !s.agentDone, agentDoneText: s.agentDone,
      agentSign: () => { if (s.balance < 1200) { this.setState({ tfMsg: 'You need 1,200 MW to sign him.' }); return; } this.setState({ balance: s.balance - 1200, agentDone: 'Sadiq Lawal signed for 1,200 MW. He joins your reserves. A new report comes tomorrow.' }); },
      agentPass: () => this.setState({ agentDone: 'You passed on Sadiq Lawal. A new report comes tomorrow.' }),
      buyOpen2: !!buyP, closeBuy2: () => this.setState({ buyId: null }),
      bp: buyP ? { ...buyP, rc: RC[buyP.rarity], priceT: fmt(buyP.price), valueT: fmt(buyP.value), after: fmt(s.balance - buyP.price), short: s.balance < buyP.price, ok: s.balance >= buyP.price, deal: dealPct(buyP) > 0 ? dealPct(buyP) + '% under his value' : dealPct(buyP) < 0 ? -dealPct(buyP) + '% over his value' : 'Priced at his value', bars: buyP.stats.map((v, i) => ({ k: (buyP.pos === 'GK' ? GKN : STATN)[i], v, w: v + '%' })) } : { bars: [] },
      confirmBuy: () => { if (!buyP || s.balance < buyP.price) return; this.setState({ balance: s.balance - buyP.price, bought: [...s.bought, buyP.id], buyId: null, tfMsg: buyP.name + ' signed for ' + fmt(buyP.price) + ' MW. He joins your reserves.' }); },
      packs: Object.entries(PK).map(([k, pk]) => ({ name: pk.name, cost: fmt(pk.cost), cta: 'Open for ' + fmt(pk.cost) + ' MW', count: pk.count + ' players', note: pk.note, tone: pk.tone, open: openPack(k), odds: Object.entries(pk.w).map(([r, w]) => ({ r, w: w + '%', bar: Math.max(w, w ? 2 : 0) + '%', c: RC[r] })) })),
      packOpen: !!pr, packName: pr ? PK[pr.kind].name : '',
      packCards: pr ? pr.cards.map((c, i) => ({ ...c, rc: RC[c.rarity], valueT: fmt(c.value), delay: (0.25 + i * 0.45).toFixed(2) + 's', anim: c.rarity === 'Legendary' ? 'cardin .7s cubic-bezier(.2,.7,.2,1) both, legglow 2.4s ease-in-out 1.5s infinite' : 'cardin .7s cubic-bezier(.2,.7,.2,1) both', border: c.rarity === 'Legendary' || c.rarity === 'Elite' ? RC[c.rarity] : 'rgba(255,255,255,.12)' })) : [],
      packBest: pr ? 'Best pull: ' + pr.cards[pr.cards.length - 1].name + ', ' + pr.cards[pr.cards.length - 1].rarity + ' ' + pr.cards[pr.cards.length - 1].ovr : '',
      packCanQs: !!pr && !pr.sold && commons.length > 0, packQsText: 'Quick-sell ' + commons.length + ' Common' + (commons.length === 1 ? '' : 's') + ' · +' + fmt(qsCommons) + ' MW',
      packQs: () => this.setState({ balance: s.balance + qsCommons, packRes: { ...pr, sold: true, cards: pr.cards.filter((c) => c.rarity !== 'Common') } }),
      packKeep: () => this.setState({ packRes: null, tfMsg: 'New players added to your reserves.' }),
      sellPlayers: PLAYERS.map((p) => ({ name: p.name, pos: p.pos, ovr: p.ovr, rarity: p.rarity, rc: RC[p.rarity], value: p.value, cls: s.sellSel === p.id ? 'pick on' : 'pick', tag: s.lineup.includes(p.id) ? 'Starter' : listedIds.includes(p.id) ? 'Listed' : '', pick: () => this.setState({ sellSel: p.id, sellRatio: 1 }) })),
      sp: { ...sp2, rc: RC[sp2.rarity], valueT: fmt(sv), qs: fmt(Math.round(sv * 0.35)), isStarter: s.lineup.includes(sp2.id), listed: listedIds.includes(sp2.id) },
      sellRatios: [0.5, 0.8, 1, 1.25, 1.5, 2, 3].map((r) => ({ name: r === 1 ? 'Value' : r + '×', cls: s.sellRatio === r ? 'btn small solid' : 'btn small', pick: () => this.setState({ sellRatio: r }) })),
      listPriceT: fmt(listPrice), sellCanList: !listedIds.includes(sp2.id) && s.listings.length < 8,
      doList: () => { if (listedIds.includes(sp2.id) || s.listings.length >= 8) return; this.setState({ balance: s.balance - 10, listings: [...s.listings, { id: 'l' + Date.now(), pid: sp2.id, price: listPrice, left: '24h left', views: 0 }], tfMsg: sp2.name + ' is listed for ' + fmt(listPrice) + ' MW for 24 hours. The 10 MW fee is paid.' }); },
      doQs: () => { if (s.soldQ.includes(sp2.id)) return; this.setState({ balance: s.balance + Math.round(sv * 0.35), soldQ: [...s.soldQ, sp2.id], tfMsg: sp2.name + ' sold to the house for ' + fmt(Math.round(sv * 0.35)) + ' MW. (In the prototype he stays on your list.)' }); },
      myListings: s.listings.map((l) => { const p = PLAYERS.find((x) => x.id === l.pid); return { name: p.name, ovr: p.ovr, pos: p.pos, price: fmt(l.price), left: l.left, views: l.views + ' views', unlist: () => this.setState({ listings: s.listings.filter((x) => x.id !== l.id), tfMsg: p.name + ' is off the market.' }) }; }),
      listCount: s.listings.length + ' of 8 listings', hasListings: s.listings.length > 0,
      watchRows: MK.filter((x) => s.watch[x.id] && !s.bought.includes(x.id)).map((x) => ({ name: x.name, ovr: x.ovr, pos: x.pos, price: fmt(x.price), left: x.left, open: () => this.setState({ buyId: x.id }) })),
      dlClock: [['2', 'days'], ['21', 'hours'], ['14', 'mins']].map(([v, k]) => ({ v, k })),
      rumours: [
        ['Coastline FC', 'are ready to pay 6,000 MW for a Legendary striker before the deadline.'],
        ['Tobi', 'says Chidi Eze is not for sale "at any price".'],
        ['Atlas FC', 'will clear out three Commons from their squad this weekend.'],
        ['Kemi', 'is close to swapping Dele Musa for a keeper.'],
      ].map(([who, text]) => ({ who, text })),
      dealsDone: [
        ['Leo Martins', 'Port City', 'Coastline FC', '5,900'], ['Ade Bello', 'Fourside market', 'Coastline FC', '3,050'], ['Seyi Ade', 'Kano Comets', 'Eko City', '1,500'], ['Ben Shaw', 'Atlas FC', 'Kestrel Town', '1,200'], ['Tayo Ojo', 'Abuja Stars', 'Ibadan United', '410'],
      ].map(([p, from, to, price]) => ({ p, from, to, price })),
    };
    const divOppName = REAL ? ((s.rPlay && s.rPlay.division && s.rPlay.division.opponent) || 'your opponent') : 'Northside Rovers';   /* never flash the sample club on the real site */
    const play = {
      ...lobbyUi, toast: toast || { badge: null, live: false, gone: false }, toastOpen: !!toast, challenges,
      ovDivSub: s.divPlayed ? 'Played today · next one at midnight' : 'Home · your one division match today', ovDivBtn: s.divPlayed ? 'Played today' : 'Play now', ovDivCls: s.divPlayed ? 'btn small' : 'btn solid small',
      isPlay: s.page === 'play', plMsg: s.plMsg,
      oppBadge: ALL_MANAGERS[2].badge, wcWin: 54, wcDraw: 22, wcLoss: 24,
      studyOpen: false, studyText: 'Study opponent', toggleStudy: openStudy(divOppName), ovPreview: () => this.setState({ previewOpp: divOppName }), ovStudy: openStudy(divOppName),
      suStudy: () => openStudy(su.opp.startsWith('Fourside AI') ? 'Fourside AI' : su.opp)(), suPreview: () => this.setState({ previewOpp: su.opp.startsWith('Fourside AI') ? 'Fourside AI' : su.opp }),
      setupLeague: () => this.setState(s.divPlayed ? { page: 'play' } : { ...divSetup }),
      divOpen: !s.divPlayed, divDone: s.divPlayed, divBtn: s.divPlayed ? 'Played today' : 'Play division match',
      divLine: s.divPlayed ? 'Played today. Your next division match unlocks at midnight. Until then, play online or against the AI as much as you like.' : 'Your one division match for today. It counts for the Division 2 table. Online and AI matches don\'t.',
      modes: [
        { name: 'Quick match', tag: 'vs AI', tagColor: '#A7B0C2', about: 'An AI side built for your rank. Harder sides pay the same but lift your rating more.', hasOpts: true, opts: DIFFS.map(([k, n]) => ({ name: n, cls: s.diff === k ? 'btn small solid' : 'btn small', pick: () => this.setState({ diff: k }) })), note: 'Entry 10 MW', cta: 'Play', go: opSet('Quick match · ' + s.diff, 'Fourside AI (' + s.diff + ')', 'Friendly rules · rating counts', { level: { easy: 64, medium: 74, hard: 84 }[s.diff] }) },
        { name: 'Challenge a friend', tag: frOnline.length + ' friends online', tagColor: '#9CCB9F', about: 'A live match against a friend. You can only challenge managers who accepted your friend request.', hasOpts: frOnline.length > 0, opts: frOnline.slice(0, 4).map((m) => ({ name: m.name, cls: pvpM && pvpM.id === m.id ? 'btn small solid' : 'btn small', pick: () => this.setState({ pvpWho: m.id }) })), note: pvpM ? pvpM.club : 'No friends online right now', cta: pvpM ? 'Send challenge' : 'Find friends', go: () => (pvpM ? this.setState({ lobby: { mode: 'out', mid: pvpM.id, kind: 'Live match', stake: 200, exp: Date.now() + 300000, joined: false, ended: '' }, now: Date.now() }) : this.setState({ page: 'lounge', lgTab: 'friends' })) },
        { name: 'Penalty shootout', tag: 'Quick', tagColor: '#A7B0C2', about: 'Five kicks each against the AI keeper. Pick a stake and pick your corners.', hasOpts: true, opts: [50, 100, 250].map((n) => ({ name: n + ' MW', cls: s.penStake === n ? 'btn small solid' : 'btn small', pick: () => this.setState({ penStake: n }) })), note: 'Win double your stake', cta: 'Take kicks', go: opSet('Penalty shootout · stake ' + s.penStake + ' MW', 'Fourside AI keeper', 'Five kicks each, then sudden death', { shootout: true, stake: s.penStake }) },
        { name: 'Tutorial match', tag: '+300 MW once', tagColor: '#E2CB95', about: 'A guided first match with tips on every decision. Good for new managers.', hasOpts: false, opts: [], note: 'Free to play', cta: 'Start', go: opSet('Tutorial match', 'Training XI', 'Tips on every decision', { tutorial: true, level: 62 }) },
      ],
      comps: [
        { name: 'Fourside Cup', tag: 'Round of 16', about: 'Away at Kestrel Town. Lose and you are out. Penalties if level.', note: 'Deadline Saturday', cta: 'Play tie', go: opSet('Fourside Cup · Round of 16', 'Kestrel Town', 'Away · penalties if level', { pens: true, real: true }) },
        { name: 'Quick tournament', tag: 'Live now', about: 'A live bracket for up to 16 managers. Winner 1,500 MW, runner-up 600, semi-finalists 250.', note: '11 of 16 joined', cta: 'See tournaments', go: () => this.setState({ page: 'comps', cpTab: 'tourn' }) },
      ],
      chCount: s.inbox.filter((c) => chStatus(c) === 'waiting').length + ' waiting',
      liveNow: [['Lagos Lions', 'Eko City', 1, 1, 67], ['Coastline FC', 'Port City', 3, 0, 81], ['Kano Comets', 'Enugu Falcons', 0, 0, 12]].map(([h, a, g1, g2, mn]) => ({ home: h, away: a, score: g1 + ' – ' + g2, min: mn + "'", watch: () => this.setState({ matchOn: true, matchN: s.matchN + 1, matchCfg: watchCfg(h, a, g1, g2, mn) }) })),
      lastMatches: [...s.myResults, ...ME.recent.map((m, k) => ({ ...m, when: ['Yesterday', '2 days ago', '3 days ago', '4 days ago', '5 days ago'][k] }))].slice(0, 5),
      derbyTitle: 'Tobi (Lagos Lions) vs Amara (Eko City)', derbySub: 'Call the winner. Right calls climb the weekly predictions table.',
      derbyOpts: [['tobi', 'Lagos Lions'], ['draw', 'Draw'], ['amara', 'Eko City']].map(([k, n]) => ({ name: n, cls: s.derby === k ? 'btn small solid' : 'btn small', pick: () => this.setState({ derby: k, plMsg: 'Prediction locked in: ' + n + '.' }) })),
      rivals: [ALL_MANAGERS[2], ALL_MANAGERS[0], ALL_MANAGERS[4]].map((m) => ({ name: m.name, club: m.club, h2h: m.h2h, col: '#EDEFF3', open: () => this.setState({ mgrOpenId: m.id, mcTab: 'history', mcCmp: false, mcNote: '' }) })),
      setupOpen: s.setupOpen, closeSetup: () => this.setState({ setupOpen: false }), suKind: su.kind, suOpp: su.opp, suSub: su.sub, suReady: !s.suStarted, suStarted: s.suStarted, suKit: kitClash ? 'away' : 'home',
      suPlans: ['A', 'B', 'C'].map((k) => ({ name: 'Plan ' + k, cls: s.plan === k ? 'btn small solid' : 'btn small', pick: () => { if (s.plan === k) return; if (k === 'C' && s.subTier < 1 && s.tried.planC) { this.setState({ upsell: { text: 'Plan C comes with Club and above. Your free try is used.', need: 1 } }); return; } if (k === 'C' && s.subTier < 1) this.setState({ tried: { ...s.tried, planC: true } }); const next = s.plans[k] || BASE_PLAN; this.setState({ plans: { ...s.plans, [s.plan]: curPlan() }, plan: k, ...next }); } })),
      suApproach: APPROACHES.filter((a) => s.ownA.includes(a.key)).map((a) => ({ name: a.name, cls: s.tactic === a.key ? 'btn small solid' : 'btn small', pick: () => this.setState({ tactic: a.key }) })),
      suPress: PRESS.map(([k, n]) => ({ name: n, cls: s.suPress === k ? 'btn small solid' : 'btn small', pick: () => this.setState({ suPress: s.suPress === k ? null : k }) })),
      suPressLine: s.suPress ? PRESS.find((x) => x[0] === s.suPress)[2] : '',
      goTactics: () => this.setState({ setupOpen: false, page: 'club', tab: 'tactics' }),
      suLive: !suOff, suOff, suNoSim: !s.simRes, suOffText: suMgr ? suMgr.name + ' (' + su.opp + ') is ' + suMgr.status.toLowerCase() + ' right now.' : '', suOnText: suMgr && !suOff ? suMgr.name + ' is online and ready' : '', suHasMgr: !!suMgr && !suOff, suOffNote: 'Cup ties, tournaments and league games against real managers need both of you online. If they don\'t come on before the deadline, the match is simulated with your lineup and tactics.', suAssistOn: false, suAssist: () => {},
      suSim: simulate, suSimRes: s.simRes ? s.simRes.line : '', suSimHas: !!s.simRes, suSimReward: s.simRes ? (s.simRes.reward >= 0 ? '+' : '') + s.simRes.reward + ' MW (after the 10 MW entry)' : '', suSimDone: () => this.setState({ setupOpen: false, simRes: null, plMsg: s.simRes ? s.simRes.line : '' }),
      suPing: () => this.setState({ plMsg: 'Reminder sent to ' + (suMgr ? suMgr.name : 'them') + '. If they are not online before the deadline, the match is simulated.' , setupOpen: false }),
      kickOff: () => { const fee = su.shootout ? su.stake : 10; if (s.balance < fee) { this.setState({ plMsg: 'You need ' + fee + ' MW to play. Tap + to top up.', setupOpen: false }); return; } this.setState({ upsell: null, setupOpen: false, matchOn: true, matchN: s.matchN + 1, matchCfg: buildCfg(), balance: s.balance - fee, ...(su.div ? { divPlayed: true } : {}) }); },
      matchOn: s.matchOn, matchCfg: s.matchCfg, matchUid: 'm' + s.matchN, matchKind: s.matchCfg ? s.matchCfg.kind : '',
      leaveText: s.matchCfg && s.matchCfg.spectate ? 'Stop watching' : s.matchCfg && s.matchCfg.online ? 'Leave (counts as a loss)' : 'Leave match',
      leaveMatch: () => this.setState({ matchOn: false, plMsg: s.matchCfg && !s.matchCfg.spectate ? 'You left the match. ' + (s.matchCfg.online ? 'It counts as a 0–3 loss.' : 'No reward this time.') : '' }),
    };

