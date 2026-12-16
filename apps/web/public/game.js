// The game: where you land after logging in or signing up. Loads your account, fills the frame
// (shell.js) and opens the page in the address (#/club/overview, #/play ...), from pages/*.js.
(() => {
  const $ = (id) => document.getElementById(id);
  if (location.search) history.replaceState(null, '', location.pathname + location.hash);
  FS.state = FS.state || {};

  async function load() {
    const me = await FS.api('/api/me').catch(() => null);
    if (!me) { VoltaUI.toast('Couldn\'t reach Fourside. Check your connection and refresh.'); return; }
    if (me.account.role === 'owner') $('owner-link').hidden = false;
    FS.state.me = me;
    FS.state.clubName = me.club ? me.club.name : '';
    // first time here: the tour starts once the page and the bar have settled
    if (!me.account.tourDone && window.VoltaTour) setTimeout(() => { if (!document.querySelector('dialog[open]')) window.VoltaTour.start(); }, 1400);
    VoltaUI.mountBar(me);
    VoltaMusic.mount();
    document.addEventListener('pointerdown', (e) => VoltaMusic.start(e), { once: true });
    FS.refreshShell(me);
  }

  // invite friends (the shared page has a Join button with your invite code)
  $('invite').addEventListener('click', () => FS.share($('invite'), { kind: 'squad' }));
  $('tour-again').addEventListener('click', () => window.VoltaTour && window.VoltaTour.start());
  FS.logout = async () => {
    try { await fetch('/api/logout', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: '{}' }); } catch { /* signed out locally anyway */ }
    VoltaLive.stop(); VoltaMusic.stop();
    location.replace('/');
  };
  $('logout').addEventListener('click', FS.logout);

  // things that happen while you're anywhere in the game
  VoltaLive
    .on('challenge.incoming', (e) => { const c = e.challenge; VoltaUI.toast(`${c.from.name} challenges you! Open Friends to play.`); if (FS.isOn('friends')) FS.route(); })
    .on('challenge.accepted', (e) => { if (e.mode === 'match' && e.matchId) { if (!FS.isOn('play')) FS.go('play'); setTimeout(() => FS.Match.open(e.matchId), 250); } else if (e.mode === 'shootout' && e.matchId && !(FS.Shootout.d && FS.Shootout.id === e.matchId)) FS.Shootout.open(e.matchId); })
    .on('shootout.turn', (e) => { if (FS.Shootout.id === e.id) FS.Shootout.show(e); })
    .on('shootout.kick', (e) => { if (FS.Shootout.id === e.id) FS.Shootout.kick(e); })
    .on('shootout.picked', (e) => { if (FS.Shootout.id === e.id && e.side !== FS.Shootout.side && FS.Shootout.d && !FS.Shootout.picked) VoltaUI.toast('They have picked. Your move!'); })
    .on('shootout.opponent_away', (e) => { if (FS.Shootout.id === e.id) VoltaUI.toast('Your opponent dropped out. If they don\'t come back soon, you win.'); })
    .on('shootout.end', (e) => { if (FS.Shootout.id === e.id && FS.Shootout.d) FS.Shootout.end(e); else VoltaUI.toast(e.won ? 'You won the shootout!' : 'You lost the shootout.'); })
    .on('auction.live', () => { VoltaUI.toast('An auction you joined is open for bids.'); FS.onAuction && FS.onAuction(); })
    .on('auction.bid', () => { FS.onAuction && FS.onAuction(); })
    .on('auction.end', () => { FS.onAuction && FS.onAuction(); })
    .on('challenge.closed', () => { if (FS.isOn('friends')) FS.route(); })
    .on('comps.ready', () => VoltaUI.toast('Your league opponent is ready. Open Play to start.'))
    .on('friend.request', () => { if (FS.isOn('friends')) FS.route(); })
    .on('offer.new', () => { if (FS.isOn('market')) FS.route(); });

  FS.route();
  load();
})();
