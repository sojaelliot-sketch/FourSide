    // squads: the bot's !squads / !buysquad / !switchsquad
    const sqNames = REAL && s.rSquadNames ? s.rSquadNames : SQUAD_NAMES;
    const sqSwitch = (k) => () => {
      if (k === sqIdx) return;
      if (REAL) {
        if (k > 0 && s.subTier < 1) { this.setState({ upsell: { text: 'Owning more than one squad needs Club or above. Your extra squads are kept safe.', need: 1 } }); return; }
        this.realDo('/api/club/squads/switch', { to: k }, () => this.setState({ sqMsg: sqNames[k] + ' is now your active squad. Matches use these players.' }));
        return;
      }
      if (k > 0 && s.subTier < 1) { this.setState({ upsell: { text: 'Owning more than one squad needs Club or above. Your extra squads are kept safe.', need: 1 } }); return; }
      const saved = { ...s.sqSaved, [sqIdx]: { lineup: s.lineup, formation: s.formation, pos: s.pos, sel: s.sel } };
      const set = SQUAD_SETS[k];
      const nx = saved[k] || { lineup: set.filter((p) => p.group === 'start').map((p) => p.id), formation: s.formation, pos: {}, sel: set[3].id };
      this.setState({ sqSaved: saved, sqActive: k, lineup: nx.lineup, formation: nx.formation, pos: nx.pos, sel: nx.sel, sellSel: set[4].id, aucPick: set[4].id, mcMineSel: set[3].id, sqMsg: SQUAD_NAMES[k] + ' is now your active squad. Matches use these players.' });
    };
    const sqBuyNow = () => {
      if (s.subTier < 1) { this.setState({ upsell: { text: 'A second squad needs Club or above. Then buy a slot from the shop for 2,500 MW.', need: 1 } }); return false; }
      if (s.sqSlots >= 3) { this.setState({ sqMsg: 'You already have the most squads: 3.', shopMsg: 'You already have the most squads: 3.' }); return false; }
      return true;
    };
    const squadsUi = {
      sqCount: Math.min(s.sqSlots, 3) + ' of 3',
      sqNote: s.sqSlots < 2 ? 'One squad. Buy a squad slot in the shop to save a second team and switch between them (Club and above).' : s.subTier < 1 ? 'Your extra squads are locked until you are on Club or above.' : 'Tap a squad to switch. Each keeps its own players, lineup and shape.',
      sqList: sqNames.slice(0, s.sqSlots).map((n, k) => ({ name: (k === sqIdx ? '● ' : '') + n + (k > 0 && s.subTier < 1 ? ' · locked' : ''), cls: k === sqIdx ? 'btn small solid' : 'btn small', pick: sqSwitch(k) })),
      sqBuy: () => { if (!sqBuyNow()) return; this.setState({ page: 'transfers', tfTab: 'shop', shopCat: 'Club', shopMsg: '' }); },
      sqMsg: s.sqMsg, sqIntro: REAL ? (PLAYERS.length === 1 ? 'One player.' : PLAYERS.length + ' players.') + ' Four start: a keeper and three outfield. Pick anyone to see his card.' : 'Eight players. Four start: a keeper and three outfield. Pick anyone to see his card.',
      sqRenaming: !!s.sqRenaming, sqNameDraft: s.sqNameDraft || '',
      sqRenameOpen: () => this.setState({ sqRenaming: !s.sqRenaming, sqNameDraft: sqNames[sqIdx] }),
      sqNameInput: (e) => this.setState({ sqNameDraft: e.target.value.slice(0, 24) }),
      sqNameSave: () => {
        const n = (s.sqNameDraft || '').trim();
        if (n.length < 2) { this.setState({ sqMsg: 'Give the squad a name of 2 letters or more.' }); return; }
        if (!REAL) { this.setState({ sqRenaming: false, sqMsg: 'Squad renamed to ' + n + '.' }); return; }
        this.realDo('/api/club/squads/rename', { index: sqIdx, name: n }, () => this.setState({ sqRenaming: false, sqMsg: 'Squad renamed to ' + n + '.' }));
      },
    };
