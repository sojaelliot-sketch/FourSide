// VoltaMusic: plays the song list in the background and shows the "Now playing" bubble:
// a tiny loading circle appears at the bottom right, then grows into a bubble with the song.
//   VoltaMusic.start()   after a tap (browsers only allow sound after the player touches the page)
(() => {
  let songs = [], settings = { on: true, volume: 60 }, i = 0, audio = null, counted = false;
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  function bubble(song) {
    document.querySelectorAll('.vm-bubble').forEach((n) => n.remove());
    const b = document.createElement('div');
    b.className = 'vm-bubble';
    b.setAttribute('role', 'status');
    b.innerHTML = `<span class="vm-spin" aria-hidden="true"></span><span class="vm-text"><small>Now playing</small><b>${esc(song.title)}</b> by ${esc(song.artist)}</span>${song.link ? `<a class="vm-link" href="${esc(song.link)}" target="_blank" rel="noopener">Listen</a>` : ''}<button type="button" class="vm-skip" aria-label="Skip song">›</button>`;
    document.body.appendChild(b);
    b.querySelector('.vm-skip').onclick = next;
    setTimeout(() => b.classList.add('open'), 900);              // the circle loads, then grows
    setTimeout(() => b.classList.remove('open'), 7000);           // then shrinks back to the loading circle
    setTimeout(() => b.classList.add('gone'), 7900);              // and fades away until the next song starts
    setTimeout(() => b.remove(), 8500);
  }

  function play() {
    if (!settings.on || !songs.length) return;
    const song = songs[i % songs.length];
    if (audio) audio.pause();
    audio = new Audio(song.file);
    audio.volume = settings.volume / 100;
    counted = false;
    audio.addEventListener('timeupdate', () => {
      if (!counted && audio.currentTime >= 30) { counted = true; VoltaUI.api('/api/music/played', { songId: song.id }).catch(() => {}); }
    });
    audio.addEventListener('ended', next);
    audio.play().then(() => bubble(song)).catch(() => {});
  }
  function next() { i++; play(); }

  async function start() {
    try {
      const d = await VoltaUI.api('/api/music');
      songs = d.songs.filter((s) => s.mood !== 'match');
      settings = d.settings;
      i = Math.floor(Math.random() * Math.max(1, songs.length));
      play();
    } catch { /* music is optional */ }
  }

  window.VoltaMusic = {
    start, next,
    stop() { if (audio) audio.pause(); document.querySelectorAll('.vm-bubble').forEach((n) => n.remove()); },
    async set(s) { settings = await VoltaUI.api('/api/music/settings', s); if (!settings.on) this.stop(); else if (audio) audio.volume = settings.volume / 100; },
    preview: bubble,   // for checking the look without sound
  };
})();
