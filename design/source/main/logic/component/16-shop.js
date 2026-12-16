    // shop
    const disc = s.subTier === 3 ? 0.9 : s.subTier === 2 ? 0.95 : 1;
    const priceOf = (it) => Math.round(it.price * disc);
    const SHOP_CATS = ['Boosts', 'Style', 'Training', 'Medical', 'Scouting', 'Club', 'Daily'];
    const shopUi = {
      tfShop: s.tfTab === 'shop',
      shopCats: SHOP_CATS.map((c) => ({ name: c, cls: s.shopCat === c ? 'btn small solid' : 'btn small', pick: () => this.setState({ shopCat: c, shopFor: null, shopMsg: '' }) })),
      shopDisc: disc < 1 ? planName + ' discount: ' + Math.round((1 - disc) * 100) + '% off everything here.' : 'Pro gets 5% off the shop, Legend 10%.',
      shopItems: SHOP_ITEMS.filter((it) => it.cat === s.shopCat).map((it) => ({
        name: it.name, about: it.about, price: priceOf(it).toLocaleString('en-US') + ' MW', was: disc < 1 ? it.price.toLocaleString('en-US') : '', hasWas: disc < 1, botTag: it.bot ? 'Bot price' : '', picking: s.shopFor === it.k,
        cta: it.target ? (s.shopFor === it.k ? 'Pick a player below' : 'Buy for a player') : 'Buy',
        buy: () => {
          const pr = priceOf(it);
          if (s.balance < pr) { this.setState({ shopMsg: 'You need ' + pr + ' MW. Tap + to top up.' }); return; }
          if (it.target) { this.setState({ shopFor: s.shopFor === it.k ? null : it.k, shopMsg: '' }); return; }
          if (it.k === 'squadSlot') { if (!sqBuyNow()) return; this.setState({ balance: s.balance - pr, sqSlots: s.sqSlots + 1, shopMsg: 'Squad slot bought. ' + SQUAD_NAMES[s.sqSlots] + ' is ready: switch to it in Squad.' }); return; }
          const inv = { ...s.inv };
          const extra = {};
          if (it.k === 'scout') extra.studyExtra = s.studyExtra + 1;
          else if (inv[it.k] != null) inv[it.k] = inv[it.k] + 1;
          this.setState({ balance: s.balance - pr, inv, ...extra, shopMsg: it.name + ' bought for ' + pr + ' MW.' + (it.k === 'scout' ? ' You now have ' + (s.studyExtra + 1) + ' scout reports.' : '') });
        },
        players: s.shopFor === it.k ? PLAYERS.filter((p) => p.group !== 'reserve' || it.k !== 'surgery').map((p) => ({ name: p.short + ' · ' + (it.k === 'energy' ? p.fit + '%' : it.k === 'surgery' ? (p.injured ? 'injured' : 'fit') : it.k === 'morale' ? p.mood : p.form), use: () => { const pr = priceOf(it); if (it.k === 'surgery' && !p.injured) { this.setState({ shopMsg: p.short + ' is not injured.' }); return; } this.setState({ balance: s.balance - pr, shopFor: null, boosted: { ...s.boosted, [p.id]: [...(s.boosted[p.id] || []), it.name] }, shopMsg: it.name + ' used on ' + p.name + ' for ' + pr + ' MW.' }); } })) : [],
      })),
      shopMsg: s.shopMsg, invLine: 'Your items: ' + s.studyExtra + ' scout reports · ' + s.inv.spin + ' extra spins · ' + s.inv.reroll + ' rerolls · ' + s.inv.streak + ' streak savers · ' + s.inv.slot + ' extra market slots',
    };
