// The moderation bots. Fourside has no human moderators: these watch the game day and night,
// act within fixed limits, and send anything serious or unclear to the owner's inbox.
// Every action they take is in the moderation log in the owner area, and the owner can undo it.
//
//   Referee   decides each report the moment it's filed (warn, mute, suspend, hide, dismiss)
//   Coin watch   flags clubs that earn an unusual amount of MW in a day
//   Alt watch    flags many new clubs made from one place in a day
//   Match watch  checks results for win trading and odd scores (starts in group 3, when matches move to the server)
//   Timekeeper   lifts mutes and suspensions when their time is up
const { moderation: rules, economyMeter, time } = require('@volta/game-core');

const NOT_FARMING = ['starting_coins', 'purchase', 'subscription_grant', 'refund', 'market:refund'];

function createBots({ db, log = console }) {
  const owners = () => db.store.find('accounts', (a) => a.role === 'owner').map((a) => a.id);
  const tellOwner = (title, body, link = null) => Promise.all(owners().map((id) => db.notifications.add(id, { kind: 'owner', title, body, link })));

  // ─── Referee ───
  async function onReport(report) {
    const target = report.targetAccountId ? db.store.get('accounts', report.targetAccountId) : null;
    const reporters = new Set([report.reporterId, ...db.reports.othersOnTarget(report).map((r) => r.reporterId)]).size;
    // Only judge words the server holds itself. Text a page says it showed is never trusted to punish anyone.
    const snap = report.snapshot || {};
    const text = report.targetType === 'club' ? snap.name || '' : ['post', 'reply', 'message', 'group'].includes(report.targetType) ? snap.text || '' : '';
    const verdict = rules.triage(report, {
      text, reporters,
      priorWarnings: target ? target.warnings || 0 : 0,
      reporterTrust: rules.reporterTrust(db.reports.byReporter(report.reporterId).filter((r) => r.id !== report.id)),
      targetIsOwner: !!(target && target.role === 'owner'),
      targetIsAi: !!(target && target.role === 'ai'),
    });
    // Content the server doesn't hold yet (posts and chat arrive in later groups): keep the report open, act on nothing.
    if (!target && verdict.decision !== 'escalate') Object.assign(verdict, { decision: 'watch', reason: 'Kept on file until this can be checked.' });

    const related = [report, ...db.reports.othersOnTarget(report).filter((r) => r.status === 'open')];
    let status, outcome, reporterMsg;
    if (verdict.decision === 'act') {
      await db.moderation.act({ actor: 'bot:referee', kind: verdict.action, accountId: target.id, reason: verdict.reason, minutes: verdict.minutes, reportId: report.id });
      if (verdict.resetName && report.targetType === 'club') await resetClubName(report.targetId);
      if (verdict.hide) await hideContent(report.targetType, report.targetId);
      status = 'actioned';
      outcome = `${verdict.action}${verdict.minutes ? ` ${verdict.minutes}m` : ''}: ${verdict.reason}`;
      reporterMsg = 'Thanks. We looked at your report and took action.';
    } else if (verdict.decision === 'escalate') {
      status = 'escalated';
      outcome = verdict.reason;
      reporterMsg = 'Thanks. Your report needs a closer look and has been passed on.';
      await db.moderation.flag({ actor: 'bot:referee', kind: verdict.flag === 'match' ? 'match' : 'report', accountId: target ? target.id : null, summary: `Report: ${report.reason} on ${report.targetType}. ${verdict.reason}`, data: { reportId: report.id } });
      await tellOwner('A report needs you', `${report.reason} report on a ${report.targetType}. ${verdict.reason}`, '/owner#reports');
    } else if (verdict.decision === 'watch') {
      status = 'open';
      outcome = verdict.reason;
      reporterMsg = 'Thanks. We\'re keeping an eye on this.';
    } else {
      status = 'dismissed';
      outcome = verdict.reason;
      reporterMsg = 'Thanks for your report. We didn\'t find a rule break this time.';
    }
    await db.store.transaction((tx) => {
      for (const r of status === 'actioned' ? related : [report]) {
        tx.update('reports', r.id, { status, outcome, handledBy: 'bot:referee', handledAt: new Date().toISOString() });
        if (r.id !== report.id) db.notifications.addTx(tx, r.reporterId, { kind: 'report', title: 'Report update', body: reporterMsg });
      }
      db.notifications.addTx(tx, report.reporterId, { kind: 'report', title: 'Report received', body: reporterMsg });
      if (verdict.decision === 'dismiss') db.moderation.logTx(tx, { actor: 'bot:referee', action: 'dismiss', accountId: target ? target.id : null, reason: verdict.reason, data: { reportId: report.id } });
    });
    return { ...verdict, status };
  }

  /** Take a reported post, reply or chat message down (it stays in the database for the owner). */
  async function hideContent(type, id) {
    const col = { post: 'posts', reply: 'replies', message: 'chat' }[type];
    if (!col) return;
    await db.store.transaction((tx) => { if (tx.get(col, id)) tx.update(col, id, { hidden: true, hiddenBy: 'bot:referee' }); });
  }

  async function resetClubName(clubId) {
    await db.store.transaction((tx) => {
      const c = tx.get('clubs', clubId);
      if (!c) return;
      let name; let i = 0;
      do { name = `Club ${clubId.slice(0, 4 + i).toUpperCase()}`; i++; } while (tx.findOne('clubs', (x) => x.name.toLowerCase() === name.toLowerCase() && x.id !== clubId));
      tx.update('clubs', clubId, { name, freeRename: true });
      if (c.accountId) db.notifications.addTx(tx, c.accountId, { kind: 'moderation', title: 'Your club name was changed', body: `"${c.name}" broke the naming rules, so it's now "${name}". Your next rename is free.` });
    });
  }

  // ─── Coin watch ───
  async function coinWatch(now = Date.now()) {
    const gains = db.economy.gainsByClub(now - 86400_000, now, { ignoreReasons: NOT_FARMING });
    const day = time.lagosDay(now);
    let raised = 0;
    for (const [clubId, gained] of gains) {
      if (!rules.coinJump(gained)) continue;
      const club = db.store.get('clubs', clubId);
      const f = await db.moderation.flag({ actor: 'bot:coins', kind: 'coins', accountId: club && club.accountId, summary: `${club ? club.name : clubId} earned ${gained.toLocaleString('en')} MW in 24 hours`, data: { clubId, gained }, dayKey: day });
      if (f) { raised++; await tellOwner('Unusual coin jump', f.summary, '/owner#flags'); }
    }
    return { checked: gains.size, raised };
  }

  // ─── Alt watch ───
  async function altWatch(now = Date.now()) {
    const since = new Date(now - 86400_000).toISOString();
    const byPlace = new Map();
    for (const a of db.store.find('accounts', (x) => x.signupIp && x.createdAt >= since)) {
      if (!byPlace.has(a.signupIp)) byPlace.set(a.signupIp, []);
      byPlace.get(a.signupIp).push(a);
    }
    let raised = 0;
    for (const [place, accs] of byPlace) {
      if (accs.length <= rules.ALT_SIGNUPS_PER_PLACE_24H) continue;
      const f = await db.moderation.flag({ actor: 'bot:alts', kind: 'alt', accountId: null, summary: `${accs.length} new clubs made from one place in 24 hours`, data: { accounts: accs.map((a) => a.id) }, dayKey: `${time.lagosDay(now)}:${place.slice(0, 12)}` });
      if (f) { raised++; await tellOwner('Possible alt accounts', f.summary, '/owner#flags'); }
    }
    return { places: byPlace.size, raised };
  }

  // ─── Economy meter (watching only) ───
  async function meter(now = Date.now()) {
    const end = time.lagosAt(now, 0);           // midnight Lagos today
    const start = end - 86400_000;
    const day = time.lagosDay(start);
    const f = db.economy.flows(start, end);
    const t = db.economy.totals();
    const bought = (f.byReason.purchase || { made: 0 }).made;
    const snap = { day, totalMW: t.totalMW, made: f.made, spent: f.spent, activeClubs: f.activeClubs, clubs: t.clubs, median: t.median, top: t.top, boughtMW: bought, byReason: f.byReason };
    const prior = db.economy.snapshots();
    snap.analysis = economyMeter.analyse([...prior.filter((s) => s.day !== day), snap]);
    await db.economy.saveSnapshot(snap);
    return { day, status: snap.analysis.status };
  }

  async function housekeeping(now = Date.now()) {
    const sessions = await db.sessions.sweepExpired();
    const keys = await db.idempotency.sweep(now);
    const notes = await db.notifications.sweepOld(now);
    return { sessions, keys, notes };
  }

  const jobs = [
    { name: 'timekeeper', everyMinutes: 5, about: 'Lift mutes and suspensions whose time is up', run: () => db.moderation.expire() },
    { name: 'coin-watch', everyMinutes: 60, about: 'Flag clubs earning unusual MW in 24h', run: () => coinWatch() },
    { name: 'alt-watch', everyMinutes: 60, about: 'Flag many new clubs from one place', run: () => altWatch() },
    { name: 'economy-meter', at: '00:05', about: 'Record yesterday\'s MW made, spent and inflation', run: () => meter() },
    { name: 'housekeeping', at: '03:00', about: 'Clear old sessions, one-time keys and read notifications', run: () => housekeeping() },
  ];

  return { onReport, coinWatch, altWatch, meter, housekeeping, jobs, tellOwner, owners, log };
}

module.exports = { createBots };
