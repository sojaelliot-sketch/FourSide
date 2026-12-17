  renderValsInner() {
    const s = this.state;
    const sqIdx = s.sqActive > 0 && (s.sqActive >= s.sqSlots || s.subTier < 1) ? 0 : s.sqActive;
    // On the real site: your players from the server, grouped by the lineup you have now
    const rBenchNow = REAL && s.rPlayers ? this.realBench(s) : [];
    const realList = REAL && s.rPlayers ? [...s.lineup.map((id) => s.rPlayers.find((p) => p.id === id)).filter(Boolean).map((p) => ({ ...p, group: 'start' })), ...rBenchNow.map((id) => ({ ...s.rPlayers.find((p) => p.id === id), group: 'bench' })), ...s.rPlayers.filter((p) => !s.lineup.includes(p.id) && !rBenchNow.includes(p.id)).map((p) => ({ ...p, group: 'reserve' }))].map((p) => ({ ...p, captain: p.id === (s.lineup.includes(s.rCaptain) ? s.rCaptain : s.lineup[1]) })) : null;
    // pages not moved to the server yet still look up sample players, so a miss falls back to them
    const PLAYERS = Object.assign(realList || SQUAD_SETS[sqIdx].slice(), { find(fn) { return Array.prototype.find.call(this, fn) || ALL_SQUAD_PLAYERS.find(fn); } });
    const go = (tab) => () => this.setState({ tab, page: 'club' });
    const onClub = s.page === 'club';
    const groups = MENU.map((g) => ({ label: g.label, items: g.items.map(([k, l]) => ({ label: l, cls: s.tab === k || (k === 'identity' && (s.tab === 'edit' || s.tab === 'kitEdit')) ? 'nav on' : 'nav', go: go(k) })) }));

    const form = s.formation === 'mine' && s.myShape ? s.myShape : FORMS.find((f) => f.key === s.formation);
    const starters = s.lineup.map((id) => PLAYERS.find((p) => p.id === id));
    const placed = starters.map((p, i) => {
      const spot = i === 0 ? ['GK', 50, 88] : form.spots[i - 1];
      const c = s.pos[p.id];
      const x = c ? c.x : spot[1], y = c ? c.y : spot[2];
      return { p, x, y, role: i === 0 ? 'GK' : c ? roleAt(y) : spot[0] };
    });
    const dots = placed.map((d) => ({ x: d.x, y: d.y, ovr: Math.round(d.p.ovr * posFitUi(d.p.pos, d.role)), short: d.p.short + setTags(d.p, s) + (posFitUi(d.p.pos, d.role) < 1 ? ' ↓' : ''), role: d.role, fill: d.role === 'GK' ? '#A7B0C2' : '#F1E6CF', bg: kitBg(d.role === 'GK' ? s.kits.gk : s.kits.home), ink: (d.role === 'GK' ? s.kits.gk : s.kits.home).trim }));

    const rDiv = REAL && s.rPlay ? s.rPlay.division : null, rCmp = REAL ? s.realComps : null;
    const divName = rDiv ? (rCmp && rCmp.league ? rCmp.league.name.split(' · ')[0] + ' · Matchday ' + rCmp.matchday : 'Division match') : 'Division 2 · Matchday 6';
    // today's division fixture against a real manager, straight from the Play view (fixtureId, who, online)
    const rFx = rDiv && rDiv.realManager && rDiv.fixtureId && !rDiv.played ? { id: rDiv.fixtureId, side: 0, away: rDiv.opponent, home: rDiv.opponent, waiting: !!rDiv.waiting, deadlineAt: null } : null;
    const divSetupR = REAL ? { setupOpen: true, suStarted: false, suPress: null, simRes: null, setup: { kind: divName, opp: rDiv ? rDiv.opponent : '', sub: rFx ? 'Against a real manager · you both press ready, or it is played for you' : 'Your one division match today', div: true, online: !!rFx, real: !!rFx, mgr: rFx ? (rFx.side === 0 ? rFx.away : rFx.home) : '', mgrStatus: rFx && rFx.waiting ? 'Online' : 'Not ready yet', fixtureId: rFx ? rFx.id : null, deadline: rFx ? rFx.deadlineAt : null } } : null;
    const divSetup0 = { setupOpen: true, suStarted: false, suPress: null, setup: { kind: divName, opp: rDiv ? rDiv.opponent : 'Northside Rovers', sub: 'Home · your one division match today · live online', div: true, online: true, real: true, mgr: 'Kunle', mgrStatus: 'Online' } };
    const divSetup = divSetupR || divSetup0;
    const MISSIONS = [
      { id: 'div', title: 'Play your division match', prog: s.divPlayed ? 1 : 0, target: 1, reward: 110, how: "Go to Play and start today's Division 2 match against Northside Rovers. You get one division match a day, so this stays open until midnight.", cta: 'Play it now', go: () => this.setState({ missionsOpen: false, page: 'play', ...divSetup }) },
      { id: 'win', title: 'Win 2 matches', prog: s.divPlayed ? 2 : 1, target: 2, reward: 130, how: 'Any match counts: your division match, a challenge against another manager, or a quick match against the AI. You have won 1 so far today.', cta: 'Find a match', go: () => this.setState({ missionsOpen: false, page: 'play' }) },
      { id: 'train', title: 'Train a player', prog: 1, target: 1, reward: 60, how: 'Done. You trained Okafor this morning and the 60 MW is already in your balance.', cta: 'Training', go: () => this.setState({ missionsOpen: false, page: 'club', tab: 'training' }) },
    ];
    if (REAL && s.rMissions) {
      const toPlay = () => this.setState({ missionsOpen: false, page: 'play' });
      const GO = { play: ['Find a match', toPlay], win: ['Find a match', toPlay], goals: ['Find a match', toPlay], online: ['Challenge a friend', toPlay], division: ['Play it now', () => this.setState({ missionsOpen: false, page: 'play', ...divSetup })], buy: ['Market', () => this.setState({ missionsOpen: false, page: 'transfers', tfTab: 'market' })], sell: ['Sell', () => this.setState({ missionsOpen: false, page: 'transfers', tfTab: 'sell' })], train: ['Training', () => this.setState({ missionsOpen: false, page: 'club', tab: 'training' })], news: ['News', () => this.setState({ missionsOpen: false, page: 'news' })], daily: ['Claim it', () => this.setState({ missionsOpen: false, streakOpen: true, streakMsg: '' })] };
      MISSIONS.length = 0;
      s.rMissions.list.forEach((m, i) => { const g = GO[m.key] || ['Open', toPlay]; MISSIONS.push({ id: m.key, title: m.text.replace(' 1 times', ' once').replace(/ 1 matches/, ' a match').replace(/ 1 goals/, ' a goal'), prog: Math.min(m.progress, m.target), target: m.target, reward: m.reward, how: m.how, cta: g[0], go: g[1], reroll: () => this.realDo('/api/club/missions/reroll', { index: i }, () => this.setState({ wireMsg: 'Mission swapped.' }), { idem: true }), rerollText: s.inv.reroll > 0 ? 'Swap · free reroll' : 'Swap · 100 MW' }); });
    }
    const missionsDoneN = MISSIONS.filter((m) => m.prog >= m.target).length;
    const missionsAll = missionsDoneN === MISSIONS.length;
    const mStreak = REAL && s.rMissions ? s.rMissions.streak || 0 : 3, mBonus = Math.min(240, 120 + 20 * (REAL ? mStreak : 3));
    const missionSub = missionsAll ? 'All ' + MISSIONS.length + ' cleared · +' + mBonus + ' MW bonus' : missionsDoneN + ' of ' + MISSIONS.length + ' done · next: ' + MISSIONS.find((m) => m.prog < m.target).title.toLowerCase();
    const missionsUi = {
      missionsOpen: s.missionsOpen, closeMissions: () => this.setState({ missionsOpen: false }), missionsDoneN, missionsAll, missionsLeft: !missionsAll,
      missionsHead: missionsDoneN + ' of ' + MISSIONS.length + ' done · ' + mStreak + '-day streak', missionsBonusLeft: 'Clear all ' + MISSIONS.length + ' for +' + mBonus + ' MW.', missionsBonusPaid: 'All ' + MISSIONS.length + ' cleared. +' + mBonus + ' MW bonus paid.',
      missionList: MISSIONS.map((m) => { const done = m.prog >= m.target; return { ...m, done, todo: !done, pct: Math.round((m.prog / m.target) * 100), progText: m.prog + ' of ' + m.target, rewardText: done ? '+' + m.reward + ' MW paid' : '+' + m.reward + ' MW', rewardColor: done ? '#9CCB9F' : '#F1E6CF', canReroll: !done && !!m.reroll, ring: done ? '#F1E6CF' : 'transparent', ringInk: done ? '#141A26' : '#F1E6CF', mark: done ? '✓' : '' }; }),
    };
    const SPIN = [
      { big: '100', small: 'MW', w: 34, coins: 100, label: '100 MW' },
      { big: 'Refill', small: 'squad', w: 12, label: 'a full squad refill', note: 'Every player is back to 100% fitness.' },
      { big: '200', small: 'MW', w: 22, coins: 200, label: '200 MW' },
      { big: 'Starter', small: 'pack', w: 10, label: 'a free Starter pack', note: 'Open it from Transfers, Packs.' },
      { big: '350', small: 'MW', w: 12, coins: 350, label: '350 MW' },
      { big: '1,000', small: 'MW', w: 6, coins: 1000, label: '1,000 MW' },
      { big: 'Pro', small: 'pack', w: 3, label: 'a free Pro pack', note: 'Open it from Transfers, Packs.' },
      { big: '5,000', small: 'jackpot', w: 1, coins: 5000, label: 'the 5,000 MW jackpot', note: 'Your win goes on the News page.', jackpot: true },
    ];
    const RW = 100, rad = (d) => (d * Math.PI) / 180, f1 = (n) => n.toFixed(2);
    const wheelSlices = SPIN.map((z, i) => {
      const a0 = rad(i * 45 - 112.5), a1 = rad(i * 45 - 67.5);
      const won = s.spinWon && !s.spinning && s.spinWon.i === i;
      return { d: 'M0 0L' + f1(Math.cos(a0) * RW) + ' ' + f1(Math.sin(a0) * RW) + 'A' + RW + ' ' + RW + ' 0 0 1 ' + f1(Math.cos(a1) * RW) + ' ' + f1(Math.sin(a1) * RW) + 'Z', fill: z.jackpot ? '#C9A75A' : won ? '#3A4A68' : i % 2 ? '#1A2233' : '#243047', ink: z.jackpot ? '#141A26' : '#F1E6CF', sub: z.jackpot ? '#141A26' : '#A7B0C2', t1: 'rotate(' + i * 45 + ') translate(0 -66)', t2: 'rotate(' + i * 45 + ') translate(0 -50)', big: z.big, small: z.small };
    });
    const rimDots = Array.from({ length: 24 }, (_, i) => ({ cx: f1(Math.cos(rad(i * 15)) * 104), cy: f1(Math.sin(rad(i * 15)) * 104), o: i % 2 ? 0.35 : 0.9 }));
    const doSpin = async () => {
      const left = REAL && s.rSpinsLeft != null ? s.rSpinsLeft : s.spinWon ? 0 : 1;
      if (s.spinning || left <= 0) return;
      let r = Math.random() * 100, i = 0;
      for (; i < SPIN.length - 1; i++) { r -= SPIN[i].w; if (r < 0) break; }
      if (REAL) {
        this.setState({ spinning: true, spinWon: null });
        const res = await REAL.api('/api/club/spin', {}, { idem: true }).catch((e) => { REAL.toast(e.message); return null; });
        if (!res) { this.setState({ spinning: false }); this.realLoad(); return; }
        i = res.index; this.setState({ rSpinsLeft: res.spinsLeft });
      }
      const base = this.state.wheelRot + 360 * 6;
      const want = (360 - i * 45) % 360;
      const rot = base + ((want - (base % 360) + 360) % 360) + (Math.random() * 24 - 12);
      this.setState({ spinning: true, wheelRot: rot });
      this._spinT = setTimeout(() => {
        const st = this.state, z = SPIN[i];
        this.setState({ spinning: false, spinWon: { i, label: z.label, note: z.note || '', jackpot: !!z.jackpot }, balance: REAL ? st.balance : st.balance + (z.coins || 0) });
        if (REAL) this.realLoad();
      }, 4800);
    };
    const spinLeft = REAL && s.rSpinsLeft != null ? s.rSpinsLeft : s.spinWon ? 0 : 1;
    const spinUi = {
      spinOpen: s.spinOpen, closeSpin: () => { if (!s.spinning) this.setState({ spinOpen: false }); }, doSpin, wheelSlices, rimDots,
      wheelTf: 'rotate(' + s.wheelRot.toFixed(1) + 'deg)',
      spinBtn: s.spinning ? 'Spinning…' : spinLeft <= 0 ? 'Come back tomorrow' : (s.spinWon ? 'Spin again' : 'Spin the wheel') + (spinLeft > 1 || s.spinWon ? ' · ' + spinLeft + ' left' : ''), spinBtnCls: spinLeft <= 0 || s.spinning ? 'btn' : 'btn solid',
      spinHasWon: !!s.spinWon && !s.spinning, spinWonLabel: s.spinWon ? s.spinWon.label : '', spinWonNote: s.spinWon ? s.spinWon.note : '', spinWonColor: s.spinWon && s.spinWon.jackpot ? '#E2CB95' : '#F1E6CF',
      spinOdds: SPIN.map((z) => ({ name: z.big === 'Refill' ? 'Full squad refill' : z.small === 'pack' ? z.big + ' pack' : z.big + ' MW' + (z.jackpot ? ' jackpot' : ''), pct: z.w + '%', bar: Math.max(3, z.w * 2.6) + '%', col: z.jackpot ? '#C9A75A' : '#F1E6CF' })),
    };
    const claim = (id, amt) => () => {
      if (REAL && id === 'hustle') { this.realDo('/api/club/hustle', {}, (r) => this.setState({ wireMsg: 'Hustle paid: +' + fmt(r.coins) + ' MW. Next one in 6 hours.' }), { idem: true }); return; }
      if (REAL && id === 'agent') { this.setState({ page: 'transfers', tfTab: 'market' }); return; }
      this.setState({ done: { ...s.done, [id]: true }, balance: s.balance + amt });
    };
    const hrs = (ms) => { const m = Math.max(1, Math.ceil(ms / 60000)); return m >= 60 ? Math.floor(m / 60) + 'h ' + (m % 60) + 'm' : m + 'm'; };
    const trainUsed = REAL && s.rPlayers ? s.rPlayers.reduce((a, p) => a + (p.trainedToday || 0), 0) : 1;
    const trainPer = REAL && s.rClub ? s.rClub.training.perDay : 3;
    const todayRaw = [
      { id: 'daily', label: 'Daily streak', sub: (s.streak.last ? 'Day ' + s.streak.n + ' streak · ' : 'Start your streak · ') + 'up to 150 MW a day', cta: 'Open', amt: 0, open2: () => this.setState({ streakOpen: true, streakMsg: '' }), keep: true },
      { id: 'spin', label: 'Daily spin', sub: s.spinWon ? 'Won ' + s.spinWon.label + (spinLeft > 0 ? ' · ' + spinLeft + ' more today' : ' · back tomorrow') : 'Coins, packs or the 5,000 MW jackpot', cta: 'Spin', amt: 0, open2: () => this.setState({ spinOpen: true }) },
      { id: 'missions', label: 'Missions', sub: missionSub, cta: 'View', amt: 0, open2: () => this.setState({ missionsOpen: true }), keep: true },
      { id: 'hustle', label: 'Hustle', sub: REAL && s.done.hustle && s.rHustleNext ? 'Next hustle in ' + hrs(s.rHustleNext - s.now) : 'Quick cash, every 6 hours', cta: 'Hustle', amt: 90 },
      { id: 'train', label: 'Training', sub: REAL ? (trainUsed ? trainUsed + (trainUsed === 1 ? ' session' : ' sessions') + ' today · up to ' + trainPer + ' a player' : 'Up to ' + trainPer + ' sessions a player') : '2 of 3 sessions left', cta: 'Train', amt: 0, tab: 'training' },
      { id: 'agent', label: "Agent's scouting report", sub: 'One free player to sign or skip', cta: 'Open', amt: 0 },
    ];
    const today = todayRaw.map((t) => { const d = t.id === 'spin' ? spinLeft <= 0 : t.id === 'missions' ? missionsAll : t.id === 'train' && REAL ? trainUsed > 0 : !!s.done[t.id]; return { ...t, done: d && !t.keep, open: !d || t.keep, dot: d ? '#F1E6CF' : 'transparent', go: t.open2 || (t.tab ? go(t.tab) : claim(t.id, t.amt)) }; });
    const todayDone = today.filter((t) => t.done).length;

    const alerts = [
      { text: 'Leo Brandt is injured for 2 days', cta: 'Medical', go: go('training') },
      { text: 'Kofi Mensah is in his final season', cta: 'Renew', go: go('contracts') },
      { text: 'Coastline FC bid 1,150 MW for Ravi Kahn', cta: 'Answer', go: go('contracts') },
      { text: 'You owe Kemi 500 MW, due in 3 days', cta: 'Repay', go: go('money') },
    ];
    if (REAL && s.rPlayers) {
      alerts.length = 0;
      const pr = s.rPlay && !s.rPlay.lineupOk ? s.rPlay.lineupProblem : '';
      if (pr) alerts.push({ text: pr, cta: 'Squad', go: go('squad') });
      PLAYERS.filter((p) => p.injured).forEach((p) => alerts.push({ text: p.name + ' is injured for ' + p.injDays + (p.injDays === 1 ? ' day' : ' days'), cta: 'Medical', go: go('training') }));
      PLAYERS.filter((p) => p.suspended > 0).forEach((p) => alerts.push({ text: p.name + ' is banned for ' + p.suspended + (p.suspended === 1 ? ' match' : ' matches'), cta: 'Squad', go: go('squad') }));
      PLAYERS.filter((p) => p.seasons <= 1).slice(0, 3).forEach((p) => alerts.push({ text: p.name + ' is in his final season', cta: 'Renew', go: go('contracts') }));
      PLAYERS.filter((p) => p.mood === 'Unsettled' || p.mood === 'Angry').slice(0, 2).forEach((p) => alerts.push({ text: p.name + ' is ' + p.mood.toLowerCase() + '. A talk may help', cta: 'Talk', go: () => this.setState({ page: 'club', tab: 'squad', sel: p.id, sqTalkOpen: true }) }));
      if (!alerts.length) alerts.push({ text: 'Nothing needs you right now', cta: '', go: () => {} });
      alerts.splice(5);
    }
    const rRecent = REAL && s.rPlay ? s.rPlay.recent : null;
    const formRes = (rRecent ? rRecent.slice(0, 5).reverse().map((m) => (m.score[0] > m.score[1] ? 'W' : m.score[0] < m.score[1] ? 'L' : 'D')) : ['W', 'W', 'D', 'L', 'W']).map((r) => ({ r, bg: r === 'W' ? '#F1E6CF' : r === 'D' ? 'rgba(255,255,255,.12)' : 'transparent', fg: r === 'W' ? '#141A26' : '#EDEFF3' }));

