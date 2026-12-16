    // plans, shop, scouting
    const isLegend = s.subTier === 3;
    const hasStyle = (kind, it) => it.price === 0 && !it.legend ? true : it.legend ? isLegend : (kind === 'ball' ? s.ownBalls : s.ownCels).includes(it.k);
    const planName = PLAN_NAMES[s.subTier];
    const gate = (feat, minPlan, label, fn) => {
      if (s.subTier >= minPlan) { fn(); return true; }
      if (!s.tried[feat]) { this.setState({ tried: { ...s.tried, [feat]: true } }); fn(); this.setState({ upsell: { text: 'You used your free try of ' + label + '. Next time it needs ' + PLAN_NAMES[minPlan] + ' or higher.', need: minPlan, soft: true } }); return true; }
      this.setState({ upsell: { text: label.charAt(0).toUpperCase() + label.slice(1) + ' comes with ' + PLAN_NAMES[minPlan] + (minPlan < 3 ? ' and above' : '') + '. Your free try is used.', need: minPlan } });
      return false;
    };
    const R0 = (str) => { let h = 2166136261; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } let a = h >>> 0; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
    const studyFor = (club) => {
      const R = R0(club), ri = (a, b) => Math.round(a + R() * (b - a));
      const mgrRow = ALL_MANAGERS.find((m) => m.club === club);
      const mgr = club === 'Northside Rovers' ? 'Kunle' : mgrRow ? mgrRow.name : 'AI manager';
      const shapes = FORMS.slice(0, 6).map((f) => f).sort(() => R() - 0.5).slice(0, 3);
      const sh = [ri(48, 66)]; sh.push(ri(15, 100 - sh[0] - 8)); sh.push(100 - sh[0] - sh[1]);
      const aps = ['attack', 'balanced', 'bus']; const apMain = aps[Math.floor(R() * 3)];
      const sts = ['press', 'counter', 'possession', 'direct', 'compact']; const stMain = sts[Math.floor(R() * 5)];
      const FN = ['Paolo Ricci', 'Dele Musa', 'Femi Bakare', 'Sani Garba', 'Obi Eze', 'Tayo Lawal', 'Kalu Uche', 'Jide Afolabi'];
      const pickN = () => FN[Math.floor(R() * FN.length)];
      const danger = pickN(), maker = pickN(), weak = pickN(), keeper = pickN();
      const lanes = [ri(20, 50), ri(15, 35)]; lanes.push(Math.max(10, 100 - lanes[0] - lanes[1]));
      const ways = [['Through balls', ri(20, 40)], ['Crosses and headers', ri(10, 30)], ['Long shots', ri(8, 25)], ['Set pieces', ri(8, 22)]];
      const tot = ways.reduce((t, w) => t + w[1], 0); ways.forEach((w) => { w[1] = Math.round((w[1] / tot) * 100); });
      const conc = [['Pace in behind their line', ri(20, 45)], ['Far-post crosses', ri(10, 30)], ['Finesse shots to the far corner', ri(10, 25)], ['Corners', ri(8, 20)]];
      const tc = conc.reduce((t, w) => t + w[1], 0); conc.forEach((w) => { w[1] = Math.round((w[1] / tc) * 100); });
      const buckets = [0, 15, 30, 45, 60, 75].map((m) => ({ k: m + 1 + "–" + (m + 15) + "'", f: ri(5, 30), a: ri(5, 30) }));
      buckets[5].a += ri(10, 20);
      const prof = [['Pressing', ri(25, 90)], ['Tempo', ri(30, 90)], ['Width', ri(25, 85)], ['Defensive line', ri(20, 85)], ['Direct passing', ri(20, 90)], ['Aggression', ri(20, 80)]];
      const line = prof[3][1], press = prof[0][1];
      const recF = line > 60 ? '1-2' : lanes[0] > 40 ? '2-1' : '0-3-0';
      const recA = apMain === 'bus' ? 'balanced' : apMain === 'attack' ? 'bus' : 'attack';
      const recS = line > 60 ? 'counter' : press > 65 ? 'direct' : 'possession';
      const recSl = { mentality: apMain === 'bus' ? 3 : 2, press: press > 65 ? 1 : 3, tempo: line > 60 ? 3 : 2, width: lanes[1] > 30 ? 3 : 2, line: 2, passing: line > 60 ? 3 : 1 };
      const form = Array.from({ length: 5 }, () => ['W', 'D', 'L'][Math.floor(R() * 3)]);
      const cards = (R() * 2.4 + 0.6).toFixed(1), fouls = (R() * 6 + 4).toFixed(1);
      return {
        club, mgr, form: form.join(' '), rating: ri(1300, 1550).toLocaleString('en-US'), ovr: ri(70, 80),
        shapes: shapes.map((f, i) => ({ name: f.name + ' (' + f.key + ')', pct: sh[i] })),
        approach: AP_LBL[apMain], style: ST_LBL[stMain],
        habits: [
          'Switch to all-out attack when losing after the ' + ri(55, 70) + "th minute.",
          'Park the bus when a goal up after ' + ri(70, 80) + "'.",
          'Press ' + (press > 60 ? 'high and early: they win ' + ri(30, 45) + '% of the ball in your half.' : 'only in their own half: you get time on the ball.'),
          'Their keeper ' + (R() < 0.5 ? 'parries power shots out for corners (' + ri(35, 55) + '%).' : 'struggles with finesse shots to the far corner.'),
        ],
        prof: prof.map(([k, v]) => ({ k, v })),
        lanes: [{ k: 'Left', v: lanes[0] }, { k: 'Middle', v: lanes[1] }, { k: 'Right', v: lanes[2] }],
        ways: ways.map(([k, v]) => ({ k, v })), conc: conc.map(([k, v]) => ({ k, v })),
        buckets: buckets.map((b) => ({ k: b.k, f: b.f, a: b.a })),
        players: [
          { role: 'Danger man', name: danger, line: 'FWD ' + ri(78, 88) + ' · ' + ri(6, 14) + ' goals in 10 · pace ' + ri(80, 92), tip: 'Double up on him: a deeper line takes away his runs.' },
          { role: 'Playmaker', name: maker, line: 'MID ' + ri(74, 84) + ' · ' + ri(4, 9) + ' assists · ' + ri(82, 91) + '% passing', tip: 'Press him and they go long.' },
          { role: 'Weak link', name: weak, line: 'DEF ' + ri(60, 70) + ' · pace ' + ri(55, 66) + ' · ' + ri(2, 4) + ' yellow cards', tip: 'Run at him. Through balls on his side.' },
          { role: 'Keeper', name: keeper, line: 'GK ' + ri(68, 80) + ' · saves ' + ri(58, 74) + '% of shots on target', tip: R() < 0.5 ? 'Shoot low and early.' : 'Finesse shots to the far post.' },
        ],
        fitness: ri(0, 1) ? pickN() + ' is at ' + ri(55, 70) + '% fitness and may be subbed early.' : 'Nobody banned. Everyone fit.',
        disc: fouls + ' fouls and ' + cards + ' cards a match: expect free kicks in range.',
        setp: 'Corners: they aim for the ' + (R() < 0.5 ? 'near' : 'far') + ' post. Defending: zonal, weak at the ' + (R() < 0.5 ? 'far post' : 'edge of the box') + '.',
        rec: { f: recF, a: recA, st: recS, sl: recSl, why: (line > 60 ? 'Their line is high, so play quick, direct balls into the space behind. ' : 'They sit deep, so be patient and use the width. ') + (press > 65 ? 'They press hard, so skip the press with direct passing.' : 'They give you time, so keep the ball.') },
        win: [ri(34, 46), ri(52, 66)], get winNow() { return this.win[0]; }, get winPlan() { return this.win[1]; },
      };
    };
    const AP_LBL = Object.fromEntries(APPROACHES.map((a) => [a.key, a.name]));
    const ST_LBL = Object.fromEntries(STYLES.map((a) => [a.key, a.name]));
    const limit = STUDY_LIMIT[s.subTier];
    const usedToday = s.studyUsed.length;
    const studyLeft = limit === Infinity ? 'Unlimited' : Math.max(0, limit - usedToday) + ' of ' + limit + ' left today';
    const openStudy = (club) => () => {
      if (s.studyUsed.includes(club) || usedToday < limit) { this.setState({ studyOpp: club, studyUsed: s.studyUsed.includes(club) ? s.studyUsed : [...s.studyUsed, club] }); return; }
      this.setState({ studyOpp: club });
    };
    const so = s.studyOpp;
    const studyLocked = !!so && !s.studyUsed.includes(so);
    const an = so ? studyFor(so) : null;
    const hasIt = (kind, key) => (kind === 'f' ? s.ownF.includes(key) : kind === 'a' ? s.ownA.includes(key) : s.ownS.includes(key));
    const studyUi = {
      studyOn: !!so, studyLocked, studyFree: !!so && !studyLocked, an: an || { shapes: [], habits: [], prof: [], lanes: [], ways: [], conc: [], buckets: [], players: [], rec: { sl: {} }, win: [0, 0] },
      studyLeft, studyPlan: planName, studyLimitLine: 'Free 3 a day · Club 5 · Pro 8 · Legend unlimited. Scout reports from the shop add more.',
      studyExtra: s.studyExtra, studyHasExtra: s.studyExtra > 0,
      useScout: () => { if (!so || s.studyExtra <= 0) return; this.setState({ studyExtra: s.studyExtra - 1, studyUsed: [...s.studyUsed, so] }); },
      buyScout: () => { if (s.balance < 150) { this.setState({ upsell: { text: 'You need 150 MW for a scout report.', need: 0 } }); return; } this.setState({ balance: s.balance - 150, studyUsed: [...s.studyUsed, so] }); },
      closeStudy: () => this.setState({ studyOpp: null }), studySeePlans: () => this.setState({ studyOpp: null, page: 'plans' }),
      recLine: an ? (FORMS.find((f) => f.key === an.rec.f) || {}).name + ' · ' + AP_LBL[an.rec.a] + ' · ' + ST_LBL[an.rec.st] : '',
      recSliders: an ? SLIDERS.map(([k, label, names]) => ({ k: label, v: names[an.rec.sl[k]], ch: an.rec.sl[k] !== (s.sliders[k] == null ? 2 : s.sliders[k]) })) : [],
      recOwned: an ? [['f', an.rec.f, (FORMS.find((f) => f.key === an.rec.f) || {}).name], ['a', an.rec.a, AP_LBL[an.rec.a]], ['s', an.rec.st, ST_LBL[an.rec.st]]].filter(([k, key]) => !hasIt(k, key)).map((x) => x[2]).join(', ') : '',
      applyRec: () => {
        if (!an) return;
        const fee = s.subTier === 3 ? 0 : 150;
        if (s.balance < fee) { this.setState({ upsell: { text: 'Applying a plan costs 150 MW. Top up, or get it free with Legend.', need: 3, soft: true } }); return; }
        const r = an.rec;
        const next = { sliders: { ...r.sl } };
        if (hasIt('f', r.f)) { next.formation = r.f; next.pos = {}; }
        if (hasIt('a', r.a)) next.tactic = r.a;
        if (hasIt('s', r.st)) next.style = r.st;
        this.setState({ ...next, balance: s.balance - fee, studyOpp: null, plMsg: 'Plan applied from your study of ' + so + (fee ? ' for ' + fee + ' MW' : '') + '. Check it in Tactics before kick-off.' });
      },
    };
    studyUi.recMissing = !!studyUi.recOwned;
    studyUi.applyText = s.subTier === 3 ? 'Apply this plan · free with Legend' : 'Apply this plan · 150 MW';
