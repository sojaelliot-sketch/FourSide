    /* ── The Lounge on the real site: chat rooms, managers and their cards, friends, groups; the leaderboard; the plans page ── */
    let lgReal = {};
    if (REAL) {
      const myId = this.myClubId();
      const lsay = (k, t) => this.setState({ [k]: t });
      const lgDo = (path, body, ok, what, msgKey) => REAL.api(path, body || {}, { idem: true }).then((r) => { if (ok) ok(r); this.realLg(what); this.realLoad(); return r; }, (e) => { lsay(msgKey, e.message); this.realLg(what); return null; });
      const bOf = (b, club) => (b ? REAL.badgeIn(b, START_BADGE) : badgeOf(club));
      const DIV = (t) => 'Division ' + (t || 4);
      const day = (iso) => (iso ? new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : '');
      const openMgr = (id) => () => this.setState({ mgrOpenId: id, mcCmp: false, mcNote: '', mcTheirSel: 0, mcTab: 'history' });
      const mgrs = s.rMgrs ? s.rMgrs.managers : [];
      const mgrBy = (id) => mgrs.find((m) => m.clubId === id) || {};

      // chat
      const ch = s.rChat, rooms = s.rRooms ? s.rRooms.rooms : [];
      const sendChat = () => { const t = s.chatDraft.trim(); if (!t) return; this.setState({ chatDraft: '' }); REAL.api('/api/lounge/chat', { room: s.room || 'general', text: t }).then(() => this.realLg('chat'), (e) => { lsay('lgMsg', e.message); this.setState({ chatDraft: t }); }); };
      const chatUi = {
        rooms: rooms.map((r) => ({ name: r.name, online: r.here, cls: (s.room || 'general') === r.id ? 'nav on' : 'nav', pick: () => this.setState({ room: r.id, lgMsg: '' }) })),
        roomName: ch ? ch.name : 'General', roomOnline: ch ? ch.here : 0,
        chatMsgs: (ch ? ch.messages : []).map((m) => ({ who: m.mine ? 'You' : m.club, text: m.removed ? 'Message removed by the chat bot.' : m.text, align: m.mine ? 'flex-end' : 'flex-start', bg: m.mine ? '#F1E6CF' : 'rgba(255,255,255,.06)', fg: m.mine ? '#141A26' : '#EDEFF3' })),
        sendChat, chatKey: (e) => { if (e.key === 'Enter') sendChat(); },
        roomPeople: (ch ? ch.people : []).filter((p) => p.clubId !== myId).map((p) => ({ name: p.club, club: p.rank || '', dot: STATUS_DOT.Online, open: openMgr(p.clubId) })),
      };

      // managers
      const q = s.mgrQuery.trim().toLowerCase();
      const mgrUi = {
        mgrList: mgrs.filter((m) => !q || (m.club + ' ' + m.voltaId + ' ' + (m.group ? m.group.tag : '')).toLowerCase().includes(q))
          .map((m) => ({ name: m.club, club: m.voltaId + (m.group ? ' · ' + m.group.tag : ''), rating: fmt(m.rating || 0), status: m.status, div: DIV(m.tier), dot: STATUS_DOT[m.status] || STATUS_DOT.Offline, badge: bOf(m.badge, m.club), uid: 'rml-' + m.clubId, open: openMgr(m.clubId) })),
      };

      // the manager card
      const profId = s.mgrOpenId === 'me' ? myId : s.mgrOpenId;
      const pr = profId ? (s.rProf || {})[profId] : null;
      const fr = s.rFr;
      const frStatus = (id) => { if (!fr) return 'none'; if (fr.friends.some((f) => f.clubId === id)) return 'friends'; if (fr.incoming.some((x) => x.club.clubId === id)) return 'asked_you'; if (fr.outgoing.some((x) => (x.club || x).clubId === id)) return 'requested'; return 'none'; };
      const frRel = (id) => (pr && pr.clubId === id && !fr ? pr.friend : frStatus(id));
      const FRB = { friends: ['Friends ✓', 'btn small'], requested: ['Request sent', 'btn small'], asked_you: ['Accept request', 'btn small solid'], none: ['Add friend', 'btn small solid'] };
      const askFriend = (id, msgKey) => lgDo('/api/friends/request', { clubId: id }, (r) => { lsay(msgKey, r && r.friends ? 'You are friends now.' : 'Friend request sent.'); if (s.mgrOpenId) this.realProfile(id, true); }, 'friends', msgKey);
      const answerFriend = (id, accept, msgKey) => { const x = fr && fr.incoming.find((i) => i.club.clubId === id || i.id === id); if (!x) return; lgDo('/api/friends/respond', { id: x.id, accept }, () => { lsay(msgKey, accept ? x.club.name + ' is now your friend.' : ''); this.realMoney(); }, 'friends', msgKey); };
      const goPlayWith = (id) => this.setState({ mgrOpenId: null, page: 'play', pvpWho: id });
      const hist = pr ? pr.history : [];
      const res = (h) => (h.score[0] > h.score[1] ? 'W' : h.score[0] < h.score[1] ? 'L' : 'D');
      const KIND = { pvp: 'PvP', league: 'League', cup: 'Cup', friendly: 'Friendly', tournament: 'Tournament', battle: 'Battle', ai: 'Vs AI' };
      const kindOf = (k) => KIND[k] || (k ? k[0].toUpperCase() + k.slice(1) : 'Match');
      const streak = (() => { if (!hist.length) return '—'; const r0 = res(hist[0]); let n = 0; for (const h of hist) { if (res(h) !== r0) break; n++; } return n + ' ' + { W: n > 1 ? 'wins' : 'win', D: n > 1 ? 'draws' : 'draw', L: n > 1 ? 'losses' : 'loss' }[r0]; })();
      const byKind = {};
      hist.forEach((h) => { const k = kindOf(h.kind), o = byKind[k] || (byKind[k] = { W: 0, D: 0, L: 0 }); o[res(h)]++; });
      const rec = pr ? pr.record : { wins: 0, draws: 0, losses: 0 }, played = rec.wins + rec.draws + rec.losses;
      const STATS = (st) => (st ? Object.values(st).slice(0, 5) : [0, 0, 0, 0, 0]);
      const theirs = pr ? pr.squad : [];
      const mcSel = theirs[s.mcTheirSel] || theirs[0];
      const mineSel = PLAYERS.find((p) => p.id === s.mcMineSel) || PLAYERS.find((p) => p.pos !== 'GK') || PLAYERS[0];
      const cardUi = !s.mgrOpenId ? {} : {
        mgrOpen: true,
        mc: pr ? {
          name: pr.club, club: pr.voltaId + (pr.group ? ' · ' + pr.group.name : ''), div: DIV(pr.tier), status: pr.status, dot: STATUS_DOT[pr.status] || STATUS_DOT.Offline,
          rating: fmt(pr.rating || 0), form: hist.slice(0, 5).map(res).join(' ') || '—', streak, joined: day(pr.since), gf: pr.goals, ga: pr.goalsAgainst || 0,
          h2h: pr.headToHead ? pr.headToHead.won + 'W ' + pr.headToHead.drawn + 'D ' + pr.headToHead.lost + 'L' : '—', badge: bOf(pr.badge, pr.club),
          recent: hist.slice(0, 5).map((h) => { const r = res(h); return { res: r, opp: h.opponent, score: h.score.join('-'), kind: h.final ? 'Final' : kindOf(h.kind), bg: RES_BG[r][0], fg: RES_BG[r][1], canWatch: !!(h.replay && h.id), watch: () => { this.setState({ mgrOpenId: null }); REAL.api('/api/matches/replay?id=' + encodeURIComponent(h.id)).then((d) => this.realOpenMatch({ status: 'live', id: h.id, online: false }, { label: 'Replay · ' + pr.club + ' vs ' + h.opponent, replay: d }), (e) => REAL.toast((e && e.message) || 'That replay is gone.')); } }; }),
          records: [{ name: 'All games', wdl: rec.wins + 'W ' + rec.draws + 'D ' + rec.losses + 'L', pct: played ? Math.round((rec.wins / played) * 100) + '%' : '—' }]
            .concat(Object.entries(byKind).map(([k, o]) => { const n = o.W + o.D + o.L; return { name: k + ' · last 10', wdl: o.W + 'W ' + o.D + 'D ' + o.L + 'L', pct: Math.round((o.W / n) * 100) + '%' }; })),
          hasLv: !!pr.levels, lvls: pr.levels ? [['Manager', pr.levels.manager], ['Team', pr.levels.team]].map(([n, l]) => ({ name: n, lv: 'Lv ' + l.level + ' · ' + l.title, pct: l.pct + '%', sub: l.max ? fmt(l.xp) + ' XP · max' : fmt(l.xp) + ' XP · ' + fmt(l.toNext) + ' to Lv ' + (l.level + 1) })) : [],
          trophyList: pr.trophies.map((t) => ({ name: t.name, when: day(t.at) })), noTrophies: !pr.trophies.length,
          squad: theirs.map((p) => ({ name: p.name + (p.captain ? ' (C)' : ''), pos: p.pos, ovr: p.ovr, rarity: p.rarity, rc: RC[p.rarity], value: fmt(p.value) })),
        } : { name: 'Loading…', club: '', div: '', status: '', dot: STATUS_DOT.Offline, rating: '', form: '', streak: '', joined: '', gf: '', ga: '', h2h: '', badge: s.badge, recent: [], records: [], hasLv: false, lvls: [], trophyList: [], noTrophies: false, squad: [] },
        mcNotMe: !!profId && profId !== myId,
        mcChallenge: () => { if (!pr) return; const st = frRel(pr.clubId); if (st !== 'friends') { this.setState({ mcNote: 'You can only challenge friends. Send ' + pr.club + ' a friend request first, and challenge them once they accept.' }); return; } if (pr.status === 'Offline') { this.setState({ mcNote: pr.club + ' is offline. Challenges go to friends who are online.' }); return; } goPlayWith(pr.clubId); },
        mcOffer: () => { if (!pr) return; this.setState({ mgrOpenId: null, page: 'lounge', lgTab: 'offers', ofMgr: pr.clubId, ofTheir: null }); },
        mcFriendText: pr ? FRB[frRel(pr.clubId)][0] : '', mcFriendCls: pr ? FRB[frRel(pr.clubId)][1] : 'btn small',
        mcFriend: () => { if (!pr) return; const st = frRel(pr.clubId); if (st === 'none') askFriend(pr.clubId, 'mcNote'); else if (st === 'asked_you') answerFriend(pr.clubId, true, 'mcNote'); },
        mcTheirs: theirs.map((p, i) => ({ name: p.name.split(' ').pop() + ' · ' + p.ovr, cls: (s.mcTheirSel || 0) === i ? 'btn small solid' : 'btn small', pick: () => this.setState({ mcTheirSel: i }) })),
        mcCmp: mcSel ? cmpOf(mineSel, [mcSel.name, mcSel.pos, mcSel.ovr, mcSel.rarity, STATS(mcSel.stats)]) : { rows: [] },
        mcCmpOn: s.mcCmp && !!mcSel,
      };

      // friends
      const fq = s.frQuery.trim().toLowerCase().replace(/^#/, '');
      const fCard = (c, st, key) => ({ name: c.name, club: c.mmr ? 'rating ' + fmt(c.mmr) : c.rank || 'Manager', vid: String(c.voltaId || '').replace('-', '\u2011'), div: c.rank || '', status: c.online ? 'Online' : 'Offline', dot: c.online ? STATUS_DOT.Online : STATUS_DOT.Offline, badge: bOf(c.badge, c.name), uid: key + c.clubId,
        btn: FRB[st][0], btnCls: FRB[st][1], act: () => (st === 'none' ? askFriend(c.clubId, 'frMsg') : st === 'asked_you' ? answerFriend(c.clubId, true, 'frMsg') : null), open: openMgr(c.clubId) });
      const sugg = mgrs.filter((m) => frStatus(m.clubId) === 'none').slice(0, 8).map((m) => ({ clubId: m.clubId, name: m.club, voltaId: m.voltaId, rank: DIV(m.tier), online: m.status !== 'Offline', badge: m.badge }));
      const found = fq && s.rFrSearch ? s.rFrSearch.results : [];
      const friendsList = fr ? fr.friends : [];
      const frUi = {
        myVid: fr ? fr.me.voltaId : '', frHasQuery: !!fq, frNoQuery: !fq, frNone: !!fq && !!s.rFrSearch && !found.length,
        frResults: fq ? found.filter((c) => c.clubId !== myId).map((c) => fCard(c, c.relation || frStatus(c.clubId), 'rfr-')) : sugg.map((c) => fCard(c, 'none', 'rfs-')),
        frIncoming: (fr ? fr.incoming : []).map((x) => ({ name: x.club.name, club: x.club.rank || 'Manager', vid: x.club.voltaId, badge: bOf(x.club.badge, x.club.name), uid: 'rfi-' + x.id, accept: () => answerFriend(x.id, true, 'frMsg'), decline: () => answerFriend(x.id, false, 'frMsg') })),
        frHasIncoming: !!fr && fr.incoming.length > 0,
        frList: friendsList.map((c) => ({ name: c.name, club: c.rank || 'Manager', status: c.online ? 'Online' : 'Offline', dot: c.online ? STATUS_DOT.Online : STATUS_DOT.Offline, badge: bOf(c.badge, c.name), uid: 'rfl-' + c.clubId, canPlay: !!c.online,
          challenge: () => goPlayWith(c.clubId), open: openMgr(c.clubId), remove: () => lgDo('/api/friends/remove', { clubId: c.clubId }, () => lsay('frMsg', c.name + ' removed from friends.'), 'friends', 'frMsg') })),
        frCount: friendsList.length + ' friends · ' + friendsList.filter((c) => c.online).length + ' online',
      };

      // groups
      const G = s.rGroups;
      const mine = G ? G.mine : [];
      const g = s.grpNew ? null : mine.find((x) => x.id === s.grpSel) || mine[0] || null;
      const gBadgeOf = (x) => GB(x.color || '#3F7A5A', '#F1E6CF', x.emblem || 'ball', x.tag);
      const isOwn = !!g && g.role === 'Owner';
      const gsay = (t) => lsay('grpMsg', t);
      const gDo = (path, body, ok) => lgDo(path, body, ok, 'groups', 'grpMsg');
      const gd = s.grpDraft, cost = G ? G.create.cost : 6000;
      const EMB = ['star', 'crown', 'ball', 'bolt', 'flame', 'wave', 'anchor', 'castle'];
      const others = (G ? G.browse : []);
      const oppG = others.find((x) => x.id === s.gbOpp) || others[0] || null;
      const memIds = g ? g.members.map((m) => m.clubId) : [];
      const invited = g && g.invited ? g.invited.map((x) => x.clubId) : [];
      const invitable = g ? friendsList.filter((c) => !memIds.includes(c.clubId)) : [];
      const BST = { asked: 'Waiting for an answer', playing: 'Playing now: check Competitions for your game', done: 'Finished', declined: 'Turned down', cancelled: 'Called off', expired: 'Ran out of time' };
      const grpUi = {
        grpNone: !g, grpHas: !!g,
        gdBadge: GB(gd.c1, '#F1E6CF', gd.emblem, (gd.tag || 'TAG').toUpperCase()),
        gdEmblems: EMB.map((k) => ({ name: k[0].toUpperCase() + k.slice(1), cls: gd.emblem === k ? 'btn small solid' : 'btn small', pick: () => this.setState({ grpDraft: { ...gd, emblem: k } }) })),
        gdShort: s.balance < cost, gdNeed: fmt(Math.max(0, cost - s.balance)), gdCanPay: s.balance >= cost, gdCostT: cost ? fmt(cost) + ' MW' : 'free with Legend', gdDemoOn: false,
        createGroup: () => {
          if (G && !G.create.canCreate) { this.setState({ upsell: { text: 'Owning more than one group is a Legend perk.', need: 3 } }); return; }
          gDo('/api/groups', { name: gd.name.trim(), tag: gd.tag.trim(), color: gd.c1, emblem: gd.emblem, open: gd.open }, (r) => { this.setState({ grpNew: false, grpSel: r.group.id, grpTab: 'members' }); gsay(r.group.name + ' is created. You are the leader. Invite your friends to fill it up.'); });
        },
        browse: others.map((x) => { const full = x.count >= x.max; return { name: x.name, tag: x.tag, about: x.about || 'No description yet.', badge: gBadgeOf(x), leader: x.owner, uid: 'rgr-' + x.id, membersT: x.count + ' / ' + x.max + ' members', ratingT: fmt(x.rating),
          btn: full ? 'Full' : x.requested ? 'Requested' : x.invitedYou ? 'Accept invite' : x.open ? 'Join' : 'Ask to join', btnCls: full || x.requested || g ? 'btn small' : 'btn small solid',
          act: () => { if (full || x.requested || g) return; gDo('/api/groups/join', { groupId: x.id }, (r) => { if (r.joined) { this.setState({ grpSel: x.id, grpTab: 'members' }); gsay('You joined ' + x.name + '.'); } else gsay('Request sent to ' + x.owner + '.'); }); } }; }),
        gName: g ? g.name : '', gTag: g ? g.tag : '', gBadge: g ? gBadgeOf(g) : null, gRole: isOwn ? 'Leader' : 'Member', gCount: g ? g.count + ' / ' + g.max + ' members' : '',
        gBank: g ? fmt(g.bank) : '0', gLevel: g ? 'Level ' + g.level : '', gPrivacy: g ? (g.open ? 'Anyone can join' : 'Invite only') : '', gIsLeader: isOwn,
        gMembers: g ? g.members.map((m, i) => ({ id: m.clubId, name: m.clubId === myId ? 'You' : m.club, club: m.clubId === myId ? s.clubName : (m.rank || '') + ' · rating ' + fmt(m.rating || 0), role: m.owner ? 'Leader' : 'Member', status: m.status, badge: m.clubId === myId ? s.badge : bOf(mgrBy(m.clubId).badge, m.club),
          uid: 'rgm' + i, dot: STATUS_DOT[m.status] || STATUS_DOT.Offline, roleC: m.owner ? '#E2CB95' : '#A7B0C2', canXfer: isOwn && m.clubId !== myId, xfer: () => this.setState({ grpXfer: m.clubId }) })) : [],
        gXferOn: !!s.grpXfer && !!g, gXferName: s.grpXfer && g ? (g.members.find((m) => m.clubId === s.grpXfer) || {}).club : '',
        gXferYes: () => gDo('/api/groups/owner', { groupId: g.id, clubId: s.grpXfer }, (r) => { this.setState({ grpXfer: null }); gsay(r.owner + ' now owns ' + g.name + '. You stay on as a member.'); }),
        gOthers: mine.filter((x) => !g || x.id !== g.id).map((x) => ({ name: x.name, tag: x.tag, role: x.role === 'Owner' ? 'Leader' : 'Member', sw: () => this.setState({ grpSel: x.id, grpNew: false, grpTab: 'members', grpMsg: 'Switched to ' + x.name + '.' }) })),
        gHasOthers: mine.length > (g ? 1 : 0),
        gAnother: () => { if (s.subTier < 3) { this.setState({ upsell: { text: 'Owning more than one group is a Legend perk.', need: 3 } }); return; } this.setState({ grpNew: true, grpDraft: { name: '', tag: '', c1: '#5A4A8A', emblem: 'crown', open: true }, grpMsg: 'Create your next group. ' + (g ? g.name : 'Your group') + ' is still yours: switch back any time.' }); },
        gInvites: invitable.map((c) => { const inv = invited.includes(c.clubId); return { name: c.name, club: c.voltaId, badge: bOf(c.badge, c.name), uid: 'rgi' + c.clubId, btn: inv ? 'Invited' : 'Invite', btnCls: inv ? 'btn small' : 'btn small solid', act: () => { if (!inv) gDo('/api/groups/invite', { groupId: g.id, clubId: c.clubId }, () => gsay(c.name + ' got your invite.')); } }; }),
        gHasInvites: invitable.length > 0, gNoInvites: !invitable.length,
        leaveGroup: () => gDo('/api/groups/leave', { groupId: g.id }, (r) => { this.setState({ grpSel: null }); gsay(r.closed ? 'You closed ' + g.name + '. The bank came to you.' : 'You left ' + g.name + '.'); }),
        gbOpps: others.map((x) => ({ name: x.tag, full: x.name, cls: oppG && oppG.id === x.id ? 'btn small solid' : 'btn small', pick: () => this.setState({ gbOpp: x.id }) })),
        gbOppName: oppG ? oppG.name : 'No other groups yet', gbOppBadge: oppG ? gBadgeOf(oppG) : null, gbOppInfo: oppG ? oppG.count + ' members · rating ' + fmt(oppG.rating) + ' · level ' + oppG.level : 'When another group starts, you can challenge it here.',
        gbPot: fmt(s.gbStake * 2), gbEnough: !!g && g.count >= s.gbSize, gbShort: !g || g.count < s.gbSize, gbNeedT: 'You need ' + s.gbSize + ' members for a ' + s.gbSize + ' v ' + s.gbSize + '. You have ' + (g ? g.count : 0) + '.',
        sendBattle: () => { if (!g || !oppG) return; if (!isOwn) { gsay('Only the leader can send battle challenges.'); return; } gDo('/api/groups/battle', { groupId: g.id, opponentGroupId: oppG.id, size: s.gbSize, stake: s.gbStake }, () => gsay('Battle challenge sent to ' + oppG.name + '. The stake comes from your group bank. When they accept, each member plays one match and the most wins takes the pot.')); },
        gbHasSent: !!g && !!g.battles && g.battles.length > 0,
        gbSentRows: g && g.battles ? g.battles.map((b) => ({ txt: b.size + ' v ' + b.size + ' vs ' + b.vs + ' · stake ' + fmt(b.stake) + ' MW each',
          state: b.status === 'done' ? (b.result ? b.result.join('–') + ' · ' : '') + (b.won === true ? 'You won' : b.won === false ? 'You lost' : 'Draw') : b.status === 'asked' && !b.asked ? 'They challenged you' : BST[b.status] || b.status,
          canAnswer: isOwn && b.status === 'asked', declineText: b.asked ? 'Call off' : 'Turn down',
          accept: () => (b.asked ? gsay('Waiting for them to accept.') : gDo('/api/groups/battle/answer', { battleId: b.id, accept: true }, () => gsay('Battle on. Each member plays one match.'))),
          decline: () => gDo('/api/groups/battle/answer', { battleId: b.id, accept: false }, () => gsay(b.asked ? 'Battle called off. The stake is back in the bank.' : 'Battle turned down.')) })) : [],
        gLeague: G ? G.league.table.map((r) => ({ pos: r.pos, n: r.name, pts: r.pts, tag: r.tag, me: !!g && r.name === g.name, col: g && r.name === g.name ? '#F1E6CF' : '#EDEFF3' })) : [],
        gLeagueIn: !!g && g.league.entered, gLeagueOut: !g || !g.league.entered,
        joinGLeague: () => { if (!isOwn) { gsay('Only the leader can enter competitions.'); return; } gDo('/api/groups/league', { groupId: g.id }, () => gsay('Your group is in this week\'s Group League. Every win by a member scores a point.')); },
        gComps: G ? G.comps.map((c) => ({ n: c.n, when: c.when, about: c.about, prize: c.prize.length > 1 ? c.prize.map((v, i) => ['1st', '2nd', '3rd'][i] + ' ' + fmt(v)).join(' · ') + ' MW' : 'Winner ' + fmt(c.prize[0]) + ' MW' })) : [],
        gBankRows: g && g.log ? g.log.map((l) => ({ x: l.x, v: (l.v >= 0 ? '+' : '−') + fmt(Math.abs(l.v)), c: l.v >= 0 ? '#9CCB9F' : '#E8B9A6' })) : [],
        gBankNote: g && g.log && g.log.length ? 'Prizes land here. The leader can share them out or use them for battle stakes.' : 'Your bank is empty. Prizes from battles and group competitions land here, and members can put MW in.',
        gDonate: () => { if (g) gDo('/api/groups/deposit', { groupId: g.id, amount: 500 }, () => gsay('You put 500 MW into the group bank.')); },
        gShare: () => { if (!g || !isOwn || !g.bank) { gsay('Only the leader can share out the bank, and it needs MW in it.'); return; } gDo('/api/groups/share', { groupId: g.id, amount: g.bank }, (r) => gsay('Shared ' + fmt(r.each) + ' MW with each of ' + r.members + ' members' + (r.skipped ? ' (' + r.skipped + ' joined less than 3 days ago)' : '') + '.')); },
      };

      // leaderboard
      const lb = s.rLb, isM = s.lbTab !== 'players';
      const LBK = isM ? [['rating', 'Rating'], ['wins', 'Wins'], ['goals', 'Goals'], ['money', 'Money']] : [['ovr', 'OVR'], ['goals', 'Goals'], ['motm', 'MOTM'], ['value', 'Value']];
      const sortK = (LBK.find((x) => x[0] === (lb ? lb.by : s.lbSort)) || LBK[0])[0];
      const rest = LBK.filter((x) => x[0] !== sortK);
      const show = (k, v) => (k === 'money' || k === 'value' ? fmt(v) + ' MW' : fmt(v));
      const rankCol = (i) => (i === 0 ? '#E2CB95' : i < 3 ? '#F1E6CF' : '#A7B0C2');
      const lbRow = (r, i) => {
        const vals = r.vals || {}, rk = typeof r.pos === 'number' ? r.pos : i + 1;
        const v = (k) => show(k, vals[k] != null ? vals[k] : k === sortK ? r.v : 0);
        return isM
          ? { rank: rk, rankColor: rankCol(rk - 1), uid: 'rlb-' + r.clubId + i, badge: r.you ? s.badge : bOf(r.badge, r.club), title: r.you ? r.club + ' (you)' : r.club, sub: (r.rank ? r.rank + ' · ' : '') + DIV(r.tier), v1: v(sortK), v2: v(rest[0][0]), v3: v(rest[1][0]), status: r.status || 'Offline', dot: STATUS_DOT[r.status] || STATUS_DOT.Offline, cls: r.you ? 'prow on' : 'prow', open: r.you ? () => this.setState({ page: 'club', tab: 'overview' }) : openMgr(r.clubId) }
          : { rank: rk, rankColor: rankCol(rk - 1), uid: 'rlbp-' + r.playerId, badge: r.you ? s.badge : bOf((mgrBy(r.clubId) || {}).badge, r.club), title: r.name, sub: r.rarity + ' · ' + (typeof r.pos === 'string' ? r.pos : '') + ' · ' + (r.you ? 'your club' : r.club), v1: v(sortK), v2: v(rest[0][0]), v3: v(rest[1][0]), status: r.you ? 'Yours' : r.club, dot: r.you ? '#F1E6CF' : STATUS_DOT.Offline, cls: r.you ? 'prow on' : 'prow', open: r.you ? () => this.setState({ page: 'club', tab: 'squad' }) : openMgr(r.clubId) };
      };
      const lbRows = lb && (lb.kind === 'managers') === isM ? lb.rows.map(lbRow) : [];
      if (lb && isM && lb.you && !lb.rows.some((r) => r.you)) lbRows.push(lbRow({ ...lb.you, you: true }, 999));
      const lbUi = {
        lbRows,
        lbSorts: LBK.map(([k, name]) => ({ name, cls: sortK === k ? 'btn small solid' : 'btn small', pick: () => this.setState({ lbSort: k }) })),
        lbCol1: (LBK.find((x) => x[0] === sortK) || LBK[0])[1], lbCol2: rest[0][1], lbCol3: rest[1][1],
      };

      // plans: payments open when the owner switches Paystack on
      const pay = s.rPay;
      const planUi = {
        planCards: PLANS.map((p) => ({ ...p, cur: s.subTier === p.k, cls: s.subTier === p.k ? 'btn solid' : 'btn', cta: s.subTier === p.k ? 'Your plan' : p.k === 0 ? (s.subTier ? 'Free after your plan ends' : 'Stay free') : 'Choose ' + p.name,
          border: p.best ? '1px solid rgba(241,230,207,.55)' : '1px solid rgba(255,255,255,.1)', bestOn: !!p.best,
          pick: () => {
            if (s.subTier === p.k) { lsay('plansMsg', 'This is your plan.'); return; }
            if (p.k === 0) { lsay('plansMsg', 'Your plan runs to the end of what you paid for, then you go back to Free.'); return; }
            if (!pay || !pay.open) { lsay('plansMsg', p.name + ' can be bought soon: payments are not switched on yet. Every paid feature still gives you one free try.'); return; }
            REAL.api('/api/pay/start', { product: 'plan:' + p.k + ':month' }, { idem: true }).then((r) => { location.href = r.url; }, (e) => lsay('plansMsg', e.message));
          } })),
        plansTail: pay && pay.plan && pay.plan.until ? 'Your ' + pay.plan.name + ' plan runs until ' + day(pay.plan.until) + '.' : '',
      };

      lgReal = { ...chatUi, ...mgrUi, ...cardUi, ...frUi, ...grpUi, ...lbUi, ...planUi };
    }
