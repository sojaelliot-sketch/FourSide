// In-game music: the song list, each player's music settings, and play counts for the artists.
const { GameError } = require('@volta/db');
const { newId } = require('@volta/db/src/ids');
const { music, time } = require('@volta/game-core');

function createMusicService({ db, now = () => Date.now() }) {
  const songs = (all = false) => db.store.find('songs', (s) => all || s.active).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const pub = (s) => ({ id: s.id, title: s.title, artist: s.artist, file: s.file, link: s.link, cover: s.cover, mood: s.mood, seconds: s.seconds });

  return {
    list: () => songs().map(pub),
    settings(account) { const c = db.clubs.getClubForAccount(account.id); return (c && c.music) || music.DEFAULT_SETTINGS; },
    saveSettings: (account, body) => db.store.transaction((tx) => {
      const c = tx.findOne('clubs', (x) => x.accountId === account.id);
      if (!c) throw new GameError('no_club', 'You don\'t have a club yet.');
      const m = music.checkSettings(body);
      tx.update('clubs', c.id, { music: m });
      return m;
    }),
    /** A song finished or played for 30+ seconds: count it for the artist's monthly report. */
    played: (songId) => db.store.transaction((tx) => {
      const s = tx.get('songs', String(songId || ''));
      if (!s || !s.active) throw new GameError('not_found', 'No such song.', 404);
      const month = time.lagosMonth(now());
      const id = `${s.id}:${month}`;
      const row = tx.get('songPlays', id);
      if (row) tx.update('songPlays', id, { plays: row.plays + 1 }); else tx.insert('songPlays', id, { songId: s.id, month, plays: 1 });
      return { ok: true };
    }),
    /** Songs listed in public/music/songs.json are added once (by file), so the owner can drop in MP3s with a line each. */
    async seed(file) {
      const fs = require('fs');
      if (!file || !fs.existsSync(file)) return 0;
      const list = JSON.parse(fs.readFileSync(file, 'utf8'));
      let n = 0;
      await db.store.transaction((tx) => {
        for (const x of list) {
          const had = tx.findOne('songs', (s) => s.file === x.file);
          // the list wins on title and artist (fixes names in songs added before)
          if (had) { if (had.title !== x.title || had.artist !== x.artist) tx.update('songs', had.id, { title: x.title, artist: x.artist }); continue; }
          const r = music.checkSong({ permission: 'Added by the owner from music/songs.json', ...x });
          if (!r.ok) continue;
          tx.insert('songs', newId(), r.song); n++;
        }
      });
      return n;
    },
    // owner
    all: () => songs(true).map((s) => ({ ...s, plays: db.store.find('songPlays', (r) => r.songId === s.id).reduce((a, r) => a + r.plays, 0) })),
    add: (body) => {
      const r = music.checkSong(body);
      if (!r.ok) return Promise.reject(new GameError('bad_song', r.reason));
      return db.store.transaction((tx) => tx.insert('songs', newId(), r.song));
    },
    setActive: (id, active) => db.store.transaction((tx) => {
      if (!tx.get('songs', id)) throw new GameError('not_found', 'No such song.', 404);
      return tx.update('songs', id, { active: !!active });
    }),
    /** Plays per song per month: what you send the artists. */
    report: () => {
      const byId = new Map(songs(true).map((s) => [s.id, s]));
      return db.store.find('songPlays').map((r) => ({ month: r.month, plays: r.plays, title: (byId.get(r.songId) || {}).title, artist: (byId.get(r.songId) || {}).artist })).sort((a, b) => b.month.localeCompare(a.month) || b.plays - a.plays);
    },
  };
}

module.exports = { createMusicService };
