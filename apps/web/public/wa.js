// The Fourside WhatsApp channel: a polite invite now and then, never a nag.
// Shows at most once every 5 days, only from the second day someone visits, after a minute on the page,
// never during a match, and never again after Join, "Don't ask again" or three "Not now"s.
(() => {
  const URL = 'https://whatsapp.com/channel/0029Vb90OFZIiRp2JhO7yo3m';
  const KEY = 'fs.wa', DAY = 86400000;
  const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { return {}; } };
  const save = (s) => { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (e) { /* private mode */ } };
  const s = load();
  const today = new Date().toDateString();
  if (s.day !== today) { s.day = today; s.days = (s.days || 0) + 1; save(s); }
  window.FourSideChannel = { url: URL, joined: () => { const x = load(); x.joined = true; save(x); } };
  // links to the channel anywhere on the site count as joining
  document.addEventListener('click', (e) => { const a = e.target.closest && e.target.closest('a[href^="https://whatsapp.com/channel/"]'); if (a) window.FourSideChannel.joined(); }, true);
  const due = () => { const x = load(); return !x.joined && !x.never && (x.nots || 0) < 3 && (x.days || 0) >= 2 && Date.now() - (x.last || 0) > 5 * DAY; };
  if (!due()) return;
  const inGame = location.pathname.startsWith('/game');
  const busy = () => (window.VoltaMusic && window.VoltaMusic.isHeld && window.VoltaMusic.isHeld()) || document.querySelector('dialog[open], [aria-label="Match setup"]');
  const show = () => {
    if (!due()) return;
    if (busy()) { setTimeout(show, 30000); return; }
    const x = load(); x.last = Date.now(); save(x);
    const box = document.createElement('div');
    box.className = 'fs-wa'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-label', 'Join the Fourside WhatsApp channel');
    box.innerHTML = '<p class="fs-wa-lbl">Fourside on WhatsApp</p><p class="fs-wa-h">Match-day news, drops and banter</p>'
      + '<p class="fs-wa-t">Follow our channel for new features first, competitions and the odd giveaway. '
      + (inGame ? 'You can join any time from the <b>Lounge</b>: the button sits at the top, next to the tabs.' : 'You can join any time from the link at the bottom of this page.') + '</p>'
      + '<div class="fs-wa-row"><a class="fs-wa-go" href="' + URL + '" target="_blank" rel="noopener">Join the channel</a><button type="button" data-a="not">Not now</button><button type="button" data-a="never">Don\'t ask again</button></div>';
    const close = (a) => { const y = load(); if (a === 'not') y.nots = (y.nots || 0) + 1; if (a === 'never') y.never = true; save(y); box.classList.add('out'); setTimeout(() => box.remove(), 300); };
    box.addEventListener('click', (e) => { const b = e.target.closest('button[data-a]'); if (b) close(b.dataset.a); if (e.target.closest('.fs-wa-go')) setTimeout(() => close('join'), 50); });
    document.body.appendChild(box);
  };
  setTimeout(show, 60000);
})();
