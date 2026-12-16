/* ═══ sound: made on the fly with Web Audio, no files ═══ */
const SFX = { ctx: null, on: true, last: {}, amb: null };
function sfxCtx() {
  if (typeof window === 'undefined') return null;
  const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null;
  if (!SFX.ctx) { try { SFX.ctx = new AC(); } catch (e) { return null; } }
  if (SFX.ctx.state === 'suspended') SFX.ctx.resume();
  return SFX.ctx;
}
function sfxAmb(on) {
  const a = sfxCtx(); if (!a) return;
  if (!SFX.amb) {
    const buf = a.createBuffer(1, a.sampleRate * 2, a.sampleRate), d = buf.getChannelData(0);
    let v = 0; for (let i = 0; i < d.length; i++) { v = v * 0.97 + (fxRand() * 2 - 1) * 0.03; d[i] = v * 6; }
    const src = a.createBufferSource(); src.buffer = buf; src.loop = true;
    const f = a.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 520; f.Q.value = 0.6;
    const g = a.createGain(); g.gain.value = 0; src.connect(f); f.connect(g); g.connect(a.destination); src.start();
    SFX.amb = { src, g };
  }
  SFX.amb.g.gain.setTargetAtTime(on && SFX.on ? 0.05 : 0, a.currentTime, 0.4);
}
function sfx(kind, vol) {
  if (!SFX.on) return;
  const now = Date.now(), gap = { kick: 90, shot: 150, whistle: 400, tick: 300, net: 600, roar: 1500, ooh: 900, card: 400 }[kind] || 150;
  if (SFX.last[kind] && now - SFX.last[kind] < gap) return; SFX.last[kind] = now;
  const a = sfxCtx(); if (!a) return;
  try {
    const t = a.currentTime, out = a.createGain(); out.gain.value = vol == null ? 1 : vol; out.connect(a.destination);
    const noise = (dur) => { const buf = a.createBuffer(1, Math.max(1, Math.floor(a.sampleRate * dur)), a.sampleRate), d = buf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = fxRand() * 2 - 1; const n = a.createBufferSource(); n.buffer = buf; return n; };
    const env = (peak, at, dec, t0) => { const g = a.createGain(), s0 = t + (t0 || 0); g.gain.setValueAtTime(0.0001, s0); g.gain.exponentialRampToValueAtTime(peak, s0 + at); g.gain.exponentialRampToValueAtTime(0.0001, s0 + at + dec); g.connect(out); return g; };
    const thump = (f0, f1, dur, peak) => { const o = a.createOscillator(); o.type = 'sine'; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur); o.connect(env(peak, 0.004, dur)); o.start(t); o.stop(t + dur + 0.05); };
    const hiss = (dur, type, freq, q, peak, at, t0) => { const n = noise(dur + at + 0.1), f = a.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q || 0.7; n.connect(f); f.connect(env(peak, at, dur, t0)); n.start(t + (t0 || 0)); };
    const whistle = (dur, t0) => { const o = a.createOscillator(), l = a.createOscillator(), lg = a.createGain(); o.type = 'triangle'; o.frequency.value = 2650; l.frequency.value = 34; lg.gain.value = 90; l.connect(lg); lg.connect(o.frequency); o.connect(env(0.09, 0.02, dur, t0)); o.start(t + (t0 || 0)); l.start(t + (t0 || 0)); o.stop(t + (t0 || 0) + dur + 0.1); l.stop(t + (t0 || 0) + dur + 0.1); };
    if (kind === 'kick') { thump(170, 70, 0.07, 0.28); hiss(0.02, 'highpass', 2500, 0.7, 0.06, 0.002); }
    else if (kind === 'shot') { thump(150, 45, 0.13, 0.55); hiss(0.05, 'highpass', 1800, 0.7, 0.12, 0.002); }
    else if (kind === 'net') { hiss(0.45, 'bandpass', 900, 0.8, 0.22, 0.01); }
    else if (kind === 'roar') { hiss(2.4, 'bandpass', 650, 0.5, 0.5, 0.3); hiss(1.6, 'bandpass', 1700, 1.2, 0.18, 0.25, 0.1); }
    else if (kind === 'ooh') { hiss(0.9, 'bandpass', 480, 1.1, 0.22, 0.15); }
    else if (kind === 'whistle') whistle(0.28);
    else if (kind === 'whistle2') { whistle(0.22); whistle(0.5, 0.3); }
    else if (kind === 'whistle3') { whistle(0.25); whistle(0.25, 0.32); whistle(0.7, 0.64); }
    else if (kind === 'tick') { const o = a.createOscillator(); o.type = 'sine'; o.frequency.value = 880; o.connect(env(0.08, 0.005, 0.09)); o.start(t); o.stop(t + 0.15); }
    else if (kind === 'card') { whistle(0.18); const o = a.createOscillator(); o.type = 'sine'; o.frequency.value = 330; o.connect(env(0.06, 0.01, 0.25, 0.2)); o.start(t + 0.2); o.stop(t + 0.5); }
  } catch (e) { /* sound is a nice-to-have */ }
}
