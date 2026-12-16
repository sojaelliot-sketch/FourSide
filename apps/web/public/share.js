/* Public share page: draws the shared squad, score or goal clip, and points the Join button at sign-up
   with the sharer's invite code. The data is baked into the page by the server (/s/<id>). */
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  let S;
  try { S = JSON.parse($('share-data').textContent); } catch { return; }
  const d = S.data, card = $('card');
  const q = new URLSearchParams({ s: S.id });
  if (S.ref) q.set('ref', S.ref);
  $('join').href = '/signup?' + q.toString();
  $('from').textContent = `Shared by ${S.from}`;
  // signed in already? the button takes them back to their own club
  fetch('/api/me', { credentials: 'same-origin' }).then((r) => { if (r.ok) { $('join').textContent = 'Back to my club'; $('join').href = '/game'; } }).catch(() => {});

  const KIND = { quick: 'Quick match', division: 'League match', online: 'Online match', tutorial: 'Training match' };
  const when = (t) => (t ? new Date(t).toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' }) : '');
  const scoreBlock = () => `<div class="sh-score"><span class="sh-team">${esc(d.home)}</span><span class="sh-nums">${d.score[0]} – ${d.score[1]}</span><span class="sh-team r">${esc(d.away)}</span></div>`;
  const goalList = () => (d.goals && d.goals.length ? `<ul class="sh-goals">${d.goals.map((g) => `<li class="${g.side ? 'r' : 'l'}">${esc(g.scorer || 'Goal')} ${g.min}'</li>`).join('')}</ul>` : '');

  if (S.kind === 'score') {
    card.innerHTML = `<p class="sh-kicker">${esc(KIND[d.kind] || 'Match')} · ${esc(when(d.at))}</p>${scoreBlock()}${goalList()}${d.motm ? `<p class="sh-motm">Man of the match: <b>${esc(d.motm)}</b></p>` : ''}`;
  } else if (S.kind === 'squad') {
    const st = d.starters || [];
    const spots = [[18, 50], [46, 24], [46, 76], [80, 50]];
    const pitch = st.map((p, i) => `<div class="sh-pl" style="left:${spots[i] ? spots[i][0] : 50}%;top:${spots[i] ? spots[i][1] : 50}%"><span class="sh-dot"${d.kit && d.kit.c1 ? ` style="background:${esc(d.kit.trim || '#F1E6CF')};color:#141A26"` : ''}>${p.ovr}</span><b>${esc(p.name)}${p.captain ? ' (C)' : ''}</b><small>${esc(p.pos)}${p.playstyles ? ` · ${p.playstyles} PlayStyle${p.playstyles > 1 ? 's' : ''}` : ''}</small></div>`).join('');
    card.innerHTML = `<p class="sh-kicker">Squad</p><h1 class="sh-title">${esc(d.club)}</h1><p class="sh-sub">${esc(d.squad || '')}</p>
      <div class="sh-pitch" role="img" aria-label="Starting four">${pitch}</div>
      <dl class="sh-stats"><div class="sh-stat"><dt>Rating</dt><dd>${d.ovr}</dd></div><div class="sh-stat"><dt>Chemistry</dt><dd>${d.chemistry ?? '–'}</dd></div><div class="sh-stat"><dt>W-D-L</dt><dd>${(d.record || []).join('-')}</dd></div></dl>
      ${(d.bench || []).length ? `<ul class="sh-bench">${d.bench.map((p) => `<li><span class="sh-tag">${esc(p.pos)}</span><span class="grow">${esc(p.name)}</span><span class="sh-num">${p.ovr}</span></li>`).join('')}</ul>` : ''}`;
  } else if (S.kind === 'goal') {
    const g = d.goal;
    card.innerHTML = `<p class="sh-kicker">Goal · ${esc(KIND[d.kind] || 'Match')}</p><h1 class="sh-title">${esc(g.scorer || 'GOAL!')} ${g.min}'</h1><p class="sh-sub">${g.assist ? `Assisted by ${esc(g.assist)}` : esc(d[g.side ? 'away' : 'home'])}</p>
      <div class="sh-clip"><canvas id="clip" width="1000" height="620" role="img" aria-label="Replay of the goal"></canvas><button class="sh-replay" id="again" type="button">Replay</button></div>${scoreBlock()}${goalList()}`;
    playClip(d.clip);
  }

  // ─── goal clip: the engine's own coordinates (1000 x 620, pitch inset), positions eased between frames ───
  function playClip(c) {
    const cv = $('clip'); if (!cv || !c || !c.frames || !c.frames.length) return;
    const x = cv.getContext('2d');
    const P = { x: 60, y: 52, w: 880, h: 516 }, GH = 132;
    const F = c.frames, dt = 1000 / (c.fps || 12);
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const lerp = (a, b, t) => a + (b - a) * t;
    function pitch() {
      for (let i = 0; i < 12; i++) { x.fillStyle = i % 2 ? '#2F5040' : '#2B4A3A'; x.fillRect(P.x + (P.w / 12) * i, P.y, P.w / 12 + 1, P.h); }
      x.fillStyle = '#21452C'; x.fillRect(0, 0, 1000, P.y); x.fillRect(0, P.y + P.h, 1000, 620); x.fillRect(0, P.y, P.x, P.h); x.fillRect(P.x + P.w, P.y, P.x, P.h);
      x.strokeStyle = 'rgba(241,230,207,.55)'; x.lineWidth = 3;
      x.strokeRect(P.x, P.y, P.w, P.h);
      x.beginPath(); x.moveTo(P.x + P.w / 2, P.y); x.lineTo(P.x + P.w / 2, P.y + P.h); x.stroke();
      x.beginPath(); x.arc(P.x + P.w / 2, P.y + P.h / 2, 62, 0, Math.PI * 2); x.stroke();
      for (const [gx, dir] of [[P.x, 1], [P.x + P.w, -1]]) {
        x.strokeRect(dir > 0 ? gx : gx - 118, P.y + P.h / 2 - 125, 118, 250);
        x.fillStyle = 'rgba(241,230,207,.85)'; x.fillRect(dir > 0 ? gx - 10 : gx, P.y + P.h / 2 - GH / 2, 10, GH);
      }
    }
    function draw(fa, fb, t) {
      x.clearRect(0, 0, 1000, 620); pitch();
      c.players.forEach((pl, i) => {
        const a = fa.p[i], b = fb.p[i]; if (!a || !b) return;
        const px = lerp(a[0], b[0], t), py = lerp(a[1], b[1], t);
        const tm = c.teams[pl.team] || {}, kit = (pl.role === 'GK' || pl.role === 'goalkeeper' ? tm.gkKit : tm.kit) || { c1: pl.team ? '#C9A27A' : '#3C5A99', trim: '#F1E6CF' };
        x.fillStyle = 'rgba(0,0,0,.25)'; x.beginPath(); x.ellipse(px + 3, py + 9, 17, 7, 0, 0, Math.PI * 2); x.fill();
        x.fillStyle = kit.c1 || '#3C5A99'; x.beginPath(); x.arc(px, py, 17, 0, Math.PI * 2); x.fill();
        x.lineWidth = 3; x.strokeStyle = kit.trim || '#F1E6CF'; x.stroke();
        x.fillStyle = '#F7F5F0'; x.font = '600 22px Inter, sans-serif'; x.textAlign = 'center';
        x.fillText(pl.short || '', px, py - 26);
      });
      const bx = lerp(fa.b[0], fb.b[0], t), by = lerp(fa.b[1], fb.b[1], t), bz = lerp(fa.b[2] || 0, fb.b[2] || 0, t);
      x.fillStyle = 'rgba(0,0,0,.3)'; x.beginPath(); x.ellipse(bx + 2, by + 3, 6, 3, 0, 0, Math.PI * 2); x.fill();
      x.fillStyle = '#FFFFFF'; x.beginPath(); x.arc(bx, by - bz * 0.6, 9 + Math.min(5, bz * 0.05), 0, Math.PI * 2); x.fill();
      x.fillStyle = 'rgba(15,21,34,.8)'; x.fillRect(14, 8, 400, 52);
      x.fillStyle = '#F1E6CF'; x.font = '700 30px "Space Grotesk", Inter, sans-serif'; x.textAlign = 'left';
      const sc = fb.s || [0, 0];
      x.fillText(`${(c.teams[0] || {}).short || 'HOME'} ${sc[0]} – ${sc[1]} ${(c.teams[1] || {}).short || 'AWAY'}  ${fb.m}'`, 28, 44);
    }
    let raf = 0, t0 = 0, loops = 0;
    function frame(ts) {
      if (!t0) t0 = ts;
      const pos = (ts - t0) / dt, i = Math.floor(pos);
      if (i >= F.length - 1) {
        draw(F[F.length - 1], F[F.length - 1], 0);
        loops++;
        if (loops < 3) { setTimeout(() => { t0 = 0; raf = requestAnimationFrame(frame); }, 1500); }
        return;
      }
      draw(F[i], F[i + 1], pos - i);
      raf = requestAnimationFrame(frame);
    }
    const play = () => { cancelAnimationFrame(raf); t0 = 0; loops = 2; raf = requestAnimationFrame(frame); };
    $('again').addEventListener('click', play);
    if (reduced) draw(F[F.length - 1], F[F.length - 1], 0);
    else raf = requestAnimationFrame(frame);
  }
})();
