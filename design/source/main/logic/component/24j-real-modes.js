    /* ── The three new play modes (phase 9): Daily Comeback, Gauntlet, Draft Clash ── */
    let modesUi = { mdOn: false };
    if (REAL) {
      const md = s.rModes || null;
      const say = (t) => this.setState({ mdMsg: t });
      const reload = () => REAL.api('/api/modes').then((d) => this.setState({ rModes: d }), () => {});
      const act = (path, body, ok) => REAL.api(path, body || {}, { idem: true }).then((r) => { reload(); this.realLoad(); if (ok) say(ok(r)); }, (e) => say((e && e.message) || 'That didn\'t work.'));
      const kick = (kind, label) => { say('Starting…'); REAL.api('/api/match/start', { kind }, { idem: true }).then((r) => { this.setState({ mdOpen: null, mdMsg: '' }); this.realOpenMatch(r, { label }); }, (e) => { say((e && e.message) || 'The match could not start.'); reload(); }); };
      const open = (k) => () => { this.setState({ mdOpen: k, mdMsg: '' }); reload(); };
      const cb = md && md.comeback, gt = md && md.gauntlet, dr = md && md.draft;
      // the cards on the Play page, after the others
      if (playReal.modes) playReal.modes = playReal.modes.concat([
        { name: 'Daily Comeback', tag: cb ? (cb.hard ? 'Hard day · ' : 'Today · ') + cb.score.join('–') + ' at ' + cb.startMin + "'" : 'New every day', tagColor: '#E2CB95', about: cb ? cb.title + '. ' + (cb.twist ? cb.twist.text : '') : 'Everyone gets the same scenario today: you\'re behind and the clock is running. Turn it around.', hasOpts: false, opts: [], note: cb ? 'Win ' + fmt(cb.prize.win) + ' MW · ' + (cb.triesLeft > 0 ? cb.triesLeft + (cb.triesLeft === 1 ? ' try left' : ' tries left') : 'done for today') : '', cta: cb && cb.triesLeft <= 0 ? 'See it' : 'Take it on', go: open('comeback') },
        { name: 'Gauntlet', tag: gt && gt.best ? 'Your best: round ' + gt.best : 'Survival', tagColor: '#A7B0C2', about: 'Beat stronger and stronger sides. The pot grows every round: cash out, or risk it all on the next one.', hasOpts: false, opts: [], note: gt ? (gt.status === 'idle' ? fmt(gt.entry) + ' MW in · top pot ' + fmt(gt.pots[gt.pots.length - 1]) + ' MW' : 'Round ' + gt.round + ' · pot ' + fmt(gt.pot) + ' MW') : '', cta: gt && gt.status !== 'idle' ? 'Continue' : 'Enter', go: open('gauntlet') },
        { name: 'Draft Clash', tag: dr ? dr.left + ' left today' : 'Draft', tagColor: '#9CCB9F', about: 'Ten players from the whole game. You and the AI pick in turn, then you play it out with what you drafted.', hasOpts: false, opts: [], note: dr ? fmt(dr.entry) + ' MW in · win ' + fmt(dr.prize.win) + ' MW' : '', cta: dr && dr.cur ? 'Back to the draft' : 'Draft', go: open('draft') },
      ]);
      if (s.mdOpen && md && md[{ comeback: 'comeback', gauntlet: 'gauntlet', draft: 'draft' }[s.mdOpen]]) {
        const k = s.mdOpen;
        const btns = [];
        const B = (name, go, solid) => btns.push({ name, go, cls: solid ? 'btn solid' : 'btn' });
        modesUi = { mdOn: true, mdClose: () => this.setState({ mdOpen: null, mdMsg: '' }), mdMsg: s.mdMsg || '', mdCb: k === 'comeback', mdGt: k === 'gauntlet', mdDr: k === 'draft' };
        if (k === 'comeback') {
          const left = 90 - cb.startMin;
          Object.assign(modesUi, { mdKicker: (cb.hard ? 'Hard day · ' : 'Today\'s scenario · ') + cb.day, mdName: cb.title, mdAbout: (cb.twist ? cb.twist.text + ' ' : '') + (cb.bonus ? cb.bonus.text + ' ' : '') + 'The same for every manager today. Change your tactics as you like once it starts.',
            cbYou: cb.score[0], cbThem: cb.score[1], cbMin: cb.startMin + "'", cbLeft: left + ' minutes left', cbOpp: 'Them', cbWin: fmt(cb.prize.win) + ' MW', cbDraw: fmt(cb.prize.draw) + ' MW', cbWins: cb.wins });
          // never setState while drawing: that redrew forever and froze the whole page once today's tries were used
          if (cb.triesLeft > 0) B('Play the comeback', () => kick('comeback', 'Daily Comeback · ' + cb.title), true); else modesUi.mdMsg = s.mdMsg || 'You\'ve had today\'s comeback. A new scenario at midnight.';
        }
        if (k === 'gauntlet') {
          const cur = gt.status === 'idle' ? 0 : gt.round;
          Object.assign(modesUi, { mdKicker: 'Survival · ' + fmt(gt.entry) + ' MW in', mdName: 'Gauntlet', mdAbout: 'Each round is a stronger side. Win to grow the pot; a draw or a loss ends the run and the pot is gone.',
            gtLadder: gt.pots.map((p, i) => { const n = i + 1, done = cur > n, now = cur === n; return { n, pot: fmt(p), tag: done ? 'won' : now ? 'next' : '', bg: now ? 'rgba(226,203,149,.12)' : 'rgba(15,21,34,.6)', line: now ? '#E2CB95' : done ? 'rgba(156,203,159,.4)' : 'rgba(255,255,255,.06)', ink: done ? '#9CCB9F' : now ? '#E2CB95' : '#F1E6CF' }; }),
            gtLine: gt.status === 'idle' ? (gt.lastEnd ? (gt.lastEnd.won ? 'Last run: cashed out ' + fmt(gt.lastEnd.won) + ' MW.' : 'Last run ended in round ' + gt.lastEnd.round + (gt.lastEnd.lost ? ', losing a ' + fmt(gt.lastEnd.lost) + ' MW pot.' : '.')) : 'Enter for ' + fmt(gt.entry) + ' MW. Round 1 is a gentle start.') + (gt.best ? ' Your best: round ' + gt.best + '.' : '')
              : gt.status === 'playing' ? 'Your round ' + gt.round + ' match is on.' : (gt.pot ? 'Pot: ' + fmt(gt.pot) + ' MW. Next: round ' + gt.round + ' for ' + fmt(gt.next.pot) + ' MW.' : 'Round 1 for ' + fmt(gt.next.pot) + ' MW.') });
          if (gt.status === 'idle') B('Enter for ' + fmt(gt.entry) + ' MW', () => act('/api/modes/gauntlet/enter', {}, () => 'You\'re in. Round 1 when you\'re ready.'), true);
          if (gt.status === 'ready') { if (gt.pot) B('Cash out ' + fmt(gt.pot) + ' MW', () => act('/api/modes/gauntlet/cashout', {}, (r) => '+' + fmt(r.won) + ' MW. Well played.')); B('Play round ' + gt.round, () => kick('gauntlet', 'Gauntlet · round ' + gt.round), true); }
        }
        if (k === 'draft') {
          const cu = dr.cur;
          const RCOL = { Common: '#A7B0C2', Rare: '#9CB8E8', Elite: '#C9A2E8', Legendary: '#E2CB95' };
          const yourTurn = cu && cu.status === 'drafting' && cu.order[cu.step] === 'you';
          Object.assign(modesUi, { mdKicker: 'Draft · ' + dr.left + ' left today', mdName: 'Draft Clash', mdAbout: 'Pick in turn: you, then the AI twice, you twice… Four each, one keeper each. Positions and PlayStyles matter.',
            drHasCur: !!cu, drNoCur: !cu, drIntro: 'Ten players from the whole game, a Legendary or two among them. ' + fmt(dr.entry) + ' MW to play, ' + fmt(dr.prize.win) + ' MW for a win, ' + fmt(dr.prize.draw) + ' for a draw. Your drafts won: ' + dr.wins + '.' });
          if (cu) {
            Object.assign(modesUi, {
              drTurn: cu.status === 'ready' ? 'Both sides are picked. Kick off when you\'re ready.' : cu.status === 'playing' ? 'Your draft match is on.' : yourTurn ? 'Your pick' : 'The AI is picking…', drTurnCol: yourTurn || cu.status === 'ready' ? '#E2CB95' : '#A7B0C2',
              drOrder: 'Pick ' + Math.min(cu.step + 1, cu.order.length) + ' of ' + cu.order.length,
              drPool: cu.pool.map((p) => ({ name: p.name, ovr: p.ovr, pos: p.pos, rarity: p.rarity, rc: RCOL[p.rarity] || '#A7B0C2', ps: (p.playstyles || []).map((x) => x.name || x).join(' · '), canPick: !!p.canPick, pick: () => act('/api/modes/draft/pick', { playerId: p.id }, () => ''), tag: p.by === 'you' ? 'Yours' : p.by === 'ai' ? 'AI\'s' : '', tagCol: p.by === 'you' ? '#E2CB95' : '#E89B8C', bg: p.by === 'you' ? 'rgba(226,203,149,.08)' : 'rgba(15,21,34,.6)', line: p.by === 'you' ? '#E2CB95' : p.by === 'ai' ? 'rgba(232,155,140,.4)' : 'rgba(255,255,255,.08)', op: p.by === 'ai' ? '.6' : '1' })),
              drYou: cu.you.map((p) => p.name.split(' ').pop() + ' (' + p.pos + ')').join(', ') || '—', drAi: cu.ai.map((p) => p.name.split(' ').pop() + ' (' + p.pos + ')').join(', ') || '—',
            });
            if (cu.status === 'ready') B('Kick off · ' + fmt(dr.entry) + ' MW', () => kick('draft', 'Draft Clash'), true);
          }
          if (!cu || cu.status !== 'playing') { if (dr.left > 0) B(cu ? 'Start over' : 'Start a draft', () => act('/api/modes/draft/new', {}, () => ''), !cu); else if (!cu) modesUi.mdMsg = s.mdMsg || 'That\'s your drafts for today. More tomorrow.'; }
        }
        modesUi.mdBtns = btns;
      }
    }
