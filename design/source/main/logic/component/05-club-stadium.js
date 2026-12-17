    const decoMap = Object.fromEntries(s.ownDeco.map((k) => [k, true]));
    const seatCol = s.seat === 'club' ? s.badge.c1 : s.seat === 'cream' ? '#6F6A5C' : '#2A3447';
    const energy = 82 + (decoMap.ultras ? 5 : 0);
    /* on the real site the away end shows your actual division rivals in their own colours */
    const rivals = REAL && s.realComps && s.realComps.league ? s.realComps.league.table.filter((r) => !r.you).slice(0, 3).map((r, i) => ['r' + i, r.club, r.kit || ['#2F4B8A', '#F1E6CF']]) : null;
    const OPPS = rivals && rivals.length ? [...rivals, ['none', 'No away fans', null]] : OPPONENTS;
    const oppRow = OPPS.find((o) => o[0] === s.opp) || OPPS[0];
    const lum = (h) => { const n = parseInt(String(h).slice(1), 16); return ((n >> 16) & 255) * 0.3 + ((n >> 8) & 255) * 0.59 + (n & 255) * 0.11; };
    const hk = s.kits.home; const homeCols = [hk.c1, hk.c2, hk.trim].filter((c, i, arr) => arr.indexOf(c) === i).sort((x, y) => lum(y) - lum(x));
    const stCfg = (tier, night, withAway) => ({ home: [homeCols[0], homeCols[1] || homeCols[0]], away: withAway ? oppRow[2] : null, tier, name: s.stadiumName, club: s.clubName, short: s.shortName, seat: seatCol, energy, night, pitch: s.pitch, deco: decoMap, ultras: s.ultras });
    const stBuy = (price, apply, label) => { if (s.balance < price) { this.setState({ stMsg: 'You need ' + fmt(price - s.balance) + ' MW more for ' + label + '. Tap + next to your balance to top up.' }); return; } this.setState({ balance: s.balance - price, stMsg: label + (price ? ' bought for ' + fmt(price) + ' MW.' : ' is in.'), ...apply }); };
    // on the real site every purchase goes through the server, which charges the coins
    const stDo = (path, body, msg) => this.realDo(path, body, (r) => this.setState({ stMsg: typeof msg === 'function' ? msg(r) : msg }), { idem: true });
    const build = (t) => () => { if (t.tier !== s.stTier + 1) { this.setState({ stMsg: 'Build ' + TIERS[s.stTier + 1].name + ' first.', viewerOpen: false }); return; } if (REAL) { stDo('/api/club/stadium/upgrade', {}, t.name + ' built for ' + fmt(t.cost) + ' MW. Welcome to your new ground.'); this.setState({ viewTier: t.tier }); return; } stBuy(t.cost, { stTier: t.tier, viewTier: t.tier }, t.name); };
    const tiers = TIERS.map((t) => ({ ...t, cap: CAPS[t.tier], cost: fmt(t.cost) + ' MW', border: t.tier === s.stTier ? '#F1E6CF' : 'rgba(255,255,255,.08)', op: t.tier < s.stTier ? 0.6 : 1, note: t.tier === s.stTier ? 'Your ground' : t.tier < s.stTier ? 'Outgrown' : t.tier === s.stTier + 1 ? 'Next up' + (t.tier >= 3 ? ' · weatherproof roof' : '') : t.tier >= 3 ? 'Weatherproof roof' : '', noteColor: t.tier === s.stTier ? '#F1E6CF' : '#A7B0C2', canBuy: t.tier === s.stTier + 1, build: build(t), view: () => this.setState({ viewerOpen: true, viewTier: t.tier }) }));
    const vt = TIERS[s.viewTier];
    const optPill = (list, ownKey, key, label) => list.map(([k, name, price]) => { const owned = s[ownKey].includes(k); return { name: owned ? name : name + ' · ' + fmt(luxP(price)), cls: s[key] === k ? 'btn small solid' : 'btn small', pick: () => (REAL ? (s[key] === k ? null : stDo(key === 'pitch' ? '/api/club/stadium/pitch' : '/api/club/stadium/seats', key === 'pitch' ? { key: k } : { style: k }, (r) => name + ' ' + label + (r.price ? ' bought for ' + fmt(r.price) + ' MW.' : ' is in.'))) : owned ? this.setState({ [key]: k, stMsg: '' }) : stBuy(price, { [ownKey]: [...s[ownKey], k], [key]: k }, name + ' ' + label)) }; });
    const setU = (k, v) => {
      const u = { ...s.ultras, [k]: v };
      this.setState({ ultras: u });
      if (!REAL) return;
      clearTimeout(this._rUltT);
      this._rUltT = setTimeout(() => { this._rUltT = null; REAL.api('/api/club/stadium/ultras', { name: u.name, size: u.size, tifo: u.tifo, colours: [u.c1, u.c2] }).then(() => this.setState({ stMsg: 'Ultras saved.' })).catch((e) => this.setState({ stMsg: e.message })); }, 900);
    };
    const stad = {
      stSaveText: REAL ? 'Save name · 300 MW' : 'Save name', stadiumName: s.stadiumName, stTierName: TIERS[s.stTier].name, stMsg: s.stMsg, renaming: s.renaming, stDraft: s.stDraft,
      toggleRename: () => this.setState({ renaming: !s.renaming, stDraft: s.stadiumName, stMsg: '' }),
      setStDraft: (e) => this.setState({ stDraft: e.target.value.slice(0, 30) }),
      saveStName: () => { const n = s.stDraft.trim(); if (n.length < 3) { this.setState({ stMsg: 'Stadium names need at least 3 characters.' }); return; } if (REAL) { if (n === s.stadiumName) { this.setState({ renaming: false }); return; } this.setState({ renaming: false }); stDo('/api/club/stadium/rename', { name: n }, (r) => 'Your stadium is now ' + r.name + ' (' + fmt(r.price) + ' MW).'); return; } this.setState({ stadiumName: n, renaming: false, stMsg: 'Your stadium is now ' + n + '.' }); },
      myStadium: stCfg(s.stTier, false, true), viewStadium: stCfg(s.viewTier, s.night, true),
      oppOpts: OPPS.map(([k, name]) => ({ name: k === 'none' ? name : 'vs ' + name, cls: oppRow[0] === k ? 'btn small solid' : 'btn small', pick: () => this.setState({ opp: k }) })),
      openViewer: () => this.setState({ viewerOpen: true, viewTier: s.stTier }), closeViewer: () => this.setState({ viewerOpen: false }),
      viewerOpen: s.viewerOpen, toggleNight: () => this.setState({ night: !s.night }), nightText: s.night ? 'Day' : 'Night',
      viewTabs: TIERS.map((t) => ({ name: t.name, cls: s.viewTier === t.tier ? 'btn small solid' : 'btn small', pick: () => this.setState({ viewTier: t.tier }) })),
      vTag: vt.tier === s.stTier ? 'Your ground' : vt.tier < s.stTier ? 'Outgrown' : 'Preview', vTagColor: vt.tier === s.stTier ? '#F1E6CF' : '#A7B0C2',
      vName: vt.name, vTier: vt.tier, vCap: CAPS[vt.tier], vRoof: vt.tier >= 3 ? 'Weatherproof' : 'None', vTrain: vt.train, vCoins: vt.coins, vRegen: vt.regen, vUpkeep: vt.upkeep,
      vCanBuild: vt.tier === s.stTier + 1, vCost: fmt(vt.cost) + ' MW', vBuild: build(vt),
      stCap: CAPS[s.stTier], fanEnergy: energy, stUpkeep: TIERS[s.stTier].upkeep, stRoof: s.stTier >= 3 ? 'Weatherproof' : 'None', stRoofNote: s.stTier >= 3 ? 'Rain never touches your matches' : 'Rain plays here. Roof from tier 3',
      decoOwned: s.ownDeco.length + ' of ' + DECOS.length + ' owned',
      decos: DECOS.map(([k, name, about, price]) => { const owned = s.ownDeco.includes(k); return { name, about, tag: owned ? 'Owned' : fmt(luxP(price)) + ' MW', tagColor: owned ? '#F1E6CF' : '#E2CB95', cls: owned ? 'pick on' : 'pick', pick: () => { if (owned) return; if ((k === 'flares' || k === 'drums') && !s.ownDeco.includes('ultras')) { this.setState({ stMsg: name + ' needs the ultras section first.' }); return; } if (REAL) { stDo('/api/club/stadium/decoration', { key: k }, (r) => name + ' bought for ' + fmt(r.price) + ' MW.'); if (k === 'lights') this.setState({ night: true }); return; } stBuy(price, { ownDeco: [...s.ownDeco, k], ...(k === 'lights' ? { night: true } : {}) }, name); } }; }),
      pitchOpts: optPill(PITCHES, 'ownPitch', 'pitch', 'pitch'),
      seatOpts: optPill([['standard', 'Standard', 0], ['club', 'Club colours', 700], ['cream', 'Stone', 500]], 'ownSeat', 'seat', 'seats'),
      hasUltras: !!decoMap.ultras, noUltras: !decoMap.ultras, ultrasName: decoMap.ultras ? s.ultras.name : 'Not set up yet',
      buyUltras: () => (REAL ? stDo('/api/club/stadium/decoration', { key: 'ultras' }, (r) => 'Ultras section bought for ' + fmt(r.price) + ' MW. Name them and pick their colours.') : stBuy(1500, { ownDeco: [...s.ownDeco, 'ultras'] }, 'Ultras section')),
      setUltrasName: (e) => setU('name', e.target.value.slice(0, 24)),
      uSizeOpts: [['small', 'Small'], ['medium', 'Medium'], ['large', 'Whole end']].map(([k, name]) => ({ name, cls: s.ultras.size === k ? 'btn small solid' : 'btn small', pick: () => setU('size', k) })),
      uTifoOpts: [['stripes', 'Stripes'], ['checks', 'Checks'], ['letters', 'Club letters']].map(([k, name]) => ({ name, cls: s.ultras.tifo === k ? 'btn small solid' : 'btn small', pick: () => setU('tifo', k) })),
      uColourRows: [['c1', 'Main'], ['c2', 'Second']].map(([k, name]) => ({ name, sw: U_COLOURS.map(([c, label]) => ({ c, label: name + ' colour: ' + label, ring: s.ultras[k] === c ? '#FFFFFF' : 'rgba(255,255,255,.15)', pick: () => setU(k, c) })) })),
    };

