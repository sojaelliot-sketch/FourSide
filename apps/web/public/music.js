// VoltaMusic: plays the song list in the background and shows the "Now playing" bubble:
// a tiny loading circle appears at the bottom right, then grows into a bubble with the song.
//   VoltaMusic.start()   after a tap (browsers only allow sound after the player touches the page)
(() => {
  let songs = [], settings = { on: true, volume: 60 }, i = 0, audio = null, counted = false, held = false;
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

  // Each song fades into the next (FADE seconds of overlap); the list plays through and starts again from the top.
  // A song that won't load or stalls is skipped, so the music never just stops.
  const FADE = 5;
  let fading = [], fails = 0, lastT = 0, lastMove = 0, watch = null;
  const vol = () => settings.volume / 100;
  function fadeTo(a, to, ms, done) {
    const from = a.volume, t0 = Date.now();
    const step = () => {
      const k = Math.min(1, (Date.now() - t0) / ms);
      try { a.volume = Math.max(0, Math.min(1, from + (to - from) * k)); } catch { /* volume is read-only on some phones */ }
      if (k < 1 && !a._stopFade) requestAnimationFrame(step); else if (done) done();
    };
    step();
  }
  function play(fadeIn = false) {
    if (!settings.on || !songs.length || held) return;
    const song = songs[i % songs.length];
    try { sessionStorage.setItem('fs.song', String(i % songs.length)); } catch { /* private mode */ }
    const old = audio;
    if (old) {
      if (fadeIn) { fading.push(old); fadeTo(old, 0, FADE * 1000, () => { old.pause(); fading = fading.filter((x) => x !== old); }); }
      else old.pause();
    }
    const a = new Audio(song.file);
    audio = a;
    a.preload = 'auto';
    a.volume = fadeIn ? 0 : vol();
    counted = false; lastT = 0; lastMove = Date.now();
    a.addEventListener('timeupdate', () => {
      if (a !== audio) return;
      if (a.currentTime !== lastT) { lastT = a.currentTime; lastMove = Date.now(); fails = 0; }
      if (!counted && a.currentTime >= 30) { counted = true; VoltaUI.api('/api/music/played', { songId: song.id }).catch(() => {}); }
      if (!a._next && a.duration && isFinite(a.duration) && a.duration - a.currentTime <= FADE && a.duration > FADE * 3) { a._next = true; i++; play(true); }
    });
    a.addEventListener('ended', () => { if (a === audio && !a._next) next(); });
    a.addEventListener('error', () => { if (a === audio) skipBroken(); });
    a.play().then(() => { if (fadeIn) fadeTo(a, vol(), FADE * 1000); bubble(song); }).catch((e) => {
      if (e && e.name === 'NotAllowedError') return;   // the browser wants a tap first: start() runs again then
      if (a === audio) skipBroken();
    });
    clearInterval(watch);
    watch = setInterval(() => {   // stuck (network stall) for 20 s while it should be playing: move on
      if (held || !audio || audio.paused || !settings.on) { lastMove = Date.now(); return; }
      if (Date.now() - lastMove > 20000) skipBroken();
    }, 5000);
  }
  function skipBroken() {
    fails++;
    if (fails > songs.length) { fails = 0; setTimeout(() => { if (!held) play(); }, 60000); return; }   // every song failed: try again in a minute
    setTimeout(next, 800);
  }
  function next() { i++; play(); }

  async function start() {
    try {
      const d = await VoltaUI.api('/api/music');
      songs = d.songs.filter((s) => s.mood !== 'match');
      settings = d.settings;
      i = Number(sessionStorage.getItem('fs.song') || 0) || 0;   // carry on through the list, from the top the first time
      play();
    } catch { /* music is optional */ }
  }

  window.VoltaMusic = {
    start, next, _nearEnd: () => { if (audio && audio.duration) audio.currentTime = audio.duration - FADE - 2; }, _state: () => ({ i, held, n: songs.length, playing: !!(audio && !audio.paused), src: audio && audio.src, vol: audio && audio.volume }),
    stop() { fading.forEach((x) => x.pause()); fading = []; clearInterval(watch); if (audio) audio.pause(); document.querySelectorAll('.vm-bubble').forEach((n) => n.remove()); },
    async set(s) { settings = await VoltaUI.api('/api/music/settings', s); if (!settings.on) this.stop(); else if (audio) audio.volume = settings.volume / 100; },
    // a match is on: the music waits, then carries on from where it stopped
    isHeld() { return held; },
    hold() {
      if (held) return; held = true;
      fading.forEach((x) => { x._stopFade = true; x.pause(); }); fading = [];
      if (audio && !audio.paused) { audio.pause(); audio._wasOn = true; }
      document.querySelectorAll('.vm-bubble').forEach((n) => n.remove());
    },
    resume() {
      if (!held) return; held = false;
      if (audio && audio._wasOn) { audio._wasOn = false; try { audio.volume = vol(); } catch { /* read-only */ } audio.play().catch(() => {}); }
      else if (!audio && settings.on) play();
    },
    preview: bubble,   // for checking the look without sound
  };
})();
