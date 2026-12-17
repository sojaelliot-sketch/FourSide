    /* ── Cup final day (Dogara, pre-phase 10): the pop-up on both screens when both managers are online, 1/2 ready, Remind,
       "opponent is ready", a 1 minute countdown once one presses Play (at once if both do), free entry, penalties if level ── */
    const feeNow = s.rPlay && s.rPlay.entryFee != null ? s.rPlay.entryFee : 10;
    const fsSun = (() => { const L = new Date(Date.now() + 3600000), d = L.getUTCDay(), add = d === 0 ? (L.getUTCHours() < 21 ? 0 : 7) : 7 - d; const t = Date.UTC(L.getUTCFullYear(), L.getUTCMonth(), L.getUTCDate() + add, 11); return new Date(t); })();
    let finUi = { fsNext: 'Next cup final: ' + fsSun.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Africa/Lagos' }) + ', 12 noon to 9 PM Lagos time.', fcOpen: false, suFinOn: false, suEntryLine: (s.setup && s.setup.real && s.setup.pens ? 'Entry ' + feeNow + ' MW · penalties if level' : 'Entry ' + feeNow + ' MW · penalties on draws ' + (s.pk ? 'On' : 'Off')) };
    if (REAL) {
      const fc = s.rCall, fclk = (ms) => { const sec = Math.max(0, Math.ceil(ms / 1000)); return Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0'); };
      const left = (iso) => (iso ? Date.parse(iso) - Date.now() : 0);
      const openFinal = (c) => this.setState({ rCall: { ...c, hidden: true }, page: 'play', setupOpen: true, suStarted: false, suPress: null, simRes: null, suAsk: null,
        setup: { kind: c.title, opp: c.opp, sub: (c.side === 0 ? 'Home' : 'Away') + ' · the final · free entry · penalties if level', real: true, online: true, mgr: c.opp, mgrStatus: 'Online', fixtureId: c.fixtureId, deadline: c.deadlineAt, pens: true, final: true } });
      const remind = (id) => REAL.api('/api/comps/remind', { fixtureId: id }).then(() => { REAL.toast('Reminder sent. The final pops up on their screen again.'); if (window.FSfx) window.FSfx('tap'); }, (e) => REAL.toast((e && e.message) || 'That did not work.'));
      const play = (c) => REAL.api('/api/comps/ready', { fixtureId: c.fixtureId }).then((r) => {
        if (r && r.started) { this.setState({ rCall: null, setupOpen: false, plMsg: 'Kick-off! The final is starting.' }); return; }
        this.setState({ rCall: { ...(this.state.rCall || c), meReady: true, countAt: r.countAt || c.countAt, ready: r.readyN || 1 } });
        if (window.FSfx) window.FSfx('ready');
      }, (e) => REAL.toast((e && e.message) || 'That did not work.'));
      if (fc) {
        const cd = fc.countAt ? left(fc.countAt) : 0, n = fc.ready || (fc.meReady ? 1 : 0) + (fc.oppReady ? 1 : 0);
        const line = fc.meReady && fc.oppReady ? 'Both ready. Kick-off!' : fc.meReady ? 'You\'re ready. Waiting for ' + fc.opp + (cd > 0 ? '. It kicks off in ' + fclk(cd) + ' either way.' : '. Kicking off…') : fc.oppReady ? fc.opp + ' is ready. Press Play and it starts at once' + (cd > 0 ? ', or in ' + fclk(cd) + '.' : '.') : 'Today is the final and you are both online. It kicks off as soon as you both press Play.';
        Object.assign(finUi, {
          fcOpen: !fc.hidden && !s.matchOn && !s.setupOpen, fcTitle: fc.title || 'The final', fcOpp: fc.opp, fcLine: line, fcReminded: !!fc.reminded && !fc.oppReady,
          fcN: Math.min(2, Math.max(n, fc.meReady ? 1 : 0)) + '/2 ready', fcCount: cd > 0, fcCountTxt: 'Kicks off in ' + fclk(cd), fcPct: Math.max(0, Math.min(100, Math.round((cd / 60000) * 100))),
          fcMe: fc.meReady ? '✓ Ready' : 'Not yet', fcMeDot: fc.meReady ? '#9CCB9F' : '#7D879A', fcThem: fc.oppReady ? '✓ Ready' : 'Not yet', fcThemDot: fc.oppReady ? '#9CCB9F' : '#7D879A',
          fcCanRemind: !fc.oppReady, fcRemind: () => remind(fc.fixtureId), fcLater: () => this.setState({ rCall: { ...fc, hidden: true } }), fcGo: () => openFinal(fc),
          fcDeadline: fc.deadlineAt ? 'Until ' + new Date(fc.deadlineAt).toLocaleTimeString('en-GB', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'Africa/Lagos' }) + ' Lagos time. After that it kicks off live with your assistants.' : '',
        });
      }
      const su = s.setup;
      if (s.setupOpen && su && su.final) {
        const c = fc && fc.fixtureId === su.fixtureId ? fc : { fixtureId: su.fixtureId, title: su.kind, opp: su.opp, side: 0, deadlineAt: su.deadline };
        const cd = c.countAt ? left(c.countAt) : 0, n = (c.meReady ? 1 : 0) + (c.oppReady ? 1 : 0);
        Object.assign(finUi, {
          suFinOn: true, suHasMgr: false, suOff: false, suLive: false, suEntryLine: 'Free entry · the final · penalties if level',
          suFinN: Math.max(n, c.ready || 0) + '/2 ready', suFinMe: c.meReady ? '✓ You' : 'You', suFinThem: (c.oppReady ? '✓ ' : '') + c.opp,
          suFinMeCls: c.meReady ? 'chip on' : 'chip', suFinThemCls: c.oppReady ? 'chip on' : 'chip',
          suFinLine: c.meReady && c.oppReady ? 'Both ready. Kick-off!' : c.meReady ? 'You\'re ready. ' + c.opp + ' has been told.' + (cd > 0 ? ' It kicks off in ' + fclk(cd) + ' either way.' : ' Kicking off…') : c.oppReady ? c.opp + ' is ready. Press Play and it starts at once' + (cd > 0 ? ', or in ' + fclk(cd) + '.' : '.') : 'It kicks off the moment you both press Play. Once one of you does, a 1 minute countdown starts.',
          suFinCount: cd > 0, suFinCountTxt: fclk(cd), suFinPct: Math.max(0, Math.min(100, Math.round((cd / 60000) * 100))),
          suFinCanPlay: !c.meReady, suFinPlay: () => play(c), suFinCanRemind: !c.oppReady, suFinRemind: () => remind(c.fixtureId),
        });
      }
    }
