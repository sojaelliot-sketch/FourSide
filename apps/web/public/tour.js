/* Fourside first-time tour of the game menu (Dogara: smooth, clean, simple, fades between places, fast typing).
   VoltaTour.start() runs it; it starts by itself once per account (the server remembers who finished it). */
(function () {
  'use strict';
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const STEPS = [
    { title: 'Welcome to Fourside', text: 'You run a 4-a-side club: pick your players, set your tactics, then watch them play. Here is a quick look around. It takes a minute.' },
    { at: '.ap-hero, #club>section:first-child', title: 'Your club', text: 'Your badge, your league place and your manager rating. Win matches to climb.' },
    { at: '#clubside .nav.on, #clubside, .clubside', title: 'My Club', text: 'Squad, tactics, training, academy, contracts, stadium, money and your badge. Players who play together build chemistry.' },
    { at: ['[data-nav="play"], [data-tab-nav="play"]', 'Play'], title: 'Play', text: "Today's league match, quick matches and friendlies. You don't shoot: your players do. You pick the tactics and make the changes." },
    { at: ['[data-nav="market"], [data-tab-nav="market"]', 'Transfers'], title: 'Transfers', text: 'Buy and sell players, open packs, make offers. Every player is one of a kind: only one club can have him.' },
    { at: ['[data-nav="comps"], [data-tab-nav="comps"]', 'Competitions'], title: 'Competitions', text: 'A new league season every week, the Fourside Cup, and tournaments with friends.' },
    { at: ['[data-nav="lounge"], [data-tab-nav="more"]', 'Lounge'], title: 'Lounge, News and more', text: 'Chat with other managers, read the news and share your best moments. Be kind: the referee bot is watching.' },
    { at: '.ap-mw, .fs-coins', title: 'Metaworks (MW)', text: "MW is the game's money. You earn it by playing, winning and finishing daily missions." },
    { at: '.vw-bell, .inbox-btn[aria-label="Inbox"]', title: 'Inbox', text: 'Results, offers and news for you land here.' },
    { title: "You're ready", text: "Start with today's league match, or try a quick match first. Good luck, gaffer.", last: true },
  ];

  let root, shade, spot, card, i = 0, typing = null, onEnd = null, active = false, listening = false;

  function build() {
    root = document.createElement('div');
    root.className = 't-root';
    root.setAttribute('role', 'dialog'); root.setAttribute('aria-modal', 'true'); root.setAttribute('aria-label', 'Tour of Fourside');
    root.innerHTML = `<div class="t-shade"></div><div class="t-spot"></div>
      <section class="t-card" aria-live="polite"><button type="button" class="t-skip">Skip</button>
        <p class="t-step"></p><h2></h2><p class="t-text"></p>
        <div class="t-foot"><div class="t-dots">${STEPS.map(() => '<i></i>').join('')}</div>
          <button type="button" class="t-btn t-back">Back</button><button type="button" class="t-btn t-go">Next</button></div></section>`;
    document.body.append(root);
    shade = root.querySelector('.t-shade'); spot = root.querySelector('.t-spot'); card = root.querySelector('.t-card');
    root.querySelector('.t-skip').onclick = () => end(true);
    root.querySelector('.t-back').onclick = () => go(i - 1);
    root.querySelector('.t-go').onclick = () => (typing ? finishTyping() : STEPS[i].last ? end(true) : go(i + 1));
    card.querySelector('.t-text').onclick = () => typing && finishTyping();
    shade.onclick = () => typing && finishTyping();
    if (!listening) { document.addEventListener('keydown', keys); addEventListener('resize', place); listening = true; }
  }
  function keys(e) {
    if (!active) return;
    if (e.key === 'Escape') end(true);
    else if (e.key === 'ArrowRight' || e.key === 'Enter') { e.preventDefault(); root.querySelector('.t-go').click(); }
    else if (e.key === 'ArrowLeft' && i > 0) go(i - 1);
  }

  // fast typing: about 70 characters a second, a tap shows it all
  function type(el, text) {
    clearInterval(typing && typing.timer);
    if (reduce) { el.textContent = text; typing = null; return; }
    let n = 0; el.textContent = ''; el.classList.add('t-typing');
    typing = { el, text, timer: setInterval(() => { n += 2; el.textContent = text.slice(0, n); if (n >= text.length) finishTyping(); }, 28) };
  }
  function finishTyping() { if (!typing) return; clearInterval(typing.timer); typing.el.textContent = typing.text; typing.el.classList.remove('t-typing'); typing = null; }

  const vis = (n) => n.offsetParent !== null || getComputedStyle(n).position === 'fixed';
  // a place is a CSS selector, or [selector, text of a main-menu button] for the Fourside page's top menu
  const seen = (at) => {
    const [sel, label] = Array.isArray(at) ? at : [at, null];
    const n = [...document.querySelectorAll(sel)].find(vis);
    if (n || !label) return n || null;
    return [...document.querySelectorAll('.topnav button')].find((b) => b.textContent.trim() === label && vis(b)) || null;
  };
  const target = () => (STEPS[i].at ? seen(STEPS[i].at) : null);
  function place() {
    if (!active) return;
    // the Fourside page zooms the whole document on PC (site.css), so screen sizes are divided by that zoom
    const z = parseFloat(getComputedStyle(document.documentElement).zoom) || 1;
    const t = target(), vw = innerWidth / z, vh = innerHeight / z, cw = card.offsetWidth, ch = card.offsetHeight, m = 16;
    if (!t) {
      root.classList.remove('t-has');
      card.style.left = Math.round((vw - cw) / 2) + 'px'; card.style.top = Math.round((vh - ch) / 2) + 'px';
      return;
    }
    const b = t.getBoundingClientRect(), pad = 8;
    const r = { left: b.left / z, top: b.top / z, width: b.width / z, height: b.height / z, right: b.right / z, bottom: b.bottom / z };
    root.classList.add('t-has');
    Object.assign(spot.style, { left: r.left - pad + 'px', top: r.top - pad + 'px', width: r.width + pad * 2 + 'px', height: r.height + pad * 2 + 'px', borderRadius: (parseFloat(getComputedStyle(t).borderRadius) || 12) + pad + 'px' });
    // the card goes below the spot if it fits, else above, else over the bottom of the screen
    let top = r.bottom + pad + 12;
    if (top + ch > vh - m) top = r.top - pad - 12 - ch;
    if (top < m) top = vh - ch - m;
    const left = Math.min(vw - cw - m, Math.max(m, r.left + r.width / 2 - cw / 2));
    card.style.left = Math.round(left) + 'px'; card.style.top = Math.round(top) + 'px';
  }

  function go(n) {
    if (n < 0 || n >= STEPS.length) return;
    finishTyping();
    i = n;
    while (STEPS[i].at && !seen(STEPS[i].at) && i < STEPS.length - 1) i++;   // skip a place that isn't on this screen
    card.classList.remove('t-show');
    const t = target();
    if (t) t.scrollIntoView({ block: 'center', behavior: reduce ? 'auto' : 'smooth' });
    setTimeout(() => {
      const st = STEPS[i];
      card.querySelector('.t-step').textContent = `${i + 1} of ${STEPS.length}`;
      card.querySelector('h2').textContent = st.title;
      card.querySelectorAll('.t-dots i').forEach((d, k) => d.classList.toggle('on', k === i));
      root.querySelector('.t-back').hidden = i === 0 || !!st.last;
      root.querySelector('.t-go').textContent = st.last ? "Let's play" : i === 0 ? 'Show me' : 'Next';
      root.querySelector('.t-skip').hidden = !!st.last;
      card.querySelector('.t-text').textContent = '';
      place();
      card.classList.add('t-show');
      type(card.querySelector('.t-text'), st.text);
      root.querySelector('.t-go').focus({ preventScroll: true });
    }, t ? (reduce ? 0 : 420) : (reduce ? 0 : 220));
  }

  function start(cb) {
    if (active) return;
    if (!root) build();
    onEnd = cb || null; active = true; i = 0;
    root.classList.remove('t-off', 't-has');
    requestAnimationFrame(() => root.classList.add('t-on'));
    go(0);
  }
  function end(done) {
    if (!active) return;
    finishTyping(); active = false;
    card.classList.remove('t-show'); root.classList.remove('t-on', 't-has'); root.classList.add('t-off');
    const r = root;
    setTimeout(() => { if (!active && r) { r.remove(); if (root === r) root = null; } }, reduce ? 0 : 450);
    scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' });
    if (done) fetch('/api/me/tour', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"done":true}' }).catch(() => {});
    if (onEnd) onEnd();
  }

  window.VoltaTour = { start, end, steps: STEPS.length, isOpen: () => active };
})();
