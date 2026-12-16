    // friends
    const vidOf = (m) => '#' + ((m.badge && m.badge.letters) || 'VO').slice(0, 3).toUpperCase() + '-' + String(m.rating).replace(/,/g, '');
    const frState = (id) => (s.friends.includes(id) ? 'friend' : s.frSent[id] ? 'sent' : s.frIn.includes(id) ? 'incoming' : 'none');
    const addFriend = (m) => () => {
      if (frState(m.id) !== 'none') return;
      this.setState({ frSent: { ...this.state.frSent, [m.id]: true }, frMsg: 'Friend request sent to ' + m.name + '.' });
      if (m.status === 'Online') setTimeout(() => { const st = this.state; if (!st.frSent[m.id] || st.friends.includes(m.id)) return; this.setState({ friends: [...st.friends, m.id], frMsg: m.name + ' accepted your friend request.' }); }, 2500);
    };
    const fq = s.frQuery.trim().toLowerCase().replace(/^#/, '');
    const frResults = (fq ? ALL_MANAGERS.filter((m) => (m.name + ' ' + m.club + ' ' + vidOf(m)).toLowerCase().includes(fq)) : ALL_MANAGERS.filter((m) => m.div === 'Division 2' && frState(m.id) === 'none')).slice(0, 8);
    const frBtn = { friend: ['Friends ✓', 'btn small'], sent: ['Request sent', 'btn small'], incoming: ['Accept request', 'btn small solid'], none: ['Add friend', 'btn small solid'] };
    const acceptFr = (id) => () => this.setState({ frIn: s.frIn.filter((x) => x !== id), friends: [...s.friends, id], frMsg: mmF(id).name + ' is now your friend.' });
    const mmF = (id) => ALL_MANAGERS.find((m) => m.id === id);
    const friendsUi = {
      frQuery: s.frQuery, setFrQuery: (e) => this.setState({ frQuery: e.target.value }), frMsg: s.frMsg, myVid: '#HAR-1412',
      frHasQuery: !!fq, frNoQuery: !fq, frNone: !!fq && !frResults.length,
      frResults: frResults.map((m) => { const st = frState(m.id); return { name: m.name, club: m.club, vid: vidOf(m), div: m.div, status: m.status, dot: STATUS_DOT[m.status], badge: m.badge, uid: 'fr-' + m.id, btn: frBtn[st][0], btnCls: frBtn[st][1], act: st === 'incoming' ? acceptFr(m.id) : addFriend(m), open: () => this.setState({ mgrOpenId: m.id, mcTab: 'history', mcCmp: false, mcNote: '' }) }; }),
      frIncoming: s.frIn.map((id) => { const m = mmF(id); return { name: m.name, club: m.club, vid: vidOf(m), badge: m.badge, uid: 'fi-' + id, accept: acceptFr(id), decline: () => this.setState({ frIn: s.frIn.filter((x) => x !== id) }) }; }),
      frHasIncoming: s.frIn.length > 0,
      frList: s.friends.map((id) => { const m = mmF(id); return { name: m.name, club: m.club, status: m.status, dot: STATUS_DOT[m.status], badge: m.badge, uid: 'fl-' + id, canPlay: m.status === 'Online', challenge: () => this.setState({ lobby: { mode: 'out', mid: m.id, kind: 'Live match', stake: 200, exp: Date.now() + 300000, joined: false, ended: '' }, now: Date.now() }), open: () => this.setState({ mgrOpenId: m.id, mcTab: 'history', mcCmp: false, mcNote: '' }), remove: () => this.setState({ friends: s.friends.filter((x) => x !== id), frMsg: m.name + ' removed from friends.' }) }; }),
      frCount: s.friends.length + ' friends · ' + s.friends.filter((id) => mmF(id).status === 'Online').length + ' online',
      mcFriendText: s.mgrOpenId && s.mgrOpenId !== 'me' ? frBtn[frState(s.mgrOpenId)][0] : '', mcFriendCls: s.mgrOpenId && s.mgrOpenId !== 'me' ? frBtn[frState(s.mgrOpenId)][1] : 'btn small',
      mcFriend: () => { const id = s.mgrOpenId; if (!id || id === 'me') return; const st = frState(id); if (st === 'incoming') acceptFr(id)(); else if (st === 'none') addFriend(mmF(id))(); },
    };

