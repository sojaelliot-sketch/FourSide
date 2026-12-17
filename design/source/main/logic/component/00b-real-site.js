  // ─── the real site: server data in, page in the address (#/club/squad), live updates ───
  // Only runs when REAL is set (the real /game page). The design file keeps its sample data.
  realMount() {
    // sample lists that the server replaces: nothing shows until the real ones arrive
    this.setState({ inbox: [], frIn: [], rNotes: [], rUnread: 0, ofCoins: '', ...this.realFromHash() });
    this._onHash = () => { const h = this.realFromHash(); if (h.stOpen) this.realSettings(); else if (h.page !== this.state.page || h.tab !== this.state.tab) this.setState({ ...h, mgrOpenId: null }); };
    window.addEventListener('hashchange', this._onHash);
    this._onNoMw = (ev) => this.setState({ noMw: { text: String((ev && ev.detail) || 'You don\'t have enough MW for that.') } });
    window.addEventListener('fs:nomw', this._onNoMw);
    this._offLive = REAL.live({
      coins: (e) => this.setState({ balance: e.coins }),
      notification: (e) => { this.setState({ rUnread: e.unread }); REAL.toast(e.notification.title); this.realInbox(); },
      announce: (e) => REAL.toast(e.text),
      resync: () => this.realLoad(),
      'challenge.incoming': (e) => { this.realChallenges(); this.setState({ rToast: e.challenge.id }); },
      'challenge.closed': (e) => { this.realChallenges(); if (this.state.rLobby && this.state.rLobby.id === e.id) this.setState({ rLobby: { ...this.state.rLobby, ended: e.status, why: e.why } }); },
      'challenge.accepted': (e) => this.realAccepted(e),
      // the other manager pressed Kick off: a proper alert with Play now (not just a toast)
      'final.call': (e) => { if (this.state.matchOn) return; const c = this.state.rCall; this.setState({ rCall: { ...(c && c.fixtureId === e.fixtureId ? c : {}), ...e, at: Date.now(), hidden: !!(this.state.setupOpen && this.state.setup && this.state.setup.fixtureId === e.fixtureId) } }); try { if (navigator.vibrate) navigator.vibrate([200, 80, 200]); } catch (x) { /* no vibration */ } if (window.FSfx) window.FSfx('final'); },
      'comps.ready': (e) => { if (e.final) { const c = this.state.rCall, su = this.state.setup; this.setState({ rCall: { ...(c && c.fixtureId === e.fixtureId ? c : { fixtureId: e.fixtureId, title: e.final, opp: e.from, side: su && su.fixtureId === e.fixtureId ? (/^Away/.test(su.sub || '') ? 1 : 0) : 0 }), oppReady: true, countAt: e.countAt, at: Date.now(), hidden: !!(this.state.setupOpen && su && su.fixtureId === e.fixtureId) } }); if (window.FSfx) window.FSfx('ready'); return; } this.setState({ rReady: { fixtureId: e.fixtureId, from: e.from || 'Your opponent', at: Date.now() } }); try { if (navigator.vibrate) navigator.vibrate([120, 60, 120]); } catch (x) { /* no vibration */ } this.realLoad(); },
      // a cup or tournament final is live: ask if they want to watch (not the two managers playing it)
      'ceremony.live': () => { this.realCer(); this.setState({ cerAsk: true }); if (window.FSfx) window.FSfx('final'); },
      'ceremony.chat': (e) => { const c = this.state.rCer; if (c && e.m && !(c.chat || []).some((x) => x.id === e.m.id)) this.setState({ rCer: { ...c, chat: [...(c.chat || []), e.m].slice(-200) } }); },
      'final.live': (e) => { const mine = this.state.clubName; if (e.home === mine || e.away === mine) return; this.setState({ rFinal: { ...e, at: Date.now() } }); REAL.api('/api/live-matches').then((d) => this.setState({ rLiveMatches: d.matches || [] }), () => {}); },
      'comps.go': (e) => { this.setState({ suAsk: this.state.suAsk ? { ...this.state.suAsk, go: e.from } : null }); REAL.toast((e.from || 'Your opponent') + ' pressed Play. Kick-off!'); },
      'market.sold': (e) => { REAL.toast(e.name + ' sold for ' + fmt(e.price) + ' MW'); if (this.state.page === 'transfers') this.realTf('sell'); },
      'offer.new': () => { REAL.api('/api/offers').then((d) => this.setState({ rOffers: d }), () => {}); },
      'offer.update': () => { this.realLoad(); if (this.state.page === 'transfers') this.realTf('sell'); },
      'auction.live': () => { if (this.state.page === 'lounge') this.realTf('lounge'); },
      'auction.bid': () => { if (this.state.page === 'lounge') this.realTf('lounge'); },
      'auction.end': () => { if (this.state.page === 'lounge') this.realTf('lounge'); this.realLoad(); },
      chat: (e) => { const c = this.state.rChat; if (c && c.room === e.room && !c.messages.some((m) => m.id === e.message.id)) this.setState({ rChat: { ...c, messages: [...c.messages, { ...e.message, mine: e.message.clubId === this.myClubId() }].slice(-60) } }); },
      'friend.request': () => this.realLg('friends'),
      'friend.accepted': () => { this.realLg('friends'); this.realMoney(); },
    });
    this._clock = setInterval(() => { const s = this.state; if ((s.rReady && Date.now() - s.rReady.at < 185000) || (s.suAsk && !s.suAsk.off && s.setupOpen)) this.setState({ rTick: Date.now() }); if (s.rReady && Date.now() - s.rReady.at >= 185000) this.setState({ rReady: null }); if (s.cerOpen) { this.setState({ rTick: Date.now() }); if ((this._tk || 0) % 4 === 0) this.realCer(); if (s.rCer && (s.rCer.status === 'done' || !s.rCer.script)) { this.setState({ cerOpen: false }); if (window.VoltaMusic && VoltaMusic.resume) VoltaMusic.resume(); } } if (s.rCall) { if (s.matchOn || (s.rCall.deadlineAt && Date.parse(s.rCall.deadlineAt) < Date.now())) this.setState({ rCall: null }); else this.setState({ rTick: Date.now() }); } if (s.rFinal) this.setState(Date.now() - s.rFinal.at > 240000 ? { rFinal: null } : { rTick: Date.now() }); this._tk = (this._tk || 0) + 1; if (this._tk % 5 === 0 && s.page === 'comps' && s.cpTab === 'bets' && !document.hidden) REAL.api('/api/comps/bets').then((d) => this.setState({ rCpBets: d }), () => {}); if (s.page === 'play' && !document.hidden && !s.matchOn && (this._tk % 15 === 0 || !s.rPlayCards)) this.realPlayCards(); if (s.rLobby || (s.rCh && s.rCh.incoming.length)) this.setState({ now: Date.now() }); }, 1000);
    this.realChallenges();
    this.realCer(true);
    this.realLoad().catch(() => {}).finally(() => document.documentElement.classList.remove('fs-loading'));
    this.realInbox();
    if (this.state.stOpen) this.realSettings();
  }
  // Settings: account, invite link, music, help, log out, retire the club
  realSettings() {
    this.setState({ stOpen: true, stMsg: '', stRetMsg: '' });
    Promise.all([REAL.api('/api/me'), REAL.api('/api/music').catch(() => null), REAL.api('/api/invites').catch(() => null)])
      .then(([me, mu, inv]) => this.setState({ rSet: { email: me.account ? me.account.email : '', music: mu ? mu.settings : null, inv } }), () => {});
  }
  // the first-time tour, once the page has drawn (and again from Settings)
  realTour() {
    const go = () => { if (!window.VoltaTour) return; this.setState({ page: 'club', tab: 'overview', stOpen: false }); setTimeout(() => window.VoltaTour.start(), 350); };
    if (document.documentElement.classList.contains('fs-loading')) setTimeout(go, 1200); else go();
  }
  realPlayCards() { if (this._pcBusy) return; this._pcBusy = true; REAL.api('/api/modes').then((d) => this.setState({ rModes: d }), () => {}); REAL.api('/api/comps/play').then((d) => { this._pcBusy = false; this.setState({ rPlayCards: d }); }, () => { this._pcBusy = false; this.setState({ rPlayCards: this.state.rPlayCards || { failed: true } }); }); }
  realUnmount() { window.removeEventListener('hashchange', this._onHash); if (this._offLive) this._offLive(); clearInterval(this._clock); }
  componentDidUpdate() {
    if (!REAL) return;
    const s = this.state, was = this._was || {};
    if (!!s.matchOn !== !!was.matchOn) document.documentElement.classList.toggle('fs-match', !!s.matchOn);
    if (window.FSfx && was.balance != null && s.balance > was.balance) window.FSfx('coin');
    if (window.FSfx && was.page && s.page !== was.page) window.FSfx('page');
    if (!!s.matchOn !== !!was.matchOn && window.VoltaMusic) { if (s.matchOn) VoltaMusic.hold && VoltaMusic.hold(); else VoltaMusic.resume && VoltaMusic.resume(); }
    this._was = { balance: s.balance, matchOn: s.matchOn, page: s.page, tab: s.tab, inboxOpen: s.inboxOpen, tfTab: s.tfTab, lgTab: s.lgTab, cpTab: s.cpTab, cpDiv: s.cpDiv, nwTab: s.nwTab, room: s.room, frQuery: s.frQuery, lbTab: s.lbTab, lbSort: s.lbSort, mgrOpenId: s.mgrOpenId, mkKey: [s.mkPos, s.mkRar, s.mkMax, s.mkSort].join('|'), mkQuery: s.mkQuery };
    if (was.page && (was.page !== s.page || was.tab !== s.tab)) {
      const h = '#/' + s.page + (s.page === 'club' ? '/' + s.tab : '');
      if (location.hash !== h) history.pushState(null, '', h);
      if (was.page !== s.page) window.scrollTo({ top: 0 });
    }
    if (was.page && !was.inboxOpen && s.inboxOpen) this.realInbox();
    this.realTfWatch(was);
    this.realAutosave();
    // man marking: load who you will face when the match setup opens
    const su2 = s.setup;
    if (!s.setupOpen && s.suAsk) this.setState({ suAsk: null });
    if (s.setupOpen && su2 && this._oppFor !== su2 && !su2.shootout && !su2.online && !su2.tutorial && !(su2.real && su2.fixtureId)) {
      this._oppFor = su2;
      const body = { kind: su2.div ? 'division' : 'quick', difficulty: { easy: 'Easy', medium: 'Medium', hard: 'Hard' }[s.diff] || 'Medium', plan: s.plan };
      this.setState({ rOpp: null });
      REAL.api('/api/match/opponent', body).then((d) => { if (this.state.setup === su2) this.setState({ rOpp: { data: d } }); }, () => {});
    }
  }
  realFromHash() {
    const [page, tab] = location.hash.replace(/^#\/?/, '').split('/');
    const PAGES = ['club', 'play', 'transfers', 'comps', 'news', 'lounge', 'leaders', 'plans'];
    const TABS = ['overview', 'squad', 'tactics', 'training', 'academy', 'contracts', 'stadium', 'money', 'identity', 'edit', 'kitEdit'];
    if (page === 'settings') return { page: 'club', tab: 'overview', stOpen: true };
    if (!PAGES.includes(page)) return { page: 'club', tab: 'overview' };
    return page === 'club' ? { page, tab: TABS.includes(tab) ? tab : 'overview' } : { page };
  }
  // ─── Transfers and the Lounge's Auctions and Offers: what the market server has ───
  realTfWatch(was) {
    const s = this.state;
    if (s.mgrOpenId && s.mgrOpenId !== was.mgrOpenId) this.realProfile(s.mgrOpenId === 'me' ? this.myClubId() : s.mgrOpenId, true);
    if (s.page === 'leaders') {
      if (was.page !== s.page || was.lbTab !== s.lbTab || was.lbSort !== s.lbSort) this.realLb();
      return;
    }
    if (s.page === 'plans') {
      if (was.page !== s.page) REAL.api('/api/pay/shop').then((d) => this.setState({ rPay: d }), () => {});
      return;
    }
    if (s.page === 'lounge') {
      if (was.page !== s.page || was.lgTab !== s.lgTab) this.realLg(s.lgTab);
      else if (s.lgTab === 'chat' && was.room !== s.room) this.realLg('chat');
      else if (s.lgTab === 'friends' && was.frQuery !== s.frQuery) { clearTimeout(this._frT); this._frT = setTimeout(() => this.realLg('search'), 350); }
    }
    if (s.page === 'news') {
      if (was.page !== s.page || was.nwTab !== s.nwTab) this.realNews();
      return;
    }
    if (s.page === 'comps') {
      if (was.page !== s.page || was.cpTab !== s.cpTab || was.cpDiv !== s.cpDiv) this.realCp();
      return;
    }
    if (s.page !== 'transfers' && s.page !== 'lounge') return;
    const opened = was.page !== s.page;
    if (s.page === 'transfers') {
      if (opened) this.realTf();
      else if (was.tfTab !== s.tfTab) this.realTf(s.tfTab);
      else if (was.mkKey !== [s.mkPos, s.mkRar, s.mkMax, s.mkSort].join('|')) this.realTf('market');
      else if (was.mkQuery !== s.mkQuery) { clearTimeout(this._mkT); this._mkT = setTimeout(() => this.realTf('market'), 350); }
    } else if (opened || was.lgTab !== s.lgTab) this.realTf('lounge');
  }
  realTf(what) {
    const s = this.state, all = !what;
    const get = (k, path) => REAL.api(path).then((d) => this.setState({ [k]: d }), () => {});
    const q = new URLSearchParams({ q: s.mkQuery.trim(), pos: s.mkPos === 'all' ? '' : s.mkPos, rarity: s.mkRar === 'all' ? '' : s.mkRar, max: s.mkMax || '', sort: s.mkSort }).toString();
    const out = [];
    if (all || what === 'market') out.push(get('rMk', '/api/market?' + q), get('rWatch', '/api/market/watchlist'), get('rAgent', '/api/agent'));
    if (all || what === 'sell' || what === 'market') out.push(get('rSell', '/api/market/sell'));
    if (all || what === 'packs') out.push(get('rPacks', '/api/packs'));
    if (all || what === 'deadline') out.push(get('rDl', '/api/market/deadline'));
    if (all || what === 'shop') out.push(get('rShop', '/api/shop'));
    if (what === 'lounge') {
      out.push(get('rAuc', '/api/auctions'), get('rOffers', '/api/offers'));
      if (!s.rMgrs) out.push(get('rMgrs', '/api/managers'));
    }
    return Promise.all(out);
  }
  realNews() {
    const t = this.state.nwTab;
    return REAL.api('/api/news?tab=' + (t === 'new' || t === 'mine' ? t : 'top')).then((d) => this.setState({ rNews: d }), () => {});
  }
  realReplies(postId) {
    REAL.api('/api/news/replies?postId=' + encodeURIComponent(postId)).then((d) => this.setState({ rReplies: { ...(this.state.rReplies || {}), [postId]: d.replies } }), () => {});
  }
  // the Ballon d'Or night: what we may see of it, and the server's clock (everyone sees the same moment)
  realCer(first) {
    const t0 = Date.now();
    REAL.api('/api/ceremony').then((d) => { const off = d.serverNow ? Date.parse(d.serverNow) - (t0 + Date.now()) / 2 : 0; this.setState({ rCer: d, rCerOff: off, ...(first && d.invited && d.status === 'live' ? { cerAsk: true } : {}) }); }, () => {});
  }
  realCp() {
    const s = this.state, get = (k, path) => REAL.api(path).then((d) => this.setState({ [k]: d }), () => {});
    const my = s.realComps ? s.realComps.myTier : null;
    REAL.api('/api/comps').then((d) => this.setState({ realComps: d }), () => {});
    if (my && s.cpDiv !== my) get('rCpView', '/api/comps?tier=' + s.cpDiv);
    const tab = { cup: ['rCpCup', '/api/comps/cup'], tourn: ['rCpTourn', '/api/comps/tournaments'], bets: ['rCpBets', '/api/comps/bets'], awards: ['rCpAwards', '/api/comps/awards'], honours: ['rCpHon', '/api/comps/honours'] }[s.cpTab];
    if (tab) get(tab[0], tab[1]);
    if (s.cpTab === 'awards') this.realCer();
    if (s.cpTab === 'honours' || s.cpTab === 'cup') get('rCpCup', '/api/comps/cup');
  }
  // Study opponent: a real manager's club by name, else today's division opponent
  realStudy(club, retry) {
    const s = this.state, mg = (s.rMgrs ? s.rMgrs.managers : []).find((m) => m.club === club) || (s.rFriends || []).find((f) => f.name === club);
    this.setState({ studyOpp: club || 'your opponent', rStudy: { busy: true } });
    // study exactly the side that was tapped: a manager's club, the quick-match side on offer, or by its name
    const ro = s.rOpp && s.rOpp.data, quick = club === 'Fourside AI' || (ro && ro.name === club && s.setup && !s.setup.div);
    const body = mg && mg.clubId ? { clubId: mg.clubId } : quick ? { quick: true } : club && club !== 'your opponent' ? { clubName: club } : {};
    REAL.api('/api/study', body, { idem: true }).then((r) => { this.setState({ rStudy: r, studyOpp: r.analysis ? r.analysis.club : club }); this.realLoad(); },
      (e) => this.setState({ rStudy: e.code === 'limit' || /reports for today/.test(e.message) ? { locked: true, msg: e.message } : null, ...(e.code === 'limit' || /reports for today/.test(e.message) ? {} : { studyOpp: null, plMsg: e.message }) }));
  }
  myClubId() { const m = this.state.realMe; return m && m.club ? m.club.id : null; }
  // the Lounge's chat rooms, managers, friends and groups
  realLg(what) {
    const s = this.state, get = (k, path) => REAL.api(path).then((d) => this.setState({ [k]: d }), () => {});
    if (what === 'chat') { get('rRooms', '/api/lounge/rooms'); return get('rChat', '/api/lounge/chat?room=' + encodeURIComponent(s.room || 'general')); }
    if (what === 'managers') return get('rMgrs', '/api/managers');
    if (what === 'search') return s.frQuery.trim().length < 2 ? this.setState({ rFrSearch: null }) : get('rFrSearch', '/api/friends/search?q=' + encodeURIComponent(s.frQuery.trim()));
    if (what === 'friends') { get('rMgrs', '/api/managers'); return REAL.api('/api/friends').then((d) => this.setState({ rFr: d, rFriends: d.friends, frIn: d.incoming.map((x) => x.id) }), () => {}); }
    if (what === 'groups') { this.realLg('friends'); return get('rGroups', '/api/groups'); }
  }
  realLb() {
    const s = this.state, kind = s.lbTab === 'players' ? 'players' : 'managers';
    return REAL.api('/api/leaderboard?kind=' + kind + '&by=' + encodeURIComponent(s.lbSort || '')).then((d) => this.setState({ rLb: d }), () => {});
  }
  realProfile(clubId, fresh) {
    if (!clubId || (!fresh && (this.state.rProf || {})[clubId])) return;
    REAL.api('/api/profile?clubId=' + encodeURIComponent(clubId)).then((d) => this.setState({ rProf: { ...(this.state.rProf || {}), [clubId]: d } }), () => {});
  }
  // a market action: the server's answer, then fresh market lists and coins
  tfDo(path, body, ok, what, msgKey) {
    return REAL.api(path, body || {}, { idem: true }).then((r) => { if (ok) ok(r); this.realTf(what); this.realLoad(); return r; })
      .catch((e) => { this.setState({ [msgKey || 'tfMsg']: e.message }); this.realTf(what); return null; });
  }
  // your club, plan, coins and the hero's chips
  async realLoad() {
    const [me, comps, cl, play, offers] = await Promise.all([REAL.api('/api/me'), REAL.api('/api/comps').catch(() => null), REAL.api('/api/club').catch(() => null), REAL.api('/api/play').catch(() => null), REAL.api('/api/offers').catch(() => null)]);
    if (!me || !me.club) return;
    if (me.account && !me.account.tourDone && !this._tourAsked) { this._tourAsked = true; setTimeout(() => this.realTour(), 900); }
    if (cl) this.realClub(cl, play);
    if (play && play.liveMatch && !this.state.matchOn && !this.resumed) { this.resumed = true; this.realResume(play.liveMatch); }
    if (offers) this.setState({ rOffers: offers });
    this.realMoney();
    REAL.api('/api/live-matches').then((d) => this.setState({ rLiveMatches: d.matches || [] }), () => {});
    REAL.api('/api/replays/featured').then((d) => this.setState({ rFeatured: d.replays || [] }), () => {});
    document.documentElement.classList.remove('fs-loading');
    const c = me.club, ground = cl && cl.ground ? cl.ground.name : c.stadium, ord = (n) => n + ([, 'st', 'nd', 'rd'][(n % 100 >> 3 ^ 1) && n % 10] || 'th');
    const row = comps && comps.league && comps.league.table ? comps.league.table.find((r) => r.you) : null;
    const heroChips = [
      c.short,
      row ? comps.league.name.split(' · ')[0] + ' · ' + ord(row.pos) : null,
      'Manager rating ' + fmt(c.mmr || 0),
      ground,
      comps && comps.season ? 'Season ' + comps.season + ' · Matchday ' + comps.matchday : null,
      (() => { const rc = this.state.rCer; if (!rc) return null; const at = Date.parse(rc.status === 'voting' || rc.status === 'live' ? rc.startAt : rc.nextAt), d = Math.ceil((at - Date.now()) / 86400000); return rc.status === 'live' ? "Ballon d'Or night · live now" : d > 1 ? "Ballon d'Or in " + d + ' days' : d === 1 ? "Ballon d'Or tomorrow" : "Ballon d'Or tonight"; })(),
    ].filter(Boolean).map((t) => ({ t }));
    const badge = c.badge ? REAL.badgeIn(c.badge, START_BADGE) : { ...START_BADGE, letters: (c.short || c.name).slice(0, 3).toUpperCase(), emblem: 'none', stars: 0, ribbon: false };
    if (comps && !this._cpInit) { this._cpInit = true; this.setState({ cpDiv: comps.myTier || 4, cpMd: comps.matchday || 1 }); }
    this.setState({ realMe: me, realComps: comps, clubName: c.name, shortName: c.short || c.name.slice(0, 3).toUpperCase(), balance: c.coins, subTier: c.plan || 0, stadiumName: ground, ...(this.state.renaming ? {} : { stDraft: ground }), badge, heroChips, rUnread: me.unread || 0 });
  }
  // My Club from the server: players in the page's shape, lineup, plans, daily, missions, squads
  realTheme(key) {
    const t = key && key !== 'classic' ? key : null;
    if (t) document.documentElement.dataset.theme = t; else delete document.documentElement.dataset.theme;
    try { localStorage.setItem('fs.theme', key || 'classic'); } catch (e) { /* private mode */ }
  }
  realClub(cl, play) {
    if (cl.luxuryPct) REAL.luxPct = cl.luxuryPct;
    if (cl.theme) this.realTheme(cl.theme);
    if (cl.themes) this.setState({ rThemes: cl.themes, rTheme: cl.theme || 'classic' });
    const s = this.state, L = cl.lineup, t = Date.now();
    const start = [L.gk, ...L.outfield].filter(Boolean);
    const ROLE = { goalkeeper: 'Keeper', defender: 'Defender', midfielder: 'Midfielder', forward: 'Forward' };
    const cap = (k) => (k ? k[0].toUpperCase() + k.slice(1) : '');
    const rPlayers = cl.players.map((p) => {
      const injMs = p.injuredUntil ? Date.parse(p.injuredUntil) - t : 0, insMs = p.insuredUntil ? Date.parse(p.insuredUntil) - t : 0, ab = p.abilities || {};
      const ps = ab.playstyles || [];
      return { id: p.id, name: p.name, short: p.short || p.name.split(' ').pop(), pos: p.pos, rarity: p.rarity, ovr: p.ovr, lv: p.level, age: p.age, fit: Math.round(p.condition), form: p.form === 'Normal' ? 'Average' : p.form, mood: p.mood, seasons: p.contract ? p.contract.seasons : 0, wage: p.contract ? p.contract.wage : 0, value: fmt(p.value), style: ps[0] ? ps[0].name : ROLE[p.role] || p.pos, injured: injMs > 0, injDays: injMs > 0 ? Math.ceil(injMs / 86400000) : 0, suspended: p.suspended || 0, insured: insMs > 0, insuredUntil: insMs > 0 ? p.insuredUntil : null, stats: Object.entries(p.stats).map(([k, v]) => [cap(k), v]), best: cap(p.nextStat), xp: p.xp, xpNext: p.xpNext, playstyles: ps, traits: ab.traits || [], morale: p.morale, trainedToday: p.trainedToday, trainCost: p.trainCost, eliteCost: p.eliteCost, renewFee: p.renewFee, wageNext: p.wageNext, inDeal: !!p.inDeal };
    });
    const toPlan = (x) => (x ? { formation: x.shape ? 'mine' : x.formation, tactic: x.approach, style: x.style, sliders: { ...BASE_SLIDERS, ...x.sliders }, pos: {}, instr: x.instr || [], ptitle: x.title || '' } : null);
    const plans = {}; for (const k of ['A', 'B', 'C']) if (cl.plans[k]) plans[k] = toPlan(cl.plans[k]);
    const letter = cl.activePlan || 'A', cur = plans[letter] || toPlan(cl.plans.A) || BASE_PLAN;
    const withShape = Object.values(cl.plans).find((x) => x && x.shape);
    const owns = (kind, it) => it.price === 0 || !!cl.owned[kind + ':' + it.key];
    const tried = {}; (cl.plan.tried || []).forEach((k) => { tried[k] = true; });
    if (tried.advancedBadgeKit) { tried.badge = true; tried.kit = true; }
    const sel = rPlayers.some((p) => p.id === s.sel) ? s.sel : start[1] || start[0];
    const spare = (rPlayers.find((p) => !start.includes(p.id)) || rPlayers[0] || {}).id;
    const fix = (k) => (rPlayers.some((p) => p.id === s[k]) ? {} : { [k]: spare });
    const keep = { lineup: start, captain: L.captain, pk: L.pkTaker || null, fk: L.fkTaker || null };
    const pend = this._rPend || {};
    const myShape = withShape ? { key: 'mine', name: 'My formation', about: 'Your own shape, saved from the pitch.', price: 0, fx: [0, 0, 0], spots: withShape.shape, base: withShape.formation } : s.myShape;
    this._rSaved = { lineup: pend.line ? this._rSaved.lineup : JSON.stringify(keep), plan: pend.plan ? this._rSaved.plan : this.realPlanKeys({ ...cur, plan: letter, plans, myShape }) };
    this.setState({
      ...fix('sellSel'), ...fix('aucPick'), ...fix('mcMineSel'),
      kits: cl.kits ? { home: { ...KIT_DEFAULTS.home, ...cl.kits.home }, away: { ...KIT_DEFAULTS.away, ...cl.kits.away }, gk: { ...KIT_DEFAULTS.gk, ...cl.kits.gk } } : s.kits,
      badgeChanges: cl.club.badgeChanges || 0, rRenames: cl.club.renames || 0, rFreeRename: !!cl.club.freeRename,
      // stadium
      stTier: cl.ground.tier, ...(s.rClub ? {} : { viewTier: cl.ground.tier }), stadiumName: cl.ground.name, ...(s.renaming ? {} : { stDraft: cl.ground.name }),
      ownDeco: cl.ground.decos || [], pitch: cl.ground.pitch || 'stripes', ownPitch: (cl.ground.pitches || []).filter((x) => x.owned).map((x) => x.key),
      seat: cl.ground.seatStyle || 'standard', ownSeat: ['standard', ...['club', 'cream'].filter((k) => cl.owned['seat:' + k])],
      ...(this._rUltT ? {} : { ultras: cl.ground.ultras ? { name: cl.ground.ultras.name, c1: cl.ground.ultras.colours[0], c2: cl.ground.ultras.colours[1] || cl.ground.ultras.colours[0], size: cl.ground.ultras.size === 'big' ? 'large' : cl.ground.ultras.size, tifo: cl.ground.ultras.tifo || 'stripes' } : { ...s.ultras, name: (cl.club.short || cl.club.name.split(' ')[0]) + ' Ultras' } }),
      rClub: cl, rPlay: play, rPlayers, rTeam: cl.team, rToday: cl.today, sel,
      ...(pend.line ? {} : { lineup: start, rBench: L.bench || [], rCaptain: L.captain, rPk: L.pkTaker || null, rFk: L.fkTaker || null }),
      ...(pend.plan ? {} : { plan: letter, plans, ...cur }),
      myShape,
      ownF: FORMS.filter((f) => owns('formation', f)).map((f) => f.key), ownA: APPROACHES.filter((f) => owns('approach', f)).map((f) => f.key), ownS: STYLES.filter((f) => owns('style', f)).map((f) => f.key),
      sqSlots: cl.squads.slots, sqActive: cl.squads.active, rSquadNames: cl.squads.list.map((q) => q.name), subTier: cl.plan.tier, tried,
      streak: { n: cl.daily.streak.n, last: cl.daily.streak.last, best: cl.daily.streak.best, offset: 0 }, inv: { ...s.inv, streak: cl.daily.savers || 0, reroll: (cl.inventory && cl.inventory.rerolls) || 0 },
      rDaily: cl.daily, rMissions: cl.missions, rHustleNext: cl.hustle && cl.hustle.next ? Date.parse(cl.hustle.next) : 0,
      rSpinsLeft: cl.daily.spinsLeft, spinWon: cl.daily.spinsLeft > 0 ? s.spinWon || null : s.spinWon && s.spinWon.i >= 0 ? s.spinWon : { i: -1, label: "today's spin", note: '', jackpot: false },
      divPlayed: play ? play.division.played : s.divPlayed, done: { ...s.done, daily: !cl.daily.canClaim, hustle: (cl.hustle && cl.hustle.next && Date.parse(cl.hustle.next) > t) || false },
    });
  }
  // what the server has for the lineup and plans: changes on the page are saved a moment after you stop
  realPlanKey(x, myShape) {
    const mine = x.formation === 'mine' && myShape;
    return JSON.stringify({ formation: mine ? myShape.base || '1-1-1' : x.formation, approach: x.tactic, style: x.style, sliders: x.sliders, shape: mine ? myShape.spots : undefined, instr: x.instr && x.instr.length ? x.instr : undefined, title: x.ptitle ? x.ptitle.trim() || undefined : undefined });
  }
  realPlanKeys(s) {
    const keys = {};
    for (const k of ['A', 'B', 'C']) { const x = k === s.plan ? s : s.plans[k]; if (x) keys[k] = this.realPlanKey(x, s.myShape); }
    return { active: s.plan, keys };
  }
  realBench(s) {
    const out = (s.rPlayers || []).filter((p) => !s.lineup.includes(p.id));
    const was = s.rBench || [];
    return out.sort((a, b) => (was.includes(a.id) ? was.indexOf(a.id) : 99) - (was.includes(b.id) ? was.indexOf(b.id) : 99) || b.ovr - a.ovr).slice(0, 4).map((p) => p.id);
  }
  realAutosave() {
    const s = this.state;
    if (!s.rPlayers || !this._rSaved) return;
    const captain = s.lineup.includes(s.rCaptain) ? s.rCaptain : s.lineup[1];
    const outF = s.lineup.slice(1), pkT = outF.includes(s.rPk) ? s.rPk : null, fkT = outF.includes(s.rFk) ? s.rFk : null;
    const lk = JSON.stringify({ lineup: s.lineup, captain, pk: pkT, fk: fkT });
    if (lk !== this._rSaved.lineup) {
      clearTimeout(this._rLineT);
      this._rPend = { ...this._rPend, line: true };
      this._rLineT = setTimeout(this._rLineFn = () => {
        this._rPend.line = false;
        const st = this.state, bench = this.realBench(st);
        this._rSaved.lineup = lk;
        REAL.api('/api/club/lineup', { lineup: { gk: st.lineup[0], outfield: st.lineup.slice(1), bench, captain, pkTaker: pkT, fkTaker: fkT } })
          .then(() => this.setState({ rBench: bench, rCaptain: captain, rPk: pkT, rFk: fkT }))
          .catch((e) => { REAL.toast(e.message); this.realLoad(); });
      }, 700);
    }
    const pk = this.realPlanKeys(s), was = this._rSaved.plan;
    if (JSON.stringify(pk) !== JSON.stringify(was)) {
      clearTimeout(this._rPlanT);
      this._rPend = { ...this._rPend, plan: true };
      this._rPlanT = setTimeout(this._rPlanFn = async () => {
        this._rPend.plan = false;
        const now = this.realPlanKeys(this.state), before = this._rSaved.plan;
        this._rSaved.plan = now;
        try {
          for (const k of Object.keys(now.keys)) if (now.keys[k] !== before.keys[k]) await REAL.api('/api/club/plan', { slot: k, plan: JSON.parse(now.keys[k]) });
          if (now.active !== before.active) await REAL.api('/api/club/plan/use', { slot: now.active });
        } catch (e) { this.setState({ tacMsg: e.message }); this.realLoad(); }
      }, 800);
    }
  }
  // buy a formation, approach or play style from the shop
  realBuyTactic(kind, item, ownKey, setKey) {
    REAL.api('/api/shop/buy', { item: kind + ':' + item.key }, { idem: true })
      .then((r) => { const st = this.state; this.setState({ [ownKey]: [...st[ownKey], item.key], [setKey]: item.key, tacMsg: 'Unlocked ' + item.name + ' for ' + fmt(r.price) + ' MW. It is yours for good.', ...(setKey === 'formation' ? { pos: {} } : {}) }); })
      .catch((e) => this.setState({ tacMsg: e.message }));
  }
  realDo(path, body, ok, opts) {
    return REAL.api(path, body || {}, opts).then((r) => { if (ok) ok(r); this.realLoad(); return r; }).catch((e) => { REAL.toast(e.message); return null; });
  }
  // finances, savings, loans, chant, achievements, trophies, Hall of Fame, friends (for sending and lending)
  async realMoney() {
    const [life, fin, fr] = await Promise.all([REAL.api('/api/club/life').catch(() => null), REAL.api('/api/club/finances').catch(() => null), REAL.api('/api/friends').catch(() => null)]);
    this.setState({ rLife: life, rFin: fin, rFriends: fr ? fr.friends : [], frIn: fr ? fr.incoming.map((x) => x.id) : [] });
  }
  // the inbox: your notifications from the server
  // ─── matches: the server plays them; MatchView plays the same engine in step with it ───
  realMatchCfg(view, { label, watch = false, replay = null } = {}) {
    const s = this.state, id = view.matchId || view.id;
    const look = { ...s.matchLook };
    const stadium = watch || replay ? null : { tier: s.stTier + 1, name: s.stadiumName, cap: CAPS[s.stTier], deco: s.ownDeco.map((d) => (d === 'banners' ? 'banner' : d)) };
    const server = replay
      ? { replay: true, cfg: replay.cfg, seed: replay.seed, inputs: replay.inputs, step: 0, side: 0, speed: 1 }
      : { ...view, id, watch, control: (b) => REAL.api('/api/match/control', { id, ...b }),
          on: (fn) => REAL.live({ 'match.frame': (e) => e.id === id && fn(e), 'match.end': (e) => e.id === id && fn(e), 'match.halftime': (e) => e.id === id && fn(e), 'match.ready': (e) => e.id === id && fn(e), 'match.paused': (e) => e.id === id && fn(e) }) };
    if (replay) server.step = Infinity;
    return {
      kind: label || (view.cfg && view.cfg.kind) || 'Match', online: !!view.online, final: view.final || null, spectate: !!(watch || replay), stadium, matchLook: look, server,
      onEnd: (r) => { this.setState({ matchOn: false, plMsg: r && r.server ? (r.win ? 'You won ' : r.draw ? 'A draw, ' : 'You lost ') + r.gf + '–' + r.ga + '. +' + r.reward + ' MW' + (r.motm ? ' · player of the match: ' + r.motm : '') + '.' : '' }); this.realLoad(); },
    };
  }
  realOpenMatch(view, opts) {
    if (!view || view.status === 'done') { this.setState({ plMsg: 'That match has finished. See it in your recent matches.' }); this.realLoad(); return; }
    this.setState((st) => ({ upsell: null, setupOpen: false, matchOn: true, matchN: st.matchN + 1, matchCfg: this.realMatchCfg(view, opts) }));
  }
  async realResume(id) {
    const v = await REAL.api('/api/match/live?id=' + encodeURIComponent(id)).catch(() => null);
    if (v) this.realOpenMatch({ ...v, matchId: id }, { label: v.cfg ? v.cfg.kind : 'Your match' });
  }
  // ─── challenges between friends: the lobby, then the match or shootout starts for both pages ───
  async realChallenges() {
    const d = await REAL.api('/api/challenges').catch(() => null);
    if (d) this.setState({ rCh: d, now: Date.now() });
  }
  async realAccepted(e) {
    this.setState({ rLobby: null, rToast: null, page: 'play' });
    this.realChallenges();
    if (e.mode === 'shootout') { const v = await REAL.api('/api/shootout?id=' + encodeURIComponent(e.matchId)).catch(() => null); if (v) this.realOpenShootout(v, e.matchId); return; }
    const v = await REAL.api('/api/match/live?id=' + encodeURIComponent(e.matchId)).catch(() => null);
    if (v) this.realOpenMatch({ ...v, matchId: e.matchId, kickoffInMs: e.kickoffInMs != null ? e.kickoffInMs : v.kickoffInMs }, { label: 'Live match · ' + (v.cfg ? v.cfg.home.name + ' vs ' + v.cfg.away.name : '') });
  }
  /* a shootout played on the server, shown in the 2.5D shootout screen */
  realOpenShootout(v, id, base) {
    const side = Math.max(0, v.side || 0), names = v.names || ['You', 'Them'];
    const cfg = base || this.realShootCfg(names[1 - side], v.stake);
    cfg.firstTurn = side === 0 ? 0 : 1;
    cfg.soServer = { id, side, pick: (spot) => REAL.api('/api/shootout/pick', { id, spot }).catch((er) => REAL.toast(er.message)),
      on: (fn) => REAL.live({ 'shootout.kick': (e) => e.id === id && fn({ ...e, kick: { ...e.kick, side: e.kick.side === side ? 0 : 1 } }), 'shootout.end': (e) => e.id === id && fn(e) }) };
    cfg.onEnd = () => { this.setState({ matchOn: false }); this.realLoad(); };
    this.setState((st) => ({ upsell: null, setupOpen: false, matchOn: true, matchN: st.matchN + 1, matchCfg: cfg }));
  }
  async realInbox() {
    const d = await REAL.api('/api/inbox').catch(() => null);
    if (d) this.setState({ rNotes: d.items, rUnread: d.items.filter((n) => !n.read).length });
  }
  realOpenNote(n) {
    if (!n.read) REAL.api('/api/inbox/read', { ids: [n.id] }).then((r) => this.setState({ rUnread: r.unread })).catch(() => {});
    this.setState({ rNotes: this.state.rNotes.map((x) => (x.id === n.id ? { ...x, read: true } : x)) });
    const to = REAL.route(n.link);
    if (to && to.href) { location.href = to.href; return; }
    this.setState({ inboxOpen: false, ...(to || {}) });
  }
  realReadAll() {
    REAL.api('/api/inbox/read', { all: true }).then((r) => this.setState({ rUnread: r.unread })).catch((e) => REAL.toast(e.message));
    this.setState({ rNotes: this.state.rNotes.map((x) => ({ ...x, read: true })) });
  }
