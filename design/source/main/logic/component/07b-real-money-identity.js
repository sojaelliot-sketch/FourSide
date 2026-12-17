    // ─── the real site: finances, savings, loans, gifts, redeem; chant, trophies, achievements, Hall of Fame ───
    const life = REAL ? s.rLife : null, fin = REAL ? s.rFin : null, frs = (REAL && s.rFriends) || [];
    const fnNote = (m) => { this.setState({ wireMsg: m }); clearTimeout(this.wireT); this.wireT = setTimeout(() => this.setState({ wireMsg: '' }), 3600); };
    const days = (iso) => Math.max(0, Math.ceil((Date.parse(iso) - Date.now()) / 86400000));
    const REASON = { match_reward: 'Match reward', daily: 'Daily reward', spin: 'Daily spin', hustle: 'Hustle', mission: 'Mission', missions: 'Missions', training: 'Training', contract: 'Contract renewal', stadium_upgrade: 'Stadium built', decoration: 'Stadium decoration', pitch_pattern: 'Pitch pattern', seats: 'Seats', ground_rename: 'Stadium renamed', academy_scout: 'Academy scout', academy_upgrade: 'Academy upgrade', badge_change: 'Badge change', club_rename: 'Club renamed', achievement: 'Achievement', savings: 'Savings', loan: 'Loan', gift: 'Gift', shop: 'Shop', market: 'Market', entry_fee: 'Match entry fee', upkeep: 'Ground upkeep', wages: 'Wages', signup: 'Welcome bonus', redeem: 'Redeem code', test: 'Top-up' };
    const why = (r) => { const [a, b] = r.split(':'); const base = REASON[a] || a.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase()); return b && a === 'loan' ? { bank: 'Bank loan', friend: 'Loan from a friend', repay: 'Loan repaid', repaid: 'Loan repaid to you', lent: 'Loan to a friend', collected: 'Loan collected' }[b] || base : b && a === 'savings' ? (b === 'in' ? 'Into savings' : 'Out of savings') : b && a === 'gift' ? (b === 'sent' ? 'Coins sent' : b === 'fee' ? 'Gift fee' : 'Coins received') : base; };
    const whenTxt = (iso) => { const d = new Date(iso), t = new Date(); const hm = d.toTimeString().slice(0, 5); if (d.toDateString() === t.toDateString()) return 'Today, ' + hm; const y = new Date(t - 86400000); if (d.toDateString() === y.toDateString()) return 'Yesterday, ' + hm; return REAL.ago(iso); };
    if (fin) {
      ledger.length = 0;
      fin.recent.slice(0, 8).forEach((r) => ledger.push({ what: why(r.reason), when: whenTxt(r.at), amt: (r.delta > 0 ? '+' : '−') + fmt(Math.abs(r.delta)), color: r.delta > 0 ? '#F1E6CF' : '#E8B9A6' }));
      if (!ledger.length) ledger.push({ what: 'Nothing yet', when: '', amt: '', color: '#A7B0C2' });
    }
    if (REAL && s.rClub) {
      earn.length = 0;
      const code = s.realMe && s.realMe.club ? s.realMe.club.refCode : '';
      [
        { name: 'Daily streak', sub: 'Up to 150 MW a day, more on a plan', cta: 'Open', go: () => this.setState({ streakOpen: true, streakMsg: '' }) },
        { name: 'Hustle', sub: 'Quick cash every 6 hours · 60 to 120 MW', cta: 'Hustle', go: () => this.realDo('/api/club/hustle', {}, (r) => fnNote('Hustle paid: +' + fmt(r.coins) + ' MW.'), { idem: true }) },
        { name: 'Missions', sub: '3 a day, plus a bonus for clearing all', cta: 'View', go: () => this.setState({ missionsOpen: true }) },
        { name: 'Play matches', sub: 'Wins pay most · man of the match +50', cta: 'Play', go: () => this.setState({ page: 'play' }) },
        { name: 'Invite a friend', sub: 'You both get paid when they join · code ' + code, cta: 'Copy code', go: () => { try { navigator.clipboard.writeText(location.origin + '/signup?ref=' + code); } catch (e) { /* no clipboard */ } fnNote('Invite link copied.'); } },
        { name: 'Sell a player', sub: 'List on the market, or quick-sell at 35%', cta: 'Market', go: () => this.setState({ page: 'transfers', tfTab: 'sell' }) },
      ].forEach((e) => earn.push(e));
    }
    const P0 = s.fnPanel || '';
    const panelOf = {
      send: ['Send coins', 'To a friend you have had for a while. Earned coins only; a small fee applies.', { friend: 1, amount: 1 }, 'Send'],
      gift: ['Gift a player', 'Give one of your first-team players to a friend.', { friend: 1, player: 1 }, 'Gift'],
      redeem: ['Redeem a code', 'Codes come from Fourside events and the owner.', { code: 1 }, 'Redeem'],
      save: ['Put coins in savings', 'Savings earn 1% a day, up to 200 MW a day. Take them out any time.', { amount: 1 }, 'Save'],
      take: ['Take out of savings', life ? fmt(life.savings.amount) + ' MW saved.' : '', { amount: 1 }, 'Take out'],
      borrow: ['Borrow from the Fourside Bank', life ? 'Up to ' + fmt(life.bank.limit) + ' MW as it is, or up to ' + fmt(life.bank.max) + ' MW if you pledge players or your stadium to cover it. A ' + life.bank.feePct + '% fee, paid back within ' + life.bank.days + ' days. What is late is taken from your coins each day.' : '', { amount: 1 }, 'Borrow'],
      lend: ['Lend to a friend', 'They pay you back with the interest you set, within the days you set. They must accept first.' + (life ? ' Over ' + fmt(life.collateral.over) + ' MW, they pledge players or their stadium.' : ''), { friend: 1, amount: 1, terms: 1 }, 'Offer the loan'],
      accept: ['Accept the loan', 'Loans over ' + (life ? fmt(life.collateral.over) : '1,000') + ' MW need collateral. Pledge enough to cover what you would owe.', { coll: 1 }, 'Pledge and accept'],
    }[P0];
    const fv = s.fnForm || {};
    // collateral: needed for a bank loan over the limit line, or when accepting a big friend loan
    const CO = life ? life.collateral : null;
    const accLoan = P0 === 'accept' && life ? life.loans.find((l) => l.id === fv.loanId) : null;
    const needAmt = P0 === 'borrow' ? Number(fv.amount || 0) : accLoan ? accLoan.amount : 0;
    const needOwed = P0 === 'borrow' && life ? needAmt + Math.ceil((needAmt * life.bank.feePct) / 100) : accLoan ? accLoan.owed : 0;
    const needColl = !!(CO && (P0 === 'accept' || (P0 === 'borrow' && needAmt > CO.over)));
    const coll = fv.coll || { stadium: false, players: [] };
    const collTot = CO ? (coll.stadium && CO.stadium ? CO.stadium.value : 0) + CO.players.filter((p) => coll.players.includes(p.id)).reduce((t, p) => t + p.value, 0) : 0;
    const togP = (id) => () => this.setState({ fnForm: { ...fv, coll: { ...coll, players: coll.players.includes(id) ? coll.players.filter((x) => x !== id) : [...coll.players, id] } } });
    const setF = (k) => (e) => this.setState({ fnForm: { ...(this.state.fnForm || {}), [k]: e.target.value } });
    const openP = (k) => () => this.setState({ fnPanel: P0 === k ? '' : k, fnForm: { friend: frs[0] ? frs[0].clubId : '', player: (PLAYERS[PLAYERS.length - 1] || {}).id || '', amount: k === 'borrow' && life ? String(Math.min(1000, life.bank.limit)) : '', pct: '10', days: '7', code: '' } });
    const submit = () => {
      const amount = Number(fv.amount || 0), done = (msg) => (r) => { this.setState({ fnPanel: '' }); fnNote(typeof msg === 'function' ? msg(r) : msg); this.realMoney(); };
      if (panelOf && panelOf[2].friend && !fv.friend) { fnNote('Add a friend first (Lounge, Friends).'); return; }
      const run = {
        send: () => this.realDo('/api/gifts/coins', { clubId: fv.friend, amount }, done((r) => fmt(r.sent) + ' MW sent (fee ' + fmt(r.fee) + ' MW).'), { idem: true }),
        gift: () => this.realDo('/api/gifts/player', { clubId: fv.friend, playerId: fv.player }, done('Player gifted.'), { idem: true }),
        redeem: () => REAL.api('/api/redeem', { code: fv.code }, { idem: true }).then((r) => { done('Code redeemed' + (r && r.coins ? ': +' + fmt(r.coins) + ' MW.' : '.'))(r); this.realLoad(); }).catch((e) => fnNote(e.message)),
        save: () => this.realDo('/api/club/savings/deposit', { amount }, done((r) => 'Saved. ' + fmt(r.savings) + ' MW in savings.'), { idem: true }),
        take: () => this.realDo('/api/club/savings/withdraw', { amount }, done((r) => 'Done. ' + fmt(r.savings) + ' MW left in savings.'), { idem: true }),
        accept: () => this.realDo('/api/club/loans/answer', { loanId: fv.loanId, accept: true, collateral: coll }, done('Loan accepted. Your collateral is locked until you pay it back.'), { idem: true }),
        borrow: () => this.realDo('/api/club/loans/bank', { amount, ...(needColl ? { collateral: coll } : {}) }, done((r) => 'Borrowed ' + fmt(r.amount) + ' MW. You owe ' + fmt(r.owed) + ' MW within 7 days.'), { idem: true }),
        lend: () => this.realDo('/api/club/loans/offer', { clubId: fv.friend, amount, pct: Number(fv.pct || 0), days: Number(fv.days || 7) }, done('Loan offered. It starts when they accept.'), { idem: true }),
      }[P0];
      if (run) run();
    };
    const owing = life ? life.loans.filter((l) => l.mine === 'borrowed' && ['active', 'overdue'].includes(l.status)) : [];
    const offersIn = life ? life.loans.filter((l) => l.mine === 'borrowed' && l.status === 'offered') : [];
    const lentOut = life ? life.loans.filter((l) => l.mine === 'lent' && ['offered', 'active', 'overdue'].includes(l.status)) : [];
    // site themes by plan: tap one you have to wear it, tap a locked one to see the plan it comes with
    const SW = { classic: 'linear-gradient(135deg,#0F1522 55%,#F1E6CF 55%)', pitch: 'linear-gradient(135deg,#0D1A16 55%,#DCEBD9 55%)', floodlights: 'linear-gradient(135deg,#0E1522 55%,#E8EEF7 55%)', dusk: 'linear-gradient(135deg,#16111E 55%,#F1D9B8 55%)', obsidian: 'linear-gradient(135deg,#0A0A0C 55%,#E2CB95 55%)', royal: 'linear-gradient(135deg,#0B1330 55%,#F1E6CF 55%)', emerald: 'linear-gradient(135deg,#06140F 55%,#E2CB95 55%)' };
    const PLAN_N = ['Free', 'Club', 'Pro', 'Legend'];
    const themeUi = REAL && s.rThemes ? {
      themeNote: 'Free has Classic · Club adds 1 · Pro adds 2 · Legend adds 3',
      themeOpts: s.rThemes.map((t) => ({ name: t.name + (s.rTheme === t.key ? ' · on' : ''), sub: t.open ? t.about : PLAN_N[t.tier] + ' plan', swatch: SW[t.key] || SW.classic, border: s.rTheme === t.key ? '#F1E6CF' : 'rgba(255,255,255,.1)',
        pick: () => (t.open ? REAL.api('/api/club/theme', { theme: t.key }).then(() => { this.realTheme(t.key); this.setState({ rTheme: t.key }); }, (e) => REAL.toast(e.message)) : this.setState({ upsell: { text: t.name + ' comes with the ' + PLAN_N[t.tier] + ' plan.', need: t.tier, soft: true } })) })),
    } : { themeNote: 'Free has Classic · Club adds 1 · Pro adds 2 · Legend adds 3', themeOpts: [['Classic', 'The Fourside navy and cream', 'classic'], ['Night Pitch', 'Club plan', 'pitch'], ['Floodlights', 'Pro plan', 'floodlights'], ['Obsidian Gold', 'Legend plan', 'obsidian']].map(([name, sub, k], i) => ({ name, sub, swatch: SW[k], border: i ? 'rgba(255,255,255,.1)' : '#F1E6CF', pick: () => {} })) };
    const moneyUi = REAL ? {
      fnSend: openP('send'), fnGift: openP('gift'), fnRedeem: openP('redeem'),
      fnWeek: fin ? (fin.week.in - fin.week.out >= 0 ? '+' : '−') + fmt(Math.abs(fin.week.in - fin.week.out)) + ' this week' : '',
      fnSaveBig: life ? fmt(life.savings.amount) + ' MW' : '—', fnSaveSub: life ? (life.savings.amount ? (life.savings.todayInterest ? '+' + fmt(life.savings.todayInterest) + ' MW interest a day' : 'Interest starts at 100 MW saved') + (life.savings.earned ? ' · ' + fmt(life.savings.earned) + ' earned so far' : '') : 'Nothing saved yet · 1% a day, up to 200') : '',
      fnHasColl: needColl,
      fnCollText: needColl ? 'Collateral: ' + fmt(collTot) + ' of ' + fmt(needOwed) + ' MW pledged' + (collTot >= needOwed ? ' · enough' : '') : '',
      fnCollNote: CO ? 'Players count at 80% of their value, your stadium at 60% of what it cost. Pledged players can\'t be sold or gifted until you pay back. Unpaid ' + CO.graceDays + ' days after the due date, everything you pledged is sold and the lender keeps all the money, even if it is worth more than the loan.' : '',
      fnCollOpts: CO ? [...(CO.stadium ? [{ name: 'Stadium · ' + CO.stadium.name + ' · ' + fmt(CO.stadium.value) + ' MW', cls: coll.stadium ? 'btn small solid' : 'btn small', pick: () => this.setState({ fnForm: { ...fv, coll: { ...coll, stadium: !coll.stadium } } }) }] : []),
        ...CO.players.slice(0, 12).map((p) => ({ name: p.name + ' · ' + p.pos + ' ' + p.ovr + ' · ' + fmt(p.value) + ' MW', cls: coll.players.includes(p.id) ? 'btn small solid' : 'btn small', pick: togP(p.id) }))] : [],
      fnOweBig: life ? fmt(life.owe) + ' MW' : '—', fnOweSub: owing.length ? 'to ' + owing.map((l) => l.who).join(', ') + ' · due in ' + days(owing[0].dueAt) + (days(owing[0].dueAt) === 1 ? ' day' : ' days') + (owing.some((l) => l.status === 'overdue') ? ' · overdue' : '') : 'You owe nothing',
      fnPanelOpen: !!panelOf, fnPanelTitle: panelOf ? panelOf[0] : '', fnPanelText: panelOf ? panelOf[1] : '', fnPanelBtn: panelOf ? panelOf[3] : '',
      fnHasFriend: !!(panelOf && panelOf[2].friend), fnHasAmount: !!(panelOf && panelOf[2].amount), fnHasPlayer: !!(panelOf && panelOf[2].player), fnHasCode: !!(panelOf && panelOf[2].code), fnHasTerms: !!(panelOf && panelOf[2].terms),
      fnNoFriends: !!(panelOf && panelOf[2].friend && !frs.length),
      fnFriendOpts: frs.map((f) => ({ name: f.name, cls: fv.friend === f.clubId ? 'btn small solid' : 'btn small', pick: () => this.setState({ fnForm: { ...fv, friend: f.clubId } }) })),
      fnPlayerOpts: PLAYERS.map((p) => ({ name: p.short + ' · ' + p.pos + ' ' + p.ovr, cls: fv.player === p.id ? 'btn small solid' : 'btn small', pick: () => this.setState({ fnForm: { ...fv, player: p.id } }) })),
      fnAmount: fv.amount || '', fnCode: fv.code || '', fnPct: fv.pct || '', fnDays: fv.days || '',
      fnSetFriend: setF('friend'), fnSetPlayer: setF('player'), fnSetAmount: setF('amount'), fnSetCode: setF('code'), fnSetPct: setF('pct'), fnSetDays: setF('days'),
      fnSubmit: submit, fnClose: () => this.setState({ fnPanel: '' }),
      fnSave: openP('save'), fnTake: openP('take'),
      loanRows: [...offersIn, ...owing, ...lentOut].map((l) => ({
        text: (l.collateral ? 'Pledged ' + [l.collateral.stadium ? 'stadium' : '', ...l.collateral.players].filter(Boolean).join(', ') + ' · ' : '') + (l.mine === 'borrowed' ? (l.status === 'offered' ? l.who + ' offers ' + fmt(l.amount) + ' MW · pay back ' + fmt(l.owed) + ' in ' + l.days + ' days' : 'You owe ' + l.who + ' ' + fmt(l.left) + ' MW' + (l.status === 'overdue' ? ' · overdue' : ' · due in ' + days(l.dueAt) + ' days')) : (l.status === 'offered' ? 'Offered ' + l.who + ' ' + fmt(l.amount) + ' MW · waiting' : l.who + ' owes you ' + fmt(l.left) + ' MW')),
        cta: l.mine === 'borrowed' ? (l.status === 'offered' ? 'Accept' : 'Repay') : '', has: l.mine === 'borrowed',
        no: l.status === 'offered' && l.mine === 'borrowed',
        go: () => (l.status === 'offered' && l.needsCollateral ? this.setState({ fnPanel: 'accept', fnForm: { loanId: l.id, coll: { stadium: false, players: [] } } }) : l.status === 'offered' ? this.realDo('/api/club/loans/answer', { loanId: l.id, accept: true }, () => { fnNote('Loan accepted: +' + fmt(l.amount) + ' MW.'); this.realMoney(); }, { idem: true }) : this.realDo('/api/club/loans/repay', { loanId: l.id }, (r) => { fnNote('Paid ' + fmt(r.paid) + ' MW.' + (r.done ? ' Loan cleared.' : '')); this.realMoney(); }, { idem: true })),
        decline: () => this.realDo('/api/club/loans/answer', { loanId: l.id, accept: false }, () => { fnNote('Offer declined.'); this.realMoney(); }),
      })),
      fnRepayText: owing.length ? 'Repay ' + owing[0].who.split(' ')[0] : 'Repay', fnRepay: () => (owing.length ? this.realDo('/api/club/loans/repay', { loanId: owing[0].id }, (r) => { fnNote('Paid ' + fmt(r.paid) + ' MW.' + (r.done ? ' Loan cleared.' : '')); this.realMoney(); }, { idem: true }) : fnNote('You owe nothing.')),
      fnBorrow: openP('borrow'), fnLend: openP('lend'),
    } : {
      fnWeek: '+620 this week', fnSaveBig: '4,800 MW', fnSaveSub: '+48 MW interest a day', fnHasColl: false, fnCollOpts: [], fnCollText: '', fnCollNote: '', fnOweBig: '500 MW', fnOweSub: 'to Kemi · due in 3 days', fnPanelOpen: false, loanRows: [], fnRepayText: 'Repay Kemi',
      fnBorrow: () => wire.fnRepay(), fnLend: () => wire.fnRepay(), fnSave: () => wire.fnRepay(), fnTake: () => wire.fnRepay(),
    };

    // identity: chant, trophies, achievements, Hall of Fame
    const ach = life ? life.achievements : null;
    const identUi = REAL ? {
      chantText: life && life.chant ? '"' + life.chant + '"' : 'No chant yet. Write one for your ultras.',
      chantVoice: s.rClub && s.rClub.chantsLeft != null ? (s.rClub.chantsLeft > 0 ? 'Chants left: ' + s.rClub.chantsLeft + '. They don\'t come back on their own: when they run out, buy a Chant pack (5 chants) in the shop.' : 'No chants left. Buy a Chant pack (5 chants) in Transfers → Shop to get your fans singing again.') : '',
      chantEditing: !!s.chantEditing, chantDraft: s.chantDraft || '',
      idChant: () => this.setState({ chantEditing: !s.chantEditing, chantDraft: (life && life.chant) || '' }),
      setChantDraft: (e) => this.setState({ chantDraft: e.target.value.slice(0, 80) }),
      saveChant: () => this.realDo('/api/club/chant', { chant: s.chantDraft }, () => { this.setState({ chantEditing: false }); fnNote('Chant saved. Your ultras will sing it on matchday.'); this.realMoney(); }),
      trophies: life ? (life.trophies.length ? life.trophies.map((t) => ({ name: t.name, when: t.season ? 'Season ' + String(t.season).replace(/^S/, '') : t.at ? REAL.ago(t.at) : '' })) : [{ name: 'No trophies yet', when: 'Win your division, the cup or a tournament' }]) : [],
      achDone: ach ? ach.done : 0, achTotal: ach ? 'of ' + ach.total : '', achPct: ach ? Math.round((ach.done / ach.total) * 100) : 0,
      achNext: ach && ach.next ? 'Next: ' + ach.next.name + ' (' + fmt(ach.next.progress) + ' of ' + fmt(ach.next.target) + '), reward ' + fmt(ach.next.reward) + ' MW' : 'All done. Legend.',
      achOpen: !!s.achOpen, toggleAch: () => this.setState({ achOpen: !s.achOpen }),
      achList: ach ? ach.list.map((a) => ({ name: a.name, about: a.about, right: a.done ? '+' + fmt(a.reward) + ' MW paid' : fmt(a.progress) + ' of ' + fmt(a.target), color: a.done ? '#9CCB9F' : '#A7B0C2' })) : [],
      hofRows: life ? (life.hallOfFame.length ? life.hallOfFame.map((h) => ({ name: h.name + ' · ' + h.pos + (h.here ? '' : ' · left'), right: h.goals + (h.goals === 1 ? ' goal' : ' goals') + ' · ' + h.apps + ' apps' })) : [{ name: 'Nobody yet', right: 'Play matches' }]) : [],
      hofNote: 'Your best players at this club stay here for good, even after they leave.',
      idRetire: () => { this.realSettings(); setTimeout(() => { const d = document.getElementById('st-retire'); if (d) { d.open = true; d.scrollIntoView({ block: 'center', behavior: 'smooth' }); } }, 250); },   // the settings sheet, opened at Retire (/settings was not a page)
    } : {
      chantText: '"Tide comes in, Harbour wins."', chantVoice: '', chantEditing: false, achDone: 9, achTotal: 'of 22', achPct: 41, achNext: 'Next: Unbeaten in 10, reward 1,000 MW', achOpen: false, achList: [], toggleAch: () => {},
      hofRows: [{ name: 'Dami Cole · FWD', right: '41 goals' }], hofNote: 'Players who retire at your club stay here for good.',
    };
