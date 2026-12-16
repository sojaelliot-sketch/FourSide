    // groups
    const GB = (c1, c2, emblem, letters) => ({ shape: 'round', c1, c2, trim: c2, pattern: 'halves', emblem, letters, layout: 'letters-emblem', stars: 0, ribbon: false });
    const GROUPS = [
      { id: 'g1', name: 'Lagos Legends', tag: 'LGL', badge: GB('#C9A75A', '#1A1A1A', 'crown', 'LGL'), members: 9, max: 10, rating: 1486, leader: 'Tobi', open: false, wins: 21, about: 'Top 10 managers only. Daily battles at 8 PM.' },
      { id: 'g2', name: 'Eko Elite', tag: 'EKO', badge: GB('#2F6F73', '#F1E6CF', 'wave', 'EKO'), members: 7, max: 10, rating: 1452, leader: 'Amara', open: true, wins: 17, about: 'Friendly but serious. Everyone plays group league games.' },
      { id: 'g3', name: 'Northern Stars', tag: 'NST', badge: GB('#5B4A82', '#F1E6CF', 'star', 'NST'), members: 10, max: 10, rating: 1430, leader: 'Chris', open: true, wins: 12, about: 'Kano, Kaduna, Abuja. Full right now.' },
      { id: 'g4', name: 'Coastline Crew', tag: 'CST', badge: GB('#7FA7CF', '#1E2738', 'anchor', 'CST'), members: 6, max: 10, rating: 1471, leader: 'Zara', open: false, wins: 19, about: 'We win cups. Ask Zara to join.' },
      { id: 'g5', name: 'Naija Ballers', tag: 'NJB', badge: GB('#3F7A5A', '#F7F5F0', 'ball', 'NJB'), members: 4, max: 10, rating: 1388, leader: 'Femi', open: true, wins: 5, about: 'New group. All levels welcome.' },
    ];
    const gd = s.grpDraft;
    const draftBadge = GB(gd.c1, '#F1E6CF', gd.emblem, (gd.tag || 'TAG').toUpperCase());
    const g = s.grp;
    const gMembers = g ? [{ id: 'me', name: 'You', club: s.clubName, role: g.role, status: 'Online', badge: s.badge }].concat(g.members.map((id) => { const m = ALL_MANAGERS.find((x) => x.id === id); return { id, name: m.name, club: m.club, role: g.leaderId ? (g.leaderId === id ? 'Leader' : 'Member') : g.joined && id === g.members[0] ? 'Leader' : 'Member', status: m.status, badge: m.badge }; })) : [];
    const myFriendsNotIn = g ? s.friends.filter((id) => !g.members.includes(id)) : [];
    const oppList = GROUPS.filter((x) => !g || x.name !== g.name); const oppG = oppList.find((x) => x.id === s.gbOpp) || oppList[0];
    const GLEAGUE = [['Lagos Legends', 18, 'LGL'], ['Coastline Crew', 15, 'CST'], ['Eko Elite', 13, 'EKO'], [g ? g.name : 'Northern Stars', g ? 0 : 9, g ? g.tag : 'NST'], ['Naija Ballers', 4, 'NJB']].sort((a, b) => b[1] - a[1]);
    const grpCost = s.subTier === 3 ? (s.legendFreeGrp ? 6000 : 0) : s.subTier === 2 ? 3000 : 6000;
    const groupsUi = {
      grpNone: !g, grpHas: !!g, grpMsg: s.grpMsg,
      gdName: gd.name, gdTag: gd.tag, setGdName: (e) => this.setState({ grpDraft: { ...gd, name: e.target.value.slice(0, 24) } }), setGdTag: (e) => this.setState({ grpDraft: { ...gd, tag: e.target.value.replace(/[^a-zA-Z0-9]/g, '').slice(0, 4).toUpperCase() } }),
      gdBadge: draftBadge,
      gdColours: B_COLOURS.slice(0, 12).map(([c, n]) => ({ c, n, ring: gd.c1 === c ? '#F1E6CF' : 'transparent', pick: () => this.setState({ grpDraft: { ...gd, c1: c } }) })),
      gdEmblems: ['star', 'crown', 'ball', 'bolt', 'flame', 'wave', 'anchor', 'castle'].map((k) => ({ name: k[0].toUpperCase() + k.slice(1), cls: gd.emblem === k ? 'btn small solid' : 'btn small', pick: () => this.setState({ grpDraft: { ...gd, emblem: k } }) })),
      gdPrivacy: [[true, 'Anyone can join'], [false, 'Invite only']].map(([v, n]) => ({ name: n, cls: gd.open === v ? 'btn small solid' : 'btn small', pick: () => this.setState({ grpDraft: { ...gd, open: v } }) })),
      gdShort: s.balance < grpCost, gdNeed: fmt(Math.max(0, grpCost - s.balance)), gdCanPay: s.balance >= grpCost, gdCostT: grpCost ? fmt(grpCost) + ' MW' : 'free with Legend',
      gdDemoOn: true, gdTopDemo: () => this.setState({ balance: s.balance + 2000, grpMsg: 'Prototype: 2,000 MW added so you can try creating a group.' }),
      createGroup: () => {
        const name = gd.name.trim(), tag = gd.tag.trim();
        if (name.length < 3) { this.setState({ grpMsg: 'Give your group a name of at least 3 letters.' }); return; }
        if (GROUPS.some((x) => x.name.toLowerCase() === name.toLowerCase())) { this.setState({ grpMsg: 'That name is taken. Try another.' }); return; }
        if (tag.length < 2) { this.setState({ grpMsg: 'Add a short tag of 2 to 4 letters, like HAR.' }); return; }
        if (s.balance < grpCost) return;
        this.setState({ balance: s.balance - grpCost, ...(s.subTier === 3 && !s.legendFreeGrp ? { legendFreeGrp: true } : {}), grp: { name, tag, badge: draftBadge, open: gd.open, role: 'Leader', members: [], bank: 0, level: 1 }, grpTab: 'members', grpMsg: name + ' is created. You are the leader. Invite your friends to fill it up.' });
      },
      browse: GROUPS.map((x) => { const req = s.grpJoinReq[x.id]; const full = x.members >= x.max; return { ...x, uid: 'gr-' + x.id, membersT: x.members + ' / ' + x.max + ' members', ratingT: fmt(x.rating), btn: full ? 'Full' : req ? 'Requested' : x.open ? 'Join' : 'Ask to join', btnCls: full || req || g ? 'btn small' : 'btn small solid', act: () => { if (full || req || g) return; if (x.open) this.setState({ grp: { name: x.name, tag: x.tag, badge: x.badge, open: true, role: 'Member', members: ['m2', 'm9', 'm3'].slice(0, 3), bank: 8400, level: 2, joined: true }, grpTab: 'members', grpMsg: 'You joined ' + x.name + '.' }); else this.setState({ grpJoinReq: { ...s.grpJoinReq, [x.id]: true }, grpMsg: 'Request sent to ' + x.leader + '.' }); } }; }),
      gName: g ? g.name : '', gTag: g ? g.tag : '', gBadge: g ? g.badge : null, gRole: g ? g.role : '', gCount: g ? gMembers.length + ' / 10 members' : '', gBank: g ? fmt(g.bank) : '0', gLevel: g ? 'Level ' + g.level : '', gPrivacy: g ? (g.open ? 'Anyone can join' : 'Invite only') : '', gIsLeader: !!g && g.role === 'Leader',
      grpTabs: [['members', 'Members'], ['battles', 'Battles'], ['comps', 'Competitions'], ['bank', 'Bank']].map(([k, n]) => ({ name: n, cls: s.grpTab === k ? 'btn small solid' : 'btn small', pick: () => this.setState({ grpTab: k }) })),
      gtMembers: s.grpTab === 'members', gtBattles: s.grpTab === 'battles', gtComps: s.grpTab === 'comps', gtBank: s.grpTab === 'bank',
      gMembers: gMembers.map((m, i) => ({ ...m, uid: 'gm' + i, dot: STATUS_DOT[m.status], roleC: m.role === 'Leader' ? '#E2CB95' : '#A7B0C2', canXfer: !!g && g.role === 'Leader' && m.id !== 'me', xfer: () => this.setState({ grpXfer: m.id }) })),
      gXferOn: !!s.grpXfer, gXferName: s.grpXfer ? (ALL_MANAGERS.find((x) => x.id === s.grpXfer) || {}).name : '',
      gXferYes: () => { const m = ALL_MANAGERS.find((x) => x.id === s.grpXfer); this.setState({ grp: { ...g, role: 'Member', leaderId: s.grpXfer }, grpXfer: null, grpMsg: m.name + ' now owns ' + g.name + '. You stay on as a member.' }); },
      gXferNo: () => this.setState({ grpXfer: null }),
      gOthers: s.grpsOther.map((x, i) => ({ name: x.name, tag: x.tag, role: x.role, sw: () => this.setState({ grp: x, grpsOther: [...s.grpsOther.filter((_, k) => k !== i), g].filter(Boolean), grpTab: 'members', grpMsg: 'Switched to ' + x.name + '.' }) })),
      gHasOthers: s.grpsOther.length > 0,
      gAnother: () => { if (s.subTier < 3) { this.setState({ upsell: { text: 'Owning more than one group is a Legend perk.', need: 3 } }); return; } this.setState({ grpsOther: [...s.grpsOther, g], grp: null, grpDraft: { name: '', tag: '', c1: '#5A4A8A', emblem: 'crown', open: true }, grpMsg: 'Create your next group. ' + g.name + ' is still yours: switch back any time.' }); },
      gInvites: myFriendsNotIn.map((id) => { const m = ALL_MANAGERS.find((x) => x.id === id); const inv = s.grpInvited[id]; return { name: m.name, club: m.club, badge: m.badge, uid: 'gi' + id, btn: inv ? 'Invited' : 'Invite', btnCls: inv ? 'btn small' : 'btn small solid', act: () => { if (inv) return; this.setState({ grpInvited: { ...s.grpInvited, [id]: true }, grpMsg: m.name + ' got your invite.' }); if (m.status === 'Online') setTimeout(() => { const st = this.state; if (!st.grp || st.grp.members.includes(id)) return; this.setState({ grp: { ...st.grp, members: [...st.grp.members, id] }, grpMsg: m.name + ' joined ' + st.grp.name + '.' }); }, 2200); } }; }),
      gHasInvites: myFriendsNotIn.length > 0, gNoInvites: !myFriendsNotIn.length,
      leaveGroup: () => this.setState({ grp: null, grpMsg: g && g.role === 'Leader' ? 'You closed ' + g.name + '. (In the real game a leader hands over first.)' : 'You left ' + (g ? g.name : '') + '.' }),
      gbOpps: oppList.map((x) => ({ name: x.tag, full: x.name, cls: oppG.id === x.id ? 'btn small solid' : 'btn small', pick: () => this.setState({ gbOpp: x.id }) })),
      gbOppName: oppG.name, gbOppBadge: oppG.badge, gbOppInfo: oppG.members + ' members · rating ' + fmt(oppG.rating) + ' · ' + oppG.wins + ' battle wins',
      gbSizes: [3, 4, 5].map((n) => ({ name: n + ' v ' + n, cls: s.gbSize === n ? 'btn small solid' : 'btn small', pick: () => this.setState({ gbSize: n }) })),
      gbStakes: [500, 1000, 2500, 5000].map((n) => ({ name: fmt(n) + ' MW', cls: s.gbStake === n ? 'btn small solid' : 'btn small', pick: () => this.setState({ gbStake: n }) })),
      gbPot: fmt(s.gbStake * 2), gbEnough: gMembers.length >= s.gbSize, gbShort: gMembers.length < s.gbSize, gbNeedT: 'You need ' + s.gbSize + ' members for a ' + s.gbSize + ' v ' + s.gbSize + '. You have ' + gMembers.length + '.',
      sendBattle: () => { if (gMembers.length < s.gbSize) return; this.setState({ gbSent: [{ opp: oppG.name, size: s.gbSize, stake: s.gbStake, state: 'Waiting for ' + oppG.leader + ' to accept' }, ...s.gbSent], grpMsg: 'Battle challenge sent to ' + oppG.name + '. When they accept, each member plays one match and the most wins takes the pot.' }); },
      gbHasSent: s.gbSent.length > 0, gbSentRows: s.gbSent.map((b) => ({ ...b, txt: b.size + ' v ' + b.size + ' vs ' + b.opp + ' · stake ' + fmt(b.stake) + ' MW each' })),
      gLeague: GLEAGUE.map(([n, pts, tag], i) => ({ pos: i + 1, n, pts, tag, me: g && n === g.name, col: g && n === g.name ? '#F1E6CF' : '#EDEFF3' })),
      gLeagueIn: s.grpLeague, gLeagueOut: !s.grpLeague, joinGLeague: () => this.setState({ grpLeague: true, grpMsg: 'Your group is in this week\'s Group League. Every win by a member scores a point.' }),
      gComps: [['Group League', 'Weekly', 'Every member win scores a point for the group. Top 3 groups get paid on Sunday.', '1st 20,000 · 2nd 10,000 · 3rd 5,000 MW'], ['Group Cup', 'Monthly', 'Knockout battles between groups, 4 v 4. Draw on the 1st of the month.', 'Winner 30,000 MW + a gold badge ring'], ['Derby Day', 'Saturdays', 'Your group against its rival group, every member plays. Bragging rights and a bonus.', 'Winning group 5,000 MW']].map(([n, when, about, prize]) => ({ n, when, about, prize })),
      gBankRows: [['Group League prize · 2nd place', '+10,000', '#9CCB9F'], ['Battle won vs Naija Ballers', '+2,000', '#9CCB9F'], ['Battle lost vs Lagos Legends', '−1,000', '#E8B9A6'], ['Kemi put in', '+400', '#9CCB9F']].map(([x, v, c]) => ({ x, v, c })),
      gBankNote: g && g.joined ? 'Prizes land here. The leader can share them out or use them for battle stakes.' : 'Your bank is empty. Prizes from battles and group competitions land here, and members can put MW in.',
      gDonate: () => { if (!g || s.balance < 500) return; this.setState({ balance: s.balance - 500, grp: { ...g, bank: g.bank + 500 }, grpMsg: 'You put 500 MW into the group bank.' }); },
      gShare: () => { if (!g || g.role !== 'Leader' || !g.bank) { this.setState({ grpMsg: 'Only the leader can share out the bank, and it needs MW in it.' }); return; } const each = Math.floor(g.bank / gMembers.length); this.setState({ balance: s.balance + each, grp: { ...g, bank: 0 }, grpMsg: 'Shared ' + fmt(each) + ' MW with each member.' }); },
    };
