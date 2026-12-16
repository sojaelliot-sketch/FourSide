    // top nav + leaderboard
    const NAV = [['club', 'My Club'], ['play', 'Play'], ['transfers', 'Transfers'], ['comps', 'Competitions'], ['news', 'News'], ['lounge', 'Lounge'], ['leaders', 'Leaderboard']];
    const topNav = NAV.map(([k, name]) => { const on = s.page === k; const live = k === 'club' || k === 'lounge' || k === 'leaders' || k === 'play' || k === 'transfers' || k === 'comps' || k === 'news'; return { name, cls: on ? 'topnav-btn on' : 'topnav-btn', bg: on ? 'rgba(241,230,207,.1)' : 'transparent', fg: on ? '#F1E6CF' : '#A7B0C2', fw: on ? 500 : 400, go: live ? () => this.setState({ page: k, mgrOpenId: null }) : () => {} }; });
    const managersAll = ALL_MANAGERS.concat([ME]);
    const LB_M = [['rating', 'Rating', (m) => m.ratingN, (m) => m.rating], ['wins', 'Wins', (m) => m.wins, (m) => m.wins], ['goals', 'Goals', (m) => m.goals, (m) => m.goals], ['money', 'Money', (m) => m.money, (m) => fmt(m.money) + ' MW']];
    const allPlayers = ALL_MANAGERS.flatMap((m) => m.players.map((p, i) => ({ owner: m, name: p[0], pos: p[1], ovr: p[2], rarity: p[3], goals: Math.round(p[2] * (p[1] === 'FWD' ? 0.6 : p[1] === 'MID' ? 0.3 : 0.1)) + i, motm: Math.round(p[2] / 12) - i, value: p[2] * 80 }))).concat(PLAYERS.map((p) => ({ owner: ME, name: p.name, pos: p.pos, ovr: p.ovr, rarity: p.rarity, goals: Math.round(p.ovr * (p.pos === 'FWD' ? 0.6 : p.pos === 'MID' ? 0.3 : 0.05)), motm: Math.round(p.ovr / 14), value: Number(String(p.value).replace(/,/g, '')), mine: p.id })));
    const LB_P = [['ovr', 'OVR', (p) => p.ovr, (p) => p.ovr], ['goals', 'Goals', (p) => p.goals, (p) => p.goals], ['motm', 'MOTM', (p) => p.motm, (p) => p.motm], ['value', 'Value', (p) => p.value, (p) => fmt(p.value) + ' MW']];
    const isM = s.lbTab === 'managers';
    const sorts = isM ? LB_M : LB_P;
    const sortDef = sorts.find((x) => x[0] === s.lbSort) || sorts[0];
    const others = sorts.filter((x) => x !== sortDef);
    const rankCol = (i) => (i === 0 ? '#E2CB95' : i < 3 ? '#F1E6CF' : '#A7B0C2');
    const lbRows = isM
      ? managersAll.slice().sort((a, b) => sortDef[2](b) - sortDef[2](a)).map((m, i) => ({ rank: i + 1, rankColor: rankCol(i), uid: 'lb-' + m.id, badge: m.badge, title: m.id === 'me' ? m.club + ' (you)' : m.name, sub: m.id === 'me' ? m.div : m.club + ' · ' + m.div, v1: sortDef[3](m), v2: others[0][3](m), v3: others[1][3](m), status: m.status, dot: STATUS_DOT[m.status], cls: m.id === 'me' ? 'prow on' : 'prow', open: () => this.setState({ mgrOpenId: m.id, mcTab: 'history', mcCmp: false, mcNote: '' }) }))
      : allPlayers.slice().sort((a, b) => sortDef[2](b) - sortDef[2](a)).slice(0, 15).map((p, i) => ({ rank: i + 1, rankColor: rankCol(i), uid: 'lbp-' + i, badge: p.owner.badge, title: p.name, sub: p.rarity + ' · ' + p.pos + ' · ' + (p.owner.id === 'me' ? 'your club' : p.owner.club), v1: sortDef[3](p), v2: others[0][3](p), v3: others[1][3](p), status: p.owner.id === 'me' ? 'Yours' : p.owner.status, dot: p.owner.id === 'me' ? '#F1E6CF' : STATUS_DOT[p.owner.status], cls: p.owner.id === 'me' ? 'prow on' : 'prow', open: p.mine ? () => this.setState({ page: 'club', tab: 'squad', sel: p.mine }) : () => this.setState({ mgrOpenId: p.owner.id, mcTab: 'squad', mcCmp: false, mcNote: '' }) }));
    const leaders = {
      topNav, isLeaders: s.page === 'leaders', lbRows,
      lbTabs: [['managers', 'Managers'], ['players', 'Players']].map(([k, name]) => ({ name, cls: s.lbTab === k ? 'btn small solid' : 'btn small', pick: () => this.setState({ lbTab: k, lbSort: k === 'managers' ? 'rating' : 'ovr' }) })),
      lbSorts: sorts.map(([k, name]) => ({ name, cls: sortDef[0] === k ? 'btn small solid' : 'btn small', pick: () => this.setState({ lbSort: k }) })),
      lbColName: isM ? 'Manager' : 'Player', lbCol1: sortDef[1], lbCol2: others[0][1], lbCol3: others[1][1],
    };

