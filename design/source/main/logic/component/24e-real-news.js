    /* ── News on the real site: posts, hypes, polls, replies, the wire, today's numbers and live events ── */
    let nwReal = {};
    if (REAL) {
      const nw = s.rNews, reps = s.rReplies || {};
      const nsay = (t) => this.setState({ nwMsg: t });
      const nwDo = (path, body, ok) => REAL.api(path, body || {}, { idem: true }).then((r) => { if (ok) ok(r); this.realNews(); return r; }, (e) => { nsay(e.message); return null; });
      const ago = (iso) => REAL.ago(iso).replace(/ ago$/, '');
      const HM = (iso) => new Date(iso).toLocaleString('en-US', { hour: 'numeric', minute: '2-digit' }).replace(':00', '');
      const row = (p) => {
        const poll = p.poll, voted = poll ? poll.myVote : null, rp = reps[p.id];
        const sendRep = () => { const t = (s.repDraft[p.id] || '').trim(); if (!t) return; nwDo('/api/news/reply', { postId: p.id, text: t }, () => { this.setState({ repDraft: { ...s.repDraft, [p.id]: '' } }); this.realReplies(p.id); }); };
        return { id: p.id, who: p.mine ? 'You' : p.club, club: p.voltaId || '', text: p.text, ago: ago(p.at), badge: p.mine ? s.badge : badgeOf(p.club), uid: 'rnw' + p.id, hypeT: '🔥 ' + p.hypes, front: p.front,
          hypeCls: p.hyped ? 'btn small solid' : 'btn small', hypeLbl: p.hyped ? 'Hyped' : 'Hype', hypeIt: () => { if (p.mine) { nsay("You can't hype your own post."); return; } if (!p.hyped) nwDo('/api/news/hype', { postId: p.id }); },
          repliesT: p.replies + ' replies', hasPoll: !!poll,
          pollRows: poll ? poll.options.map((o, i) => ({ o: o.text, pct: o.pct + '%', w: o.pct + '%', mine: voted === i, bg: voted === i ? 'rgba(241,230,207,.28)' : 'rgba(241,230,207,.1)', vote: () => { if (voted == null) nwDo('/api/news/vote', { postId: p.id, option: i }); } })) : [],
          pollTotal: poll ? poll.total + ' votes' + (voted != null ? ' · you voted' : '') : '',
          repShown: !!s.repOpen[p.id], repBtn: s.repOpen[p.id] ? 'Hide replies' : p.replies + ' replies',
          repToggle: () => { const open = !s.repOpen[p.id]; this.setState({ repOpen: { ...s.repOpen, [p.id]: open } }); if (open) this.realReplies(p.id); },
          repList: (rp || []).map((r, i) => ({ who: r.mine ? 'You' : r.club, club: r.mine ? s.clubName : 'Manager', text: r.text, ago: ago(r.at), badge: r.mine ? s.badge : badgeOf(r.club), uid: 'rrp' + p.id + '-' + i, open: () => {} })),
          repMore: '', repDraft: s.repDraft[p.id] || '', setRep: (e) => this.setState({ repDraft: { ...s.repDraft, [p.id]: e.target.value.slice(0, 200) } }),
          sendRep, repKey: (e) => { if (e.key === 'Enter') sendRep(); }, open: () => {} };
      };
      const posts = nw ? nw.posts : [];
      const COL = { golden_hour: '#E2CB95', flash_sale: '#9CCB9F', quiz: '#A9C1E8', mystery_drop: '#F1E6CF' };
      nwReal = {
        hasLead: !!(nw && nw.front), ...(nw && nw.front ? { lead: row(nw.front) } : {}),
        nwPostsList: posts.map(row), nwNoMine: s.nwTab === 'mine' && !!nw && !posts.length,
        wire: nw ? (nw.wire.length ? nw.wire.map((w) => ({ k: w.k, x: w.x })) : [{ k: 'Quiet', x: 'Big pulls, transfers, trophies and battle results show up here.' }]) : [],
        nwCount: s.nwDraft.length + ' / ' + (nw ? nw.rules.max : 280),
        postNews: () => {
          const tx = s.nwDraft.trim(); if (!tx) { nsay('Write something first.'); return; }
          const opts = s.nwPoll ? s.nwOpts.map((x) => x.trim()).filter(Boolean) : [];
          if (s.nwPoll && opts.length < 2) { nsay('A poll needs at least 2 options.'); return; }
          nwDo('/api/news', { text: tx, poll: opts.length ? opts : undefined }, () => this.setState({ nwDraft: '', nwPoll: false, nwOpts: ['', ''], nwTab: 'new', nwMsg: 'Posted. ' + (nw ? nw.rules.frontPageHypes : 5) + ' hypes puts it on the front page and pays you ' + (nw ? nw.rules.frontPagePay : 50) + ' MW.' }));
        },
        todayNums: nw ? nw.today.slice(0, 4).map((x) => ({ k: x.k, v: fmt(x.v) })) : [],
        events: nw ? nw.events.map((e) => {
          const st = e.state === 'on' ? 'On now · until ' + HM(e.endsAt) : e.state === 'later' ? 'At ' + HM(e.startsAt) : 'Over';
          const ev = { n: e.name, x: e.about + ' · ' + st, c: e.state === 'on' ? COL[e.kind] || '#F1E6CF' : '#4A5468', hasAct: false, hasOpts: false, opts: [] };
          if (e.kind === 'mystery_drop') {
            ev.x = e.about + ' · ' + st + (e.state === 'on' ? ' · ' + e.left + ' left' : '') + (e.claimed ? ' · you got ' + fmt(e.claimed) + ' MW' : '');
            if (e.state === 'on' && !e.claimed && e.left > 0) Object.assign(ev, { hasAct: true, actText: 'Claim', act: () => nwDo('/api/events/drop', {}, (r) => nsay('Mystery Drop: +' + fmt(r.reward) + ' MW.')) });
          }
          if (e.kind === 'quiz') {
            if (e.question) ev.x = e.question + ' · ' + st + (e.winner ? ' · won by ' + e.winner : '') + (e.state === 'over' && e.options ? ' · answer: ' + e.options[e.answer] : '');
            if (e.state === 'on' && !e.answered && e.options) Object.assign(ev, { hasOpts: true, opts: e.options.map((t, i) => ({ t, pick: () => nwDo('/api/events/quiz', { option: i }, (r) => nsay(r.won ? 'Right! +' + fmt(r.won) + ' MW.' : r.note || 'Not this time.')) })) });
            else if (e.answered && e.state === 'on') ev.x += ' · you answered';
          }
          return ev;
        }) : [],
      };
    }
