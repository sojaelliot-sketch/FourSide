    /* ── The Ballon d'Or night (phase 9): the invitation, and the hall seen from your seat, live ── */
    let cerUi = { cerAskOn: false, cerOn: false };
    if (REAL && s.rCer && !s.rCer.none) {
      const cer = s.rCer, off = s.rCerOff || 0;
      const nowS = Date.now() + off;
      const sec = (nowS - Date.parse(cer.startAt)) / 1000;
      const canSee = cer.invited && cer.script && cer.status === 'live';
      cerUi.cerAskOn = !!(canSee && cer.status === 'live' && !s.cerOpen && s.cerAsk && s.cerSkip !== cer.month && !s.matchOn);
      cerUi.cerAskTitle = cer.title + ' · live';
      cerUi.cerAskWhy = cer.why || 'You have a seat tonight';
      cerUi.cerLater = () => this.setState({ cerAsk: false, cerSkip: cer.month });
      cerUi.cerJoin = () => { this.setState({ cerAsk: false, cerOpen: true }); if (window.VoltaMusic && VoltaMusic.hold) VoltaMusic.hold(); };
      if (s.cerOpen && canSee) {
        const sc = cer.script, T = cer.T;
        // where the night is (the same moment for every guest: timed from the server's start)
        const stage = (() => {
          if (sec < 0) return { phase: 'before', award: -1 };
          if (sec < T.INTRO) return { phase: 'intro', award: -1 };
          for (const p of sc.parts) {
            if (sec >= p.end) continue;
            if (sec < p.noms) return { phase: 'title', award: p.i };
            if (sec < p.envelope) return { phase: 'nominees', award: p.i, shown: Math.floor((sec - p.noms) / T.NOMINEE) + 1 };
            if (sec < p.winner) return { phase: 'envelope', award: p.i };
            return { phase: 'winner', award: p.i };
          }
          return sec < sc.length ? { phase: 'outro', award: -1 } : { phase: 'done', award: -1 };
        })();
        const aw = stage.award >= 0 ? cer.awards[stage.award] : null;
        const win = aw && aw.winner != null ? aw.nominees[aw.winner] : null;
        const mineWin = !!(win && win.clubId && win.clubId === cer.myClubId);
        const month = cer.title.replace(/^Ballon d'Or · /, '');
        const mmss = (n) => { n = Math.max(0, Math.ceil(n)); return Math.floor(n / 60) + ':' + String(n % 60).padStart(2, '0'); };
        let kicker = cer.title, head = '', sub = '', cap = '', noms = [];
        const nomCard = (n, i, hot) => ({ name: n.name, club: n.club === n.name ? 'Manager' : n.club, stat: n.stat, ink: hot ? '#141A26' : '#F1E6CF', bg: hot ? '#E2CB95' : 'rgba(30,39,56,.9)', line: hot ? '#E2CB95' : 'rgba(255,255,255,.12)' });
        if (stage.phase === 'before') { kicker = 'Doors open in ' + mmss(-sec); head = "Ballon d'Or"; sub = month; cap = 'Take your seat. The lights go down at ' + new Date(Date.parse(cer.startAt)).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) + '.'; }
        else if (stage.phase === 'intro') { head = "Ballon d'Or"; sub = month + ' · ' + cer.awards.length + ' awards tonight'; cap = 'Good evening, and welcome to the Ballon d\'Or night for ' + month + '. ' + (cer.guests === 1 ? 'One guest is' : cer.guests + ' guests are') + ' in the hall.'; }
        else if (stage.phase === 'title') { kicker = 'Award ' + (stage.award + 1) + ' of ' + cer.awards.length; head = aw.name; sub = aw.how; cap = (stage.award === cer.awards.length - 1 ? 'And now, the one everyone came for: ' : 'Our next award: ') + aw.name + '. ' + aw.how + '.'; }
        else if (stage.phase === 'nominees') { kicker = aw.name + ' · the nominees'; head = ''; noms = aw.nominees.slice(0, stage.shown).map((n, i) => nomCard(n, i, false)); const n = aw.nominees[Math.min(stage.shown, aw.nominees.length) - 1]; cap = 'Nominee ' + Math.min(stage.shown, aw.nominees.length) + ' of ' + aw.nominees.length + ': ' + n.name + (n.club && n.club !== n.name ? ', ' + n.club : '') + '. ' + n.stat + '.'; }
        else if (stage.phase === 'envelope') { kicker = aw.name; head = '✉'; sub = 'The envelope, please'; cap = 'And the ' + aw.name + ' goes to…'; }
        else if (stage.phase === 'winner') { kicker = aw.name + (aw.prize ? ' · ' + fmt(aw.prize) + ' MW' : ''); head = win ? win.name : '…'; sub = win ? (win.club && win.club !== win.name ? win.club + ' · ' : '') + win.stat : ''; noms = []; cap = win ? (mineWin ? win.name + '! That\'s yours. You walk up to the stage to collect it, and the hall is on its feet.' : win.name + (win.club && win.club !== win.name ? ' of ' + win.club : '') + '! A big round of applause.') : 'And the winner is…'; }
        else { kicker = 'Thank you for coming'; head = 'Congratulations to the winners'; noms = cer.awards.filter((a) => a.winner != null).map((a) => ({ ...nomCard(a.nominees[a.winner], 0, false), stat: a.name })); cap = 'That\'s the night. See you next month.'; }
        // the audience in front of you: two rows of heads and shoulders
        const row = (y0, n, r, seed) => { let d = ''; for (let i = 0; i < n; i++) { const x = (i + 0.5) * (1200 / n) + Math.sin(i * 7.3 + seed) * 18, y = y0 + Math.cos(i * 3.1 + seed) * 6, rr = r + Math.sin(i * 5.7 + seed) * 4; d += 'M' + (x - rr) + ',' + y + 'a' + rr + ',' + rr + ' 0 1,0 ' + (2 * rr) + ',0a' + rr + ',' + rr + ' 0 1,0 ' + (-2 * rr) + ',0Z'; d += 'M' + (x - rr * 2.6) + ',240 Q' + x + ',' + (y + rr * 0.6) + ' ' + (x + rr * 2.6) + ',240Z'; } return d; };
        cerUi = { ...cerUi,
          cerOn: true, cerTitle: cer.title, cerKicker: kicker, cerHead: head, cerSub: sub, cerCaption: cap,
          cerHasNoms: noms.length > 0, cerNoms: noms,
          cerHeadsBack: row(120, 17, 27, 1.7), cerHeadsD: row(185, 11, 42, 4.2),
          cerCam: mineWin && stage.phase === 'winner' ? 'scale(1.45) translateY(14%)' : stage.phase === 'nominees' || stage.phase === 'envelope' ? 'scale(1.06)' : 'scale(1)',
          cerConfetti: stage.phase === 'winner',
          cerBits: Array.from({ length: 26 }, (_, i) => ({ x: ((i * 37) % 100) + '%', c: i % 3 ? '#E2CB95' : '#F1E6CF', d: (2.4 + (i % 5) * 0.35) + 's', w: -((i * 0.29) % 3).toFixed(2) + 's' })),
          cerTrophy: mineWin && stage.phase === 'winner',
          cerTop: 'LIVE · ' + cer.title + ' · ' + cer.guests + (cer.guests === 1 ? ' guest' : ' guests') + (aw ? ' · award ' + (stage.award + 1) + ' of ' + cer.awards.length : ''),
          cerLeave: () => { this.setState({ cerOpen: false, cerSkip: cer.month }); if (window.VoltaMusic && VoltaMusic.resume) VoltaMusic.resume(); },
          // the guest chat beside the hall: invited managers only, gone when the night ends
          cerChatOn: s.cerChat == null ? window.innerWidth > 900 : !!s.cerChat, cerChatToggle: () => this.setState({ cerChat: !(s.cerChat == null ? window.innerWidth > 900 : s.cerChat) }),
          cerChatLbl: 'Chat · ' + (cer.chat || []).length,
          cerMsgs: (cer.chat || []).slice(-40).map((m) => ({ n: m.name, t: m.text, col: m.clubId && m.clubId === cer.myClubId ? '#E2CB95' : '#A9C1E8' })), cerNoMsgs: !(cer.chat || []).length,
          cerDraft: s.cerDraft || '', cerSetDraft: (e) => this.setState({ cerDraft: e.target.value }),
          cerSend: () => { const el = document.querySelector('[aria-label="Message the guests"]'); const t = ((el && el.value) || this.state.cerDraft || '').trim(); if (el) el.value = ''; if (!t) return; this.setState({ cerDraft: '' }); REAL.api('/api/ceremony/chat', { text: t }).then((r) => { const c2 = this.state.rCer; if (c2 && r && r.m && !(c2.chat || []).some((x) => x.id === r.m.id)) this.setState({ rCer: { ...c2, chat: [...(c2.chat || []), r.m] } }); }, (e) => REAL.toast((e && e.message) || 'Not sent.')); },
          cerKey: (e) => { if (e.key === 'Enter') { e.preventDefault(); cerUi.cerSend(); } },
        };
      }
    }

    /* ── For everyone: the countdown to the night, voting for every award from the 20th, "it ended" after ── */
    {
      const c = REAL ? s.rCer : null, off = (s.rCerOff || 0);
      const nowS = Date.now() + off;
      const at = c ? Date.parse(c.status === 'voting' || c.status === 'live' ? c.startAt : c.nextAt) : 0;
      const left = at - nowS, days = Math.floor(left / 86400000), hrs = Math.floor((left % 86400000) / 3600000), mins = Math.floor((left % 3600000) / 60000);
      const cd = !c ? '' : c.status === 'live' ? 'Live now' : left > 86400000 ? days + (days === 1 ? ' day ' : ' days ') + hrs + 'h' : left > 0 ? hrs + 'h ' + mins + 'm' : 'Starting';
      const whenTxt = at ? new Date(at).toLocaleString('en-GB', { timeZone: 'Africa/Lagos', weekday: 'long', day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit', hour12: true }) : '';
      const voting = !!(c && c.voting);
      const vaw = voting ? c.awards : [];
      cerUi = { ...cerUi,
        bdCd: cd, bdOn: !!c, bdWhen: whenTxt ? whenTxt + ' (Lagos)' : '',
        bdLine: !c ? '' : c.status === 'live' ? (c.invited ? 'The night is live and you have a seat.' : 'The night is live for its guests. The winners are listed here when it ends.') : c.status === 'voting' ? (c.invited ? 'You\'re invited: ' + (c.why || 'a seat for you') + '. Voting is open for every award until the night starts.' : 'Voting is open for every award until the night starts. Invitations went out on the 20th.') : c.ended ? 'The last night has ended. Invitations and voting for the next one open on the 20th.' : 'Invitations and voting open on the 20th.',
        bdSeat: !!(c && c.invited && c.status === 'live'),
        bdVoting: voting, bdVoters: voting ? (c.totalVoters === 1 ? '1 manager has voted' : (c.totalVoters || 0) + ' managers have voted') : '',
        bdAwards: vaw.map((a) => ({ name: a.name, how: a.how, prize: a.prize ? fmt(a.prize) + ' MW' : 'Player of the Month prize', weight: a.voteWeight >= 100 ? 'Decided by the vote alone' : 'The vote counts ' + a.voteWeight + '%', done: a.myVote ? 'Voted' : '',
          noms: a.nominees.map((n) => ({ n: n.name, sub: (n.club && n.club !== n.name ? n.club + ' · ' : '') + n.stat, mine: a.myVote === n.id, cls: a.myVote === n.id ? 'btn small solid' : 'btn small', lbl: n.mine ? 'Yours' : a.myVote === n.id ? '✓ Your vote' : 'Vote', can: !n.mine,
            vote: () => { if (n.mine) return; REAL.api('/api/ceremony/vote', { award: a.key, id: n.id }).then(() => { REAL.toast('Vote in: ' + n.name + ' for the ' + a.name + '.'); if (window.FSfx) window.FSfx('tap'); this.realCer(); }, (e) => REAL.toast((e && e.message) || 'That vote did not go through.')); } })) })),
        bdEnded: !!(c && c.ended), bdResults: c && c.ended ? (c.results || []).map((r) => ({ a: r.name, w: r.winner.name + (r.winner.club && r.winner.club !== r.winner.name ? ' · ' + r.winner.club : ''), pct: r.votes ? (r.winner.pct || 0) + '% of ' + r.votes + ' votes' : '' })) : [],
      };
    }
