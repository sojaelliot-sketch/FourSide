    /* ── Settings (real site): account, invite link, music, help, log out, retire the club ── */
    let setUi = { stOpen: false };
    if (REAL && s.stOpen) {
      const st = s.rSet || {}, mu = st.music, inv = st.inv, f = s.stForm || {};
      const setF = (k) => (e) => this.setState({ stForm: { ...(this.state.stForm || {}), [k]: e.target.value } });
      const saveMusic = (patch) => {
        const next = { on: mu ? mu.on !== false : true, volume: mu ? mu.volume : 60, matchMusic: false, ...patch };
        this.setState({ rSet: { ...st, music: next } });
        const p = window.VoltaMusic ? window.VoltaMusic.set(next) : REAL.api('/api/music/settings', next);
        Promise.resolve(p).then(() => { if (next.on && window.VoltaMusic && !window.VoltaMusic.isHeld()) window.VoltaMusic.start(); }, (e) => this.setState({ stMsg: e.message }));
      };
      const link = inv && inv.code ? location.origin + '/signup?ref=' + inv.code : '';
      setUi = {
        stOpen: true,
        stClose: () => { this.setState({ stOpen: false, stForm: {}, stMsg: '', stRetMsg: '' }); if (/^#\/?settings/.test(location.hash)) history.replaceState(null, '', '#/club/overview'); },
        stEmail: st.email || '…',
        stCur: f.cur || '', stNew: f.next || '', stSetCur: setF('cur'), stSetNew: setF('next'),
        stPw: () => {
          if (!f.cur || !f.next) { this.setState({ stMsg: 'Type your current password and a new one.' }); return; }
          if (f.next.length < 8) { this.setState({ stMsg: 'The new password needs at least 8 characters.' }); return; }
          REAL.api('/api/password/change', { oldPassword: f.cur, newPassword: f.next })
            .then(() => { this.setState({ stForm: {}, stMsg: 'Password changed. Your other devices are signed out.' }); }, (e) => this.setState({ stMsg: e.message }));
        },
        stMsg: s.stMsg || '', stHasMsg: !!s.stMsg,
        stHasInv: !!link, stInvCode: inv ? inv.code : '', stInvLink: link,
        stInvText: inv ? `${fmt(inv.joined || 0)} joined with your code · ${fmt(inv.paid || 0)} paid out. When a friend joins and plays ${(inv.rules && inv.rules.MATCHES_NEEDED) || 5} matches, you get ${fmt((inv.rules && inv.rules.INVITER_PAY) || 500)} MW and they get ${fmt((inv.rules && inv.rules.NEW_CLUB_PAY) || 250)} MW.` : '',
        stCopy: () => { const done = () => REAL.toast('Invite link copied'); if (navigator.clipboard) navigator.clipboard.writeText(link).then(done, () => REAL.toast(link)); else REAL.toast(link); },
        stMusicOn: !!(mu && mu.on !== false), stMusicText: mu && mu.on !== false ? 'On' : 'Off', stHasMusic: !!mu,
        stMusicToggle: () => saveMusic({ on: !(mu && mu.on !== false) }),
        stSfxOn: localStorage.getItem('fs.sfx') !== '0', stSfxText: localStorage.getItem('fs.sfx') !== '0' ? 'On' : 'Off',
        stSfxToggle: () => { const on = localStorage.getItem('fs.sfx') !== '0'; localStorage.setItem('fs.sfx', on ? '0' : '1'); if (!on && window.FSfx) window.FSfx('success'); this.setState({ rTick: Date.now() }); },
        stVol: mu ? mu.volume : 60, stSetVol: (e) => saveMusic({ volume: Number(e.target.value) }),
        stTour: () => this.realTour(),
        stFeedback: () => REAL.feedback(),
        stRetName: f.retName || '', stRetPw: f.retPw || '', stSetRetName: setF('retName'), stSetRetPw: setF('retPw'),
        stRetMsg: s.stRetMsg || '', stHasRetMsg: !!s.stRetMsg,
        stRetire: () => {
          if (!f.retPw || !f.retName) { this.setState({ stRetMsg: 'Type your password and your club’s name.' }); return; }
          if (f.retName.trim() !== s.clubName) { this.setState({ stRetMsg: 'The club name doesn’t match. Type it exactly: ' + s.clubName }); return; }
          if (!s.stRetAsk) { this.setState({ stRetAsk: true, stRetMsg: 'Last chance: this can’t be undone. Press “Yes, retire it for good” to finish.' }); return; }
          REAL.api('/api/club/retire', { password: f.retPw, clubName: f.retName.trim() }).then(() => location.replace('/?retired=1'), (e) => this.setState({ stRetMsg: e.message, stRetAsk: false }));
        },
        stRetBtn: s.stRetAsk ? 'Yes, retire it for good' : 'Retire my club',
      };
    }
