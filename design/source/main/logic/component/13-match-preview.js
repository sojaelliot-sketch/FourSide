    // preview (free, like the bot's !preview)
    const pv = s.previewOpp ? studyFor(s.previewOpp) : null;
    const myOvr = Math.round(s.lineup.map((id) => PLAYERS.find((p) => p.id === id).ovr).reduce((a, b) => a + b, 0) / 4);
    const myFit = Math.round(s.lineup.map((id) => PLAYERS.find((p) => p.id === id).fit).reduce((a, b) => a + b, 0) / 4);
    const star = s.lineup.map((id) => PLAYERS.find((p) => p.id === id)).filter((p) => p.pos !== 'GK').sort((a, b) => b.ovr - a.ovr)[0];
    const myForm = FORMS.find((f) => f.key === s.formation) || { name: 'Custom' };
    const pvWin = pv ? Math.max(15, Math.min(80, 50 + (myOvr - pv.ovr) * 3)) : 0;
    const previewUi = {
      previewOn: !!pv, closePreview: () => this.setState({ previewOpp: null }),
      pvRows: pv ? [
        { k: 'Team rating', a: myOvr, b: pv.ovr }, { k: 'Fitness', a: myFit + '%', b: (70 + (pv.ovr % 25)) + '%' },
        { k: 'Shape', a: myForm.name, b: pv.shapes[0].name.split(' (')[0] }, { k: 'Approach', a: AP_LBL[s.tactic], b: pv.approach }, { k: 'Form', a: 'W W D L W', b: pv.form },
      ] : [],
      pvClub: pv ? pv.club : '', pvMgr: pv ? pv.mgr : '',
      pvDuel: pv && star ? star.name + ' (' + star.ovr + ') vs ' + pv.players[0].name + ' (' + pv.players[0].line.split(' · ')[0].replace('FWD ', '') + ')' : '',
      pvOdds: pv ? { w: pvWin, d: Math.round((100 - pvWin) * 0.4), l: 100 - pvWin - Math.round((100 - pvWin) * 0.4) } : { w: 0, d: 0, l: 0 },
      pvEdge: pv ? (s.tactic === 'balanced' && pv.approach === 'Park the bus' ? 'Your Balanced beats their Park the bus.' : s.tactic === 'bus' && pv.approach === 'All-out attack' ? 'Your Park the bus beats their All-out attack.' : s.tactic === 'attack' && pv.approach === 'Balanced' ? 'Your All-out attack beats their Balanced.' : 'No tactical edge either way. Study them for a plan.') : '',
      pvStudy: () => { const c = s.previewOpp; this.setState({ previewOpp: null }); openStudy(c)(); },
    };
