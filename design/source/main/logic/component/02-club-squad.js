    // overview numbers: sample in the design, the server's on the real site
    const rec = REAL && s.realMe ? s.realMe.club.record || { wins: 0, draws: 0, losses: 0 } : { wins: 4, draws: 1, losses: 1 };
    let wStreak = 0; if (rRecent) { for (const m of rRecent) { if (m.score[0] > m.score[1]) wStreak++; else break; } } else wStreak = 2;
    const capP = PLAYERS.find((p) => p.captain);
    const ovUi = {
      ovOpp: 'vs ' + (rDiv ? rDiv.opponent : 'Northside Rovers'), ovWin: (rDiv ? rDiv.chances.win : 54) + '%',
      ovCupText: rCmp && rCmp.league ? 'Competitions · ' + rCmp.league.name.split(' · ')[0] + ' · matchday ' + rCmp.matchday + ' of ' + rCmp.matchdays : 'Competitions · Fourside Cup vs Kestrel Town', ovCupWhen: rCmp ? 'View' : 'Sat · view',
      ovChem: 'Chemistry ' + (REAL && s.rTeam ? s.rTeam.chemistry + ' · understanding ' + (s.rTeam.understanding || 0) + '%' : 78), ovCaptain: 'Captain: ' + (capP ? capP.name : '—'),
      ovW: rec.wins, ovD: rec.draws, ovL: rec.losses, ovStreak: 'Win streak ' + wStreak,
    };
    const heads = { start: 'Starting four', bench: 'Bench', reserve: 'Reserves' };
    let last = '';
    const rows = PLAYERS.map((p) => {
      const header = p.group !== last ? heads[p.group] : '';
      last = p.group;
      const slot = placed.find((d) => d.p.id === p.id), fitHere = slot ? posFitUi(p.pos, slot.role) : 1;
      return { ...p, header, rc: RC[p.rarity], capTag: setTags(p, s) ? ' ' + setTags(p, s) : '', cls: s.sel === p.id ? 'prow on' : 'prow', status: p.injured ? 'Injured · ' + (p.injDays || 2) + 'd' : p.suspended > 0 ? 'Banned · ' + p.suspended : fitHere < 1 ? 'Out of position · ' + Math.round(p.ovr * fitHere) + ' as ' + slot.role : p.seasons === 1 ? 'Final season' : p.mood === 'Unsettled' ? 'Unsettled' : 'Ready', statusColor: !p.injured && !(p.suspended > 0) && fitHere < 1 ? '#E2CB95' : p.injured || p.suspended > 0 ? '#E8B9A6' : p.seasons === 1 || p.mood === 'Unsettled' ? '#E2CB95' : '#A7B0C2', pick: () => this.setState({ sel: p.id }) };
    });
    const sp = PLAYERS.find((p) => p.id === s.sel) || PLAYERS[0];
    const psList = (sp.playstyles || []).map((x) => ({ name: x.name, about: x.about })).concat((sp.traits || []).map((x) => ({ name: x.name, about: x.about })));
    const sel = { ...sp, rc: RC[sp.rarity], stats: sp.stats.map(([k, v]) => ({ k, v })), psList, hasPS: psList.length > 0, psNone: !!REAL && !psList.length, seasonsText: sp.seasons === 1 ? '1 season' : sp.seasons + ' seasons' };

