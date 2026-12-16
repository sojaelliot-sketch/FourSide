    /* ── Play on the real site: the server's fixture, chances, matches, live matches and history ── */
    let playReal = { liveCount: '3 matches', plForm: 'W W D L W', plDivLabel: 'Division 2 · Matchday 6', plOppName: 'Northside Rovers' };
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
      const liveL = (s.rLiveMatches || []).map((x) => ({ home: x.home, away: x.away, score: x.score[0] + ' – ' + x.score[1], min: x.min + "'", watch: () => REAL.api('/api/watch', { id: x.id }).then((v) => this.realOpenMatch({ ...v, matchId: x.id }, { label: 'Watching live · ' + x.home + ' vs ' + x.away, watch: true }), (e) => this.setState({ plMsg: (e && e.message) || 'That match has finished.' })) }));
      const myTurn = !!(dv && !dv.played);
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
        plDivLabel: cp && cp.league ? cp.league.name.split(' · ')[0] + ' · Matchday ' + cp.matchday : 'Division match',
        plOppName: dv ? dv.opponent : '',
        oppBadge: row && row.badge ? REAL.badgeIn(row.badge, START_BADGE) : lettersBadge(dv && dv.opponent),
        wcWin: dv ? dv.chances.win : 0, wcDraw: dv ? dv.chances.draw : 0, wcLoss: dv ? dv.chances.loss : 0,
        divOpen: myTurn && !dv.note, divDone: !!(dv && dv.played),
        divLine: !dv ? '' : dv.played ? 'Played today. Your next division match unlocks at midnight. Until then, play online or against the AI as much as you like.' : dv.note ? dv.note : rFx2 ? 'Against ' + (rFx2.side === 0 ? rFx2.away : rFx2.home) + ', a real manager. Press ready: it starts when you both are, or it is played for you at the deadline.' : 'Your one division match for today. It counts for the ' + (cp && cp.league ? cp.league.name.split(' · ')[0] : 'division') + ' table. Online and AI matches don\'t.',
        ovDivSub: dv && dv.played ? 'Played today · next one at midnight' : 'Home · your one division match today', ovDivBtn: dv && dv.played ? 'Played today' : 'Play now',
        lastMatches: lastM.slice(0, 5),
        liveNow: liveL, liveCount: liveL.length === 1 ? '1 match' : liveL.length + ' matches',
        kickOff: () => {
          if (su.fixtureId && su.real) { REAL.api('/api/comps/ready', { fixtureId: su.fixtureId }).then(() => this.setState({ setupOpen: false, plMsg: 'Ready. The match starts as soon as your opponent is ready too.' }), (e) => this.setState({ plMsg: (e && e.message) || 'That did not work.' })); return; }
          const kind = su.div ? 'division' : su.tutorial ? 'tutorial' : 'quick';
          if (su.shootout) {
            const base = { ...buildCfg(), onEnd: null };
            REAL.api('/api/shootout/ai', { stake: su.stake }, { idem: true }).then((v) => this.realOpenShootout(v, v.matchId, base), (e) => this.setState({ setupOpen: false, plMsg: (e && e.message) || 'The shootout could not start.' }));
            return;
          }
          start({ kind, difficulty: kind === 'quick' ? diffName[s.diff] || 'Medium' : undefined, plan: s.plan, approach: s.tactic, words: s.suPress || undefined }, su.kind);
        },
        suSim: fxAct('/api/comps/simulate', (r) => 'Played without you: ' + (r && r.score ? r.score.join('–') : 'see the result in your recent matches') + '.'),
        suPing: fxAct('/api/comps/remind', () => 'Reminder sent. If they are not ready before the deadline, the match is played for both of you.'),
        suOnText: su.real && su.mgrStatus === 'Online' ? su.mgr + ' is ready and waiting for you' : '', suOffText: su.real && su.mgrStatus !== 'Online' ? su.mgr + ' has not pressed ready yet.' : '',
        suHasMgr: !!(su.real && su.mgrStatus === 'Online'), suOff: !!(su.real && su.mgrStatus !== 'Online'), suLive: !(su.real && su.mgrStatus !== 'Online'),
        leaveMatch: () => {
          const c = s.matchCfg, S = c && c.server;
          if (S && S.watch) REAL.api('/api/watch/stop', { id: S.id }).catch(() => {});
          else if (S && S.control && !S.replay) S.control({ t: 'leave' }).then(() => this.realLoad(), () => {});
          this.setState({ matchOn: false, plMsg: S && !S.watch && !S.replay ? (c.online ? 'You left the match. It counts as a 0–3 loss.' : 'You left. The rest of the match was played out without you; see the result below.') : '' });
        },
        leaveText: s.matchCfg && s.matchCfg.server && s.matchCfg.server.replay ? 'Close replay' : s.matchCfg && s.matchCfg.spectate ? 'Stop watching' : s.matchCfg && s.matchCfg.online ? 'Leave (counts as a loss)' : 'Leave match',
      };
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
