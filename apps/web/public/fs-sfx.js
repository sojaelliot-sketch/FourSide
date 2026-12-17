/* Fourside sound effects (Dogara, pre-phase 10): small sounds made on the fly with Web Audio, no files.
   window.FSfx(kind) from anywhere: tap, coin, levelup, final, ready, notify, success, error, vote, pack, page, whoosh.
   Off with localStorage fs.sfx = '0' (Settings). Never during a match: the match view has its own sounds. */
(function () {
  let ac = null; const last = {};
  const on = () => localStorage.getItem('fs.sfx') !== '0' && !document.documentElement.classList.contains('fs-match');
  const ctx = () => { const A = window.AudioContext || window.webkitAudioContext; if (!A) return null; if (!ac) { try { ac = new A(); } catch (e) { return null; } } if (ac.state === 'suspended') ac.resume(); return ac; };
  const vol = () => Math.max(0, Math.min(1, Number(localStorage.getItem('fs.sfxVol') || 60) / 100));
  function tone(a, out, f, t0, dur, type, peak, f2) {
    const o = a.createOscillator(), g = a.createGain(); o.type = type || 'sine'; o.frequency.setValueAtTime(f, t0); if (f2) o.frequency.exponentialRampToValueAtTime(f2, t0 + dur);
    g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(peak, t0 + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g); g.connect(out); o.start(t0); o.stop(t0 + dur + 0.05);
  }
  function noise(a, out, t0, dur, freq, peak, type) {
    const b = a.createBuffer(1, Math.floor(a.sampleRate * dur), a.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const s = a.createBufferSource(), f = a.createBiquadFilter(), g = a.createGain(); s.buffer = b; f.type = type || 'bandpass'; f.frequency.value = freq; f.Q.value = 0.8;
    g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(peak, t0 + dur * 0.3); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    s.connect(f); f.connect(g); g.connect(out); s.start(t0); s.stop(t0 + dur);
  }
  const GAP = { tap: 60, page: 250, coin: 200, notify: 600 };
  const SOUNDS = {
    tap: (a, o, t) => tone(a, o, 1400, t, 0.05, 'sine', 0.05, 900),
    page: (a, o, t) => noise(a, o, t, 0.22, 1800, 0.035, 'highpass'),
    whoosh: (a, o, t) => noise(a, o, t, 0.4, 900, 0.08),
    coin: (a, o, t) => { tone(a, o, 1320, t, 0.09, 'square', 0.05); tone(a, o, 1980, t + 0.07, 0.22, 'square', 0.05); },
    success: (a, o, t) => { [660, 880, 1100].forEach((f, i) => tone(a, o, f, t + i * 0.07, 0.25, 'triangle', 0.09)); },
    error: (a, o, t) => { tone(a, o, 220, t, 0.16, 'sawtooth', 0.05); tone(a, o, 180, t + 0.12, 0.2, 'sawtooth', 0.05); },
    notify: (a, o, t) => { tone(a, o, 988, t, 0.14, 'sine', 0.08); tone(a, o, 1319, t + 0.1, 0.24, 'sine', 0.08); },
    vote: (a, o, t) => { tone(a, o, 523, t, 0.1, 'triangle', 0.08); tone(a, o, 784, t + 0.08, 0.2, 'triangle', 0.08); },
    ready: (a, o, t) => { [523, 659, 784].forEach((f, i) => tone(a, o, f, t + i * 0.09, 0.3, 'triangle', 0.1)); },
    pack: (a, o, t) => { noise(a, o, t, 0.5, 600, 0.12); [784, 988, 1175, 1568].forEach((f, i) => tone(a, o, f, t + 0.25 + i * 0.06, 0.35, 'sine', 0.07)); },
    levelup: (a, o, t) => { [523, 659, 784, 1047, 1319].forEach((f, i) => tone(a, o, f, t + i * 0.09, 0.45, 'triangle', 0.1)); noise(a, o, t + 0.4, 0.8, 3000, 0.03, 'highpass'); },
    final: (a, o, t) => { [392, 523, 659, 784].forEach((f, i) => tone(a, o, f, t + i * 0.16, 0.6, 'sawtooth', 0.04)); [392, 523, 659, 784].forEach((f, i) => tone(a, o, f * 2, t + i * 0.16, 0.6, 'sine', 0.05)); noise(a, o, t, 1.4, 700, 0.06); },
  };
  window.FSfx = function (kind) {
    try {
      if (!on() || !SOUNDS[kind]) return;
      const n = Date.now(); if (last[kind] && n - last[kind] < (GAP[kind] || 120)) return; last[kind] = n;
      const a = ctx(); if (!a) return;
      const out = a.createGain(); out.gain.value = vol(); out.connect(a.destination);
      SOUNDS[kind](a, out, a.currentTime + 0.01);
    } catch (e) { /* sound is a nice-to-have */ }
  };
  // every button gets a soft tap; links that change the page get a page sound
  document.addEventListener('click', (e) => {
    const b = e.target && e.target.closest && e.target.closest('button, a[href], [role="button"], [role="tab"]');
    if (!b || b.disabled) return;
    window.FSfx(b.tagName === 'A' ? 'page' : 'tap');
  }, true);
})();
