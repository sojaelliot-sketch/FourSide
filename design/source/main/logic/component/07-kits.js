    // kits
    const kd = s.kitDraft;
    const setK = (k, v) => this.setState({ kitDraft: { ...s.kitDraft, [k]: v }, kitMsg: '' });
    const kPill = (list, key) => list.map(([k, name]) => ({ name, cls: kd[key] === k ? 'btn small solid' : 'btn small', pick: () => setK(key, k) }));
    const kitChanged = JSON.stringify(kd) !== JSON.stringify(s.kits[s.kitSlot]);
    const slotNames = { home: 'Home kit', away: 'Away kit', gk: 'Keeper kit' };
    const kits = {
      isKitEdit: s.page === 'club' && s.tab === 'kitEdit', goIdentity: () => this.setState({ tab: 'identity' }),
      openKits: () => this.setState({ tab: 'kitEdit', kitSlot: 'home', kitDraft: s.kits.home, kitMsg: '' }),
      kitShow: [['home', 'Home'], ['away', 'Away'], ['gk', 'Keeper']].map(([k, name]) => ({ name, uid: 'ks-' + k, cfg: s.kits[k], open: () => this.setState({ tab: 'kitEdit', kitSlot: k, kitDraft: s.kits[k], kitMsg: '' }) })),
      kitSlots: [['home', 'Home'], ['away', 'Away'], ['gk', 'Keeper']].map(([k, name]) => ({ name, cls: s.kitSlot === k ? 'btn small solid' : 'btn small', pick: () => this.setState({ kitSlot: k, kitDraft: s.kits[k], kitMsg: kitChanged ? 'Unsaved changes to the ' + slotNames[s.kitSlot].toLowerCase() + ' were dropped.' : '' }) })),
      kitDraft: kd, kitSlotName: slotNames[s.kitSlot], kitMsg: s.kitMsg, kitSponsor: kd.sponsor,
      kitTokens: (s.kitSlot === 'gk' ? [['1', 'Ade']] : [['4', 'Mensah'], ['8', 'Duarte'], ['9', 'Okafor']]).map(([n, name]) => ({ n, name, bg: kitBg(kd), trim: kd.trim })),
      kitPresets: KIT_PRESETS.map(([name, cfg], i) => ({ name, uid: 'kp' + i, cfg: { ...kd, ...cfg }, pick: () => this.setState({ kitDraft: { ...kd, ...cfg }, kitMsg: '' }) })),
      kitColourRows: [['c1', 'Main'], ['c2', 'Second'], ['trim', 'Detail']].map(([k, name]) => ({ name, value: kd[k], custom: (e) => setK(k, e.target.value), swatches: B_COLOURS.map(([c, label]) => ({ c, label: name + ': ' + label, ring: kd[k].toLowerCase() === c.toLowerCase() ? '#FFFFFF' : 'rgba(255,255,255,.15)', pick: () => setK(k, c) })) })),
      kitPatternOpts: K_PATTERNS.map(([k, name]) => ({ name, bg: kitBg({ ...kd, pattern: k }), trim: kd.trim, cls: kd.pattern === k ? 'pick on' : 'pick', pick: () => setK('pattern', k) })),
      collarOpts: kPill([['crew', 'Crew'], ['vneck', 'V-neck'], ['polo', 'Polo'], ['wrap', 'Wrap']], 'collar'),
      sleeveOpts: kPill([['short', 'Short'], ['long', 'Long']], 'sleeves'),
      sleeveColOpts: kPill([['c1', 'Main'], ['c2', 'Second'], ['trim', 'Detail']], 'sleeve'),
      cuffCls: kd.cuffs ? 'btn small solid' : 'btn small', cuffText: kd.cuffs ? 'On' : 'Off', toggleCuffs: () => setK('cuffs', !kd.cuffs),
      kBadgeCls: kd.badgeOn ? 'btn small solid' : 'btn small', kBadgeText: kd.badgeOn ? 'On' : 'Off', toggleKBadge: () => setK('badgeOn', !kd.badgeOn),
      spCls: kd.sponsorOn ? 'btn small solid' : 'btn small', spText: kd.sponsorOn ? 'On' : 'Off', toggleSp: () => setK('sponsorOn', !kd.sponsorOn),
      setSponsor: (e) => setK('sponsor', e.target.value.toUpperCase().slice(0, 12)),
      kitRandom: () => this.setState({ kitMsg: '', kitDraft: { ...kd, c1: pickRand(B_COLOURS)[0], c2: pickRand(B_COLOURS)[0], trim: pickRand([['#F1E6CF'], ['#F7F5F0'], ['#C9A75A'], ['#1A1A1A']])[0], pattern: pickRand(K_PATTERNS)[0], collar: pickRand(['crew', 'vneck', 'polo', 'wrap']), sleeves: pickRand(['short', 'long']), sleeve: pickRand(['c1', 'c2', 'trim']) } }),
      kitUndo: () => this.setState({ kitDraft: s.kits[s.kitSlot], kitMsg: '' }),
      kitSaveText: kitChanged ? 'Save kit' : 'Saved',
      kitSave: () => { if (!kitChanged) return;
        const cur = s.kits[s.kitSlot]; const adv = ['collar', 'sleeves', 'sleeve', 'cuffs', 'sponsor', 'sponsorOn', 'badgeOn'].some((k) => kd[k] !== cur[k]) || !['plain', 'stripes', 'hoops', 'halves'].includes(kd.pattern);
        if (adv && s.subTier < 1) { if (s.tried.kit) { this.setState({ upsell: { text: 'Advanced kit design (collars, sleeves, cuffs, sponsor and 7 more patterns) comes with every plan. Your free try is used.', need: 1 } }); return; } this.setState({ tried: { ...s.tried, kit: true }, upsell: { text: 'You used your free try of advanced kit design. Club, Pro and Legend keep it for good.', need: 1, soft: true } }); } if (REAL) { this.setState({ kitMsg: 'Saving…' }); REAL.api('/api/club/kits', { kits: { ...s.kits, [s.kitSlot]: kd } }).then(() => { this.setState({ kits: { ...s.kits, [s.kitSlot]: kd }, kitMsg: slotNames[s.kitSlot] + ' saved. Your players wear it now.' }); this.realLoad(); }, (e) => this.setState({ kitMsg: (e && e.message) || 'Could not save the kit.' })); return; } const cost = s.kitChanges === 0 ? 0 : 200; if (s.balance < cost) { this.setState({ kitMsg: 'You need 200 MW to change a kit. Tap + to top up.' }); return; } this.setState({ kits: { ...s.kits, [s.kitSlot]: kd }, kitChanges: s.kitChanges + 1, balance: s.balance - cost, kitMsg: slotNames[s.kitSlot] + ' saved' + (cost ? ' · −200 MW' : ' · first design free') + '. Your players wear it now.' }); },
    };

