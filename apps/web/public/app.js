// Front page: signed-in visitors go straight to the game menu; everyone else sees Sign up and Log in.
fetch('/api/me', { credentials: 'same-origin' })
  .then((r) => { if (r.ok) location.replace('/game'); })
  .catch(() => {});

// After retiring a club: say it plainly, once (the address is tidied so a refresh doesn't repeat it).
if (/[?&]retired=1\b/.test(location.search)) {
  const n = document.createElement('div');
  n.setAttribute('role', 'status');
  n.textContent = 'Your club is retired. Thanks for playing. You can start a new club with the same email any time.';
  n.style.cssText = 'position:fixed;left:50%;bottom:28px;transform:translateX(-50%);max-width:min(92vw,520px);padding:14px 18px;border-radius:14px;background:#141A26;border:1px solid rgba(241,230,207,.18);color:#F1E6CF;font:14px/1.45 Inter,system-ui,sans-serif;z-index:50;text-align:center';
  document.addEventListener('DOMContentLoaded', () => document.body.appendChild(n));
  if (document.readyState !== 'loading') document.body.appendChild(n);
  history.replaceState(null, '', '/');
  setTimeout(() => n.remove(), 9000);
}
