// Front page: signed-in visitors go straight to the game menu; everyone else sees Sign up and Log in.
fetch('/api/me', { credentials: 'same-origin' })
  .then((r) => { if (r.ok) location.replace('/game'); })
  .catch(() => {});
