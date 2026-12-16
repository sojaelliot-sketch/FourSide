    // balls and celebrations
    const styleRow = (kind) => (it) => {
      const owned = hasStyle(kind, it), on = s.matchLook[kind === 'ball' ? 'ball' : 'celebrate'] === it.k;
      return { name: it.name, rar: it.rar, rc: RAR_C[it.rar], c: it.c || '#F1E6CF', about: it.about || (it.legend ? 'Legendary ball. Comes with Legend.' : 'A match ball for your games.'), isBall: kind === 'ball',
        price: it.legend ? (isLegend ? 'Yours with Legend' : 'Legend only') : it.price ? (owned ? 'Owned' : fmt(it.price) + ' MW') : 'Free', cardCls: on ? 'card style-card on' : 'card style-card',
        cta: on ? 'Equipped' : owned ? 'Equip' : it.legend ? 'See Legend' : 'Buy', ctaCls: on ? 'btn small solid' : 'btn small',
        go: () => {
          const key = kind === 'ball' ? 'ball' : 'celebrate';
          if (owned) { this.setState({ matchLook: { ...s.matchLook, [key]: it.k }, shopMsg: it.name + ' equipped. You will see it in your next match.' }); return; }
          if (it.legend) { this.setState({ upsell: { text: it.name + ' is a Legendary ' + (kind === 'ball' ? 'ball' : 'celebration') + '. Every Legendary style comes free with Legend.', need: 3 } }); return; }
          const pr = Math.round(it.price * disc);
          if (s.balance < pr) { this.setState({ shopMsg: 'You need ' + fmt(pr) + ' MW. Tap + to top up.' }); return; }
          this.setState({ balance: s.balance - pr, [kind === 'ball' ? 'ownBalls' : 'ownCels']: [...(kind === 'ball' ? s.ownBalls : s.ownCels), it.k], matchLook: { ...s.matchLook, [key]: it.k }, shopMsg: it.name + ' bought and equipped.' });
        } };
    };
    const styleUi = { shopStyle: s.tfTab === 'shop' && s.shopCat === 'Style', shopNotStyle: s.shopCat !== 'Style', styleBalls: BALLS.map(styleRow('ball')), styleCels: CELEBS.map(styleRow('cel')) };
