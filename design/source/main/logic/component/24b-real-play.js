    /* ── Play on the real site: the server's fixture, chances, matches, live matches and history ── */
    let playReal = { plIntro: 'Every match costs 10 MW to enter. A win pays 80, a draw 40, a loss 20, and man of the match adds 50.', liveCount: '3 matches', plForm: 'W W D L W', plDivLabel: 'Division 2 · Matchday 6', plOppName: 'Northside Rovers' };
    if (REAL) {
      const rp = s.rPlay || null, dv = rp ? rp.division : null, cp = s.realComps;
      const rFx2 = cp && cp.fixtures ? cp.fixtures.find((f) => f.mine && f.comp === 'league' && f.status !== 'done' && f.vsManager) : null;
      const recent = rp ? rp.recent || [] : [];
      const KIND = { quick: 'Quick match', division: 'League', online: 'Online', tutorial: 'Tutorial' };
      const resKey = (r) => (r === 'win' ? 'W' : r === 'draw' ? 'D' : 'L');
      const lettersBadge = (name) => ({ ...START_BADGE, letters: String(name || '?').split(' ').map((w) => w[0]).join('').slice(0, 3).toUpperCase(), emblem: 'none', stars: 0, ribbon: false, c1: '#2F4B8A', c2: '#F1E6CF' });
      const row = cp && cp.league && cp.league.table ? cp.league.table.find((r) => dv && r.name === dv.opponent) : null;
      const diffName = { easy: 'Easy', medium: 'Medium', hard: 'Hard' };
      const busy = (b) => this.setState({ plMsg: b });
      const start = (body, label) => {
        busy('Starting the match…');
        REAL.api('/api/match/start', body, { idem: true }).then((r) => {
          const swaps = (r.swaps || []).map((x) => (x.why === 'ban_waived' ? x.out + ' plays despite his ban: nobody can cover him' : x.in + ' in for ' + x.out + ' (' + x.why + ')')).join('. ');
          this.setState({ plMsg: swaps ? swaps + '.' : '' });
          this.realOpenMatch(r, { label });
        }, (e) => this.setState({ setupOpen: false, plMsg: (e && e.message) || 'The match could not start.' }));
      };
      const fxAct = (path, ok) => () => { if (!su.fixtureId) return; REAL.api(path, { fixtureId: su.fixtureId }).then((r) => { this.setState({ setupOpen: false, plMsg: ok(r) }); this.realLoad(); }, (e) => this.setState({ plMsg: (e && e.message) || 'That did not work.' })); };
      const shareIt = async (body) => {
        try {
          const r = await REAL.api('/api/share', body);
          if (navigator.share) { try { await navigator.share({ title: r.title, text: r.text.replace(r.url, '').trim(), url: r.url }); return; } catch (e) { if (e && e.name === 'AbortError') return; } }
          try { await navigator.clipboard.writeText(r.text); REAL.toast('Link copied. Paste it in WhatsApp or anywhere.'); } catch (e) { REAL.toast(r.url); }
        } catch (e) { REAL.toast((e && e.message) || 'Could not make the link.'); }
      };
      const lastM = recent.map((m) => ({ res: resKey(m.result), opp: m.opponent, score: (m.score || []).join('-'), kind: (KIND[m.kind] || m.kind) + (m.difficulty && m.kind === 'quick' ? ' · ' + m.difficulty : ''), bg: RES_BG[resKey(m.result)][0], fg: RES_BG[resKey(m.result)][1], when: REAL.ago(m.at), id: m.id,
        acts: true, canReplay: !!m.replay, goalsOn: !!m.replay && (m.score || [0])[0] > 0,
        replayGo: () => REAL.api('/api/matches/replay?id=' + encodeURIComponent(m.id)).then((d) => this.realOpenMatch({ status: 'live', id: m.id, online: false }, { label: 'Replay · ' + m.home + ' vs ' + m.away, replay: d }), (e) => this.setState({ plMsg: (e && e.message) || 'That replay is gone.' })),
        shareGo: () => shareIt({ kind: 'score', matchId: m.id }),
        goalGo: () => REAL.api('/api/share/goals?id=' + encodeURIComponent(m.id)).then((g) => { const mine = (g.goals || []).filter((x) => x.mine); if (!mine.length) { REAL.toast('No goal of yours in this one.'); return; } shareIt({ kind: 'goal', matchId: m.id, goal: mine[mine.length - 1].n }); }, () => REAL.toast('Could not load the goals.')),
      }));
      const watchLive = (id, label) => REAL.api('/api/watch', { id }).then((v) => this.realOpenMatch({ ...v, matchId: id }, { label, watch: true }), (e) => this.setState({ plMsg: (e && e.message) || 'That match has finished.' }));
      const watchReplay = (r) => REAL.api('/api/matches/replay?id=' + encodeURIComponent(r.id)).then((d) => this.realOpenMatch({ status: 'live', id: r.id, online: false }, { label: 'Replay · ' + r.home + ' vs ' + r.away, replay: d }), (e) => this.setState({ plMsg: (e && e.message) || 'That replay is gone.' }));
      this.realWatchReplay = watchReplay;
      const featReplays = (s.rFeatured || []).map((r) => ({ home: r.home, away: r.away, score: (r.score || [0, 0]).join(' – '), tag: r.final || (r.kind === 'online' ? 'Managers' : 'Competition'), gold: !!r.final, watch: () => watchReplay(r) }));
      const liveL = (s.rLiveMatches || []).map((x) => ({ home: (x.final ? '🏆 ' : '') + x.home, away: x.away, score: x.score[0] + ' – ' + x.score[1], min: x.min + "'", watch: () => REAL.api('/api/watch', { id: x.id }).then((v) => this.realOpenMatch({ ...v, matchId: x.id }, { label: 'Watching live · ' + x.home + ' vs ' + x.away, watch: true }), (e) => this.setState({ plMsg: (e && e.message) || 'That match has finished.' })) }));
      const myTurn = !!(dv && !dv.played);
      const askR = su && s.suAsk && s.suAsk.id === su.fixtureId && s.setupOpen ? s.suAsk : null;
      this.realShootCfg = (opp, stake) => { const c = buildCfg(); return { ...c, kind: 'Penalty shootout · stake ' + stake + ' MW', mode: 'shootout', stake, online: true, away: { ...c.away, name: opp, short: String(opp).split(' ').map((w) => w[0]).join('').slice(0, 3).toUpperCase(), manager: '' }, onEnd: null }; };
      const bdg = (cd) => (cd && cd.badge ? REAL.badgeIn(cd.badge, START_BADGE) : lettersBadge(cd && cd.name));
      const frOn = (s.rFriends || []).filter((f) => f.online);
      const pvp = frOn.find((f) => f.clubId === s.pvpWho) || frOn[0] || null;
      const now2 = s.now || Date.now();
      const leftMs = (iso) => Math.max(0, Date.parse(iso) - now2);
      const clk = (ms) => { const sec = Math.ceil(ms / 1000); return Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0'); };
      const kindOf = (c) => (c.mode === 'shootout' ? 'Penalty shootout · stake ' + c.stake + ' MW' : 'Live match · 10 MW each');
      const accept = (c) => () => REAL.api('/api/challenge/accept', { id: c.id }, { idem: true }).catch((e) => { this.setState({ plMsg: (e && e.message) || 'That challenge has closed.' }); this.realChallenges(); });
      const decline = (c) => () => REAL.api('/api/challenge/decline', { id: c.id }).then(() => { this.setState({ rToast: null }); this.realChallenges(); }, () => this.realChallenges());
      const inc = s.rCh ? s.rCh.incoming : [];
      const tcR = inc.find((c) => c.id === s.rToast) || null;
      const lb2 = s.rLobby;
      const challengeFriend = (mode, stake) => () => {
        if (!pvp) { this.setState({ page: 'lounge', lgTab: 'friends' }); return; }
        REAL.api('/api/challenge', { clubId: pvp.clubId, mode, ...(stake ? { stake } : {}) }, { idem: true }).then((r) => this.setState({ rLobby: { id: r.challenge.id, who: r.challenge.to, kind: kindOf(r.challenge), exp: r.challenge.expiresAt, ended: '' }, now: Date.now() }), (e) => this.setState({ plMsg: (e && e.message) || 'The challenge could not be sent.' }));
      };
      playReal = {
        plForm: recent.length ? recent.slice(0, 5).map((m) => resKey(m.result)).join(' ') : '–',
        plIntro: rp && rp.pay ? 'Every match costs ' + rp.entryFee + ' MW to enter. A win pays ' + rp.pay.win + ', a draw ' + rp.pay.draw + ', a loss ' + rp.pay.loss + ', and man of the match adds ' + rp.pay.motm + '.' : '',
        plDivLabel: cp && cp.league ? cp.league.name.split(' · ')[0] + ' · Matchday ' + cp.matchday : 'Division match',
        plOppName: dv ? dv.opponent : '',
        oppBadge: row && row.badge ? REAL.badgeIn(row.badge, START_BADGE) : lettersBadge(dv && dv.opponent),
        wcWin: dv ? dv.chances.win : 0, wcDraw: dv ? dv.chances.draw : 0, wcLoss: dv ? dv.chances.loss : 0,
        divOpen: myTurn && (!dv.note || !!dv.realManager), divDone: !!(dv && dv.played),
        divLine: !dv ? '' : dv.played ? 'Played today. Your next division match unlocks at midnight. Until then, play online or against the AI as much as you like.' : dv.realManager ? 'Against ' + dv.opponent + ', a real manager' + (dv.oppOnline ? ' who is online now. Kick off: it starts the moment they press Play too.' : ' who isn\'t online. Kick off and you can play their assistant now, remind them, or simulate it.') : dv.note ? dv.note : rFx2 ? 'Against ' + (rFx2.side === 0 ? rFx2.away : rFx2.home) + ', a real manager. Press ready: it starts when you both are, or it is played for you at the deadline.' : 'Your one division match for today. It counts for the ' + (cp && cp.league ? cp.league.name.split(' · ')[0] : 'division') + ' table. Online and AI matches don\'t.',
        ovDivSub: dv && dv.played ? 'Played today · next one at midnight' : dv && dv.realManager ? (dv.oppOnline ? 'Real manager · online now' : 'Real manager · not online right now') : 'Home · your one division match today', ovDivBtn: dv && dv.played ? 'Played today' : 'Play now',
        lastMatches: lastM.slice(0, 5),
        liveNow: liveL, liveCount: liveL.length === 1 ? '1 match' : liveL.length + ' matches',
        kickOff: () => {
          if (su.fixtureId && su.real) {
            // ask the server: if they're online we wait for them (or it starts now); if not, offer their assistant
            REAL.api('/api/comps/ready', { fixtureId: su.fixtureId }).then((r) => {
              if (r && r.started) { this.setState({ setupOpen: false, plMsg: 'Kick-off! Your match is starting.' }); return; }
              if (r && r.oppOnline === false) { this.setState({ suAsk: { id: su.fixtureId, off: true } }); return; }
              this.setState({ suAsk: { id: su.fixtureId, off: false, at: Date.now() } });
            }, (e) => this.setState({ plMsg: (e && e.message) || 'That did not work.' }));
            return;
          }
          const kind = su.div ? 'division' : su.tutorial ? 'tutorial' : 'quick';
          if (su.shootout) {
            const base = { ...buildCfg(), onEnd: null };
            REAL.api('/api/shootout/ai', { stake: su.stake }, { idem: true }).then((v) => this.realOpenShootout(v, v.matchId, base), (e) => this.setState({ setupOpen: false, plMsg: (e && e.message) || 'The shootout could not start.' }));
            return;
          }
          start({ kind, difficulty: kind === 'quick' ? diffName[s.diff] || 'Medium' : undefined, plan: s.plan, approach: s.tactic, words: s.suPress || undefined, marks: s.suMarksFor === s.setup && Object.keys(s.suMarks || {}).length ? s.suMarks : undefined }, su.kind);
        },
        suSim: fxAct('/api/comps/simulate', (r) => 'Played without you: ' + (r && r.score ? r.score.join('–') : 'see the result in your recent matches') + '.'),
        suPing: fxAct('/api/comps/remind', () => 'Reminder sent. If they are not ready before the deadline, the match is played for both of you.'),
        suOnText: !askR ? (su.real && su.mgrStatus === 'Online' ? su.mgr + ' is ready and waiting for you' : '') : askR.go ? askR.go + ' pressed Play ✓ Kicking off…' : 'Waiting for ' + su.mgr + ' to press Play · ' + (() => { const ms = Math.max(0, 180000 - (Date.now() - (askR.at || Date.now()))), sec = Math.ceil(ms / 1000); return Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0'); })() + ' left. They\'ve been alerted.',
        suOffText: askR && askR.off ? su.mgr + '\'s manager is not online' : '',
        suOffNote: su.tourn ? 'Tournament games need both managers. If they don\'t kick off in time, it\'s a walkover.' : 'Play their assistant now: they take ' + su.mgr + '\'s saved lineup and game plan and you play it live, right now. It counts in full and they get the replay. Or remind them and wait, or simulate it.',
        suAssistOn: !!(askR && askR.off && !su.tourn),
        suAssist: () => start({ kind: 'division', assistant: true, fixtureId: su.fixtureId, plan: s.plan, approach: s.tactic, words: s.suPress || undefined }, su.kind + ' · v ' + su.mgr + '\'s assistant'),
        suHasMgr: !!(su.real && (askR ? !askR.off : su.mgrStatus === 'Online')), suOff: !!(askR && askR.off), suLive: !(askR && askR.off),
        leaveMatch: () => {
          const c = s.matchCfg, S = c && c.server;
          if (S && S.watch) REAL.api('/api/watch/stop', { id: S.id }).catch(() => {});
          else if (S && S.control && !S.replay) S.control({ t: 'leave' }).then(() => this.realLoad(), () => {});
          this.setState({ matchOn: false, plMsg: S && !S.watch && !S.replay ? (c.online ? 'You left the match. It counts as a 0–3 loss.' : 'You left. The rest of the match was played out without you; see the result below.') : '' });
        },
        leaveText: s.matchCfg && s.matchCfg.server && s.matchCfg.server.replay ? 'Close replay' : s.matchCfg && s.matchCfg.spectate ? 'Stop watching' : s.matchCfg && s.matchCfg.online ? 'Leave (counts as a loss)' : 'Leave match',
      };
      // live cards: your cup tie, the tournament to join, today's derby (from /api/comps/play, refreshed every 15 s)
      const pc = s.rPlayCards && !s.rPlayCards.failed ? s.rPlayCards : null;
      if (pc) {
        const cu = pc.cup, tie = cu.tie, tr = pc.tournament, dy = pc.derby;
        const when = (iso) => new Date(iso).toLocaleString('en-GB', { weekday: 'long', hour: 'numeric', minute: '2-digit' });
        const tieOpp = tie ? (tie.side === 0 ? tie.away : tie.home) : '';
        const cupCard = tie ? { name: 'Fourside Cup', tag: tie.name || 'Round ' + tie.round, about: (tie.side === 0 ? 'Home to ' : 'Away at ') + tieOpp + '. Lose and you are out. Penalties if level.', note: 'Deadline ' + when(tie.deadlineAt), cta: 'Play tie',
            go: () => this.setState({ page: 'play', setupOpen: true, suStarted: false, suPress: null, simRes: null, setup: { kind: 'Fourside Cup · ' + (tie.name || 'Round ' + tie.round), opp: tieOpp, sub: (tie.side === 0 ? 'Home' : 'Away') + ' · penalties if level', real: true, online: !!tie.vsManager, mgr: tie.vsManager ? tieOpp : '', mgrStatus: tie.waiting ? 'Online' : 'Not ready yet', fixtureId: tie.id, deadline: tie.deadlineAt, pens: true } }) }
          : cu.champion ? { name: 'Fourside Cup', tag: 'Season ' + cu.n + ' · done', about: cu.champion + ' won it. The next cup opens with the new season.', note: cu.pool ? 'Prize pool was ' + fmt(cu.pool) + ' MW' : '', cta: 'See the cup', go: () => this.setState({ page: 'comps', cpTab: 'cup' }) }
          : cu.out ? { name: 'Fourside Cup', tag: 'Knocked out', about: 'You went out this season. The cup keeps going: follow it to the final.', note: cu.entries + ' clubs entered', cta: 'Follow the cup', go: () => this.setState({ page: 'comps', cpTab: 'cup' }) }
          : cu.entered ? { name: 'Fourside Cup', tag: 'Entered', about: 'You are in. The draw is ' + when(cu.drawAt) + '.', note: cu.entries + ' clubs in · pool ' + fmt(cu.pool) + ' MW', cta: 'See the cup', go: () => this.setState({ page: 'comps', cpTab: 'cup' }) }
          : { name: 'Fourside Cup', tag: cu.status === 'open' ? 'Entries open' : 'Running', about: cu.status === 'open' ? 'Knockout cup for every manager. Entry ' + fmt(cu.entry) + ' MW, the pool grows with every club. Draw ' + when(cu.drawAt) + '.' : 'This season\'s cup is under way. Enter the next one when entries open.', note: cu.entries + ' clubs in · pool ' + fmt(cu.pool) + ' MW', cta: cu.status === 'open' ? 'Enter the cup' : 'See the cup', go: () => this.setState({ page: 'comps', cpTab: 'cup' }) };
        const trCard = tr ? { name: tr.name || 'Quick tournament', tag: tr.status === 'running' ? 'Live now' : tr.joined ? 'You\'re in' : 'Joining', about: 'A live bracket for up to ' + tr.size + ' managers' + (tr.entry ? ', entry ' + fmt(tr.entry) + ' MW' : ', free to enter') + '.' + (tr.status === 'joining' ? ' Starts ' + when(tr.startsAt) + '.' : ''), note: tr.count + ' of ' + tr.size + ' joined', cta: tr.joined ? 'Open bracket' : 'See tournaments', go: () => this.setState({ page: 'comps', cpTab: 'tourn' }) }
          : { name: 'Quick tournament', tag: 'None open', about: 'No tournament is taking entries right now. A free one opens every day, and Legend managers can host their own.', note: '', cta: 'See tournaments', go: () => this.setState({ page: 'comps', cpTab: 'tourn' }) };
        playReal.comps = [cupCard, trCard];
        if (dy) {
          const who = (club, mgr) => (mgr ? mgr + ' (' + club + ')' : club);
          const pickName = { H: dy.home, D: 'Draw', A: dy.away };
          playReal.derbyTitle = who(dy.home, dy.homeMgr) + ' vs ' + who(dy.away, dy.awayMgr);
          playReal.derbySub = dy.status === 'live' ? 'Live now' + (dy.minute != null ? ', ' + dy.minute + "'" : '') + (dy.score ? ': ' + dy.score.join('–') : '') + (dy.myPick ? '. Your call: ' + pickName[dy.myPick] + '.' : '. Predictions are closed.')
            : dy.status === 'done' ? 'Full time ' + (dy.score || []).join('–') + '.' + (dy.myPick ? ' Your call: ' + pickName[dy.myPick] + (dy.myPoints != null ? ' · ' + dy.myPoints + ' points' : '') + '.' : '')
            : (dy.open ? 'Call the winner. Right calls climb the weekly predictions table.' : 'Predictions are closed.') + (dy.total ? ' ' + dy.total + (dy.total === 1 ? ' manager has' : ' managers have') + ' called it: ' + dy.picks.H + ' / ' + dy.picks.D + ' / ' + dy.picks.A + '.' : '');
          playReal.derbyOpts = dy.open ? [['H', dy.home], ['D', 'Draw'], ['A', dy.away]].map(([k, n]) => ({ name: n, cls: dy.myPick === k ? 'btn small solid' : 'btn small', pick: () => REAL.api('/api/comps/predict', { fixtureId: dy.fixtureId, result: k }).then(() => { this.setState({ plMsg: 'Prediction locked in: ' + n + '.' }); this.realPlayCards(); }, (e) => this.setState({ plMsg: (e && e.message) || 'Predictions are closed.' })) }))
            : dy.status === 'live' && dy.matchId ? [{ name: 'Watch live', cls: 'btn small', pick: () => REAL.api('/api/watch', { id: dy.matchId }).then((v) => this.realOpenMatch({ ...v, matchId: dy.matchId }, { label: dy.home + ' vs ' + dy.away, watch: true }), (e) => this.setState({ plMsg: (e && e.message) || 'Could not open it.' })) }] : [];
        } else { playReal.derbyTitle = 'No derby today'; playReal.derbySub = 'Your division has no other game today. Come back tomorrow.'; playReal.derbyOpts = []; }
        playReal.rivals = (pc.rivals || []).map((r) => ({ name: r.manager || r.club, club: r.manager ? r.club : r.n + (r.n === 1 ? ' game' : ' games'), h2h: r.w + 'W ' + r.d + 'D ' + r.l + 'L', col: r.w > r.l ? '#9CCB9F' : r.l > r.w ? '#E89B8C' : '#EDEFF3', open: () => this.setState({ mgrOpenId: r.clubId, mcTab: 'history', mcCmp: false, mcNote: '' }) }));
        if (!playReal.rivals.length) playReal.rivals = [{ name: 'No rivals yet', club: 'Play other managers and your head-to-heads show here', h2h: '', col: '#A7B0C2', open: () => this.setState({ page: 'lounge', lgTab: 'managers' }) }];
      } else { playReal.rivals = []; playReal.comps = []; playReal.derbyTitle = 'Loading today\'s derby…'; playReal.derbySub = ''; playReal.derbyOpts = []; }
      playReal.modes = play.modes.filter((m) => !(rp && rp.tutorialDone && m.name === 'Tutorial match')).map((m) => (m.name !== 'Challenge a friend' ? m : {
        ...m, tag: frOn.length + (frOn.length === 1 ? ' friend online' : ' friends online'), hasOpts: frOn.length > 0,
        opts: frOn.slice(0, 4).map((f) => ({ name: f.name, cls: pvp && pvp.clubId === f.clubId ? 'btn small solid' : 'btn small', pick: () => this.setState({ pvpWho: f.clubId }) })),
        note: pvp ? pvp.name : 'No friends online right now', cta: pvp ? 'Send challenge' : 'Find friends', go: challengeFriend('match'),
      }));
      Object.assign(playReal, {
        chCount: inc.length + ' waiting',
        challenges: inc.map((c) => ({ name: c.from.name, club: c.from.name, badge: bdg(c.from), uid: 'ch-' + c.id, sub: kindOf(c), live: true, timeText: 'Waiting in the lobby · ' + clk(leftMs(c.expiresAt)) + ' left', open: true, done: false, result: '', accept: accept(c), decline: decline(c) })),
        toast: tcR ? { name: tcR.from.name, club: tcR.from.name, badge: bdg(tcR.from), kind: kindOf(tcR), live: true, gone: false, time: clk(leftMs(tcR.expiresAt)), pct: Math.round((leftMs(tcR.expiresAt) / 300000) * 100), endText: '', join: accept(tcR), decline: decline(tcR), hide: () => this.setState({ rToast: null }) } : { badge: null, live: false, gone: false },
        toastOpen: !!tcR,
        // ready alert: the other manager pressed Kick off on your division / cup / tournament game
        hasFeat: featReplays.length > 0, featReplays,
        fiOpen: !!s.rFinal && !s.matchOn, fiTitle: s.rFinal ? s.rFinal.title : '', fiTeams: s.rFinal ? s.rFinal.home + ' v ' + s.rFinal.away : '',
        fiWhen: s.rFinal ? (s.rFinal.kickoffInMs - (Date.now() - s.rFinal.at) > 0 ? 'Kick-off in ' + clk(s.rFinal.kickoffInMs - (Date.now() - s.rFinal.at)) : 'Playing now') : '',
        fiLater: () => this.setState({ rFinal: null }),
        fiWatch: () => { const f = s.rFinal; this.setState({ rFinal: null }); if (f) watchLive(f.matchId, f.title + ' · ' + f.home + ' vs ' + f.away); },
        rdOpen: !!s.rReady, rdFrom: s.rReady ? s.rReady.from : '',
        rdTime: s.rReady ? clk(Math.max(0, 180000 - (Date.now() - s.rReady.at))) : '', rdPct: s.rReady ? Math.max(0, Math.round(100 - ((Date.now() - s.rReady.at) / 180000) * 100)) : 0,
        rdLater: () => this.setState({ rReady: null }),
        rdPlay: () => { const id = s.rReady && s.rReady.fixtureId; this.setState({ rReady: null }); REAL.api('/api/comps/ready', { fixtureId: id }).then((r) => { if (!(r && r.started)) REAL.toast('They are not ready any more. Open Play and press Kick off to ask them again.'); }, (e) => REAL.toast((e && e.message) || 'That did not work.')); },
      });
      if (lb2) {
        const lLeft = leftMs(lb2.exp), ended = lb2.ended || (lLeft <= 0 ? 'expired' : '');
        Object.assign(playReal, {
          lbOpen: true, lbName: lb2.who.name, lbClub: lb2.who.name, lbBadge: bdg(lb2.who), lbKind: lb2.kind,
          lbIn: false, lbOut: true, lbLive: !ended, lbEnded: !!ended, lbEndText: ended ? (lb2.why || 'The challenge closed. No MW was taken.') : '',
          lbClock: clk(lLeft), lbPct: Math.round((lLeft / 300000) * 100), lbBothIn: false, lbWaiting: !ended,
          lbTheirState: ended ? '—' : 'Not joined yet', lbTheirDot: '#7D879A', lbMyState: ended ? '—' : 'In the lobby', lbMyDot: ended ? '#7D879A' : '#9CCB9F',
          lbHead: 'Waiting for ' + lb2.who.name + ' to join', lbNote: 'Your challenge stays open for 5 minutes. The match starts the moment they accept. If you leave this lobby, it expires.',
          lbStart: () => {}, lbCanSimJoin: false, lbCanSimLeave: false,
          lbLeave: () => { if (!ended) REAL.api('/api/challenge/cancel', { id: lb2.id }).catch(() => {}); this.setState({ rLobby: null }); this.realChallenges(); },
          lbLeaveText: ended ? 'Close' : 'Cancel challenge',
        });
      } else Object.assign(playReal, { lbOpen: false });
    }
