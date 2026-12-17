    /* ── "Not enough MW" (Dogara, phase 10): whenever a manager can't pay for something, a pop-up says so, with what he has
       and a way to top up. It opens from the server's refusal (code not_enough_coins, see fs-real.js) and from any message
       on the page that says MW is short, so every button that costs MW is covered, now and later. ── */
    const noMwS = s.noMw;
    const noMwUi = {
      noMwOpen: !!noMwS, noMwText: noMwS ? noMwS.text : '', noMwHave: fmt(s.balance || 0) + ' MW',
      noMwTop: () => this.setState({ noMw: null, buyOpen: true, buyNote: '' }),
      noMwClose: () => this.setState({ noMw: null }),
    };
