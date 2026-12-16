    // plans page
    const plansUi = {
      isPlans: s.page === 'plans', planName, designFreeNote: s.subTier < 1, planChip: s.subTier ? planName : 'Plans', goPlans: () => this.setState({ page: 'plans', mgrOpenId: null }),
      planCards: PLANS.map((p) => ({ ...p, cur: s.subTier === p.k, cls: s.subTier === p.k ? 'btn solid' : 'btn', cta: s.subTier === p.k ? 'Your plan' : p.k === 0 ? 'Stay free' : 'Choose ' + p.name, border: p.best ? '1px solid rgba(241,230,207,.55)' : '1px solid rgba(255,255,255,.1)', bestOn: !!p.best, pick: () => this.setState({ subTier: p.k, plansMsg: p.k ? p.name + ' is on for this prototype. Payment by Paystack goes here.' : 'Back on the free plan.' }) })),
      planRows: PLAN_ROWS.map(([k, a, b, c, d]) => ({ k, a, b, c, d })), plansMsg: s.plansMsg || '', plansTail: 'In this prototype the buttons switch plans so you can see what each one unlocks.',
      coinRows: COIN_PACKS.map(([amt, tag, price]) => ({ amt, tag, price })),
      shopPriceRows: SHOP_ITEMS.map((it) => ({ name: it.name, price: it.price.toLocaleString('en-US') + ' MW', bot: it.bot ? 'Same as the bot' : '' })),
      lookOpts: [['ball', 'Ball', BALLS.filter((b) => hasStyle('ball', b)).map((b) => [b.k, b.name])], ['celebrate', 'Goal celebration', CELEBS.filter((b) => hasStyle('cel', b)).map((b) => [b.k, b.name])], ['pitch', 'Pitch · Pro', [['classic', 'Classic'], ['deep', 'Deep green'], ['night', 'Night']]], ['trail', 'Ball trail · Pro', [['soft', 'Soft'], ['comet', 'Comet'], ['off', 'Off']]]].map(([k, label, opts]) => ({ label, opts: opts.map(([v, n], i) => ({ name: n, cls: s.matchLook[k] === v ? 'btn small solid' : 'btn small', pick: () => { if (i === 0 || k === 'ball' || k === 'celebrate') { this.setState({ matchLook: { ...s.matchLook, [k]: v } }); return; } gate('look', 2, 'pitch and trail styles', () => this.setState({ matchLook: { ...s.matchLook, [k]: v } })); } })) })),
      lookLocked: s.subTier < 2,
    };
