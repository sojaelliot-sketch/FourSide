// In-game music. Songs are only added with the owner's say-so, after the artist has
// agreed in writing. Each song links to the artist's own page, so plays here send fans there.
const MOODS = ['menu', 'match', 'celebration', 'any'];

function checkSong(s) {
  const title = String(s.title || '').trim().slice(0, 80);
  const artist = String(s.artist || '').trim().slice(0, 60);
  if (!title || !artist) return { ok: false, reason: 'A song needs a title and an artist.' };
  const file = String(s.file || '').trim();
  if (!/^\/music\/[A-Za-z0-9._-]+\.(mp3|m4a|ogg)$/.test(file)) return { ok: false, reason: 'The file must be in /music/ and end in .mp3, .m4a or .ogg.' };
  const link = s.link ? String(s.link).trim() : null;
  if (link && !/^https:\/\/[^\s]+$/.test(link)) return { ok: false, reason: 'The listen link must start with https://' };
  const permission = String(s.permission || '').trim().slice(0, 300);
  if (!permission) return { ok: false, reason: 'Note where the artist gave permission (date and how).' };
  return { ok: true, song: { title, artist, file, link, cover: s.cover || null, mood: MOODS.includes(s.mood) ? s.mood : 'any', seconds: Math.max(0, Math.min(900, Number(s.seconds) || 0)), permission, active: s.active !== false } };
}

const DEFAULT_SETTINGS = { on: true, volume: 60, matchMusic: true };
function checkSettings(x = {}) {
  return { on: x.on !== false, volume: Math.max(0, Math.min(100, Math.round(Number(x.volume ?? 60)))), matchMusic: x.matchMusic !== false };
}

module.exports = { MOODS, checkSong, DEFAULT_SETTINGS, checkSettings };
