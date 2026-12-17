    return {
      ...inboxUi, ...squadsUi, ...styleUi, ...streakUi, ...studyUi, ...previewUi, ...upsellUi, ...plansUi, ...shopUi,
      ...spinUi, ...missionsUi, ...friendsUi, ...groupsUi, ...transfers, ...comps, ...bets, ...news,
      ...play,
      ...wire,
      ...leaders,
      ...kits,
      ...lounge,
      ...stad,
      ...tac,
      ...shop,
      ...editor,
      groups, balanceText: fmt(s.balance),
      heroChips: (s.heroChips || [{ t: s.shortName }, { t: 'Division 2 · 3rd' }, { t: 'Manager rating 1,412' }, { t: 'City Arena' }, { t: 'Season 4 · Matchday 6' }]).concat(REAL && s.rClub && s.rClub.levels ? [{ t: 'Manager Lv ' + s.rClub.levels.manager.level + ' · ' + s.rClub.levels.manager.title, st: s.rClub.perks ? 'border-color: ' + s.rClub.perks.tier.color + '; color: ' + s.rClub.perks.tier.color : '' }, { t: 'Team Lv ' + s.rClub.levels.team.level + ' · ' + s.rClub.levels.team.title }] : []),
      isOwner: !!(REAL && s.realMe && s.realMe.account && s.realMe.account.role === 'owner'), goOwner: () => { location.href = '/owner'; },
      onReal: !!REAL, openSettings: () => { if (REAL) this.realSettings(); }, logOut: () => { if (!REAL) return; if (!this.state.outAsk) { this.setState({ outAsk: true }); REAL.toast('Tap again to log out'); setTimeout(() => this.setState({ outAsk: false }), 3000); return; } REAL.api('/api/logout', {}).catch(() => {}).finally(() => { location.replace('/'); }); }, sampleNote: !REAL, sendFeedback: () => REAL && REAL.feedback(),
      onClub, isOverview: onClub && s.tab === 'overview', isSquad: onClub && s.tab === 'squad', isTactics: onClub && s.tab === 'tactics', isTraining: onClub && s.tab === 'training', isAcademy: onClub && s.tab === 'academy', isContracts: onClub && s.tab === 'contracts', isStadium: onClub && s.tab === 'stadium', isMoney: onClub && s.tab === 'money', isIdentity: onClub && s.tab === 'identity',
      today, todayDone, alerts, form: formRes, ...ovUi, ...trainUi, ...acUi, ...ctUi, dots, formationName: (isCustom ? 'Custom · ' : '') + form.name,
      rows, sel,
      pkText: s.pk ? 'On' : 'Off', togglePk: () => this.setState({ pk: !s.pk }),
      trainRows, condRows, sessionsLeft: 2 - Object.keys(s.trained).length, prospects, contractRows, tiers, earn: earn.map((e) => ({ ...e, go: e.go || wire.fnEarn(e.cta) })), ledger,
      swatches, patterns, kitFill: s.kit, kitTrim, kitStripes: s.pattern === 'stripes' ? 1 : 0, kitHoops: s.pattern === 'hoops' ? 1 : 0,
      trophies: [{ name: 'Division 3 title', when: 'Season 3' }, { name: 'Fourside Cup', when: 'Week 31' }],
      ...moneyUi, ...themeUi, ...identUi, ...mmUi, ...cerUi, ...modesUi, ...lvUi, ...setUi, ...playReal, ...tfReal, ...cpReal, ...nwReal, ...lgReal, ...finUi, ...noMwUi,
    };
  }
}
</script>
</body>
</html>
