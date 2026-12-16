    // inbox (replaces the profile button)
    const NOTES_SAMPLE = [
      { id: 'n1', icon: 'ball', title: 'Division match today', text: 'Northside Rovers at home. Kunle is online.', when: '9:00 AM', go: () => this.setState({ page: 'play', inboxOpen: false }) },
      { id: 'n2', icon: 'gift', title: 'Daily spin is ready', text: 'Coins, packs or the 5,000 MW jackpot.', when: '7:00 AM', go: () => this.setState({ page: 'club', tab: 'overview', inboxOpen: false, spinOpen: true }) },
      { id: 'n3', icon: 'tag', title: 'Your listing is getting looks', text: '23 managers viewed your player this morning.', when: 'Yesterday', go: () => this.setState({ page: 'transfers', tfTab: 'sell', inboxOpen: false }) },
      { id: 'n4', icon: 'bolt', title: 'Golden Hour at 8 PM', text: 'Match rewards are 1.5× for one hour.', when: 'Yesterday', go: () => this.setState({ page: 'news', inboxOpen: false }) },
    ];
    // real site: your notifications from the server (REAL.icon picks one of the icons below by kind)
    const NOTES = REAL ? (s.rNotes || []).map((n) => ({ id: n.id, icon: REAL.icon(n), title: n.title, text: n.body || '', when: REAL.ago(n.createdAt), read: n.read, go: () => this.realOpenNote(n) })) : NOTES_SAMPLE;
    const ICONS = { ball: 'M8 1.5a6.5 6.5 0 1 0 0 13a6.5 6.5 0 1 0 0-13zM8 4.6l2.6 1.9-1 3H6.4l-1-3z', gift: 'M2.5 6.5h11v2h-11zM3.5 8.5h9v5h-9zM8 6.5v7M8 6.5C6 3 3.6 4.4 5.4 6.5M8 6.5c2-3.5 4.4-2.1 2.6 0', tag: 'M2 2.5h5.5l6.5 6.5-5 5L2.5 7.5zM5 5.2h.01', bolt: 'M9 1.5 3.5 9h4l-1 5.5L12.5 7h-4z', swords: 'M2.5 2.5l7 7M13.5 2.5l-7 7M8.8 11.2l2 2M7.2 11.2l-2 2M11.5 12.5l2 1-1-2M4.5 12.5l-2 1 1-2', person: 'M8 2.5a2.6 2.6 0 1 0 0 5.2a2.6 2.6 0 1 0 0-5.2zM3 14c.6-3 2.6-4.5 5-4.5s4.4 1.5 5 4.5', coins: 'M3 5.5c0-1.4 2.2-2.5 5-2.5s5 1.1 5 2.5-2.2 2.5-5 2.5-5-1.1-5-2.5zM3 5.5v5c0 1.4 2.2 2.5 5 2.5s5-1.1 5-2.5v-5' };
    const inCh = s.inbox.filter((c) => chStatus(c) === 'waiting').map((c) => { const m = mm(c.mid); return { id: c.id, kind: 'challenges', icon: ICONS.swords, title: m.name + ' challenged you', text: c.kind + ' · stake ' + c.stake + ' MW · ' + clock(left(c.exp)) + ' left in the lobby', when: 'Now', unread: true, acts: [{ name: 'Join', cls: 'btn small solid', go: joinCh(c) }, { name: 'Decline', cls: 'btn small', go: declineCh(c) }] }; });
    const inFr = s.frIn.map((id) => { const m = mmF(id); return { id: 'f' + id, kind: 'friends', icon: ICONS.person, title: m.name + ' wants to be friends', text: m.club + ' · once you accept you can challenge each other', when: 'Today', unread: true, acts: [{ name: 'Accept', cls: 'btn small solid', go: acceptFr(id) }, { name: 'Decline', cls: 'btn small', go: () => this.setState({ frIn: s.frIn.filter((x) => x !== id) }) }] }; });
    const inOf = (REAL ? [] : OFFERS).filter((o) => !s.offerState[o.id]).map((o) => ({ id: o.id, kind: 'offers', icon: ICONS.coins, title: 'Offer from ' + o.from.split(' · ')[0], text: o.text, when: 'Today', unread: true, acts: [{ name: 'View offer', cls: 'btn small', go: () => this.setState({ page: 'lounge', lgTab: 'offers', inboxOpen: false }) }] }));
    const inNo = NOTES.map((n) => ({ id: n.id, kind: 'club', icon: ICONS[n.icon], title: n.title, text: n.text, when: n.when, unread: REAL ? !n.read : !s.notesRead[n.id], acts: [{ name: 'Open', cls: 'btn small', go: () => { if (!REAL) this.setState({ notesRead: { ...s.notesRead, [n.id]: true } }); n.go(); } }] }));
    const inAll = [...inCh, ...inFr, ...inOf, ...inNo];
    const inUnread = inAll.filter((x) => x.unread).length;
    const IN_TABS = [['all', 'All'], ['challenges', 'Challenges'], ['friends', 'Friends'], ['offers', 'Offers'], ['club', 'Club']];
    const inboxUi = {
      inboxOpen: s.inboxOpen, toggleInbox: () => this.setState({ inboxOpen: !s.inboxOpen }), closeInbox: () => this.setState({ inboxOpen: false }),
      inBadge: (REAL ? s.rUnread : inUnread) > 9 ? '9+' : String(REAL ? s.rUnread : inUnread), inHasBadge: (REAL ? s.rUnread : inUnread) > 0,
      inTabs: IN_TABS.map(([k, n]) => { const c = k === 'all' ? inAll.length : inAll.filter((x) => x.kind === k).length; return { name: n + (c ? ' · ' + c : ''), cls: s.inTab === k ? 'btn small solid' : 'btn small', pick: () => this.setState({ inTab: k }) }; }),
      inItems: inAll.filter((x) => s.inTab === 'all' || x.kind === s.inTab).map((x, i) => ({ ...x, dotOp: x.unread ? 1 : 0, delay: Math.min(i, 8) * 40 + 'ms' })),
      inEmpty: !inAll.filter((x) => s.inTab === 'all' || x.kind === s.inTab).length,
      inReadAll: () => (REAL ? this.realReadAll() : this.setState({ notesRead: Object.fromEntries(NOTES.map((n) => [n.id, true])) })),
    };
