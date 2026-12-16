    // daily streak (real dates, kept on this device)
    const rDay = REAL && s.rToday ? Date.parse(s.rToday + 'T12:00:00Z') : 0, isoDay = (ms) => new Date(ms).toISOString().slice(0, 10);
    const stToday = rDay ? s.rToday : dayKey(Date.now() + s.streak.offset * 86400000), stYest = rDay ? isoDay(rDay - 86400000) : dayKey(Date.now() + (s.streak.offset - 1) * 86400000);
    const stClaimed = s.streak.last === stToday, stAlive = stClaimed || s.streak.last === stYest, stBroken = !!s.streak.last && !stAlive;
    const stNext = stClaimed ? s.streak.n : stAlive ? s.streak.n + 1 : 1;
    const stBonus = [1, 1.1, 1.2, 1.3][s.subTier];
    const stAmt = (n) => Math.round(dailyAmt(n) * stBonus);
    const stSave = (st) => { try { window.localStorage.setItem('volta-streak', JSON.stringify(st)); } catch (e) { /* private mode */ } };
    const weekStart = Math.max(1, stNext - ((stNext - 1) % 7));
    const streakUi = {
      streakOpen: s.streakOpen, openStreak: () => this.setState({ streakOpen: true, streakMsg: '' }), closeStreak: () => this.setState({ streakOpen: false }),
      stN: stClaimed ? s.streak.n : stAlive ? s.streak.n : 0, stBest: Math.max(s.streak.best, s.streak.n), stClaimed, stCanClaim: !stClaimed, stBroken: stBroken && !stClaimed, stHasSaver: s.inv.streak > 0,
      stLostN: s.streak.n, stTodayAmt: stAmt(stNext), stTomorrowAmt: stAmt(stNext + (stClaimed ? 1 : 1)), stBonusNote: s.subTier ? PLAN_NAMES[s.subTier] + ' adds +' + Math.round((stBonus - 1) * 100) + '% to every daily reward.' : 'Club, Pro and Legend add +10%, +20% and +30%.',
      stDays: Array.from({ length: 7 }, (_, i) => { const d = weekStart + i; const done = d < stNext || (d === stNext && stClaimed); const today = d === stNext; return { d: 'Day ' + d, amt: (d % 7 === 0 ? '+ pack · ' : '') + stAmt(d), cls: done ? 'st-day done' : today ? 'st-day today' : 'st-day', delay: i * 50 + 'ms' }; }),
      stMsg: s.streakMsg,
      stClaim: () => {
        if (stClaimed) return;
        if (REAL) {
          this.realDo('/api/club/daily', {}, (r) => this.setState({ streak: { ...s.streak, ...r.streak }, done: { ...s.done, daily: true }, streakMsg: 'Day ' + r.streak.n + ' claimed: +' + fmt(r.coins) + ' MW.' + (r.usedSaver ? ' A streak saver kept your streak alive.' : '') + (r.pack ? ' Week complete: a Starter pack is in your packs.' : ' Come back tomorrow for ' + stAmt(r.streak.n + 1) + ' MW.') }), { idem: true });
          return;
        }
        const n = stNext, amt = stAmt(n), st = { ...s.streak, n, last: stToday, best: Math.max(s.streak.best, n) };
        stSave(st);
        this.setState({ streak: st, balance: s.balance + amt, done: { ...s.done, daily: true }, streakMsg: 'Day ' + n + ' claimed: +' + amt + ' MW.' + (n % 7 === 0 ? ' Week complete: a Starter pack is in your packs.' : ' Come back tomorrow for ' + stAmt(n + 1) + ' MW.') });
      },
      stUseSaver: () => { if (s.inv.streak <= 0) return; if (REAL) { streakUi.stClaim(); return; } const st = { ...s.streak, last: stYest }; stSave(st); this.setState({ streak: st, inv: { ...s.inv, streak: s.inv.streak - 1 }, streakMsg: 'Streak saver used. Your ' + s.streak.n + '-day streak is safe.' }); },
      stBuySaver: () => this.setState({ streakOpen: false, page: 'transfers', tfTab: 'shop', shopCat: 'Daily' }),
      stNextDay: () => this.setState({ streak: { ...s.streak, offset: s.streak.offset + 1 }, streakMsg: '' }),
    };
