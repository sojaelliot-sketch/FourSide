// The frame around every game page: the top menu, the club hero, the My Club side menu (chips on
// tablet and phone), the phone's bottom tabs and its More sheet. Fills the hero from the server.
(() => {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const esc = FS.esc, PLAN = ['Free', 'Club', 'Pro', 'Legend'];
  const NAV = { club: 'club', play: 'play', market: 'market', comps: 'comps', news: 'news', lounge: 'lounge', board: 'board', manager: 'board' };
  const TAB = { club: 'club', play: 'play', market: 'market', comps: 'comps' };
  const more = $('ap-more');

  function closeMore() { if (!more.hidden) { more.classList.add('out'); setTimeout(() => { more.hidden = true; more.classList.remove('out'); }, 180); } $('ap-more-btn').classList.remove('open'); }
  $('ap-more-btn').addEventListener('click', () => { if (more.hidden) { more.hidden = false; $('ap-more-btn').classList.add('open'); } else closeMore(); });
  more.addEventListener('click', (e) => { if (e.target === more || e.target.closest('a,button')) closeMore(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeMore(); });

  FS.onRoute = (name, args) => {
    document.querySelectorAll('.topnav-btn').forEach((a) => a.classList.toggle('on', a.dataset.nav === NAV[name]));
    document.querySelectorAll('.ap-tab').forEach((a) => a.classList.toggle('on', a.dataset.tabNav === (TAB[name] || 'more')));
    const club = name === 'club';
    $('ap-hero').hidden = !club; $('clubside').hidden = !club;
    $('ap-pagehead').hidden = club;
    document.body.classList.toggle('on-club', club);
    const sec = args[0] || 'overview';
    document.querySelectorAll('#clubside .nav').forEach((a) => { const on = club && a.dataset.sec === sec; a.classList.toggle('on', on); if (on && a.scrollIntoView && innerWidth <= 1024) a.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' }); });
    closeMore();
    // the hero follows changes made on other pages (name, badge, rating, table)
    if (club && shown && Date.now() - last > 20000) refreshShell();
  };

  // ─── the club hero (name, badge, chips) ───
  let shown = false, last = 0;
  async function refreshShell(me) {
    last = Date.now();
    me = me || await FS.api('/api/me').catch(() => null);
    if (!me || !me.club) return;
    const c = me.club, comps = await FS.api('/api/comps').catch(() => null);
    FS.state.me = me; FS.state.clubName = c.name;
    $('ap-club').textContent = c.name;
    $('ap-plan-name').textContent = PLAN[c.plan] || 'Free';
    if (window.FSArt) $('ap-crest').innerHTML = FSArt.badge(c.badge || { shape: 'shield', c1: '#1E2738', c2: '#2A3550', c3: '#E2B65C', pattern: 'plain', outline: 'thin', letters: c.short || c.name.slice(0, 3) }, 76);
    const row = comps && comps.league && comps.league.table ? comps.league.table.find((r) => r.you) : null;
    const chips = [];
    if (c.short) chips.push(`<span class="chip"><b class="gold">${esc(c.short)}</b></span>`);
    if (row) chips.push(`<span class="chip">${esc(comps.league.name)} · <b>${FS.nth(row.pos)}</b></span>`);
    chips.push(`<span class="chip">Manager rating <b>${FS.fmt(c.mmr)}</b></span>`);
    chips.push(`<span class="chip">${esc(c.stadium)}</span>`);
    if (comps && comps.season) chips.push(`<span class="chip">Season ${comps.season} · Matchday ${comps.matchday}</span>`);
    $('ap-chips').innerHTML = chips.join('');
    if (window.FSMotion && !shown) FSMotion.animate($('ap-hero'));
    shown = true;
  }
  FS.refreshShell = refreshShell;

  // the + beside the coins: plans and Metaworks (buying is off until payments open)
  document.querySelector('.ap-plus').addEventListener('click', () => FS.go('plans'));
  for (const b of [document.querySelector('.ap-fb'), $('fb-more')]) b.addEventListener('click', () => VoltaUI.feedback());
  $('ap-crest').addEventListener('click', () => FS.go('club/identity'));
})();
