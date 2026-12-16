class Component extends DCLogic {
  constructor(props) {
    super(props);
    this.state = { tick: 0, speed: 1, done: false, gp: false, subOut: null, subIn: null, subMsg: '' };
    this.loop = this.loop.bind(this);
  }
  componentDidMount() {
    this.cfg = this.props.cfg || { ...demoCfg(), demo: !this.props.cfg };
    if (this.cfg.server) this.srvMount(); else this.M = newMatch(this.cfg);
    if (this.cfg.soServer) this.soOff = this.cfg.soServer.on((e) => {
      const so = this.M.shootout; if (!so) return;
      if (e.t === 'shootout.kick') (so.fq = so.fq || []).push({ ...e.kick, taker: e.kick.taker });
      else if (e.t === 'shootout.end') { this.soEnd = e; this.setState({ tick: this.state.tick + 1 }); }
    });
    this.last = 0; this.acc = 0;
    this.raf = requestAnimationFrame(this.loop);
    this.hud = setInterval(() => this.setState({ tick: this.state.tick + 1 }), 250);
  }
  componentWillUnmount() { cancelAnimationFrame(this.raf); clearInterval(this.hud); sfxAmb(false); if (this.srvOff) this.srvOff(); if (this.soOff) this.soOff(); }
  /* ── server mode: the match is played on the server; the page plays the same engine in step with it
     (same config, same dice, the same changes at the same step), so everything on screen is the real match ── */
  srvMount() {
    const S = this.cfg.server;
    let a = S.seed >>> 0;
    this.rng = () => { a = (a + 0x6D2B79F5) >>> 0; let x = a; x = Math.imul(x ^ (x >>> 15), x | 1); x ^= x + Math.imul(x ^ (x >>> 7), x | 61); return ((x ^ (x >>> 14)) >>> 0) / 4294967296; };
    const ecfg = { ...S.cfg, stadium: this.cfg.stadium || S.cfg.stadium, matchLook: this.cfg.matchLook || S.cfg.matchLook };
    this.M = this.dice(() => newMatch(ecfg));
    if (this.M.state === 'countdown') { this.M.state = 'kickoff'; this.M.hold = 40; this.M.cdMs = 0; }
    this.side = Math.max(0, S.side || 0);
    this.sStep = 0; this.inputs = (S.inputs || []).slice(); this.used = 0;
    this.known = S.step || 0; this.speed = S.replay ? 2 : S.speed || 1; this.paused = !!S.paused;
    this.cdUntil = Date.now() + (S.kickoffInMs || 0);
    this.htEnd = S.halfTimeLeftMs != null ? Date.now() + S.halfTimeLeftMs : null;
    this.srvEnd = null; this.pend = {};
    if (!S.replay) this.catchUp(Math.max(0, this.known - 9));
    this.srvOff = S.on ? S.on((e) => this.srvEvent(e)) : null;
  }
  dice(fn) { const real = Math.random; Math.random = this.rng; try { M = this.M; return fn(); } finally { Math.random = real; } }
  /* one server step: first the changes made at this step, then the engine */
  srvStep() {
    const m = this.M;
    while (this.used < this.inputs.length && this.inputs[this.used].at <= this.sStep) { this.applyInput(this.inputs[this.used]); this.used++; }
    if (m.ended || m.htWait) return false;
    this.dice(() => step());
    this.sStep++;
    if (m.htWait && !this.htEnd) this.htEnd = Date.now() + 15000;
    return true;
  }
  catchUp(to) { let n = 0; while (this.sStep < to && n < 60000) { if (!this.srvStep()) { if (this.M.ended || !(this.used < this.inputs.length && this.inputs[this.used].at <= this.sStep)) break; } n++; } }
  applyInput(i) {
    const m = this.M, s = i.side || 0, tc = m.teams[s].tc;
    this.dice(() => {
      if (i.t === 'approach') tc.tactic = i.v;
      else if (['mentality', 'press', 'tempo', 'width', 'line', 'passing'].includes(i.t)) tc.sliders[i.t] = Number(i.v);
      else if (i.t === 'talk') { tc.talk = i.v; m.talk[s] = i.v; }
      else if (i.t === 'sub') { const outP = m.players.filter((p) => p.team === s)[Number(i.out)]; if (outP) doSub(s, outP, Number(i.bench)); }
      else if (i.t === 'resume') { m.htWait = false; this.htEnd = null; }
      m.tac[s] = dials(tc, m.min, m.score);
    });
    if (s === this.side) { delete this.pend[i.t]; if (i.t === 'resume' && this.state.gp) this.setState({ gp: false }); }
  }
  srvEvent(e) {
    if (e.t === 'match.frame') {
      if (e.inp) e.inp.forEach((x, k) => { this.inputs[e.n0 + k] = x; });
      this.known = Math.max(this.known, e.f.step);
      if (e.f.htWait && !this.htEnd) this.htEnd = Date.now() + 15000;
    } else if (e.t === 'match.halftime') this.htEnd = Date.now() + (e.leftMs || 15000);
    else if (e.t === 'match.paused') this.paused = !!e.paused;
    else if (e.t === 'match.end') { this.srvEnd = e.result || { score: e.score }; this.known = Infinity; this.setState({ tick: this.state.tick + 1 }); }
  }
  /* a change of yours goes to the server; it comes back as an input at the step the server took it */
  send(t, v, extra) {
    const S = this.cfg.server; if (S && S.replay && t === 'speed') { this.speed = v; this.setState({ tick: this.state.tick + 1 }); return; }
    if (S && S.replay && t === 'skip') { this.catchUp(1e9); this.setState({ tick: this.state.tick + 1 }); return; }
    if (!S || !S.control) return;
    this.pend[t] = v;
    S.control({ t, v, ...(extra || {}) }).then((r) => { if (r && r.result) { this.srvEnd = r.result.sides ? r.result.sides[this.side] || r.result : r.result; this.known = Infinity; } if (t === 'speed') this.speed = v; this.setState({ tick: this.state.tick + 1 }); },
      (err) => { delete this.pend[t]; this.setState({ subMsg: (err && err.message) || 'That change did not go through.' }); });
  }
  canvas() {
    const id = 'mv-' + (this.props.uid || 'demo');
    if (this.cv && this.cv.isConnected) return this.cv;
    this.cv = document.querySelector('canvas[data-mv="' + id + '"]');
    return this.cv;
  }
  loop(t) {
    this.raf = requestAnimationFrame(this.loop);
    M = this.M;
    const dt = this.last ? Math.min(100, t - this.last) : 16; this.last = t;
    if (this.cfg.server) {
      const before = Date.now() < this.cdUntil;
      if (!before && !this.paused && !M.ended) {
        this.acc += dt * this.speed;
        if (this.known !== Infinity && this.known - this.sStep > 45) this.catchUp(this.known - 9);
        let n = 0;
        while (this.acc >= STEP_MS && n < 12 && this.sStep < this.known && !M.ended) { if (!this.srvStep()) break; this.acc -= STEP_MS; n++; }
        if (this.known === Infinity && this.acc > STEP_MS * 12) this.acc = STEP_MS * 12;
        if (this.sStep >= this.known) this.acc = Math.min(this.acc, STEP_MS);
      }
      const cv0 = this.canvas();
      if (cv0) { const ctx = cv0.getContext('2d'); if (ctx) draw(ctx); }
      this.sounds();
      return;
    }
    if (M.state === 'countdown') { M.cdMs -= dt; if (M.cdMs <= 0) { M.state = 'kickoff'; M.hold = 40; } }
    else if (M.state === 'half' && M.htWait) { M.htMs -= dt; if (M.htMs <= 0) { M.htWait = false; if (this.state.gp) this.setState({ gp: false }); } }
    else if (this.state.gp && !this.cfg.online) { /* paused while you make changes */ }
    else if (!M.ended) {
      const sp = this.cfg.online ? 1 : this.state.speed;
      this.acc += dt * sp;
      let n = 0;
      while (this.acc >= STEP_MS && n < 12 && !M.ended) { step(); this.acc -= STEP_MS; n++; }
      if (n >= 12) this.acc = 0;
    }
    const cv = this.canvas();
    if (cv) { const ctx = cv.getContext('2d'); if (ctx) draw(ctx); }
    this.sounds();
  }
  sounds() {
    const st = M.state, ps = this.prevSt; this.prevSt = st;
    if (st === 'countdown') { const sec = Math.ceil(M.cdMs / 1000); if (sec !== this.prevSec) { this.prevSec = sec; sfx('tick'); } return; }
    if (st === ps) return;
    if (ps === 'kickoff' && st !== 'kickoff') { sfx('whistle'); sfxAmb(true); }
    if (st === 'half') sfx('whistle2');
    if (st === 'end' || (M.ended && ps !== 'end')) { sfx('whistle3'); sfxAmb(false); }
  }
  setTac(fn) { M = this.M; const tc = M.teams[0].tc; fn(tc); refreshTac(0); this.setState({ tick: this.state.tick + 1 }); }
  skip() {
    M = this.M;
    if (M.state === 'countdown') { M.state = 'kickoff'; M.hold = 1; }
    let n = 0; while (!M.ended && n < 40000) { if (M.htWait) M.htWait = false; step(); n++; }
    this.setState({ tick: this.state.tick + 1 });
  }
  result() {
    const M2 = this.M, cfg = this.cfg;
    const [h, a] = M2.score;
    let pens = null;
    if (M2.shootout) pens = null;
    else if (cfg.pens && h === a) pens = quickShootout(76, cfg.away.level || 72);
    const win = pens ? pens[0] > pens[1] : h > a, draw = !pens && h === a;
    const mine = M2.players.filter((p) => p.team === 0), theirs = M2.players.filter((p) => p.team === 1);
    const motm = M2.players.slice().sort((x, y) => y.rat + y.goals - (x.rat + x.goals))[0];
    const motmMine = motm && motm.team === 0;
    const base = M2.shootout ? (win ? (cfg.stake || 100) * 2 : 0) : win ? 80 : draw ? 40 : 20;
    const reward = base + (motmMine && !M2.shootout ? 50 : 0);
    return { h, a, pens, win, draw, motm, motmMine, reward, mine, theirs };
  }
  /* server mode: the same screen, but every change goes to the server and the result is the server's */
  srvVals(v, SL) {
    const m = this.M, S = this.cfg.server, side = this.side, tc = m.teams[side].tc, mine = !S.watch && !S.replay;
    const pv = (k) => (this.pend[k] != null ? this.pend[k] : k === 'approach' ? tc.tactic : tc.sliders[k] == null ? 2 : tc.sliders[k]);
    const tac = pv('approach');
    const owned = S.cfg.approaches && S.cfg.approaches.length ? S.cfg.approaches : ['attack', 'balanced', 'bus'];
    const bump = (k, d) => () => { const val = clamp(pv(k) + d, 0, 4); if (val !== pv(k)) this.send(k, val); };
    const ment = pv('mentality'), prs = pv('press');
    const isHT = m.state === 'half' && m.htWait;
    const ended = m.ended || !!this.srvEnd;
    const live2 = m.players.filter((p) => p.team === side);
    const benchL = m.teams[side].bench || [];
    const canSub = this.state.subOut != null && this.state.subIn != null && m.subsLeft[side] > 0;
    const cdLeft = this.cdUntil - Date.now();
    const htSecs = this.htEnd ? Math.max(0, Math.ceil((this.htEnd - Date.now()) / 1000)) : 15;
    const offline = !S.online;
    const out = {
      ...v,
      homePlan: (m.teams[0].form ? m.teams[0].form + ' · ' : '') + (AP_NAMES[side === 0 ? tac : m.teams[0].tc.tactic] || '') + ' · ' + (ST_NAMES[m.teams[0].tc.style] || ''),
      showCd: cdLeft > 0, cdNum: Math.max(1, Math.ceil(cdLeft / 1000)),
      isMatch: mine && !ended && !m.shootout, canSpeed: (mine && offline) || !!S.replay, shotOpts: [],
      apOpts: owned.map((k) => ({ name: AP_NAMES[k] || k, cls: tac === k ? 'mvb on' : 'mvb', pick: () => this.send('approach', k) })),
      mentName: MENT[ment], mentPct: 10 + ment * 22.5, pressName: PRESSN[prs], pressPct: 10 + prs * 22.5,
      mentDown: bump('mentality', -1), mentUp: bump('mentality', 1), pressDown: bump('press', -1), pressUp: bump('press', 1),
      gpSliders: SL.map(([k, label, names]) => { const val = pv(k); return { label, val: names[val], pct: 10 + val * 22.5, down: bump(k, -1), up: bump(k, 1) }; }),
      talks: v.talks.map((x, i) => ({ ...x, cls: (this.pend.talk || tc.talk) === ['praise', 'demand', 'calm', 'fire'][i] ? 'mvb on' : 'mvb', pick: () => this.send('talk', ['praise', 'demand', 'calm', 'fire'][i]) })),
      subOuts: live2.filter((p) => live(p)).map((p) => ({ name: p.short + ' · ' + Math.round(p.stam) + '%' + (p.card ? ' · booked' : ''), cls: this.state.subOut === p.idx ? 'mvb on' : 'mvb', pick: () => this.setState({ subOut: p.idx, subMsg: '' }) })),
      subIns: benchL.map((pl, i) => ({ name: pl.short + ' · ' + (pl.ovr || '') + ' ' + (pl.role || ''), cls: this.state.subIn === i ? 'mvb on' : 'mvb', pick: () => this.setState({ subIn: i, subMsg: '' }) })),
      noBench: !benchL.length, subCls: canSub ? 'mvb on' : 'mvb', subsLeftText: m.subsLeft[side] + ' of 3 left',
      makeSub: () => {
        if (!canSub) { this.setState({ subMsg: m.subsLeft[side] <= 0 ? 'No substitutions left.' : 'Pick a player to take off and one to bring on.' }); return; }
        const outP = live2.find((p) => p.idx === this.state.subOut);
        this.send('sub', null, { out: live2.indexOf(outP), bench: this.state.subIn });
        this.setState({ subOut: null, subIn: null, subMsg: 'Sent. ' + (benchL[this.state.subIn] || {}).short + ' comes on for ' + outP.short + '.' });
      },
      gpShow: mine && !ended && !m.shootout && (this.state.gp || isHT),
      gpKicker: isHT ? 'Half-time · ' + m.score[0] + ' – ' + m.score[1] : offline ? 'Game plan · match paused' : 'Game plan · the match keeps running',
      gpTitle: isHT ? 'Second half starts in ' + htSecs + 's' : 'Your game plan',
      gpOpen: () => { this.setState({ gp: true, subMsg: '' }); if (offline) this.send('pause', true); },
      gpDone: () => { if (isHT) this.send('resume', true); else if (offline) this.send('pause', false); this.setState({ gp: false }); },
      speedOpts: [1, 2, 4].map((x) => ({ name: x + '×', cls: this.speed === x ? 'mvb on lite' : 'mvb lite', pick: () => this.send('speed', x) })),
      skip: () => { this.send('skip', true); },
    };
    if (S.replay || S.watch) { out.finishText = S.replay ? 'Close replay' : 'Stop watching'; }
    const r = this.srvEnd;
    if (!ended || (m.ended && !r && mine)) { out.over = false; if (m.ended && mine) { out.clockText = 'Full time · counting up…'; } return out; }
    const sc = r && r.score ? r.score : side ? [m.score[1], m.score[0]] : m.score;
    out.over = true;
    if (!mine) { out.resTitle = m.teams[0].short + ' ' + m.score[0] + ' – ' + m.score[1] + ' ' + m.teams[1].short; out.resRows = []; return out; }
    const word = r.result === 'win' ? 'You win' : r.result === 'draw' ? 'Draw' : 'You lose';
    const rw = r.rewards || {};
    out.resTitle = word + ' · ' + sc[0] + ' – ' + sc[1] + (r.forfeit != null ? ' (forfeit)' : '');
    out.resLine = m.teams[0].name + ' vs ' + m.teams[1].name + '. ' + (r.motm && r.motm.name ? 'Player of the match: ' + r.motm.name + '.' : '');
    const bans = (r.events || []).filter((e) => e.kind === 'red' || e.kind === 'yellow_ban').map((e) => e.name);
    out.resRows = [
      { k: r.result === 'win' ? 'Win' : r.result === 'draw' ? 'Draw' : 'Loss', v: '+' + (rw.result || 0) + ' MW' },
      { k: 'Player of the match bonus', v: rw.motm ? '+' + rw.motm + ' MW' : 'Not this time' },
      ...(r.mmrDelta != null ? [{ k: 'Manager rating', v: (r.mmrDelta >= 0 ? '+' : '') + r.mmrDelta }] : []),
      { k: 'Cards', v: m.yel[side] + ' yellow · ' + m.red[side] + ' red' + (bans.length ? ' · ' + bans.join(', ') + ' banned next match' : '') },
      { k: 'Shots · expected goals', v: m.shots[side] + ' · ' + m.xg[side].toFixed(2) + '  vs  ' + m.shots[1 - side] + ' · ' + m.xg[1 - side].toFixed(2) },
      ...(rw.note ? [{ k: 'Note', v: rw.note }] : []),
    ];
    out.finish = () => { if (this.state.done) return; this.setState({ done: true }); if (this.cfg.onEnd) this.cfg.onEnd({ server: r, gf: sc[0], ga: sc[1], win: r.result === 'win', draw: r.result === 'draw', reward: rw.total || 0, motm: r.motm ? r.motm.name : '' }); };
    out.finishText = 'Collect and leave';
    return out;
  }
  renderVals() {
    const cfg = this.cfg || this.props.cfg || demoCfg();
    const m = this.M;
    const uid = 'mv-' + (this.props.uid || 'demo');
    if (!m) return { cvClick: () => {}, cvId: uid, homeName: '', awayName: '', scoreText: '0 – 0', clockText: '', homePlan: '', awayPlan: '', homeC1: '#1E2738', homeC2: '#2F4B8A', awayC1: '#8A2F3B', awayC2: '#F1E6CF', online: false, timeLeft: '', showCd: false, over: false, feed: [], stats: [], apOpts: [], shotOpts: [], speedOpts: [], isMatch: true, isShootout: false, canSpeed: false, soPicks: [], resRows: [] };
    M = m;
    const [h0, a0] = m.teams;
    const tc = h0.tc;
    const total = 90 + (m.stoppage || 0);
    const clockText = m.shootout ? 'Penalty shootout' : m.state === 'countdown' ? 'Kick-off soon' : m.ended ? 'Full time' : m.state === 'half' ? 'Half-time' : Math.min(Math.floor(m.min) + 1, total) + "'" + (m.min > 90 ? ' +' : '') + (m.min < 45 ? ' · 1st half' : ' · 2nd half');
    const left = m.ended ? 0 : Math.max(0, (total - m.min) / MINPF / 60 + (m.state === 'countdown' ? 0 : 0) + (m.half === 1 ? 2 : 0));
    const timeLeft = Math.floor(left / 60) + ':' + String(Math.floor(left % 60)).padStart(2, '0');
    const pT = m.poss[0] + m.poss[1] || 1;
    const pct = (x, y) => { const s = x + y || 1; return [Math.round((x / s) * 100), Math.round((y / s) * 100)]; };
    const row = (k, x, y, fmt) => { const [pa, pb] = pct(x, y); return { k, a: fmt ? fmt(x) : x, b: fmt ? fmt(y) : y, pa: Math.max(2, pa), pb: Math.max(2, pb) }; };
    const stats = m.shootout ? [row('Penalties scored', m.score[0], m.score[1]), row('Saves', m.saves[0], m.saves[1])] : [
      row('Possession', Math.round((m.poss[0] / pT) * 100), Math.round((m.poss[1] / pT) * 100), (v) => v + '%'),
      row('Shots', m.shots[0], m.shots[1]),
      row('On target', m.sot[0], m.sot[1]),
      row('Expected goals', +m.xg[0].toFixed(2), +m.xg[1].toFixed(2), (v) => v.toFixed(2)),
      row('Corners', m.corners[0], m.corners[1]),
      row('Fouls', m.fouls[0], m.fouls[1]),
      row('Yellow cards', m.yel[0], m.yel[1]),
      row('Red cards', m.red[0], m.red[1]),
    ];
    const col = { goal: '#F1E6CF', big: '#E2CB95', opp: '#A9C1E8', tip: '#9CCB9F', card: '#F2C94C', red: '#E07A7A' };
    const feedL = m.feed.slice(0, 8).map((f, i) => ({ min: f.min, text: f.text, col: col[f.kind] || '#C9CFDA' }));
    const owned = cfg.approaches && cfg.approaches.length ? cfg.approaches : ['attack', 'balanced', 'bus'];
    const apOpts = owned.map((k) => ({ name: AP_NAMES[k] || k, cls: tc.tactic === k ? 'mvb on' : 'mvb', pick: () => this.setTac((t) => { t.tactic = k; feed('You switch to ' + (AP_NAMES[k] || k) + '.', 'tip'); }) }));
    const ment = tc.sliders.mentality == null ? 2 : tc.sliders.mentality, prs = tc.sliders.press == null ? 2 : tc.sliders.press;
    const bump = (key, d, names, label) => () => this.setTac((t) => { const v = clamp((t.sliders[key] == null ? 2 : t.sliders[key]) + d, 0, 4); if (v === t.sliders[key]) return; t.sliders[key] = v; feed(label + ': ' + names[v] + '.', 'tip'); });
    const shotOpts = [['mixed', 'Mixed'], ['finesse', 'Finesse'], ['power', 'Power']].map(([k, n]) => ({ name: n, cls: tc.shotPref === k ? 'mvb on' : 'mvb', pick: () => this.setTac((t) => { t.shotPref = k; feed(k === 'mixed' ? 'Shooting: players choose.' : 'Shooting: ' + n.toLowerCase() + ' shots when you can.', 'tip'); }) }));
    const speedOpts = [1, 2, 4].map((v) => ({ name: v + '×', cls: this.state.speed === v ? 'mvb on lite' : 'mvb lite', pick: () => this.setState({ speed: v }) }));
    let over = !!m.ended, res = null;
    if (over) { if (!this._res) this._res = this.result(); res = this._res; }
    const so = m.shootout;
    const marks = (arr) => { const s = arr.map((x) => (x ? '●' : '○')).join(''); return s + '·····'.slice(0, Math.max(0, 5 - arr.length)); };
    const soPicks = so && !so.done && (so.phase === 'aim' || so.phase === 'dive') ? ZONES.map(([c, r]) => ({ name: (so.turn === 1 ? 'Dive ' : '') + ZNAME[c + ',' + r].toLowerCase(), cls: so.choice && so.choice[0] === c && so.choice[1] === r ? 'mvb on' : 'mvb', pick: () => { M = this.M; penChoose([c, r]); this.setState({ tick: this.state.tick + 1 }); } })) : [];
    const cvClick = (e) => { M = this.M; if (!M.shootout) return; const el = e && e.currentTarget; if (!el || !el.getBoundingClientRect) return; const rc = el.getBoundingClientRect(); const z = penClickZone(((e.clientX - rc.left) / rc.width) * W, ((e.clientY - rc.top) / rc.height) * H); if (z) { penChoose(z); this.setState({ tick: this.state.tick + 1 }); } };
    const cdNum = Math.max(1, Math.ceil(m.cdMs / 1000));
    const finish = () => { if (this.state.done) return; this.setState({ done: true }); const r = this._res || this.result(); if (cfg.onEnd) cfg.onEnd({ sentOff: m.booked.filter((x) => x.team === 0 && x.kind !== 'yellow').map((x) => x.name), booked: m.booked.filter((x) => x.team === 0 && x.kind === 'yellow').map((x) => x.name), gf: r.h, ga: r.a, pens: r.pens, win: r.win, draw: r.draw, reward: r.reward, motm: r.motm ? r.motm.short : '' }); else { this._res = null; this.cfg = { ...cfg }; this.M = newMatch(this.cfg); this.setState({ done: false }); } };
    const SL = [['mentality', 'Mentality', MENT], ['press', 'Pressing', PRESSN], ['tempo', 'Tempo', ['Patient', 'Steady', 'Normal', 'Quick', 'Lightning']], ['width', 'Width', ['Very narrow', 'Narrow', 'Normal', 'Wide', 'Very wide']], ['line', 'Defensive line', ['Very deep', 'Deep', 'Normal', 'High', 'Very high']], ['passing', 'Passing', ['Very short', 'Short', 'Mixed', 'Direct', 'Long balls']]];
    const gpSliders = SL.map(([k, label, names]) => { const v = tc.sliders[k] == null ? 2 : tc.sliders[k]; return { label, val: names[v], pct: 10 + v * 22.5, down: bump(k, -1, names, label), up: bump(k, 1, names, label) }; });
    const isHT = m.state === 'half' && m.htWait;
    const gpShow = !m.ended && !m.shootout && !cfg.spectate && (this.state.gp || isHT);
    const TALKS = [['praise', 'Praise them', 'Confidence up: a little more flair and risk.'], ['demand', 'Demand more', 'More bodies forward and more shots.'], ['calm', 'Stay calm', 'Fewer fouls and cards, safer passing.'], ['fire', 'Fire them up', 'Harder tackles and pressing. More card risk.']];
    const talks = TALKS.map(([k, n]) => ({ name: n, cls: tc.talk === k ? 'mvb on' : 'mvb', pick: () => this.setTac((t) => { t.talk = k; feed('Team talk: ' + n + '.', 'tip'); }) }));
    const talkNote = tc.talk ? TALKS.find((x) => x[0] === tc.talk)[2] : 'Pick a team talk. It lasts the whole second half.';
    const mineOn = m.players.filter((p) => p.team === 0 && live(p));
    const subOuts = mineOn.map((p) => ({ name: p.short + ' · ' + Math.round(p.stam) + '%' + (p.card ? ' · booked' : ''), cls: this.state.subOut === p.idx ? 'mvb on' : 'mvb', pick: () => this.setState({ subOut: p.idx, subMsg: '' }) }));
    const bench = h0.bench || [];
    const subIns = bench.map((pl, i) => ({ name: pl.short + ' · ' + (pl.ovr || '') + ' ' + (pl.role || ''), cls: this.state.subIn === i ? 'mvb on' : 'mvb', pick: () => this.setState({ subIn: i, subMsg: '' }) }));
    const canSub = this.state.subOut != null && this.state.subIn != null && m.subsLeft[0] > 0;
    const makeSub = () => { M = this.M; if (!canSub) { this.setState({ subMsg: m.subsLeft[0] <= 0 ? 'No substitutions left.' : 'Pick a player to take off and one to bring on.' }); return; } const outP = m.players.find((p) => p.team === 0 && p.idx === this.state.subOut); const ok = doSub(0, outP, this.state.subIn); this.setState({ subOut: null, subIn: null, subMsg: ok ? 'Done. ' + outP.short + ' is on.' : 'That change is not possible.' }); };
    const htSecs = Math.max(0, Math.ceil(m.htMs / 1000));
    if (cfg.soServer && res) {
      const e = this.soEnd;
      if (!e) { over = false; } else { res = { ...res, win: !!e.won, draw: false, reward: e.won ? e.pot : 0 }; this._res = res; }
    }
    const vals = {
      cvId: uid,
      homeName: h0.name, awayName: a0.name, homeShort: h0.short, awayShort: a0.short,
      homePlan: (h0.form ? h0.form + ' · ' : '') + (AP_NAMES[tc.tactic] || '') + ' · ' + (ST_NAMES[tc.style] || ''),
      awayPlan: (a0.manager ? a0.manager + ' · ' : '') + (AP_NAMES[a0.tc.tactic] || '') + ' · ' + (ST_NAMES[a0.tc.style] || ''),
      homeC1: h0.kit.c1, homeC2: h0.kit.c2, awayC1: a0.kit.c1, awayC2: a0.kit.c2,
      homeBar: '#F1E6CF', awayBar: '#A9C1E8',
      scoreText: m.score[0] + ' – ' + m.score[1], clockText,
      online: !!cfg.online && !m.shootout, timeLeft,
      showCd: m.state === 'countdown', cdNum, cdLabel: 'Online match', cdSub: 'Both managers are in. Kick-off in…',
      over, resTitle: res && cfg.spectate ? h0.short + ' ' + res.h + ' – ' + res.a + ' ' + a0.short : res ? (res.win ? 'You win' : res.draw ? 'Draw' : 'You lose') + ' · ' + res.h + ' – ' + res.a + (res.pens ? ' (pens ' + res.pens[0] + '–' + res.pens[1] + ')' : '') : '',
      resLine: res ? (m.shootout ? 'Shootout against ' + a0.name + '.' : h0.name + ' vs ' + a0.name + '. ' + (res.motm ? 'Player of the match: ' + res.motm.name + '.' : '')) : '',
      resRows: res && cfg.spectate ? [] : res ? (m.shootout ? [{ k: res.win ? 'Winnings' : 'Stake lost', v: res.win ? '+' + res.reward + ' MW' : (cfg.stake || 100) + ' MW' }] : [{ k: res.win ? 'Win' : res.draw ? 'Draw' : 'Loss', v: '+' + (res.win ? 80 : res.draw ? 40 : 20) + ' MW' }, { k: 'Player of the match bonus', v: res.motmMine ? '+50 MW' : 'Not this time' }, { k: 'Cards', v: m.yel[0] + ' yellow · ' + m.red[0] + ' red' + (m.booked.some((x) => x.team === 0 && x.kind !== 'yellow') ? ' · banned next match' : '') }, { k: 'Shots · expected goals', v: m.shots[0] + ' · ' + m.xg[0].toFixed(2) + '  vs  ' + m.shots[1] + ' · ' + m.xg[1].toFixed(2) }]) : [],
      finish, finishText: cfg.onEnd ? 'Collect and leave' : cfg.spectate ? 'Watch again' : 'Play again',
      feed: feedL, stats,
      isMatch: !m.shootout && !m.ended && !cfg.spectate, isShootout: !!m.shootout && !m.ended,
      apOpts, mentName: MENT[ment], mentPct: 10 + ment * 22.5, pressName: PRESSN[prs], pressPct: 10 + prs * 22.5,
      mentDown: bump('mentality', -1, MENT, 'Mentality'), mentUp: bump('mentality', 1, MENT, 'Mentality'),
      pressDown: bump('press', -1, PRESSN, 'Pressing'), pressUp: bump('press', 1, PRESSN, 'Pressing'),
      soundTxt: SFX.on ? 'Sound on' : 'Sound off', toggleSound: () => { SFX.on = !SFX.on; sfxAmb(SFX.on && !M.ended); this.setState({ tick: this.state.tick + 1 }); },
      gpShow, isHT, gpSliders, talks, talkNote, subOuts, subIns, noBench: !bench.length, makeSub, subCls: canSub ? 'mvb on' : 'mvb', subMsg: this.state.subMsg, subsLeftText: m.subsLeft[0] + ' of 3 left',
      gpKicker: isHT ? 'Half-time · ' + m.score[0] + ' – ' + m.score[1] : cfg.online ? 'Game plan · the match keeps running' : 'Game plan · match paused',
      gpTitle: isHT ? 'Second half starts in ' + htSecs + 's' : 'Your game plan', gpSub: isHT ? 'Give your team talk, make subs and change tactics. Both managers have 15 seconds.' : 'Changes apply straight away.',
      gpDoneText: isHT ? 'Ready for the second half' : 'Back to the match', gpOpen: () => this.setState({ gp: true, subMsg: '' }), gpDone: () => { M = this.M; if (M.state === 'half' && M.htWait) M.htWait = false; this.setState({ gp: false }); },
      shotOpts, canSpeed: !cfg.online, speedOpts, skip: () => this.skip(),
      cvClick, soAsk: so ? (so.turn === 0 ? 'Your kick: pick your spot (5 seconds)' : 'You are in goal: pick where to dive (5 seconds)') : '', soPicks, soHome: so ? marks(so.kicks[0]) : '', soAway: so ? marks(so.kicks[1]) : '',
    };
    return cfg.server ? this.srvVals(vals, SL) : vals;
  }
}
</script>
</body>
</html>
