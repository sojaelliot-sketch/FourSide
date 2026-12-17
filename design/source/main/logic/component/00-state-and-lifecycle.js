class Component extends DCLogic {
  constructor(props) {
    super(props);
    this.state = { sqSlots: 1, sqActive: 0, sqSaved: {}, sqMsg: '', ownBalls: ['classic'], ownCels: ['classic'], streak: { n: 0, last: '', best: 0, offset: 0 }, streakOpen: false, streakMsg: '', inboxOpen: false, inTab: 'all', notesRead: {}, grpsOther: [], grpXfer: null, legendFreeGrp: false, simRes: null, subTier: 0, tried: {}, upsell: null, studyUsed: [], studyExtra: 0, studyOpp: null, previewOpp: null, inv: { spin: 0, reroll: 0, streak: 0, slot: 0, chem: 0, pep: 0 }, shopCat: 'Boosts', shopFor: null, shopMsg: '', boosted: {}, matchLook: { ball: 'classic', pitch: 'classic', trail: 'soft', celebrate: 'classic' }, myResults: [], matchOn: false, matchCfg: null, matchN: 0, grp: null, grpDraft: { name: '', tag: '', c1: '#2F4B8A', emblem: 'star', open: true }, grpTab: 'members', grpMsg: '', grpJoinReq: {}, gbOpp: 'g2', gbSize: 4, gbStake: 1000, gbSent: [], grpInvited: {}, grpLeague: false, repOpen: {}, repDraft: {}, repMine: {}, slip: [], stake: 100, myBets: [{ id: 'b0', label: 'Coastline FC to win Division 1', odds: 2.1, stake: 200, status: 'open' }, { id: 'b1', label: 'Lagos Lions beat Kestrel Town', odds: 1.8, stake: 100, status: 'won' }, { id: 'b2', label: 'Over 2.5 goals · Eko City vs Port City', odds: 1.9, stake: 150, status: 'lost' }], betMsg: '', betLimit: 5000, nwTab: 'top', nwDraft: '', nwPoll: false, nwOpts: ['', ''], nwPosts: [], hyped: {}, votes: {}, nwMsg: '', cpTab: 'division', cpDiv: 2, cpMd: 6, tnJoined: {}, tnRemind: false, tnHost: 8, cpMsg: '', frQuery: '', friends: ['m1', 'm2', 'm5', 'm3', 'm7'], frSent: {}, frIn: ['m10', 'm8'], frMsg: '', tfTab: 'market', mkPos: 'all', mkRar: 'all', mkMax: 0, mkQuery: '', mkSort: 'new', bought: [], watch: { k3: true }, buyId: null, tfMsg: '', agentDone: '', packRes: null, sellSel: 'p5', sellRatio: 1, listings: [{ id: 'l0', pid: 'p6', price: 1450, left: '17h left', views: 23 }], soldQ: [], page: 'club', divPlayed: false, spinOpen: false, spinning: false, wheelRot: 0, spinWon: null, missionsOpen: false, now: Date.now(), inbox: [{ id: 'c1', mid: 'm1', kind: 'Live match', stake: 200, exp: Date.now() + 200000, status: 'waiting' }, { id: 'c2', mid: 'm7', kind: 'Penalty shootout', stake: 100, exp: Date.now() + 255000, status: 'waiting' }], toastId: null, lobby: null, setupOpen: false, setup: null, suStarted: false, suPress: null, diff: 'medium', pvpWho: 'm1', penStake: 100, studyOpen: false, plMsg: '', chState: {}, derby: null,  lbTab: 'managers', lbSort: 'rating', mcTab: 'history', tab: 'overview', sel: 'p4', ...BASE_PLAN, pk: true, lineup: ['p1', 'p2', 'p3', 'p4'], plan: 'A', plans: {}, drag: null, tapSel: null, ownF: ['1-1-1', '2-1', '1-2', '0-3-0', '3-0', '0-3'], ownS: ['press', 'counter', 'possession', 'direct', 'compact'], ownA: ['attack', 'balanced', 'bus'], fFilter: 'all', sFilter: 'all', tacMsg: '', myShape: null, kits: KIT_DEFAULTS, kitSlot: 'home', kitDraft: KIT_DEFAULTS.home, kitChanges: 0, kitMsg: '', opp: 'nsr', lgTab: 'auctions', lgMsg: '', aucJoined: {}, aucBids: {}, myAuctions: [], aucPick: 'p5', aucNeed: 5, aucLen: 15, offerState: {}, cmpOpen: {}, ofMgr: 'm1', ofTheir: 0, ofCoins: '1500', ofMine: null, sent: [], room: 'general', chatDraft: '', chatExtra: {}, mgrQuery: '', mgrOpenId: null, mcCmp: false, mcMineSel: 'p4', mcTheirSel: 0, mcNote: '', stTier: 2, stadiumName: 'Harbour Park', stDraft: 'Harbour Park', renaming: false, stMsg: '', viewerOpen: false, viewTier: 2, night: false, ownDeco: [], ownPitch: ['stripes'], pitch: 'stripes', ownSeat: ['standard'], seat: 'standard', ultras: { name: 'Harbour Ultras', c1: '#1E2738', c2: '#F1E6CF', size: 'medium', tifo: 'stripes' }, balance: 4860, done: {}, trained: {}, kit: '#1E2738', pattern: 'stripes', clubName: 'Harbour Athletic', shortName: 'HAR', badge: START_BADGE, badgeChanges: 0, draft: START_BADGE, draftName: 'Harbour Athletic', draftShort: 'HAR', previewCream: false, savedMsg: '', buyOpen: false, bundle: 1, buyNote: '' };
  }
  // Safety net: if building the page ever fails after a tap, the page goes back to the last state that worked
  // (so one broken button can never freeze the whole site) and says so.
  renderVals() {
    // A setState made while the page is drawing would draw again, and again: the page freezes. Such calls are
    // held back to after the drawing, and if one keeps firing (20 in a second) it is dropped and the page stays usable.
    if (!this._guardSet) {
      this._guardSet = true;
      const orig = this.setState.bind(this);
      // any message that says MW is short also opens the "Not enough MW" pop-up (24m)
      const SHORT = /need [\d,]+ MW|MW\. Top up|MW more|not enough (MW|coins|Metaworks)|don.t have that many coins|need [\d,]+ MW to/i;
      const short = (u) => { if (!u || typeof u !== 'object' || 'noMw' in u) return null; for (const v of Object.values(u)) { const t = typeof v === 'string' ? v : v && typeof v === 'object' && typeof v.text === 'string' ? v.text : ''; if (t && SHORT.test(t)) return t; } return null; };
      this.setState = (u, cb) => {
        const sh = typeof u === 'object' ? short(u) : null;
        if (sh) u = { ...u, noMw: { text: sh.replace(/\s*Tap \+[^.]*\.?/, '').trim() } };
        if (!this._drawing) return orig(u, cb);
        const t = Date.now();
        this._loopHits = (this._loopHits || []).filter((x) => t - x < 1000); this._loopHits.push(t);
        if (this._loopHits.length > 20) { if (!this._loopWarned) { this._loopWarned = true; console.error('[fourside] a screen kept redrawing itself; stopped it'); } return; }
        setTimeout(() => orig(u, cb), 0);
      };
    }
    try {
      this._drawing = true;
      const v = this.renderValsInner();
      this._drawing = false;
      this._goodVals = v; this._goodState = this.state; this._badRuns = 0;
      return v;
    } catch (e) {
      this._drawing = false;
      console.error('[fourside] page error', e);
      this._badRuns = (this._badRuns || 0) + 1;
      const back = this._goodState;
      if (back && this._badRuns < 3) {
        setTimeout(() => {
          const undo = {}; for (const k of Object.keys(this.state)) if (this.state[k] !== back[k]) undo[k] = k in back ? back[k] : undefined;
          this.setState(undo);
          if (REAL && REAL.toast) REAL.toast('That didn\'t work, so we put the page back. Try again in a moment.');
        }, 0);
      } else if (this._badRuns >= 3) setTimeout(() => location.reload(), 1500);
      if (this._goodVals) return this._goodVals;
      throw e;
    }
  }
  componentDidMount() {
    // On the real site (REAL is set by /fs-real.js) the data comes from the server, not the samples.
    // a tactics or lineup change made just before a refresh or closing the tab is saved straight away, not lost
    if (REAL) window.addEventListener('pagehide', () => { const p = this._rPend || {}; if (p.line && this._rLineFn) { clearTimeout(this._rLineT); this._rLineFn(); } if (p.plan && this._rPlanFn) { clearTimeout(this._rPlanT); this._rPlanFn(); } });
    if (REAL) { this._tick = setInterval(() => { const st = this.state; if (st.lobby || st.toastId) this.setState({ now: Date.now() }); }, 1000); this.realMount(); return; }
    try { const raw = window.localStorage.getItem('volta-streak'); if (raw) { const st = JSON.parse(raw); if (st && typeof st.n === 'number') this.setState({ streak: { n: st.n, last: st.last || '', best: st.best || st.n, offset: st.offset || 0 } }); } } catch (e) { /* no storage */ }
    this._tick = setInterval(() => {
      const st = this.state;
      if (st.lobby || st.toastId || st.inbox.some((c) => c.status === 'waiting')) this.setState({ now: Date.now() });
    }, 1000);
    this._toastT = setTimeout(() => {
      const st = this.state;
      if (st.inbox.some((c) => c.id === 'c3')) return;
      this.setState({ inbox: [{ id: 'c3', mid: 'm5', kind: 'Live match', stake: 200, exp: Date.now() + 300000, status: 'waiting' }, ...st.inbox], toastId: 'c3', now: Date.now() });
    }, 6000);
  }
  componentWillUnmount() { if (REAL) this.realUnmount(); clearInterval(this._tick); clearTimeout(this._toastT); clearTimeout(this._spinT); }
