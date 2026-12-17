// Sign up and Log in pages: form checks, talking to the server, then into the club.
(() => {
  const page = document.body.dataset.page;            // "signup" or "login"
  // the moving scene behind the form (kept out of the HTML so the page needs no inline script)
  const scene = document.getElementById('scene');
  if (scene && window.VoltaScenes && VoltaScenes[page + 'Scene']) VoltaScenes[page + 'Scene'](scene);
  const form = document.querySelector('form.card');
  const error = form.querySelector('.error');
  const button = form.querySelector('.go');
  const qs = new URLSearchParams(location.search);
  const ref = qs.get('ref');      // invite code from a friend's link
  const share = qs.get('s');      // came from a shared squad, score or goal
  if (ref && form.elements.ref) form.elements.ref.value = ref.slice(0, 16);

  // Already signed in? Go straight to the game menu.
  fetch('/api/me', { credentials: 'same-origin' }).then((r) => { if (r.ok) location.replace('/game'); }).catch(() => {});

  for (const t of form.querySelectorAll('.pw button')) {
    t.addEventListener('click', () => {
      const input = t.previousElementSibling;
      const show = input.type === 'password';
      input.type = show ? 'text' : 'password';
      t.textContent = show ? 'Hide' : 'Show';
      t.setAttribute('aria-pressed', String(show));
    });
  }

  function problem() {
    const v = Object.fromEntries(new FormData(form));
    if (page === 'signup') {
      const n = (v.clubName || '').trim();
      if (n.length < 3 || n.length > 24) return ['clubName', 'Club names need 3 to 24 characters.'];
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test((v.email || '').trim())) return ['email', 'Enter a valid email address.'];
    if (page === 'signup' && (v.password || '').length < 8) return ['password', 'Use at least 8 characters for your password.'];
    if (page === 'login' && !v.password) return ['password', 'Enter your password.'];
    return null;
  }

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const bad = problem();
    if (bad) { error.textContent = bad[1]; form.elements[bad[0]].focus(); return; }
    error.textContent = '';
    const before = button.textContent;
    button.disabled = true;
    button.textContent = page === 'signup' ? 'Creating club…' : 'Logging in…';
    let done = false;
    try {
      const res = await fetch('/api/' + page, {
        method: 'POST', credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...Object.fromEntries([...new FormData(form)].filter(([k, v]) => k !== 'ref' || String(v).trim())), ...(page === 'signup' && ref && !(form.elements.ref && form.elements.ref.value.trim()) ? { ref } : {}), ...(page === 'signup' && share ? { share } : {}) }),
      });
      let data = {};
      try { data = await res.json(); } catch { /* no body */ }
      if (!res.ok) { error.textContent = data.error || 'Something went wrong. Please try again.'; return; }
      done = true;
      document.querySelector('.leave').classList.add('on');
      setTimeout(() => location.assign('/game' + (page === 'signup' ? '?new' : '')), 400);
    } catch {
      error.textContent = 'Can\'t reach Fourside right now. Check your connection and try again.';
    } finally {
      if (!done) { button.disabled = false; button.textContent = before; }
    }
  });
})();
