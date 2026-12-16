    // news
    const NEWS = [
      { id: 41, who: 'Zara', club: 'Coastline FC', mid: 'm5', ago: '12 min', text: 'Five wins in a row. Division 1 title is coming home to Coastline. Who wants it?', hype: 7, replies: 14 },
      { id: 40, who: 'Tobi', club: 'Lagos Lions', mid: 'm1', ago: '35 min', text: 'Harbour Athletic, see you on matchday 7. Bring your keeper a towel.', hype: 4, replies: 9 },
      { id: 39, who: 'Amara', club: 'Eko City', mid: 'm2', ago: '1 h', text: 'Who wins the Division 2 title?', poll: ['Eko City', 'Lagos Lions', 'Harbour Athletic'], pollVotes: [41, 33, 26], hype: 3, replies: 6 },
      { id: 38, who: 'Chris', club: 'Kano Comets', mid: 'm10', ago: '2 h', text: 'Looking for a cheap keeper, 70+ OVR. DM me offers.', hype: 1, replies: 3 },
    ];
    const WIRE = [['Pull', 'Bisi pulled a Legendary from an Elite pack: Dayo Akin, 91.'], ['Jackpot', 'Kemi hit the daily spin jackpot: 5,000 MW.'], ['Transfer', 'Coastline FC sign Leo Martins from Port City for 5,900 MW.'], ['Result', 'Lagos Lions 1–0 Iron Wolves. Chidi Eze scores again.'], ['Cup', 'Coastline FC beat Port City on penalties in the Fourside Cup.'], ['Record', 'Abuja Stars are unbeaten in 12. A new Fourside record.']].map(([k, x]) => ({ k, x }));
    const REPLIES = {
      41: [['m7', 'Bisi', 'Abuja Stars', 'Coming home? Abuja Stars are 4 points clear. Check the table.', '10 min'], ['m1', 'Tobi', 'Lagos Lions', 'Five wins against Division 3 sides. Relax.', '9 min'], ['m5', 'Zara', 'Coastline FC', '@Bisi matchday 7. Bring your best four.', '7 min'], ['m8', 'Rafa', 'Port City', 'Still hurting from that penalty shootout.', '4 min']],
      40: [['m2', 'Amara', 'Eko City', 'Both of you are chasing Eko City anyway.', '30 min'], ['m3', 'Kemi', 'Northside Rovers', 'Harbour beat us fair. They will bring more than a towel.', '22 min']],
      39: [['m1', 'Tobi', 'Lagos Lions', 'Lagos Lions. Write it down.', '50 min'], ['m4', 'Jide', 'Kestrel Town', 'Eko City by 3 points.', '41 min']],
      38: [['m6', 'Femi', 'Ibadan United', 'Tayo Ojo, 68 OVR, 400 MW. Close enough?', '1 h']],
    };
    const myPosts = s.nwPosts.map((x) => ({ ...x, who: 'You', club: s.clubName, mid: 'me', ago: 'now', hype: 0, replies: 0 }));
    const allPosts = myPosts.concat(NEWS);
    const listPosts = s.nwTab === 'new' ? allPosts : s.nwTab === 'mine' ? myPosts : allPosts.slice().sort((a, b) => b.hype - a.hype);
    const postRow = (x) => {
      const h = x.hype + (s.hyped[x.id] ? 1 : 0); const voted = s.votes[x.id];
      const pv = x.poll ? x.poll.map((o, i) => (x.pollVotes ? x.pollVotes[i] : 0) + (voted === i ? 1 : 0)) : [];
      const tot = pv.reduce((a, b) => a + b, 0) || 1;
      return { ...x, badge: x.mid === 'me' ? s.badge : ALL_MANAGERS.find((m) => m.id === x.mid).badge, uid: 'nw' + x.id, hypeT: '🔥 ' + h, front: h >= 5, hypeCls: s.hyped[x.id] ? 'btn small solid' : 'btn small', hypeLbl: s.hyped[x.id] ? 'Hyped' : 'Hype', hypeIt: () => this.setState({ hyped: { ...s.hyped, [x.id]: !s.hyped[x.id] } }), repliesT: x.replies + ' replies', hasPoll: !!x.poll, pollRows: (x.poll || []).map((o, i) => ({ o, pct: Math.round((pv[i] / tot) * 100) + '%', w: Math.round((pv[i] / tot) * 100) + '%', mine: voted === i, bg: voted === i ? 'rgba(241,230,207,.28)' : 'rgba(241,230,207,.1)', vote: () => this.setState({ votes: { ...s.votes, [x.id]: i } }) })), pollTotal: tot + ' votes' + (voted !== undefined ? ' · you voted' : ''),
        repShown: !!s.repOpen[x.id], repBtn: s.repOpen[x.id] ? 'Hide replies' : (x.replies + (s.repMine[x.id] || []).length) + ' replies',
        repToggle: () => this.setState({ repOpen: { ...s.repOpen, [x.id]: !s.repOpen[x.id] } }),
        repList: (REPLIES[x.id] || []).map(([mid, who, club, text, ago]) => ({ who, club, text, ago, badge: ALL_MANAGERS.find((m) => m.id === mid).badge, open: () => this.setState({ mgrOpenId: mid, mcTab: 'history', mcCmp: false, mcNote: '' }) })).concat((s.repMine[x.id] || []).map((text) => ({ who: 'You', club: s.clubName, text, ago: 'now', badge: s.badge, open: () => {} }))).map((r, i) => ({ ...r, uid: 'rp' + x.id + '-' + i })),
        repMore: x.replies > (REPLIES[x.id] || []).length ? 'Showing the latest ' + (REPLIES[x.id] || []).length + ' of ' + x.replies : '',
        repDraft: s.repDraft[x.id] || '', setRep: (e) => this.setState({ repDraft: { ...s.repDraft, [x.id]: e.target.value.slice(0, 200) } }),
        sendRep: () => { const tx = (s.repDraft[x.id] || '').trim(); if (!tx) return; this.setState({ repMine: { ...s.repMine, [x.id]: [...(s.repMine[x.id] || []), tx] }, repDraft: { ...s.repDraft, [x.id]: '' } }); },
        repKey: (e) => { if (e.key === 'Enter') { const tx = (s.repDraft[x.id] || '').trim(); if (!tx) return; this.setState({ repMine: { ...s.repMine, [x.id]: [...(s.repMine[x.id] || []), tx] }, repDraft: { ...s.repDraft, [x.id]: '' } }); } }, open: x.mid === 'me' ? () => {} : () => this.setState({ mgrOpenId: x.mid, mcTab: 'history', mcCmp: false, mcNote: '' }) };
    };
    const lead = postRow(NEWS[0]);
    const news = {
      isNews: s.page === 'news', nwMsg: s.nwMsg, hasLead: true,
      nwTabs: [['top', 'Top'], ['new', 'New'], ['wire', 'Wire'], ['mine', 'Mine']].map(([k, n]) => ({ name: n, cls: s.nwTab === k ? 'btn small solid' : 'btn small', pick: () => this.setState({ nwTab: k }) })),
      nwIsWire: s.nwTab === 'wire', nwIsPosts: s.nwTab !== 'wire', nwNoMine: s.nwTab === 'mine' && !myPosts.length,
      lead, nwPostsList: listPosts.map(postRow), wire: WIRE,
      nwDraft: s.nwDraft, setNwDraft: (e) => this.setState({ nwDraft: e.target.value.slice(0, 280) }), nwCount: s.nwDraft.length + ' / 280',
      nwPoll: s.nwPoll, togglePoll: () => this.setState({ nwPoll: !s.nwPoll }), pollBtn: s.nwPoll ? 'Remove poll' : 'Add a poll',
      nwOptRows: s.nwOpts.map((v, i) => ({ v, ph: 'Option ' + (i + 1), set: (e) => this.setState({ nwOpts: s.nwOpts.map((x, j) => (j === i ? e.target.value.slice(0, 40) : x)) }) })),
      addOpt: () => { if (s.nwOpts.length < 4) this.setState({ nwOpts: [...s.nwOpts, ''] }); }, canAddOpt: s.nwPoll && s.nwOpts.length < 4,
      postNews: () => { const tx = s.nwDraft.trim(); if (!tx) { this.setState({ nwMsg: 'Write something first.' }); return; } const opts = s.nwPoll ? s.nwOpts.map((x) => x.trim()).filter(Boolean) : []; if (s.nwPoll && opts.length < 2) { this.setState({ nwMsg: 'A poll needs at least 2 options.' }); return; } this.setState({ nwPosts: [{ id: 100 + s.nwPosts.length, text: tx, ...(opts.length ? { poll: opts, pollVotes: opts.map(() => 0) } : {}) }, ...s.nwPosts], nwDraft: '', nwPoll: false, nwOpts: ['', ''], nwTab: 'new', nwMsg: 'Posted. Every Fourside group can read it now. 5 hypes puts it on the front page and pays you 50 MW.' }); },
      todayNums: [['Matches played', '1,284'], ['Goals', '3,912'], ['Packs opened', '416'], ['MW won', '214k']].map(([k, v]) => ({ k, v })),
      events: [['Golden Hour', 'Matches pay 1.5× · 38 min left', '#E2CB95'], ['Flash Sale', 'Market prices cut · 2 h left', '#9CCB9F'], ['Quiz at 9 PM', 'First right answer wins 300 MW', '#A9C1E8'], ['Mystery Drop', 'Claim a free reward · 112 left', '#F1E6CF']].map(([n, x, c]) => ({ n, x, c, hasAct: false, hasOpts: false, opts: [] })),
    };
