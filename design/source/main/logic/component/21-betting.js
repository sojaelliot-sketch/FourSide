    // betting
    const o2 = (x) => x.toFixed(2);
    const inSlip = (id) => s.slip.some((x) => x.id === id);
    const pickSel = (id, label, odds) => () => this.setState({ slip: inSlip(id) ? s.slip.filter((x) => x.id !== id) : [...s.slip.filter((x) => x.id.split(':')[0] !== id.split(':')[0]), { id, label, odds }], betMsg: '' });
    const oddBtn = (id, name, odds, label) => ({ name, odds: o2(odds), cls: inSlip(id) ? 'odd on' : 'odd', pick: pickSel(id, label, odds) });
    const mkMatch = (key, h, a, oh, od, oa, extra) => ({ key, h, a, hb: badgeOf(h), ab: badgeOf(a), uidH: 'bt' + key + 'h', uidA: 'bt' + key + 'a', ...extra, opts: [oddBtn(key + ':h', 'Home', oh, h + ' to win · ' + h + ' vs ' + a), oddBtn(key + ':d', 'Draw', od, 'Draw · ' + h + ' vs ' + a), oddBtn(key + ':a', 'Away', oa, a + ' to win · ' + h + ' vs ' + a)] });
    const betLive = [mkMatch('L1', 'Lagos Lions', 'Eko City', 2.9, 2.2, 3.1, { score: '1 – 1', min: "67'" }), mkMatch('L2', 'Coastline FC', 'Port City', 1.02, 15, 34, { score: '3 – 0', min: "81'" }), mkMatch('L3', 'Kano Comets', 'Enugu Falcons', 2.5, 3.1, 2.7, { score: '0 – 0', min: "12'" })];
    const betToday = [mkMatch('U1', 'Eko City', 'Kestrel Town', 1.55, 3.9, 5.2, { when: 'Division 2 · today' }), mkMatch('U2', 'Port City', 'Enugu Falcons', 1.9, 3.4, 3.6, { when: 'Division 2 · today' }), mkMatch('U3', 'Eko City', 'Kano Comets', 1.7, 3.6, 4.4, { when: 'Fourside Cup · Round of 16' })];
    const OUTR = (key, title, sub, rows) => ({ key, title, sub, rows: rows.map(([n, od]) => ({ n, ...oddBtn(key + ':' + n, n, od, title + ': ' + n) })) });
    const betTourn = [OUTR('T1', 'Quick Classic · winner', 'Live bracket, joining closes in 1:40', [['Bisi · Abuja Stars', 3.2], ['Zara · Coastline FC', 3.6], ['Tobi · Lagos Lions', 5.5], ['Amara · Eko City', 6.0], ['Chris · Kano Comets', 12]]), OUTR('T2', 'Fourside Cup #32 · winner', 'Round of 16', [['Abuja Stars', 3.0], ['Coastline FC', 3.4], ['Eko City', 6.5], ['Lagos Lions', 7.0], ['Thunder FC', 15]])];
    const betSeason = [OUTR('S1', 'Division 2 · champions', 'Settles Sunday', [['Eko City', 1.8], ['Lagos Lions', 2.6], [s.clubName, 6.0], ['Northside Rovers', 21]]), OUTR('S2', 'Division 2 · promoted (top 2)', 'Settles Sunday', [['Eko City', 1.1], ['Lagos Lions', 1.5], [s.clubName, 2.8], ['Northside Rovers', 9]]), OUTR('S3', 'Division 2 · relegated (bottom 2)', 'Settles Sunday', [['Iron Wolves', 1.05], ['Enugu Falcons', 1.4], ['Kestrel Town', 3.5], ['Port City', 11]]), OUTR('S4', 'Golden Boot · Division 2', 'Most goals by Sunday', [['Chidi Eze', 1.9], ['Sami Okafor', 2.4], ['Kalu Obi', 7], ['Paolo Ricci', 8]])];
    const comboOdds = s.slip.reduce((a, x) => a * x.odds, 1);
    const stakedToday = s.myBets.filter((b) => b.status === 'open').reduce((a, b) => a + b.stake, 0);
    const BST = { open: ['Open', '#E2CB95'], won: ['Won', '#9CCB9F'], lost: ['Lost', '#7D879A'] };
    const bets = {
      betLive, betToday, betTourn, betSeason, betMsg: s.betMsg, betHasLive: true, betHasTourn: true, betHasSeason: true,
      slipEmpty: !s.slip.length, slipHas: s.slip.length > 0, slipRows: s.slip.map((x) => ({ ...x, oddsT: o2(x.odds), remove: () => this.setState({ slip: s.slip.filter((y) => y.id !== x.id) }) })),
      slipKind: s.slip.length > 1 ? 'Combo · ' + s.slip.length + ' picks, all must win' : 'Single', slipOdds: o2(comboOdds),
      stakeChips: [20, 100, 500, 1000].map((n) => ({ name: fmt(n), cls: s.stake === n ? 'btn small solid' : 'btn small', pick: () => this.setState({ stake: n }) })),
      stakeT: fmt(s.stake), returnT: fmt(Math.round(s.stake * comboOdds)),
      limitT: fmt(stakedToday) + ' of ' + fmt(s.betLimit) + ' MW staked today', limitPct: Math.min(100, Math.round((stakedToday / s.betLimit) * 100)),
      limitOpts: [1000, 2500, 5000].map((n) => ({ name: fmt(n), cls: s.betLimit === n ? 'btn small solid' : 'btn small', pick: () => this.setState({ betLimit: n }) })),
      placeBet: () => {
        if (!s.slip.length) return;
        if (s.stake > s.balance) { this.setState({ betMsg: 'Not enough MW for that stake.' }); return; }
        if (stakedToday + s.stake > s.betLimit) { this.setState({ betMsg: 'That goes over your daily limit of ' + fmt(s.betLimit) + ' MW. Lower the stake or wait until tomorrow.' }); return; }
        const label = s.slip.map((x) => x.label).join(' + ');
        this.setState({ balance: s.balance - s.stake, myBets: [{ id: 'b' + Date.now(), label, odds: comboOdds, stake: s.stake, status: 'open' }, ...s.myBets], slip: [], betMsg: 'Bet placed: ' + fmt(s.stake) + ' MW to return ' + fmt(Math.round(s.stake * comboOdds)) + ' MW.' });
      },
      myBetRows: s.myBets.map((b) => ({ label: b.label, info: fmt(b.stake) + ' MW at ' + o2(b.odds), ret: (b.status === 'lost' ? '' : b.status === 'won' ? '+' : 'Returns ') + fmt(Math.round(b.stake * b.odds)) + (b.status === 'lost' ? '—' : ' MW'), st: BST[b.status][0], stc: BST[b.status][1] })),
    };

