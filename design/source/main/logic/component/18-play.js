    // play
    const opSet = (kind, opp, sub, extra) => () => this.setState({ setupOpen: true, suStarted: false, suPress: null, simRes: null, setup: { kind, opp, sub, ...(extra || {}) } });
    const su = s.setup || { kind: '', opp: '', sub: '' };
    const kitClash = su.opp === 'Northside Rovers' ? false : su.opp === 'Coastline FC';
    const hexRgb = (h) => { const n = parseInt((h || '#888888').slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
    const near = (a, b) => { const x = hexRgb(a), y = hexRgb(b); return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]) < 90; };
    const PALETTE = [['#6E2C3A', '#F7F5F0'], ['#C9A75A', '#1A1A1A'], ['#2F6F73', '#F1E6CF'], ['#7FA7CF', '#1E2738'], ['#3B5E3A', '#E2CB95'], ['#B85C38', '#F7F5F0'], ['#5A4A8A', '#F1E6CF']];
    const oppKitOf = (club) => {
      const o = OPPONENTS.find((x) => x[1] === club && x[2]);
      const m = ALL_MANAGERS.find((x) => x.club === club);
      let c = o ? o[2] : m && m.badge ? [m.badge.c1, m.badge.c2] : PALETTE[[...club].reduce((a, ch) => a + ch.charCodeAt(0), 0) % PALETTE.length];
      return { c1: c[0], c2: c[1], trim: c[1] };
    };
    const kitPlain = (k) => ({ c1: k.c1, c2: k.c2, trim: k.trim });
    /* real managers in competitions must both be online; if not, the match is simulated */
    const suMgr = su.real ? (su.mgr ? { name: su.mgr, status: su.mgrStatus || 'Online' } : ALL_MANAGERS.find((x) => x.club === su.opp) || null) : null;
    const suOff = !!(suMgr && suMgr.status !== 'Online');
    const simulate = () => {
      const myOvr = Math.round(s.lineup.map((id) => PLAYERS.find((p) => p.id === id).ovr).reduce((a, b) => a + b, 0) / 4);
      const opp = 76 + ((su.opp.length * 7) % 5) - 2;
      const pois = (l) => { let k = 0, p = Math.exp(-l), c = p, u = Math.random(); while (u > c && k < 8) { k++; p *= l / k; c += p; } return k; };
      const lf = Math.max(0.4, 1.5 + (myOvr - opp) * 0.07 + (s.tactic === 'attack' ? 0.25 : s.tactic === 'bus' ? -0.35 : 0));
      const la = Math.max(0.4, 1.3 - (myOvr - opp) * 0.06 + (s.tactic === 'attack' ? 0.25 : s.tactic === 'bus' ? -0.4 : 0));
      const gf = pois(lf), ga = pois(la);
      let pens = null; if (su.pens && gf === ga) { pens = [3 + Math.round(Math.random() * 2), 0]; pens[1] = pens[0] + (Math.random() < 0.5 ? 1 : -1); if (pens[1] < 0) pens[1] = 4; }
      const win = pens ? pens[0] > pens[1] : gf > ga, draw = !pens && gf === ga;
      const reward = (win ? 80 : draw ? 40 : 20) - 10;
      const res = win ? 'W' : draw ? 'D' : 'L';
      const line = 'Simulated: ' + s.clubName + ' ' + gf + '–' + ga + ' ' + su.opp + (pens ? ' (pens ' + pens[0] + '–' + pens[1] + ')' : '') + '. Played with your lineup and ' + (FORMS.find((f) => f.key === s.formation) || { name: 'your' }).name + ' shape.';
      this.setState({ simRes: { line, res, reward }, balance: s.balance + reward, myResults: [{ res, opp: su.opp, score: gf + '-' + ga, kind: (su.div ? 'League' : 'Cup') + ' · sim', bg: RES_BG[res][0], fg: RES_BG[res][1], when: 'Just now' }, ...s.myResults], ...(su.div ? { divPlayed: true } : {}) });
    };
    const buildCfg = () => {
      const oppName = su.opp.startsWith('Fourside AI') ? 'Fourside AI' : su.opp;
      const ok = oppKitOf(oppName);
      const useAway = near(s.kits.home.c1, ok.c1);
      const myKit = kitPlain(useAway ? s.kits.away : s.kits.home);
      const players = placed.map((d) => ({ name: d.p.name, short: d.p.short, style: d.p.style, role: d.role, x: d.x, y: d.y, ovr: d.p.ovr, stats: d.p.stats }));
      const bench = PLAYERS.filter((p) => p.group === 'bench' && !p.injured && !s.lineup.includes(p.id)).map((p) => ({ name: p.name, short: p.short, style: p.style, role: p.pos === 'GK' ? 'GK' : p.pos, ovr: p.ovr, stats: p.stats }));
      const mgr = su.mgr || (ALL_MANAGERS.find((x) => x.club === oppName) || {}).name || '';
      return {
        kind: su.kind, online: !!su.online, pens: !!su.pens, tutorial: !!su.tutorial, mode: su.shootout ? 'shootout' : 'match', stake: su.stake || 0,
        approaches: s.ownA,
        home: { name: s.clubName, short: s.shortName, kit: myKit, gkKit: kitPlain(s.kits.gk), players, bench, manager: 'You', sliders: { ...s.sliders }, tactic: s.tactic, style: s.style, formName: s.ptitle || form.name, instr: (s.instr || []).slice(), marks: s.suMarksFor === s.setup ? { ...(s.suMarks || {}) } : {} },
        stadium: su.away ? null : { tier: s.stTier + 1, name: s.stadiumName, cap: CAPS[s.stTier], deco: s.ownDeco.map((d) => (d === 'banners' ? 'banner' : d)) },
        matchLook: { ...s.matchLook },
        away: { auto: true, name: oppName, short: oppName.split(' ').map((w) => w[0]).join('').slice(0, 3).toUpperCase(), level: su.level || 76, kit: ok, gkKit: { c1: '#C9A24A', c2: '#7A5E22', trim: '#141A26' }, manager: mgr },
        onEnd: (r) => this.setState((st) => ({ matchOn: false, balance: st.balance + r.reward, myResults: su.shootout ? st.myResults : [{ res: r.win ? 'W' : r.draw ? 'D' : 'L', opp: oppName, score: r.gf + '-' + r.ga, kind: su.div ? 'League' : su.online ? 'PvP' : su.pens ? 'Cup' : 'Friendly', bg: RES_BG[r.win ? 'W' : r.draw ? 'D' : 'L'][0], fg: RES_BG[r.win ? 'W' : r.draw ? 'D' : 'L'][1], when: 'Just now' }, ...st.myResults], plMsg: (su.shootout ? (r.win ? 'Shootout won ' : 'Shootout lost ') + r.gf + '–' + r.ga : 'Full time: ' + (r.win ? 'won ' : r.draw ? 'drew ' : 'lost ') + r.gf + '–' + r.ga + ' vs ' + oppName + (r.pens ? ' (pens ' + r.pens[0] + '–' + r.pens[1] + ')' : '')) + '. +' + r.reward + ' MW' + (r.motm ? '. Player of the match: ' + r.motm : '') + '.' + (r.sentOff && r.sentOff.length ? ' ' + r.sentOff.join(', ') + ' was sent off and is suspended for your next match.' : '') + (r.booked && r.booked.length ? ' Booked: ' + r.booked.join(', ') + ' (5 yellows in a career means a one-match ban).' : '') })),
      };
    };
    const watchCfg = (h, a, g1, g2, mn) => {
      const k1 = oppKitOf(h), k2 = oppKitOf(a);
      const away2 = near(k1.c1, k2.c1) ? { c1: k2.c2, c2: k2.c1, trim: k2.c1 } : k2;
      const ai = aiOf(h);
      return { kind: 'Watching live · ' + h + ' vs ' + a, spectate: true, demo: true, startMin: mn, startScore: [g1, g2], mode: 'match', home: { ...ai, kit: k1 }, away: { auto: true, name: a, level: 76, kit: away2, gkKit: { c1: '#C9A24A', c2: '#7A5E22', trim: '#141A26' } } };
    };
    const aiOf = (club) => ({ auto: true, name: club, level: 77, gkKit: { c1: '#3F7A5A', c2: '#2E4A3C', trim: '#F7F5F0' } });
    const DIFFS = [['easy', 'Easy'], ['medium', 'Medium'], ['hard', 'Hard']];
    const online = ALL_MANAGERS.filter((m) => m.status === 'Online');
    const frOnline = online.filter((m) => s.friends.includes(m.id));
    const pvpM = frOnline.find((m) => m.id === s.pvpWho) || frOnline[0] || null;
    const PRESS = [['respect', 'Show respect', 'You told them it would be a good game. '], ['confident', 'We will win', 'You told them you are winning this one. '], ['wind', 'Wind them up', 'You told them their keeper is nervous. Expect a fiery game. '], ['curse', 'Put a hex on them', 'You put a harmless hex on them. Pure banter. ']];
    const CHALL = [{ id: 'c1', m: ALL_MANAGERS[0], sub: 'Live PvP · stake 200 MW · expires in 12 min' }, { id: 'c2', m: ALL_MANAGERS[4], sub: 'Penalty shootout · stake 100 MW' }];
    const mm = (id) => ALL_MANAGERS.find((m) => m.id === id);
    const left = (exp) => Math.max(0, exp - s.now);
    const clock = (ms) => { const sec = Math.ceil(ms / 1000); return Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0'); };
    const chStatus = (c) => (c.status === 'waiting' && left(c.exp) <= 0 ? 'expired' : c.status);
    const setCh = (id, status, extra) => this.setState({ inbox: s.inbox.map((c) => (c.id === id ? { ...c, status } : c)), ...(extra || {}) });
    const joinCh = (c) => () => { if (chStatus(c) !== 'waiting') return; setCh(c.id, 'joined', { toastId: null, lobby: { mode: 'in', cid: c.id, mid: c.mid, kind: c.kind, stake: c.stake, exp: c.exp, joined: true, ended: '' }, now: Date.now() }); };
    const declineCh = (c) => () => setCh(c.id, 'declined', { toastId: s.toastId === c.id ? null : s.toastId });
    const CH_TEXT = { expired: 'Expired', declined: 'Declined', left: 'They left · expired', joined: 'In the lobby', played: 'Played' };
    const challenges = s.inbox.map((c) => { const m = mm(c.mid), st = chStatus(c), waiting = st === 'waiting'; return { name: m.name, club: m.club, badge: m.badge, uid: 'ch-' + c.id, sub: c.kind + ' · stake ' + c.stake + ' MW', live: waiting, timeText: waiting ? 'Waiting in the lobby · ' + clock(left(c.exp)) + ' left' : '', open: waiting, done: !waiting, result: CH_TEXT[st] || '', accept: joinCh(c), decline: declineCh(c) }; });
    const tc = s.inbox.find((c) => c.id === s.toastId);
    const tSt = tc ? chStatus(tc) : '';
    const tm = tc ? mm(tc.mid) : null;
    const toast = tc ? { name: tm.name, club: tm.club, badge: tm.badge, kind: tc.kind + ' · stake ' + tc.stake + ' MW', live: tSt === 'waiting', gone: tSt !== 'waiting', time: clock(left(tc.exp)), pct: Math.round((left(tc.exp) / 300000) * 100), endText: tSt === 'left' ? tm.name + ' left the lobby. The challenge expired.' : 'The challenge expired.', join: joinCh(tc), decline: declineCh(tc), hide: () => this.setState({ toastId: null }) } : null;
    const lb = s.lobby;
    const lbM = lb ? mm(lb.mid) : null;
    const lbLeft = lb ? left(lb.exp) : 0;
    const lbEnded = lb ? lb.ended || (lbLeft <= 0 ? 'expired' : '') : '';
    const endLobby = (why) => () => { const extra = lb.cid ? { inbox: s.inbox.map((c) => (c.id === lb.cid ? { ...c, status: why === 'left' ? 'left' : why === 'played' ? 'played' : 'expired' } : c)) } : {}; this.setState({ lobby: { ...lb, ended: why }, ...extra }); };
    const ENDED = { expired: 'Time ran out. The challenge expired and no MW was taken.', left: (lbM ? lbM.name : '') + ' left the lobby, so the challenge expired. No MW was taken.', cancel: 'You left the lobby, so your challenge expired. No MW was taken.', youleft: 'You left the lobby, so the challenge expired. No MW was taken.' };
    const lobbyUi = lb ? {
      lbOpen: true, lbName: lbM.name, lbClub: lbM.club, lbBadge: lbM.badge, lbKind: lb.kind + ' · stake ' + lb.stake + ' MW each',
      lbIn: lb.mode === 'in', lbOut: lb.mode === 'out', lbLive: !lbEnded, lbEnded: !!lbEnded && lbEnded !== 'played', lbEndText: ENDED[lbEnded] || '',
      lbClock: clock(lbLeft), lbPct: Math.round((lbLeft / 300000) * 100), lbBothIn: lb.joined, lbWaiting: !lb.joined,
      lbTheirState: lbEnded === 'left' ? 'Left' : lbEnded ? '—' : lb.mode === 'in' || lb.joined ? 'In the lobby' : 'Not joined yet', lbTheirDot: !lbEnded && (lb.mode === 'in' || lb.joined) ? '#9CCB9F' : '#7D879A', lbMyState: lbEnded === 'youleft' || lbEnded === 'cancel' ? 'Left' : lbEnded ? '—' : 'In the lobby', lbMyDot: lbEnded ? '#7D879A' : '#9CCB9F',
      lbHead: lb.mode === 'in' ? lbM.name + ' is waiting for you' : lb.joined ? lbM.name + ' joined. Ready when you are.' : 'Waiting for ' + lbM.name + ' to join',
      lbNote: lb.mode === 'in' ? 'You are both in the lobby. Start before the timer runs out. If ' + lbM.name + ' leaves, the challenge expires.' : 'Your challenge stays open for 5 minutes. If you leave this lobby, it expires.',
      lbStart: () => { if (lbEnded) return; const extra = lb.cid ? { inbox: s.inbox.map((c) => (c.id === lb.cid ? { ...c, status: 'played' } : c)) } : {}; this.setState({ lobby: null, ...extra, setupOpen: true, suStarted: false, suPress: null, setup: { kind: 'Live match · stake ' + lb.stake + ' MW', opp: lbM.club, sub: 'Against ' + lbM.name + ' · you both make the calls', online: true, mgr: lbM.name } }); },
      lbLeave: () => (lbEnded ? this.setState({ lobby: null }) : lb.mode === 'out' ? endLobby('cancel')() : endLobby('youleft')()),
      lbLeaveText: lbEnded ? 'Close' : lb.mode === 'out' ? 'Cancel challenge' : 'Leave lobby',
      lbSimJoin: () => this.setState({ lobby: { ...lb, joined: true } }), lbSimLeave: endLobby('left'), lbCanSimJoin: lb.mode === 'out' && !lb.joined && !lbEnded, lbCanSimLeave: !lbEnded,
    } : { lbOpen: false, lbBadge: null };
