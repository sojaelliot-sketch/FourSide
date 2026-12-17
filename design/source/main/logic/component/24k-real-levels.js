    /* ── Levels: perks, colours by level, buy XP from the + next to your Metaworks, the level-up moment (Dogara, pre-phase 10) ── */
    let lvUi = { buyMw: (s.buyTab || 'mw') === 'mw', buyXpTab: s.buyTab === 'xp', buyTabMw: () => this.setState({ buyTab: 'mw' }), buyTabXp: () => this.setState({ buyTab: 'xp' }), buyMwCls: (s.buyTab || 'mw') === 'mw' ? 'btn small solid' : 'btn small', buyXpCls: s.buyTab === 'xp' ? 'btn small solid' : 'btn small', lvUp: false, xpOn: false,
      buyStTab: s.buyTab === 'study', buyTabSt: () => this.setState({ buyTab: 'study', stNote: '' }), buyStCls: s.buyTab === 'study' ? 'btn small solid' : 'btn small', stPacks: [], stLine: '', stPayText: 'Buy Studies', stNote: '', stPay: () => {} };
    if (REAL && s.rClub && s.rClub.perks) {
      const pk = s.rClub.perks, ml = s.rClub.levels.manager, tier = pk.tier;
      
      const nextP = pk.list.find((p) => !p.on);
      // the level-up moment: the first time we see a higher level than last time on this device
      const seen = Number(localStorage.getItem('fs.mlv') || 0);
      if (!seen) localStorage.setItem('fs.mlv', String(pk.level));
      else if (pk.level > seen && !s.lvUpOpen && !this.lvChk) {
        this.lvChk = true;
        const got = pk.list.filter((p) => p.level > seen && p.level <= pk.level);
        setTimeout(() => { this.lvChk = false; localStorage.setItem('fs.mlv', String(pk.level)); this.setState({ lvUpOpen: { from: seen, to: pk.level, perks: got } }); if (window.FSfx) window.FSfx('levelup'); }, 400);
      }
      const lu = s.lvUpOpen, luT = lu ? (pk.tiers.filter((t) => lu.to >= t.level).pop() || tier) : tier, newTier = lu && pk.tiers.some((t) => t.level > lu.from && t.level <= lu.to);
      Object.assign(lvUi, {
        xpOn: true, lvColor: tier.color, lvTier: tier.name, lvNum: pk.level, lvTitle: ml.title, lvPct: ml.pct, lvSub: ml.max ? 'Top level reached' : fmt(ml.toNext) + ' XP to level ' + (pk.level + 1),
        lvNext: nextP ? 'Next perk at level ' + nextP.level + ': ' + nextP.name + ' (' + nextP.about.toLowerCase() + ')' : 'Every perk unlocked. You are a Fourside Icon.',
        // XP is bought with real money only (Dogara, phase 10), through the same checkout as Metaworks
        xpPacks: (s.rPay && s.rPay.xp || []).map((x, i, all) => ({ amt: fmt(x.xp) + ' XP', price: x.text, tag: i === all.length - 1 ? 'Biggest' : i === 2 ? 'Popular' : '', cls: i === Math.min(s.xpPack || 0, all.length - 1) ? 'pick on' : 'pick', pick: () => this.setState({ xpPack: i, xpNote: '' }) })),
        xpPayText: (() => { const all = (s.rPay && s.rPay.xp) || [], x = all[Math.min(s.xpPack || 0, all.length - 1)]; return x ? 'Buy ' + fmt(x.xp) + ' XP for ' + x.text : 'Buy XP'; })(), xpNote: s.xpNote || '',
        xpPay: () => { const pay = s.rPay || {}, all = pay.xp || [], x = all[Math.min(s.xpPack || 0, all.length - 1)]; if (!x) return;
          if (!pay.open) { this.setState({ xpNote: 'Card payments open soon. Until then you level up by playing, training and daily rewards.' }); return; }
          this.setState({ xpNote: 'Opening checkout…' });
          REAL.api('/api/pay/start', { product: x.id }, { idem: true }).then((r) => { location.href = r.url; }, (e) => this.setState({ xpNote: e.message })); },
        perkRows: pk.list.map((p) => ({ lv: 'Lv ' + p.level, name: p.name, about: p.about, col: p.on ? (pk.tiers.filter((t) => p.level >= t.level).pop() || tier).color : '#5D6678', state: p.on ? 'Unlocked' : 'Locked', op: p.on ? '1' : '.55' })),
        tierRows: pk.tiers.map((t) => ({ name: t.name, lv: 'Lv ' + t.level + '+', col: t.color, on: pk.level >= t.level ? '1' : '.4' })),
        lvUp: !!lu, luNum: lu ? lu.to : 0, luColor: luT.color, luTier: lu ? (newTier ? 'New colour: ' + luT.name : luT.name + ' tier') : '', luTitle: lu ? 'Manager level ' + lu.to + ' · ' + ml.title : '',
        luPerks: lu ? lu.perks.map((p) => ({ name: p.name, about: p.about })) : [], luHasPerks: !!(lu && lu.perks.length), luNone: lu && !lu.perks.length ? (nextP ? 'Next perk at level ' + nextP.level + ': ' + nextP.name + '.' : '') : '',
        luClose: () => this.setState({ lvUpOpen: null }), luSee: () => this.setState({ lvUpOpen: null, buyOpen: true, buyTab: 'xp' }),
        mwWorth: s.rClub.mw1k ? '1,000 MW today buys ' + s.rClub.mw1k.slice(0, 3).map((x) => (x.n === 1 ? x.t : x.n + ' ' + x.t)).join(', or ') + '. Earning it takes about ' + s.rClub.mw1k[3].n + ' ' + s.rClub.mw1k[3].t + '.' : '',
        lvChipSt: 'border-color: ' + tier.color + '; color: ' + tier.color,
      });
      /* extra Study opponent reports: real money only (Dogara, phase 10), through the same checkout as Metaworks */
      const pay = s.rPay || {}, sp = pay.studies || [], si = Math.min(s.stPack || 0, Math.max(0, sp.length - 1)), ssel = sp[si];
      if (!s.rPay && !this.payAsked) { this.payAsked = true; REAL.api('/api/pay/shop').then((d) => this.setState({ rPay: d }), () => {}); }
      Object.assign(lvUi, {
        stLine: 'Your plan gives ' + (s.rClub.studyPerDay || 1) + ' a day.' + (s.rClub.studyExtra ? ' You have ' + s.rClub.studyExtra + ' extra saved.' : '') + ' Extra Studies are bought with real money.',
        stPacks: sp.map((x, i) => ({ amt: x.studies + (x.studies === 1 ? ' Study' : ' Studies'), price: x.text, tag: i === sp.length - 1 ? 'Best value' : i === 1 ? 'Popular' : '', cls: i === si ? 'pick on' : 'pick', pick: () => this.setState({ stPack: i, stNote: '' }) })),
        stPayText: ssel ? 'Buy ' + ssel.studies + (ssel.studies === 1 ? ' Study' : ' Studies') + ' for ' + ssel.text : 'Buy Studies', stNote: s.stNote || '',
        stPay: () => { if (!ssel) return; if (!pay.open) { this.setState({ stNote: 'Card payments open soon. Your daily Studies still come free with your plan.' }); return; }
          this.setState({ stNote: 'Opening checkout…' });
          REAL.api('/api/pay/start', { product: ssel.id }, { idem: true }).then((r) => { location.href = r.url; }, (e) => this.setState({ stNote: e.message })); },
      });
    }
