    // Buttons from the early My Club designs that did nothing: each one now goes where it should,
    // or does its job in the prototype, with a short note at the bottom of the screen.
    const note = (msg) => { this.setState({ wireMsg: msg }); clearTimeout(this.wireT); this.wireT = setTimeout(() => this.setState({ wireMsg: '' }), 3200); };
    const selP = PLAYERS.find((p) => p.id === s.sel) || PLAYERS[0];
    const toShop = (k, forSel) => { const it = SHOP_ITEMS.find((x) => x.k === k); this.setState({ page: 'transfers', tfTab: 'shop', shopCat: it ? it.cat : 'Boosts', shopFor: it && it.target ? k : null, shopMsg: forSel ? 'Pick ' + selP.short + ' below.' : '' }); };
    const isGk = (p) => p.pos === 'GK';
    const bestFour = () => {
      const fit = PLAYERS.filter((p) => !p.injured).sort((a, b) => b.ovr - a.ovr);
      const gk = fit.find(isGk);
      return [gk, ...fit.filter((p) => !isGk(p)).slice(0, 3)].filter(Boolean).map((p) => p.id);
    };
    const spend = (amt, msg) => { if (s.balance < amt) { note('You need ' + fmt(amt) + ' MW. Tap + to top up.'); return false; } this.setState({ balance: s.balance - amt }); note(msg); return true; };
    const wire = {
      wireMsg: s.wireMsg || '', hasWireMsg: !!s.wireMsg,
      sqBest: () => { this.setState({ lineup: bestFour() }); note('Your best fit four are in the lineup.'); },
      sqFix: () => { this.setState({ lineup: bestFour() }); note('Injured and tired players swapped out. Squad fixed.'); },
      sqPack: () => this.setState({ page: 'transfers', tfTab: 'packs' }),
      sqTrain: () => this.setState({ tab: 'training' }),
      sqBoost: () => toShop('form', true),
      sqTalk: () => this.setState({ sqTalkOpen: !s.sqTalkOpen }),
      sqCaptain: () => {
        if (!REAL) { note(selP.name + ' is your captain now (+2 OVR in matches).'); return; }
        if (!s.lineup.includes(selP.id)) { note('Only a starter can be captain. Put ' + selP.short + ' in the starting four first.'); return; }
        this.setState({ rCaptain: selP.id }); note(selP.name + ' is your captain now.');
      },
      // set-piece takers (phase 9): one of the three outfield starters; tap again to let the match pick
      sqPk: () => {
        if (!s.lineup.slice(1).includes(selP.id)) { note('Only an outfield starter can take penalties. Put ' + selP.short + ' in the starting four first.'); return; }
        if (s.rPk === selP.id) { this.setState({ rPk: null }); note('No set penalty taker: your best shooter on the pitch takes them.'); return; }
        this.setState({ rPk: selP.id }); note(selP.name + ' takes your penalties now.');
      },
      sqFk: () => {
        if (!s.lineup.slice(1).includes(selP.id)) { note('Only an outfield starter can take free kicks. Put ' + selP.short + ' in the starting four first.'); return; }
        if (s.rFk === selP.id) { this.setState({ rFk: null }); note('No set free-kick taker: your best dead-ball player takes them.'); return; }
        this.setState({ rFk: selP.id }); note(selP.name + ' takes your free kicks now.');
      },
      sqPkText: s.rPk === selP.id ? 'Penalty taker ✓' : 'Penalty taker', sqFkText: s.rFk === selP.id ? 'Free-kick taker ✓' : 'Free-kick taker',
      sqTalkOpen: !!s.sqTalkOpen,
      sqTalkOpts: [['praise', 'Praise'], ['calm', 'Calm him'], ['demand', 'Demand more'], ['promise', 'Promise games']].map(([k, n]) => ({ name: n, pick: () => {
        if (!REAL) { this.setState({ sqTalkOpen: false }); note('Good talk. His mood is up.'); return; }
        REAL.api('/api/club/talk', { playerId: selP.id, kind: k }).then((r) => { this.setState({ sqTalkOpen: false, rPlayers: s.rPlayers.map((p) => (p.id === selP.id ? { ...p, mood: r.mood, morale: r.morale } : p)) }); note(selP.short + ' is ' + r.mood.toLowerCase() + ' now.'); }).catch((e) => note(e.message));
      } })),
      sqTalkClose: () => this.setState({ sqTalkOpen: false }),
      sqRelease: () => {
        if (s.lineup.includes(selP.id)) { note('Take ' + selP.short + ' out of the starting four first.'); return; }
        if (s.relArm !== selP.id) { this.setState({ relArm: selP.id }); note('Tap Release again to let ' + selP.short + ' go. He joins the free agents.'); return; }
        this.setState({ relArm: null });
        if (!REAL) { note(selP.short + ' released.'); return; }
        REAL.api('/api/club/release', { playerId: selP.id }).then(() => { note(selP.name + ' released. He is a free agent now.'); this.realLoad(); }).catch((e) => note(e.message));
      },
      sqReleaseText: s.relArm === selP.id ? 'Tap again to release' : 'Release',
      sqRename: () => toShop('pRename', true),
      sqInsure: () => toShop('insurance', true),
      sqBench: () => {
        if (!s.lineup.includes(selP.id)) { note(selP.short + ' is not in the starting four.'); return; }
        const sub = PLAYERS.filter((p) => !s.lineup.includes(p.id) && !p.injured && isGk(p) === isGk(selP)).sort((a, b) => b.ovr - a.ovr)[0];
        if (!sub) { note('Nobody fit to take his place.'); return; }
        this.setState({ lineup: s.lineup.map((id) => (id === selP.id ? sub.id : id)) });
        note(selP.short + ' to the bench, ' + sub.short + ' starts.');
      },
      sqSell: () => this.setState({ page: 'transfers', tfTab: 'sell', sellSel: selP.id }),
      trEnergy: () => (REAL ? shopFor('energy', pickP, 'Energy drink') : toShop('energy')), trForm: () => (REAL ? shopFor('form', pickP, 'Form boost') : toShop('form')), trSurgery: () => toShop('surgery'), trInsure: () => (REAL ? (pickP.insured ? note2(pickP.short + ' is already insured · ' + insLeft(pickP) + '.') : shopFor('insurance', pickP, '🛡 Insured: no injuries for 24 hours, countdown started')) : toShop('insurance')),
      trChoose: () => this.setState({ tab: 'squad' }),
      acScout: () => (REAL ? this.realDo('/api/club/academy/scout', {}, (r) => note((r.wonderkid ? 'A wonderkid! ' : '') + 'Your scout found ' + r.prospect.name + ' (' + r.prospect.pos + ', ' + r.prospect.age + '). He joins the academy.'), { idem: true }) : spend(200, 'Your scout found a new prospect. He joins the academy.')),
      acUpgrade: () => (REAL ? this.realDo('/api/club/academy/upgrade', {}, (r) => note('Academy upgraded to level ' + r.level + ': ' + r.slots + ' places and better prospects.'), { idem: true }) : spend(4000, 'Academy upgraded to level 3: one more slot and better prospects.')),
      acPromote: () => note('Promoted to the first team.'),
      acRelease: () => note('Prospect released.'),
      ctRenew: () => note('Contract renewed for another season.'),
      ctTalk: () => note('Good talk. His mood is up.'),
      fnSend: () => note('Send coins to a friend: coming with the Community update.'),
      fnGift: () => note('Gift a player to a friend: coming with the Community update.'),
      fnRedeem: () => note('Redeem a code: coming with the Money update.'),
      fnRepay: () => note('Loans come later (decided in the backend plan).'),
      fnEarn: (cta) => () => (cta === 'Market' ? this.setState({ page: 'transfers', tfTab: 'sell' }) : cta === 'Copy code' ? note('Invite code copied.') : note(cta + ': coming with the Community update.')),
      idChant: () => note('Chant saved. Your ultras will sing it on matchday.'),
      idRetire: () => note('Retiring a club needs a confirmation by email. Coming with the launch update.'),
    };
