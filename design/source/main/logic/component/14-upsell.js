    // upsell banner
    const upsellUi = { upsellOn: !!s.upsell, upsellText: s.upsell ? s.upsell.text : '', upsellGo: () => this.setState({ upsell: null, page: 'plans', studyOpp: null, setupOpen: false }), upsellClose: () => this.setState({ upsell: null }), upsellSoft: !!(s.upsell && s.upsell.soft) };
