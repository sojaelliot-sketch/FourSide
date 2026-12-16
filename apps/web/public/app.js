// Front page: signed-in visitors go straight to the game menu; everyone else sees Sign up and Log in.
const base = document.querySelector('base')?.href || new URL('.', location.href).href;
fetch(new URL('api/me', base).href, { credentials: 'same-origin' })
  .then((r) => { if (r.ok) location.replace(new URL('game.html', base).href); })
  .catch(() => {});
