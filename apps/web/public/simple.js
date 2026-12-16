// Small pages: forgot password, set a new password, the payment return page.
(() => {
  const page = document.body.dataset.page;
  const post = (p, body) => fetch(p, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    .then(async (r) => ({ ok: r.ok, body: await r.json().catch(() => ({})) }));
  for (const t of document.querySelectorAll('.pw button')) {
    t.addEventListener('click', () => { const i = t.previousElementSibling; const show = i.type === 'password'; i.type = show ? 'text' : 'password'; t.textContent = show ? 'Hide' : 'Show'; t.setAttribute('aria-pressed', String(show)); });
  }
  const form = document.querySelector('form.card');
  if (form && (page === 'forgot' || page === 'reset')) {
    const error = form.querySelector('.error'), done = form.querySelector('.done'), go = form.querySelector('.go');
    const token = new URLSearchParams(location.search).get('token');
    if (page === 'reset' && !token) { error.textContent = 'This link is missing its code. Ask for a new one from Forgot password.'; go.disabled = true; }
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      error.textContent = '';
      const v = Object.fromEntries(new FormData(form));
      if (page === 'forgot' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test((v.email || '').trim())) { error.textContent = 'Enter a valid email address.'; return; }
      if (page === 'reset' && (v.password || '').length < 8) { error.textContent = 'Use at least 8 characters.'; return; }
      go.disabled = true;
      try {
        const r = page === 'forgot' ? await post('/api/password/forgot', { email: v.email.trim() }) : await post('/api/password/reset', { token, password: v.password });
        if (!r.ok) { error.textContent = r.body.error || 'Something went wrong. Try again.'; go.disabled = false; return; }
        done.textContent = r.body.message; done.hidden = false;
        go.hidden = true;
        if (page === 'reset') setTimeout(() => location.assign('/login'), 1800);
      } catch { error.textContent = 'Can\'t reach Fourside right now. Check your connection.'; go.disabled = false; }
    });
  }
  if (page === 'paydone') {
    const ref = new URLSearchParams(location.search).get('reference') || new URLSearchParams(location.search).get('trxref');
    const title = document.getElementById('pd-title'), text = document.getElementById('pd-text');
    if (!ref) { title.textContent = 'No payment to check'; text.textContent = ''; return; }
    let tries = 0;
    const check = async () => {
      tries++;
      const r = await fetch('/api/pay/status?reference=' + encodeURIComponent(ref), { credentials: 'same-origin' }).then((x) => (x.status === 401 ? (location.replace('/login'), null) : x.json())).catch(() => null);
      if (r && r.error) { title.textContent = 'No payment to check'; text.textContent = 'This link doesn\'t match a payment on your account.'; return; }
      if (r && r.status === 'paid') { title.textContent = 'Payment done'; text.textContent = `${r.label} is yours. Thank you!`; return; }
      if (r && (r.status === 'failed' || r.status === 'mismatch')) { title.textContent = 'Payment not completed'; text.textContent = r.status === 'failed' ? 'Nothing was taken. You can try again from Plans.' : 'Something didn\'t match, so we\'re checking it by hand. Use Feedback if it isn\'t sorted within a day.'; return; }
      if (tries < 20) setTimeout(check, Math.min(1000 * tries, 4000));
      else { title.textContent = 'Still waiting for Paystack'; text.textContent = 'Your purchase will appear as soon as it\'s confirmed. You\'ll get a note in your inbox.'; }
    };
    check();
  }
})();
