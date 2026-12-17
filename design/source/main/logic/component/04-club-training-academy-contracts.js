    const sessionsLeftText = (2 - Object.keys(s.trained).length) + ' of 3 sessions left';
    const trainRows = starters.map((p) => ({ name: p.name, stat: p.best, lv: p.lv, xp: p.xp, cta: s.trained[p.id] ? 'Trained' : 'Train', go: () => { if (!s.trained[p.id] && Object.keys(s.trained).length < 2) this.setState({ trained: { ...s.trained, [p.id]: true } }); } }));
    const condRows = PLAYERS.filter((p) => p.group !== 'reserve').map((p) => ({ name: p.name, fit: p.fit, form: p.form, pick: () => {} }));

    const prospects = [
      { name: 'Femi Lawal', pos: 'FWD', age: 16, ovr: 52, pot: 84, grow: 38, tag: 'Wonderkid', tagColor: '#F1E6CF', promote: () => wire.acPromote(), release: () => wire.acRelease() },
      { name: 'Joel Mertens', pos: 'GK', age: 17, ovr: 49, pot: 71, grow: 55, tag: 'Steady', tagColor: '#A7B0C2', promote: () => wire.acPromote(), release: () => wire.acRelease() },
      { name: 'Aziz Haddad', pos: 'MID', age: 16, ovr: 47, pot: 76, grow: 22, tag: 'Raw talent', tagColor: '#A9C1E8', promote: () => wire.acPromote(), release: () => wire.acRelease() },
    ];
    const contractRows = PLAYERS.map((p) => ({ name: p.name, seasons: p.seasons === 1 ? 'Final' : p.seasons + ' left', seasonColor: p.seasons === 1 ? '#E2CB95' : '#EDEFF3', wage: p.wage + ' MW', mood: p.mood, moodColor: p.mood === 'Unsettled' ? '#E2CB95' : '#EDEFF3', renew: () => wire.ctRenew(), talk: () => wire.ctTalk() }));

    // ─── the real site: training, medical, academy and contracts from the server ───
    const rcl = REAL && s.rClub, note2 = (m) => { this.setState({ wireMsg: m }); clearTimeout(this.wireT); this.wireT = setTimeout(() => this.setState({ wireMsg: '' }), 3600); };
    const perDay = rcl ? s.rClub.training.perDay : 3;
    const trMult = rcl ? (s.rClub.ground.tiers[s.rClub.ground.tier] || {}).train || '1.0' : '1.35';
    const pickP = PLAYERS.find((p) => p.id === s.sel) || PLAYERS[0];
    const insLeft = (p) => { const ms = Math.max(0, Date.parse(p.insuredUntil) - Date.now()), h = Math.floor(ms / 3600000), m = Math.floor((ms % 3600000) / 60000), sec = Math.floor((ms % 60000) / 1000); return h + 'h ' + String(m).padStart(2, '0') + 'm ' + String(sec).padStart(2, '0') + 's left'; };
    const insPrice = rcl && s.rShop && s.rShop.items ? (s.rShop.items.find((x) => x.k === 'insurance') || {}).price || 200 : 200;
    if (rcl && PLAYERS.some((p) => p.insured) && !this.insT) this.insT = setInterval(() => { if (this.state.tab === 'training') this.setState({ insTick: Date.now() }); }, 1000);
    const shopFor = (item, p, label) => this.realDo('/api/shop/buy', { item, playerId: p.id }, (r) => note2(label + ' for ' + p.short + ' · ' + fmt(r.price || 0) + ' MW.'), { idem: true });
    const trainUi = {
      trIntro: rcl ? 'Up to ' + perDay + ' sessions a player each day. Your ground makes each one count for more (×' + trMult + ' at ' + s.stadiumName + ').' : 'Three sessions a day. Your stadium makes each one count for more (×1.35 at City Arena).',
      trSessText: rcl ? PLAYERS.reduce((a, p) => a + (p.trainedToday || 0), 0) + ' sessions today · up to ' + perDay + ' a player' : sessionsLeftText,
      trWho: pickP.short, condPick: true,
      trInsLbl: rcl && pickP.insured ? '🛡 ' + insLeft(pickP) : 'Insure ' + pickP.short + ' · ' + fmt(rcl ? insPrice : 200) + ' MW',
      trInsSub: rcl && pickP.insured ? pickP.short + ' is insured: no injuries until the countdown ends.' : 'One player, no injuries for 24 hours',
      trInsOn: !!(rcl && pickP.insured),
      medRows: rcl ? PLAYERS.filter((p) => p.injured).map((p) => ({ name: p.name, text: 'Injured · out for ' + p.injDays + (p.injDays === 1 ? ' day' : ' days'), go: () => shopFor('surgery', p, 'Surgery done') })) : [{ name: 'Leo Brandt', text: 'Hamstring · out for 2 days', go: () => wire.trSurgery() }],
    };
    trainUi.medNone = !trainUi.medRows.length;
    if (rcl) {
      trainRows.length = 0;
      PLAYERS.filter((p) => p.group !== 'reserve').forEach((p) => {
        const left = perDay - (p.trainedToday || 0), tired = p.fit < s.rClub.training.minCondition;
        trainRows.push({ name: p.name, stat: p.best || '—', lv: p.lv, xp: Math.max(0, (p.xpNext || 0) - (p.xp || 0)), cta: left <= 0 ? 'Done today' : tired ? 'Too tired' : 'Train · ' + fmt(p.trainCost), go: () => {
          if (left <= 0 || tired || !p.best) { note2(left <= 0 ? p.short + ' has trained ' + perDay + ' times today.' : tired ? p.short + ' is too tired to train (' + p.fit + '%).' : 'Nothing left to train.'); return; }
          this.realDo('/api/club/train', { playerId: p.id }, (r) => note2(r.verdict + ' ' + p.short + ' ' + r.stat + ' ' + r.before + ' → ' + (r.before + r.gain) + ', OVR ' + r.ovrAfter + '.'), { idem: true });
        } });
      });
      condRows.length = 0;
      PLAYERS.filter((p) => p.group !== 'reserve').forEach((p) => condRows.push({ name: (p.id === pickP.id ? '● ' : '') + p.name, fit: p.fit, form: p.form, pick: () => this.setState({ sel: p.id }), ins: p.insured ? '🛡 ' + Math.ceil((Date.parse(p.insuredUntil) - Date.now()) / 3600000) + 'h' : '' }));
      prospects.length = 0;
      const TAG = { Star: ['Wonderkid', '#F1E6CF'], High: ['High potential', '#A9C1E8'], Medium: ['Steady', '#A7B0C2'], Low: ['Raw', '#A7B0C2'] };
      (s.rClub.academy.prospects || []).forEach((y) => { const t = TAG[y.potential] || TAG.Medium; prospects.push({ name: y.name, pos: y.pos, age: y.age, ovr: y.ovr, pot: y.ceiling, grow: Math.round((y.ovr / Math.max(1, y.ceiling)) * 100), tag: t[0], tagColor: t[1],
        promote: () => this.realDo('/api/club/academy/promote', { playerId: y.id }, () => note2(y.name + ' joins the first team on a 3-season contract.')),
        release: () => { if (s.relArm !== y.id) { this.setState({ relArm: y.id }); note2('Tap Release again to let ' + y.name + ' go.'); return; } this.setState({ relArm: null }); this.realDo('/api/club/academy/release', { playerId: y.id }, () => note2(y.name + ' released.')); } }); });
      contractRows.length = 0;
      PLAYERS.forEach((p) => contractRows.push({ name: p.name, seasons: p.seasons === 1 ? 'Final' : p.seasons + ' left', seasonColor: p.seasons <= 1 ? '#E2CB95' : '#EDEFF3', wage: p.wage + ' MW', mood: p.mood, moodColor: p.mood === 'Unsettled' || p.mood === 'Angry' ? '#E2CB95' : '#EDEFF3',
        renew: () => this.setState({ ctRenewId: s.ctRenewId === p.id ? null : p.id }),
        talk: () => this.setState({ tab: 'squad', sel: p.id, sqTalkOpen: true }) }));
    }
    const ac = rcl ? s.rClub.academy : null;
    const acUi = {
      acIntro: ac ? 'Prospects grow every day. Scout new ones here, or book a youth scout trip in the shop. A better academy finds better kids.' : 'Prospects grow every day. Free intake every Friday. A better academy finds better kids.',
      acScoutText: 'Scout a prospect · ' + fmt(ac ? ac.scoutCost : 200) + ' MW',
      acUpText: ac ? (ac.nextCost ? 'Upgrade to level ' + (ac.level + 1) + ' · ' + fmt(ac.nextCost) + ' MW' : 'World class academy') : 'Upgrade to level 3',
      acLevel: ac ? ac.level : 2, acSlots: ac ? (ac.prospects || []).length + ' of ' + ac.slots + ' places' : 'Friday',
      acSlotsLbl: ac ? 'Places used' : 'Next free intake', acAgent: rcl ? ((s.rClub.inventory && s.rClub.inventory.agentPicks) || 0) + ' saved' : 'ready',
      acNone: !!ac && !(ac.prospects || []).length,
    };
    const rOffIn = REAL && s.rOffers ? s.rOffers.incoming.filter((o) => o.status === 'open') : null;
    const ctP = s.ctRenewId ? PLAYERS.find((p) => p.id === s.ctRenewId) : null;
    const ctUi = {
      ctWages: fmt(rcl ? s.rClub.wages : 390) + ' MW', ctWagesSub: rcl ? 'a week, ' + PLAYERS.length + ' players' + (s.rClub.wageWeek ? ' · you pay ' + fmt(s.rClub.wageWeek.due) + ' MW this week (never over 30% of what you earn)' : '') : 'a week, 8 players',
      ctFinalN: rcl ? PLAYERS.filter((p) => p.seasons <= 1).length : 2, ctFinalNames: rcl ? PLAYERS.filter((p) => p.seasons <= 1).map((p) => p.short).join(', ') || 'Nobody' : 'Kofi Mensah, Leo Brandt',
      ctOffer: rOffIn ? (rOffIn.length ? fmt(rOffIn[0].coins) + ' MW' : 'None') : '1,150 MW', ctOfferSub: rOffIn ? (rOffIn.length ? rOffIn[0].from + ' want ' + rOffIn[0].want.map((x) => x.name).join(', ') : 'No offers for your players right now') : 'Coastline FC want Ravi Kahn',
      ctOfferGo: () => this.setState({ page: 'lounge', lgTab: 'offers' }),
      ctRenewOpen: !!ctP, ctRenewName: ctP ? ctP.name : '', ctRenewMood: ctP ? ctP.mood : '',
      ctRenewOpts: ctP ? [1, 2, 3].map((n) => ({ name: n + (n === 1 ? ' season' : ' seasons') + ' · ' + fmt((ctP.renewFee || [])[n - 1] || 0) + ' MW', pick: () => this.realDo('/api/club/renew', { playerId: ctP.id, seasons: n }, (r) => { this.setState({ ctRenewId: null }); note2(ctP.short + ' signed for ' + r.contract.seasons + ' more seasons · ' + fmt(r.fee) + ' MW.'); }, { idem: true }) })) : [],
      ctRenewClose: () => this.setState({ ctRenewId: null }),
    };