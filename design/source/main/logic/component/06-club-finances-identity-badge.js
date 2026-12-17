    const earn = [
      { name: 'Weekly salary', sub: 'Paid by your manager rank · 400 MW on Monday', cta: 'Details' },
      { name: 'Work a shift', sub: 'Steady pay from your job · groundskeeper', cta: 'Work' },
      { name: 'Jobs board', sub: 'Better jobs pay more as you rise', cta: 'Browse' },
      { name: 'Hustle', sub: 'Quick cash every 6 hours', cta: 'Hustle' },
      { name: 'Invite a friend', sub: 'You both get paid when they join', cta: 'Copy code' },
      { name: 'Sell a player', sub: 'List on the market, or quick-sell at 35%', cta: 'Market' },
    ];
    const ledger = [
      { what: 'Win vs Kestrel Town', when: 'Today, 14:10', amt: '+240', color: '#F1E6CF' },
      { what: 'Stadium upkeep', when: 'Sunday', amt: '−200', color: '#E8B9A6' },
      { what: 'Daily reward', when: 'Yesterday', amt: '+160', color: '#F1E6CF' },
      { what: 'Match entry fee', when: 'Yesterday', amt: '−10', color: '#E8B9A6' },
      { what: 'Loan from Kemi', when: '4 days ago', amt: '+500', color: '#F1E6CF' },
      { what: 'Insurance · Sami Okafor', when: '5 days ago', amt: '−200', color: '#E8B9A6' },
    ];

    const KITS = [['#1E2738', 'Navy'], ['#F1E6CF', 'Cream'], ['#6E2C3A', 'Claret'], ['#2E4A3C', 'Forest']];
    const swatches = KITS.map(([c, label]) => ({ c, label, ring: s.kit === c ? '#FFFFFF' : 'rgba(255,255,255,.2)', pick: () => this.setState({ kit: c }) }));
    const patterns = [['plain', 'Plain'], ['stripes', 'Stripes'], ['hoops', 'Hoops']].map(([k, name]) => ({ name, cls: s.pattern === k ? 'btn small solid' : 'btn small', pick: () => this.setState({ pattern: k }) }));
    const kitTrim = s.kit === '#F1E6CF' ? '#1E2738' : '#F1E6CF';

    const d = s.draft;
    const setD = (k, v) => this.setState({ draft: { ...s.draft, [k]: v }, savedMsg: '' });
    const opt = (list, key, extra) => list.map((o) => ({ key: o[0], name: o[1], cls: (d[key] === o[0] ? 'pick on' : 'pick'), pick: () => setD(key, o[0]), ...(extra ? extra(o) : {}) }));
    const pill = (list, key) => list.map((o) => ({ name: o[1], cls: String(d[key]) === String(o[0]) ? 'btn small solid' : 'btn small', pick: () => setD(key, o[0]) }));
    const nm = s.draftName.trim();
    const nameTaken = TAKEN.includes(nm.toLowerCase());
    const nameOk = nm.length >= 3 && !nameTaken;
    const nameStatus = nm.length < 3 ? 'At least 3 characters' : nameTaken ? 'Another club already has this name' : nm === s.clubName ? 'Your current name' : 'Name available';
    const changed = JSON.stringify(d) !== JSON.stringify(s.badge) || nm !== s.clubName || s.draftShort !== s.shortName;
    const badgeCost = s.badgeChanges === 0 ? 0 : 200;
    const editor = {
      isEdit: s.page === 'club' && s.tab === 'edit',
      openEdit: () => this.setState({ tab: 'edit', draft: s.badge, draftName: s.clubName, draftShort: s.shortName, savedMsg: '' }),
      closeEdit: () => this.setState({ tab: 'overview', savedMsg: '' }),
      savedBadge: s.badge, clubName: s.clubName, shortName: s.shortName,
      badgeSummary: (B_SHAPES.find((x) => x[0] === s.badge.shape) || B_SHAPES[0])[1] + ' · ' + (s.badge.letters || 'no letters'),
      draft: d, draftName: s.draftName, draftShort: s.draftShort, draftLetters: d.letters, draftYear: d.year,
      setName: (e) => this.setState({ draftName: e.target.value.slice(0, 24), savedMsg: '' }),
      setShort: (e) => this.setState({ draftShort: e.target.value.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 3), savedMsg: '' }),
      setLetters: (e) => setD('letters', e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4)),
      setYear: (e) => setD('year', e.target.value.replace(/[^0-9]/g, '').slice(0, 4)),
      nameStatus, nameColor: nameOk ? '#F1E6CF' : '#E8B9A6',
      previewBg: s.previewCream ? '#F1E6CF' : 'rgba(20,26,38,.86)', previewInk: s.previewCream ? '#141A26' : '#EDEFF3', previewMuted: s.previewCream ? '#4A5366' : '#A7B0C2',
      bgNavy: () => this.setState({ previewCream: false }), bgCream: () => this.setState({ previewCream: true }),
      presets: PRESETS.map(([name, cfg], i) => ({ name, uid: 'pre' + i, cfg: { ...START_BADGE, ...cfg, letters: d.letters, year: d.year }, pick: () => this.setState({ draft: { ...START_BADGE, ...cfg, letters: d.letters, year: d.year }, savedMsg: '' }) })),
      shapeOpts: opt(B_SHAPES, 'shape', (o) => ({ d: o[2] })),
      patternOpts: opt(B_PATTERNS, 'pattern', (o) => ({ d: o[2], c1: d.c1, c2: d.c2 })),
      emblemOpts: opt(B_EMBLEMS, 'emblem', (o) => ({ f: o[2], s: o[3] })),
      colourRows: [['c1', 'Main'], ['c2', 'Second'], ['trim', 'Detail']].map(([k, name]) => ({ name, value: d[k], custom: (e) => setD(k, e.target.value), swatches: B_COLOURS.map(([c, label]) => ({ c, label: name + ': ' + label, ring: d[k].toLowerCase() === c.toLowerCase() ? '#FFFFFF' : 'rgba(255,255,255,.15)', pick: () => setD(k, c) })) })),
      fontOpts: B_FONTS.map((o) => ({ name: o[1], family: o[2], cls: d.font === o[0] ? 'btn small solid' : 'btn small', pick: () => setD('font', o[0]) })),
      layoutOpts: pill(B_LAYOUTS, 'layout'), outlineOpts: pill(B_OUTLINES, 'outline'),
      starOpts: pill([[0, 'None'], [1, '1'], [2, '2'], [3, '3']], 'stars'),
      ribbonCls: d.ribbon ? 'btn small solid' : 'btn small', ribbonText: d.ribbon ? 'On' : 'Off', toggleRibbon: () => setD('ribbon', !d.ribbon),
      randomise: () => this.setState({ savedMsg: '', draft: { ...d, shape: pickRand(B_SHAPES)[0], pattern: pickRand(B_PATTERNS)[0], emblem: pickRand(B_EMBLEMS.slice(1))[0], c1: pickRand(B_COLOURS.slice(0, 12))[0], c2: pickRand(B_COLOURS)[0], trim: pickRand([['#F1E6CF'], ['#F7F5F0'], ['#C9A75A'], ['#1A1A1A']])[0], font: pickRand(B_FONTS)[0], layout: pickRand(B_LAYOUTS)[0], outline: pickRand(B_OUTLINES.slice(1))[0] } }),
      resetDraft: () => this.setState({ draft: s.badge, draftName: s.clubName, draftShort: s.shortName, savedMsg: '' }),
      saveText: changed ? 'Save changes' : 'Saved',
      costLine: REAL ? ((s.badgeChanges === 0 ? 'Your first badge design is free. After that, each change costs 200 MW. ' : 'Badge changes cost 200 MW. ') + (s.rFreeRename || !s.rRenames ? 'Your next name change is free.' : 'A name change costs 1,500 MW.')) : s.badgeChanges === 0 ? 'Your first badge design is free. After that, each change costs 200 MW.' : 'Badge changes cost 200 MW. Your name and short name change for free.',
      savedMsg: s.savedMsg,
      saveDraft: () => {
        if (!changed) return;
        { const b0 = s.badge; const adv = ['pattern', 'c2', 'trim', 'emblem', 'font', 'layout', 'outline', 'stars', 'ribbon'].some((k) => d[k] !== b0[k]) || !B_SHAPES.slice(0, 4).some((x) => x[0] === d.shape);
          if (adv && s.subTier < 1) { if (s.tried.badge) { this.setState({ upsell: { text: 'The full badge designer (patterns, emblems, second colour, lettering, stars) comes with every plan. Free keeps 4 shapes, 1 colour and letters, like the bot.', need: 1 } }); return; } this.setState({ tried: { ...s.tried, badge: true }, upsell: { text: 'You used your free try of the full badge designer. Club, Pro and Legend keep it for good.', need: 1, soft: true } }); } }
        if (!nameOk || s.draftShort.length !== 3) { this.setState({ savedMsg: 'Check the club name and the 3-letter short name first.' }); return; }
        const badgeChanged = JSON.stringify(d) !== JSON.stringify(s.badge);
        const cost = badgeChanged ? badgeCost : 0;
        if (REAL) {
          const nameChanged = nm !== s.clubName || s.draftShort !== s.shortName;
          const steps = [];
          if (nameChanged) steps.push(() => REAL.api('/api/club/rename', { name: nm, short: s.draftShort }, { idem: true }));
          if (badgeChanged) steps.push(() => REAL.api('/api/club/badge', { badge: REAL.badgeOut(d) }, { idem: true }));
          if (!steps.length) { this.setState({ savedMsg: 'Nothing has changed yet. Change the name, colours or emblem, then save.' }); return; }
          this.setState({ savedMsg: 'Saving…' });
          (async () => { let spent = 0; try { for (const f of steps) { const r = await f(); spent += (r && r.price) || 0; } this.setState({ savedMsg: 'Saved. Your new look now shows across Fourside' + (spent ? ' · −' + spent + ' MW' : '') + '.' }); } catch (e) { this.setState({ savedMsg: (e && e.message) || 'Could not save.' }); } await this.realLoad().catch(() => {}); this.setState({ draft: this.state.badge, draftName: this.state.clubName, draftShort: this.state.shortName }); })();
          return;
        }
        this.setState({ badge: d, clubName: nm, shortName: s.draftShort, badgeChanges: s.badgeChanges + (badgeChanged ? 1 : 0), balance: s.balance - cost, savedMsg: 'Saved. Your new look now shows across Fourside' + (cost ? ' · −' + cost + ' MW' : '') + '.' });
      },
    };

    const BUNDLES = COIN_PACKS;
    const shop = {
      buyOpen: s.buyOpen, openBuy: () => this.setState({ buyOpen: true, buyNote: '' }), closeBuy: () => this.setState({ buyOpen: false }),
      buyToMoney: () => this.setState({ buyOpen: false, tab: 'money', page: 'club' }),
      bundles: BUNDLES.map(([amt, tag, price], i) => ({ amt, tag, price, cls: s.bundle === i ? 'pick on' : 'pick', pick: () => this.setState({ bundle: i, buyNote: '' }) })),
      payText: 'Buy ' + BUNDLES[s.bundle][0] + ' MW for ' + BUNDLES[s.bundle][2], buyNote: s.buyNote,
      payBuy: () => this.setState({ buyNote: 'Checkout opens here once payments are set up.' }),
    };

