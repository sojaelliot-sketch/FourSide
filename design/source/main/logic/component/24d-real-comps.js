    /* ── Competitions on the real site: your division, the cup, tournaments, predictions, bets, awards and honours ── */
    let cpReal = {};
    if (REAL) {
      const cp = s.realComps, view = s.rCpView && s.rCpView.league && s.rCpView.league.tier === s.cpDiv ? s.rCpView : cp;
      const lg = view && view.league, cup = s.rCpCup, tn = s.rCpTourn, bt = s.rCpBets, aw = s.rCpAwards, hon = s.rCpHon;
      const csay = (t) => this.setState({ cpMsg: t });
      const cpDo = (path, body, ok, key) => REAL.api(path, body || {}, { idem: true }).then((r) => { if (ok) ok(r); this.realCp(); this.realLoad(); return r; }, (e) => { this.setState({ [key || 'cpMsg']: e.message }); return null; });
      const when = (iso) => { const d = new Date(iso); return d.toLocaleString('en-GB', { weekday: 'long' }) + ', ' + d.toLocaleString('en-US', { hour: 'numeric', minute: '2-digit' }).replace(':00', ''); };
      const sc = (f) => (f.score ? f.score[0] + ' – ' + f.score[1] + (f.pens ? ' (' + f.pens[0] + '–' + f.pens[1] + ' pens)' : '') : '');
      const myTier = cp ? cp.myTier : 4, md = cp ? cp.matchday : 1;
      const realSetup = (f, kind) => ({ page: 'play', setupOpen: true, suStarted: false, suPress: null, simRes: null, setup: { kind, opp: f.side === 0 ? f.away : f.home, sub: (f.side === 0 ? 'Home' : 'Away') + ' · press ready, or it is played for you at the deadline', real: true, online: !!f.vsManager, mgr: f.vsManager ? (f.side === 0 ? f.away : f.home) : '', mgrStatus: f.waiting ? 'Online' : 'Not ready yet', fixtureId: f.id, deadline: f.deadlineAt, pens: f.comp !== 'league', tourn: f.comp === 'tourn' } });
      // cup: my open tie and the bracket by size of round
      const rounds = cup ? cup.rounds : [];
      const myTie = rounds.flatMap((r) => r.ties.map((t) => ({ ...t, rname: r.name || 'Round ' + r.round }))).find((t) => t.mine && t.status !== 'done');
      const byTies = (n) => (rounds.find((r) => r.ties.length === n) || { ties: [] }).ties;
      const tie = (f, key, i) => {
        if (!f) return { h: 'To be drawn', a: '', hb: badgeOf('?'), ab: badgeOf('?'), uidH: key + i + 'h', uidA: key + i + 'a', score: '', pending: true, hc: '#7D879A', ac: '#7D879A', mine: false, border: 'rgba(255,255,255,.1)', tbd: true };
        const w = f.score ? (f.score[0] !== f.score[1] ? (f.score[0] > f.score[1] ? 0 : 1) : f.pens ? (f.pens[0] > f.pens[1] ? 0 : 1) : null) : null;
        return { h: f.home, a: f.away, hb: badgeOf(f.home), ab: badgeOf(f.away), uidH: key + i + 'h', uidA: key + i + 'a', score: sc(f).replace(/ – /g, '–'), pending: !f.score, hc: w === 1 ? '#7D879A' : '#EDEFF3', ac: w === 0 ? '#7D879A' : '#EDEFF3', mine: f.mine, border: f.mine ? '#F1E6CF' : 'rgba(255,255,255,.1)', tbd: false };
      };
      const slots = (n, key) => Array.from({ length: n }, (_, i) => tie(byTies(n)[i], key, i));
      const tns = tn ? tn.tournaments : [];
      const potm = aw ? aw.potm : [];
      const top = potm.length ? Math.max(1, potm[0].pts) : 1;
      // bets: real markets become the "today" list, one pick per game
      const o2 = (x) => Number(x).toFixed(2);
      const inSlip = (id) => s.slip.some((x) => x.id === id);
      const pick = (id, label, odds) => () => this.setState({ slip: inSlip(id) ? s.slip.filter((x) => x.id !== id) : [...s.slip.filter((x) => x.id.split(':')[0] !== id.split(':')[0]), { id, label, odds }], betMsg: '' });
      const markets = bt ? bt.markets : [];
      const odds = s.slip.reduce((a, x) => a * x.odds, 1);
      const limit = bt ? bt.limit : 5000, staked = bt ? bt.stakedToday : 0;
      const BST = { open: ['Open', '#E2CB95'], won: ['Won', '#9CCB9F'], lost: ['Lost', '#7D879A'], void: ['Void', '#A7B0C2'] };
      const fx = lg ? lg.fixtures.filter((f) => f.round === s.cpMd) : [];
      cpReal = {
        cpSub: cp ? 'Season ' + cp.season + ' · Matchday ' + cp.matchday + ' of ' + cp.matchdays + '. Your division, the weekly cup, live tournaments and awards.' : 'Loading…',
        divChips: [1, 2, 3, 4].map((n) => ({ name: 'Division ' + n + (n === myTier ? ' · yours' : ''), cls: s.cpDiv === n ? 'btn small solid' : 'btn small', pick: () => this.setState({ cpDiv: n }) })),
        ...(lg ? {
          divName: lg.name, divSub: (lg.sub || '') + ' Division', isMyDiv: lg.tier === myTier,
          divPrizes: (lg.prizes || []).slice(0, 3).map((v, i) => ({ place: ['1st', '2nd', '3rd'][i], v: fmt(v) })), divBoot: 'Golden Boot: ' + fmt(lg.boot || 0) + ' MW.',
          table: lg.table.map((r) => ({ pos: r.pos, club: r.club, sub: r.you ? 'You' : r.ai ? 'AI club' : 'Manager', badge: r.you ? s.badge : badgeOf(r.club), uid: 'rtb' + lg.tier + '-' + r.pos, p: r.p, w: r.w, d: r.d, l: r.l, gd: (r.gd > 0 ? '+' : '') + r.gd, pts: r.pts,
            form: (r.form || []).map((x) => { const k = x === 'win' || x === 'W' ? 'W' : x === 'draw' || x === 'D' ? 'D' : 'L'; return { r: k, bg: RES_BG[k][0], fg: RES_BG[k][1] }; }),
            bar: r.zone === 'up' ? '#9CCB9F' : r.zone === 'down' ? '#E8B9A6' : 'transparent', cls: r.you ? 'prow on' : 'prow', open: r.you ? () => this.setState({ page: 'club', tab: 'overview' }) : r.clubId ? () => this.setState({ mgrOpenId: r.clubId, mcCmp: false, mcNote: '', mcTheirSel: 0, mcTab: 'history' }) : () => REAL.toast(r.club + ' is an AI side filling this division. It plays every fixture and can be beaten for points.') })),
          scorers: (lg.scorers || []).slice(0, 5).map((g, i) => ({ rank: i + 1, n: g.name, c: g.club, g: g.goals, me: g.club === s.clubName, col: g.club === s.clubName ? '#F1E6CF' : '#EDEFF3' })),
        } : { table: [], scorers: [] }),
        fixtures: fx.map((f, i) => ({ home: f.home, away: f.away, hb: badgeOf(f.home), ab: badgeOf(f.away), uidH: 'rfx' + i + 'h', uidA: 'rfx' + i + 'a', score: f.score ? sc(f) : f.status === 'live' ? 'Live' : f.round === md ? 'Today' : 'Day ' + f.round, played: !!f.score, mine: f.mine, canPlay: f.mine && !f.score && f.round === md, cls: f.mine ? 'rgba(241,230,207,.06)' : 'transparent', play: () => this.setState(f.vsManager ? realSetup(f, lg.name) : { page: 'play', ...divSetup }) })),
        mdChips: Array.from({ length: cp ? cp.matchdays : 7 }, (_, i) => i + 1).map((n) => ({ name: 'Matchday ' + n + (n === md ? ' · today' : ''), cls: s.cpMd === n ? 'btn small solid' : 'btn small', pick: () => this.setState({ cpMd: n }) })),
        raceText: (cp && cp.raceText) || '',
        predictRows: (cp ? cp.today : []).filter((f) => !f.mine && !f.score && f.status === 'open' && (!f.kickoffAt || Date.parse(f.kickoffAt) > Date.now() || f.vsManager)).slice(0, 6).map((f) => ({ h: f.home, a: f.away, opts: [['H', f.home], ['D', 'Draw'], ['A', f.away]].map(([k, n]) => ({ name: n, cls: f.myPick && f.myPick.result === k ? 'btn small solid' : 'btn small', pick: () => cpDo('/api/comps/predict', { fixtureId: f.id, result: k }, () => csay('Prediction saved: ' + n + '. ' + fmt(cp.predictPoints || 0) + ' points this week so far.')) })) })),
        // cup
        ...(cup ? {
          cupPool: fmt(cup.pool), cupChamp: fmt(cup.prizes.winner), cupRunner: fmt(cup.prizes.runnerUp), cupSemi: fmt(cup.prizes.semi), cupEntries: cup.entries + (cup.entries === 1 ? ' club entered' : ' clubs entered'),
          cupLbl: 'Fourside Cup #' + cup.n + ' · ' + (cup.status === 'entries' ? 'entries open' : myTie ? myTie.rname : cup.status === 'done' ? 'finished' : 'under way'),
          cupTitle: cup.status === 'entries' ? (cup.entered ? "You're in the draw" : 'Enter for ' + fmt(cup.entry) + ' MW') : myTie ? (myTie.side === 0 ? 'At home to ' + myTie.away : 'Away at ' + myTie.home) : cup.champion ? cup.champion + ' won it' : cup.entered ? 'You are out of this one' : 'You did not enter this week',
          cupSub: cup.status === 'entries' ? 'The draw is ' + when(cup.drawAt) + '. Every entry adds to the pool. A draw goes to penalties.' : myTie ? 'Play by ' + when(myTie.deadlineAt) + " or it's played for you. A draw goes to penalties. Lose and you're out until next week." : 'A new cup opens on Monday.',
          cupBtn: cup.status === 'entries' ? (cup.entered ? "You're in" : 'Enter the cup') : myTie ? 'Play cup tie' : 'See the bracket',
          cupPlay: () => { if (cup.status === 'entries') { if (!cup.entered) cpDo('/api/comps/cup/enter', {}, () => csay("You're in the Fourside Cup. The draw is " + when(cup.drawAt) + '.')); return; } if (myTie) this.setState(realSetup(myTie, 'Fourside Cup · ' + myTie.rname)); },
          r16: slots(8, 'r16'), qfs: slots(4, 'qf'), sfs: slots(2, 'sf'), fin: slots(1, 'fin'),
          rollCup: cup.past.map((p) => ({ ed: '#' + p.n, w: p.champion || '—', r: p.runnerUp || '', sc: p.score ? p.score.join('–') + (p.pens ? ' (' + p.pens.join('–') + ' pens)' : '') : '', col: p.champion === s.clubName ? '#F1E6CF' : '#EDEFF3', badge: badgeOf(p.champion || '?'), uid: 'rrc' + p.n })),
        } : {}),
        // tournaments
        ...(tn ? {
          tourns: tns.map((x) => ({ id: x.id, name: x.name, kind: x.mode === 'shootout' ? 'Penalty shootouts' : 'Classic matches', state: x.status === 'joining' ? 'Joining now' : 'Playing', stateC: x.status === 'joining' ? '#9CCB9F' : '#E2CB95',
            about: (x.host === 'Fourside' ? 'A daily knockout. ' : 'Hosted by ' + x.host + '. ') + (x.entry ? fmt(x.entry) + ' MW to enter.' : 'Free to enter.') + (x.code ? ' Your code: ' + x.code + '.' : ''),
            countT: x.count + ' of ' + x.size + ' joined', pct: Math.round((x.count / x.size) * 100), when: 'Starts ' + when(x.startsAt),
            btn: x.status !== 'joining' ? 'Under way' : x.joined ? "You're in · leave" : x.entry ? 'Join for ' + fmt(x.entry) + ' MW' : 'Join free', btnCls: x.joined || x.status !== 'joining' ? 'btn small' : 'btn small solid',
            act: () => { if (x.status !== 'joining') return; cpDo(x.joined ? '/api/comps/tournaments/leave' : '/api/comps/tournaments/join', { id: x.id }, () => csay(x.joined ? 'You left ' + x.name + '.' : "You're in " + x.name + '. Be ready when it starts.')); } })),
          tnSizes: tn.options.sizes.map((n) => ({ name: n + ' managers', cls: s.tnHost === n ? 'btn small solid' : 'btn small', pick: () => this.setState({ tnHost: n }) })),
          tnHostGo: () => {
            if (!tn.host.ok) { this.setState({ upsell: { text: 'Hosting your own tournaments comes with Legend.', need: 3 } }); return; }
            const size = tn.options.sizes.includes(s.tnHost) ? s.tnHost : tn.options.sizes[0];
            cpDo('/api/comps/tournaments', { name: (s.shortName || s.clubName) + ' Cup', size, mode: 'match', entry: 0, startsInMin: 30 }, () => csay('Your ' + size + '-manager tournament is open. Share the code from the list with your friends.'));
          },
          tnWinners: tn.recent.map((x) => ({ n: x.name, w: x.champion || '—', d: new Date(x.startsAt).toLocaleDateString('en-GB', { weekday: 'long' }) })),
        } : {}),
        // bets
        ...(bt ? {
          betLive: (bt.live || []).map((m) => { const lab = m.home + ' v ' + m.away; return { key: 'lv' + m.fixtureId, h: m.home, a: m.away, hb: badgeOf(m.home), ab: badgeOf(m.away), uidH: 'rl' + m.fixtureId + 'h', uidA: 'rl' + m.fixtureId + 'a',
            score: m.score ? m.score.join(' – ') : 'Live', min: m.real ? 'managers playing' : m.minute + "'",
            opts: m.odds ? [['H', 'Home', m.home + ' to win'], ['D', 'Draw', 'Draw'], ['A', 'Away', m.away + ' to win']].map(([k, n, l]) => { const id = m.fixtureId + ':' + k, od = m.odds[k]; return { name: n, odds: od ? o2(od) : '—', cls: od ? (inSlip(id) ? 'odd on' : 'odd') : 'odd', pick: od ? pick(id, l + ' · ' + lab + ' (in play)', od) : () => {} }; }) : [] }; }),
          betHasLive: !!(bt.live && bt.live.length), betTourn: [], betSeason: [], betHasTourn: false, betHasSeason: false,
          betToday: markets.slice(0, 12).map((m) => { const lab = m.home + ' v ' + m.away; return { key: m.fixtureId, h: m.home, a: m.away, hb: badgeOf(m.home), ab: badgeOf(m.away), uidH: 'rb' + m.fixtureId + 'h', uidA: 'rb' + m.fixtureId + 'a', when: (m.comp === 'cup' ? 'Fourside Cup' : 'League') + ' · closes ' + when(m.closesAt),
            opts: [['H', 'Home', m.home + ' to win'], ['D', 'Draw', 'Draw'], ['A', 'Away', m.away + ' to win']].map(([k, n, l]) => { const id = m.fixtureId + ':' + k; return { name: n, odds: o2(m.odds[k]), cls: inSlip(id) ? 'odd on' : 'odd', pick: pick(id, l + ' · ' + lab, m.odds[k]) }; }) }; }),
          slipOdds: o2(odds), returnT: fmt(Math.round(s.stake * odds)),
          stakeChips: [20, 100, 500, 1000].filter((n) => n <= bt.max).map((n) => ({ name: fmt(n), cls: s.stake === n ? 'btn small solid' : 'btn small', pick: () => this.setState({ stake: n }) })),
          limitT: fmt(staked) + ' of ' + fmt(limit) + ' MW staked today', limitPct: Math.min(100, Math.round((staked / limit) * 100)),
          limitOpts: bt.limits.map((n) => ({ name: fmt(n), cls: limit === n ? 'btn small solid' : 'btn small', pick: () => cpDo('/api/comps/bets/limit', { limit: n }, (r) => this.setState({ betMsg: r.from === 'now' ? 'Daily limit set to ' + fmt(n) + ' MW.' : 'Higher limits start tomorrow, to keep it safe.' }), 'betMsg') })),
          placeBet: () => {
            if (!s.slip.length) return;
            const picks = s.slip.map((x) => { const [fixtureId, p] = x.id.split(':'); return { fixtureId, pick: p }; });
            cpDo('/api/comps/bets', { picks, stake: s.stake }, (r) => this.setState({ slip: [], betMsg: 'Bet placed: ' + fmt(s.stake) + ' MW to return ' + fmt(r.returns) + ' MW.' }), 'betMsg');
          },
          myBetRows: bt.bets.map((b) => ({ label: b.picks.map((p) => p.label + (p.live ? (p.live.score ? ' · now ' + p.live.score.join('–') + ' at ' + p.live.minute + "'" : ' · playing now') : '')).join(' + '), info: fmt(b.stake) + ' MW at ' + o2(b.odds), ret: b.status === 'lost' ? '—' : (b.status === 'won' ? '+' : 'Returns ') + fmt(b.returns) + ' MW', st: b.status === 'open' && b.picks.some((p) => p.live) ? 'Live' : (BST[b.status] || BST.open)[0], stc: (BST[b.status] || BST.open)[1] })),
        } : {}),
        // awards and honours
        ...(aw ? {
          seasonAwards: aw.season.map((x) => ({ a: x.award, how: '', who: x.who, v: x.v })),
          potm: potm.slice(0, 5).map((p, i) => ({ rank: i + 1, n: p.name, c: p.club, pos: '', pts: p.pts, w: Math.round((p.pts / top) * 100) + '%', col: p.club === s.clubName ? '#F1E6CF' : '#A7B0C2',
            canVote: aw.voteOpen && p.club !== s.clubName && (!aw.myVote || aw.myVote === p.playerId), voteText: aw.myVote === p.playerId ? 'Your vote' : 'Vote',
            vote: () => { if (aw.myVote) return; cpDo('/api/comps/vote', { playerId: p.playerId }, () => csay('Vote in for ' + p.name + '.')); } })),
          monthly: (() => {
            const c = s.rCer, rows = [];
            if (c && !c.none) {
              const at = new Date(Date.parse(c.startAt)).toLocaleString([], { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
              if (c.status === 'done') (c.results || []).forEach((r) => rows.push({ a: r.name + ' · ' + c.title.replace(/^Ballon d'Or · /, ''), who: r.winner.name + (r.winner.club && r.winner.club !== r.winner.name ? ' · ' + r.winner.club : '') }));
              else {
                rows.push({ a: c.title + ' night', who: c.invited ? 'You\'re invited (' + (c.why || 'a seat for you') + ') · ' + (c.status === 'live' ? 'live now' : at) : 'Invitation only, live at ' + at + '. Winners are listed here after the night (no replay).' });
                if (c.lastResults) c.lastResults.results.forEach((r) => rows.push({ a: r.name + ' · ' + c.lastResults.title.replace(/^Ballon d'Or · /, ''), who: r.winner.name + (r.winner.club && r.winner.club !== r.winner.name ? ' · ' + r.winner.club : '') }));
              }
            } else rows.push({ a: "Ballon d'Or night", who: '6 PM Lagos on the last day of every month: Kopa, Yashin and Gerd Müller Trophies, Defender, Playmaker, Breakout Player, Sócrates Award, Club of the Month, Johan Cruyff Trophy, Fans\' Favourite and the Ballon d\'Or. Invitations and voting from the 20th.' });
            return rows.concat([{ a: 'Player of the month prize', who: fmt(aw.prize) + ' MW to the winner\'s club' }, { a: 'Voting', who: s.rCer && s.rCer.voting ? 'Open now for every award (above): one vote each, not for your own player' : 'Opens on the 20th for every award' }]);
          })(),
          cerSeatOn: !!(s.rCer && s.rCer.invited && s.rCer.status === 'live'),
          cerSeat: () => { this.setState({ cerOpen: true, cerAsk: false }); if (window.VoltaMusic && VoltaMusic.hold) VoltaMusic.hold(); },
        } : {}),
        ...(hon ? {
          cabinet: hon.cabinet.map((t) => ({ n: t.name, w: new Date(t.at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) })),
          rollDiv: [...new Set(hon.champions.map((c) => c.season))].slice(0, 6).map((season) => ({ season: 'Season ' + season, cells: [1, 2, 3, 4].map((t) => { const c = (hon.champions.find((x) => x.season === season && x.tier === t) || {}).champion || '—'; return { c, col: c === s.clubName ? '#F1E6CF' : '#EDEFF3', fw: c === s.clubName ? 600 : 400 }; }) })),
        } : {}),
      };
    }
