    const curPlan = () => ({ formation: s.formation, tactic: s.tactic, style: s.style, sliders: s.sliders, pos: s.pos, instr: s.instr || [], ptitle: s.ptitle || '' });
    const buy = (list, ownKey, item, setKey) => () => {
      if (s[ownKey].includes(item.key)) { this.setState({ [setKey]: item.key, tacMsg: '', ...(setKey === 'formation' ? { pos: {} } : {}) }); return; }
      if (s.balance < item.price) { this.setState({ tacMsg: 'You need ' + fmt(item.price - s.balance) + ' MW more for ' + item.name + '. Tap + next to your balance to top up.' }); return; }
      if (REAL) { this.realBuyTactic({ ownF: 'formation', ownA: 'approach', ownS: 'style' }[ownKey], item, ownKey, setKey); return; }
      this.setState({ balance: s.balance - item.price, [ownKey]: [...s[ownKey], item.key], [setKey]: item.key, tacMsg: 'Unlocked ' + item.name + ' for ' + fmt(item.price) + ' MW. It is yours for good.', ...(setKey === 'formation' ? { pos: {} } : {}) });
    };
    const tagOf = (owned, on, price) => (on ? ['In use', '#F1E6CF'] : owned ? ['Owned', '#A7B0C2'] : [fmt(price) + ' MW', '#E2CB95']);
    const filt = (f, owned) => f === 'all' || (f === 'own' ? owned : !owned);
    const dotsPath = (spots) => spots.map(([, x, y]) => { const cx = x, cy = y * 1.2 + 4; return `M${cx - 7} ${cy} a7 7 0 1 0 14 0 a7 7 0 1 0 -14 0 `; }).join('');
    const fList = FORMS.concat(s.myShape ? [s.myShape] : []);
    const formations = fList.filter((f) => filt(s.fFilter, f.key === 'mine' || s.ownF.includes(f.key))).map((f) => {
      const owned = f.key === 'mine' || s.ownF.includes(f.key); const on = s.formation === f.key;
      const [tag, tagColor] = tagOf(owned, on, f.price);
      return { name: f.name, about: f.about, tag, tagColor, dotsD: dotsPath(f.spots), blur: owned ? 0 : 6, op: owned ? 1 : 0.55, lockOp: owned ? 0 : 1, cls: on ? 'pick on' : 'pick', pick: f.key === 'mine' ? () => this.setState({ formation: 'mine', pos: {} }) : buy(FORMS, 'ownF', f, 'formation') };
    });
    const approaches = APPROACHES.map((a) => { const owned = s.ownA.includes(a.key); const on = s.tactic === a.key; const [tag, tagColor] = tagOf(owned, on, a.price); return { ...a, tag, tagColor, cls: on ? 'pick on' : 'pick', pick: buy(APPROACHES, 'ownA', a, 'tactic') }; });
    const playStyles = STYLES.filter((t) => filt(s.sFilter, s.ownS.includes(t.key))).map((t) => { const owned = s.ownS.includes(t.key); const on = s.style === t.key; const [tag, tagColor] = tagOf(owned, on, t.price); return { name: t.name, about: t.about, fx: t.fxText + tacEdgeText(t.key), tag, tagColor, cls: on ? 'pick on' : 'pick', pick: buy(STYLES, 'ownS', t, 'style') }; });
    const filters = (key) => [['all', 'All'], ['own', 'Owned'], ['shop', 'Shop']].map(([k, name]) => ({ name, cls: s[key] === k ? 'btn small solid' : 'btn small', pick: () => this.setState({ [key]: k }) }));
    const sl = s.sliders;
    const sliders = SLIDERS.map(([k, name, words, hint]) => ({ id: 'sl-' + k, name, hint, v: sl[k], word: words[sl[k]], lo: words[0], hi: words[4], pct: sl[k] * 25, set: (e) => this.setState({ sliders: { ...s.sliders, [k]: Number(e.target.value) } }) }));
    const ap = APPROACHES.find((a) => a.key === s.tactic) || APPROACHES[1];
    const st = STYLES.find((a) => a.key === s.style) || STYLES[2];
    const ffx = form.fx || [0, 0, 0];
    const roles = placed.slice(1).map((d) => d.role);
    const rc = (r) => roles.filter((x) => x === r).length;
    const atk = 50 + (sl.mentality - 2) * 7 + (sl.tempo - 2) * 3 + (sl.passing - 2) * 2 + (sl.width - 2) * 2 + ffx[0] * 1.5 + ap.fx[0] + st.fx[0] + (rc('FWD') - 1) * 4;
    const ctl = 50 + (2 - sl.passing) * 5 + (2 - sl.tempo) * 3 + (sl.press - 2) * 2 + ffx[1] * 1.5 + ap.fx[1] + st.fx[1] + (rc('MID') - 1) * 4;
    const def = 50 - (sl.mentality - 2) * 6 - (sl.line - 2) * 3 + (2 - sl.width) * 2 + ffx[2] * 1.5 + ap.fx[2] + st.fx[2] + (rc('DEF') - 1) * 4;
    const nrg = 36 + sl.press * 9 + sl.tempo * 4 + (sl.line - 2) * 3 + st.drain;
    const word = (v) => (v >= 75 ? 'Very strong' : v >= 60 ? 'Strong' : v >= 42 ? 'Solid' : v >= 28 ? 'Light' : 'Weak');
    const profile = [['Attack', clamp(atk), word(clamp(atk))], ['Control', clamp(ctl), word(clamp(ctl))], ['Defence', clamp(def), word(clamp(def))], ['Energy use', clamp(nrg), clamp(nrg) >= 70 ? 'High: rotate often' : clamp(nrg) >= 45 ? 'Medium' : 'Low']].map(([name, v, w]) => ({ name, v, word: w }));
    const isCustom = Object.keys(s.pos).length > 0;
    const pitchPoint = (e) => { const r = e.currentTarget.getBoundingClientRect(); return { x: Math.max(6, Math.min(94, ((e.clientX - r.left) / r.width) * 100)), y: Math.max(6, Math.min(94, ((e.clientY - r.top) / r.height) * 100)) }; };
    const movePos = (id, pt, isGk) => ({ ...s.pos, [id]: isGk ? { x: Math.max(30, Math.min(70, pt.x)), y: Math.max(78, pt.y) } : { x: pt.x, y: Math.min(84, pt.y) } });
    const tokens = placed.map((d, i) => ({
      x: d.x, y: d.y, ovr: Math.round(d.p.ovr * posFitUi(d.p.pos, d.role)), role: d.role, short: d.p.short + setTags(d.p, s) + (posFitUi(d.p.pos, d.role) < 1 ? ' ↓' : ''), aria: d.p.name + ', ' + d.role + (posFitUi(d.p.pos, d.role) < 1 ? ', out of position (a ' + d.p.pos + ')' : ''),
      fill: d.role === 'GK' ? '#A7B0C2' : '#F1E6CF', bg: kitBg(d.role === 'GK' ? s.kits.gk : s.kits.home), ink: (d.role === 'GK' ? s.kits.gk : s.kits.home).trim, ring: s.tapSel === d.p.id ? 4 : 0,
      scale: s.drag === d.p.id ? 1.12 : 1, z: s.drag === d.p.id ? 5 : 1, trans: s.drag === d.p.id ? 'none' : 'left .35s ease, top .35s ease, transform .2s ease',
      grab: (e) => { e.preventDefault(); this.dragMoved = false; this.setState({ drag: d.p.id }); },
      tap: (e) => { e.stopPropagation(); if (this.dragMoved) return; this.setState({ tapSel: s.tapSel === d.p.id ? null : d.p.id }); },
    }));
    const benchToks = PLAYERS.filter((p) => !s.lineup.includes(p.id) && p.group !== 'reserve').map((p) => ({
      name: p.name, pos: p.pos, ovr: p.ovr, note: p.injured ? 'injured' : 'fit ' + p.fit + '%', cls: 'pick',
      tap: () => {
        if (!s.tapSel) { this.setState({ tacMsg: 'Tap a player on the pitch first, then the bench player to bring on.' }); return; }
        const outP = PLAYERS.find((x) => x.id === s.tapSel);
        if ((outP.pos === 'GK') !== (p.pos === 'GK')) { this.setState({ tacMsg: 'Keepers can only swap with keepers.' }); return; }
        const pos = { ...s.pos }; if (pos[outP.id]) { pos[p.id] = pos[outP.id]; delete pos[outP.id]; }
        this.setState({ lineup: s.lineup.map((id) => (id === outP.id ? p.id : id)), pos, tapSel: null, tacMsg: p.name + ' comes in for ' + outP.name + '.' });
      },
    }));
    /* advanced instructions: how many depends on your plan; some can't go together */
    const inMax = INSTR_LIMIT[s.subTier || 0], inOn = s.instr || [];
    const IGROUPS = [['att', 'In attack'], ['build', 'Build-up and game management'], ['def', 'Out of possession']];
    const instrGroups = IGROUPS.map(([g, title]) => ({ title, items: INSTRUCTIONS.filter((i) => i[3] === g).map(([k, name, about]) => {
      const on = inOn.includes(k), clash = INSTR_CLASH.find((c) => c.includes(k) && c.some((x) => x !== k && inOn.includes(x)));
      return { name, about, cls: on ? 'pick on' : 'pick', tag: on ? 'On' : clash ? 'Clashes' : '', tagColor: on ? '#F1E6CF' : '#7D879A',
        pick: () => {
          if (on) { this.setState({ instr: inOn.filter((x) => x !== k), tacMsg: '' }); return; }
          if (clash) { const other = clash.find((x) => x !== k); this.setState({ instr: [...inOn.filter((x) => x !== other), k], tacMsg: name + ' replaces ' + INSTRUCTIONS.find((i) => i[0] === other)[1] + '. They can\'t go together.' }); return; }
          if (inOn.length >= inMax) { if (s.subTier < 3) this.setState({ upsell: { text: 'Your plan allows ' + inMax + ' instructions per game plan. ' + PLAN_NAMES[Math.min(3, (s.subTier || 0) + 1)] + ' gets ' + INSTR_LIMIT[Math.min(3, (s.subTier || 0) + 1)] + '.', need: (s.subTier || 0) + 1, soft: true } }); else this.setState({ tacMsg: 'All ' + inMax + ' instructions are in use. Turn one off first.' }); return; }
          this.setState({ instr: [...inOn, k], tacMsg: '' });
        } };
    }) }));
    const tac = {
      instrGroups, instrCount: inOn.length + ' of ' + inMax + ' in use', instrNote: 'Free 2 · Club 3 · Pro 5 · Legend 8 per game plan',
      ptitle: s.ptitle || '', setPtitle: (e) => this.setState({ ptitle: e.target.value.slice(0, 24) }), clearInstr: () => this.setState({ instr: [], tacMsg: '' }),
      plans: ['A', 'B', 'C'].map((k) => ({ name: 'Plan ' + k + (k === 'C' && s.subTier < 1 ? ' · Club' : ''), cls: s.plan === k ? 'btn small solid' : 'btn small', pick: () => { if (s.plan === k) return; if (k === 'C' && s.subTier < 1 && s.tried.planC) { this.setState({ upsell: { text: 'Plan C comes with Club and above. Your free try is used.', need: 1 } }); return; } if (k === 'C' && s.subTier < 1) this.setState({ tried: { ...s.tried, planC: true } }); const next = s.plans[k] || BASE_PLAN; this.setState({ plans: { ...s.plans, [s.plan]: curPlan() }, plan: k, ...next, tacMsg: '' }); } })),
      tacMsg: s.tacMsg, shapeTitle: (isCustom ? 'Custom · based on ' : '') + form.name, pitchCursor: s.drag ? 'grabbing' : 'default',
      tokens, benchToks, profile, sliders, approaches, formations, playStyles, fFilters: filters('fFilter'), sFilters: filters('sFilter'),
      ownedFormations: s.ownF.length + (s.myShape ? 1 : 0) + ' of ' + fList.length + ' owned', ownedStyles: s.ownS.length + ' of ' + STYLES.length + ' owned', ownedApproaches: s.ownA.length + ' of ' + APPROACHES.length + ' owned',
      dragMove: (e) => { if (!s.drag) return; this.dragMoved = true; const pt = pitchPoint(e); this.setState({ pos: movePos(s.drag, pt, s.drag === s.lineup[0]) }); },
      dragEnd: () => { if (s.drag) this.setState({ drag: null }); },
      pitchTap: (e) => { if (!s.tapSel || this.dragMoved) { this.dragMoved = false; return; } const pt = pitchPoint(e); this.setState({ pos: movePos(s.tapSel, pt, s.tapSel === s.lineup[0]), tapSel: null }); },
      resetShape: () => this.setState({ pos: {}, tapSel: null, tacMsg: Object.keys(s.pos || {}).length ? 'Positions reset to the formation\'s own spots.' : 'Your players are already on the formation\'s own spots.' }),
      saveShape: () => { const spots = placed.slice(1).map((d) => [d.role, Math.round(d.x), Math.round(d.y)]); this.setState({ myShape: { key: 'mine', name: 'My formation', about: 'Your own shape, saved from the pitch.', price: 0, fx: [0, 0, 0], spots, base: s.formation === 'mine' && s.myShape ? s.myShape.base : s.formation }, formation: 'mine', pos: {}, tacMsg: 'Saved as My formation. Find it in the formations list.' }); },
      resetSliders: () => this.setState({ sliders: BASE_SLIDERS, tacMsg: JSON.stringify(s.sliders) === JSON.stringify(BASE_SLIDERS) ? 'Your instructions are already balanced.' : 'Team instructions set back to balanced.' }),
    };

