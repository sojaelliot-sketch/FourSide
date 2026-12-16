// Faded football scenes that play in the background of the Sign up and Log in pages.
// Pure SVG, no libraries. Both stop moving for people who turn motion off.
(() => {
  const NS = 'http://www.w3.org/2000/svg';
  const W = 480, H = 300;
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const el = (tag, attrs, parent) => { const n = document.createElementNS(NS, tag); for (const k in attrs) n.setAttribute(k, attrs[k]); if (parent) parent.appendChild(n); return n; };

  function pitch(svg) {
    const g = el('g', { fill: 'none', stroke: '#FFFFFF', 'stroke-opacity': '0.18', 'stroke-width': '1.5' }, svg);
    el('rect', { x: 12, y: 12, width: W - 24, height: H - 24, rx: 6 }, g);
    el('line', { x1: W / 2, y1: 12, x2: W / 2, y2: H - 12 }, g);
    el('circle', { cx: W / 2, cy: H / 2, r: 38 }, g);
    el('rect', { x: 12, y: 95, width: 54, height: 110 }, g);
    el('rect', { x: W - 66, y: 95, width: 54, height: 110 }, g);
    el('circle', { cx: W / 2, cy: H / 2, r: 2.5, fill: '#FFFFFF', 'fill-opacity': '0.3' }, g);
    // goals
    const nets = { left: el('rect', { x: 4, y: 122, width: 8, height: 56, rx: 2, fill: '#FFFFFF', 'fill-opacity': '0.05', stroke: '#FFFFFF', 'stroke-opacity': '0.3' }, svg),
      right: el('rect', { x: W - 12, y: 122, width: 8, height: 56, rx: 2, fill: '#FFFFFF', 'fill-opacity': '0.05', stroke: '#FFFFFF', 'stroke-opacity': '0.3' }, svg) };
    return nets;
  }

  // ── Sign up: your four players arrive one by one, then knock the ball around ──
  function signupScene(svg) {
    pitch(svg);
    const four = [
      { x: 50, y: 150, label: 'Keeper' },
      { x: 180, y: 78, label: 'Left' },
      { x: 180, y: 222, label: 'Right' },
      { x: 330, y: 150, label: 'Striker' },
    ];
    const players = four.map((p, i) => {
      const g = el('g', { transform: `translate(${p.x} ${p.y})` }, svg);
      const body = el('g', { class: 'arrive', style: `animation-delay:${0.35 + i * 0.45}s` }, g);
      el('circle', { r: 16, fill: '#D08A62' }, body);
      el('circle', { r: 16, fill: 'none', stroke: '#F1E6CF', 'stroke-opacity': '0.35', 'stroke-width': '1.5', class: 'halo', style: `animation-delay:${0.35 + i * 0.45}s` }, body);
      return p;
    });
    const ball = el('circle', { r: 5.5, fill: '#FFFFFF', cx: players[0].x + 14, cy: players[0].y, opacity: 0 }, svg);
    if (calm) { ball.setAttribute('opacity', 1); svg.querySelectorAll('.arrive').forEach((n) => n.classList.remove('arrive')); return; }

    // Pass order: keeper -> left -> striker -> right -> keeper ...
    const order = [0, 1, 3, 2, 0, 2, 3, 1];
    let k = 0, from = null, to = null, t0 = 0;
    const DUR = 900, HOLD = 500;
    const ease = (t) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);
    const spot = (p) => ({ x: p.x + (p.x < 240 ? 14 : -14), y: p.y });
    setTimeout(() => {
      ball.setAttribute('opacity', 1);
      from = spot(players[order[0]]); to = spot(players[order[1]]); t0 = performance.now() + HOLD;
      requestAnimationFrame(step);
    }, 2400);
    function step(now) {
      const t = Math.min(1, Math.max(0, (now - t0) / DUR));
      const e = ease(t);
      ball.setAttribute('cx', from.x + (to.x - from.x) * e);
      ball.setAttribute('cy', from.y + (to.y - from.y) * e - Math.sin(Math.PI * t) * 10);
      if (t >= 1) { k = (k + 1) % order.length; from = to; to = spot(players[order[(k + 1) % order.length]]); t0 = now + HOLD; }
      requestAnimationFrame(step);
    }
  }

  // ── Log in: a little match in progress. Home attacks and scores; away attacks and the keeper saves ──
  function loginScene(svg, onScore) {
    const nets = pitch(svg);
    const base = {
      H0: [36, 150], H1: [150, 82], H2: [150, 218], H3: [270, 150],
      A0: [444, 150], A1: [330, 82], A2: [330, 218], A3: [210, 150],
    };
    const P = {};
    for (const [id, [x, y]] of Object.entries(base)) {
      const home = id[0] === 'H';
      const g = el('g', {}, svg);
      el('circle', { r: 13, fill: home ? '#D08A62' : '#7FA6CC' }, g);
      P[id] = { id, home, bx: x, by: y, x, y, tx: x, ty: y, g };
    }
    const ballShadow = el('ellipse', { rx: 5, ry: 2, fill: '#000000', 'fill-opacity': '0.25' }, svg);
    const ball = el('circle', { r: 5, fill: '#FFFFFF' }, svg);
    const draw = () => { for (const p of Object.values(P)) p.g.setAttribute('transform', `translate(${p.x.toFixed(1)} ${p.y.toFixed(1)})`); };
    let bx = W / 2, by = H / 2, bz = 0;
    const placeBall = () => { ball.setAttribute('cx', bx); ball.setAttribute('cy', by - bz); ballShadow.setAttribute('cx', bx); ballShadow.setAttribute('cy', by + 4); };
    draw(); placeBall();
    if (calm) return;

    const plays = [
      { side: 'H', chain: ['H0', 'H1', 'H3', 'H2', 'H3'], end: 'goal' },
      { side: 'A', chain: ['A3', 'A1', 'A3'], end: 'save' },
      { side: 'H', chain: ['H2', 'H1', 'H3'], end: 'goal' },
      { side: 'A', chain: ['A0', 'A2', 'A3', 'A1'], end: 'save' },
    ];
    let playIdx = 0, play, link, pass = null, pause = 0, push = 0;
    const ease = (t) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);

    function startPlay() {
      play = plays[playIdx % plays.length]; playIdx++;
      link = 0;
      const p = P[play.chain[0]];
      bx = p.x; by = p.y;
      nextPass();
    }
    function aim(id) {   // where a teammate will be when the ball arrives
      const p = P[id];
      return [p.tx + (Math.random() * 30 - 15), p.ty + (Math.random() * 30 - 15)];
    }
    function nextPass() {
      link++;
      if (link < play.chain.length) {
        const id = play.chain[link];
        const [x, y] = aim(id);
        P[id].tx = x; P[id].ty = y;
        pass = { fx: bx, fy: by, x, y, t0: performance.now() + 250, dur: 650 + Math.random() * 250, lift: 6, after: nextPass };
      } else if (play.end === 'goal') {
        const gy = 132 + Math.random() * 36;
        pass = { fx: bx, fy: by, x: W - 8, y: gy, t0: performance.now() + 200, dur: 520, lift: 14, after: scored };
        P.A0.ty = gy + (gy > 150 ? -26 : 26);   // keeper dives the wrong way
      } else {
        const gy = 138 + Math.random() * 24;
        pass = { fx: bx, fy: by, x: 44, y: gy, t0: performance.now() + 200, dur: 560, lift: 12, after: saved };
        P.H0.ty = gy;   // keeper gets there
      }
    }
    function scored() {
      nets.right.setAttribute('fill-opacity', '0.35');
      if (onScore) onScore();
      pause = performance.now() + 1500;
      setTimeout(() => nets.right.setAttribute('fill-opacity', '0.05'), 1200);
      pass = { fx: bx, fy: by, x: W / 2, y: H / 2, t0: pause, dur: 900, lift: 0, after: startPlay };
    }
    function saved() {
      pause = performance.now() + 700;
      pass = { fx: bx, fy: by, x: P.H0.bx + 10, y: H / 2, t0: pause, dur: 500, lift: 0, after: startPlay };
    }

    function frame(now) {
      // team shape: the attacking side pushes up, the other drops back
      const attackH = play && play.side === 'H';
      push += ((attackH ? 1 : -1) - push) * 0.02;
      let nearest = null, nd = 1e9;
      for (const p of Object.values(P)) {
        const isKeeper = p.id[1] === '0';
        const shift = isKeeper ? 0 : push * 55;
        if (!pass || !play || (play.chain[link] !== p.id && !isKeeper)) { p.tx += (p.bx + shift - p.tx) * 0.02; p.ty += (p.by + (by - H / 2) * 0.25 - p.ty) * 0.02; }
        if (isKeeper) p.ty += (Math.max(124, Math.min(176, p.ty)) - p.ty) * 0.5;
        // the closest defender closes the ball down
        if (play && p.id[0] !== play.side && !isKeeper) { const d = Math.hypot(p.x - bx, p.y - by); if (d < nd) { nd = d; nearest = p; } }
      }
      if (nearest) { nearest.tx += (bx - 24 * (nearest.home ? 1 : -1) - nearest.tx) * 0.03; nearest.ty += (by - nearest.ty) * 0.03; }
      for (const p of Object.values(P)) { p.x += (p.tx - p.x) * 0.08; p.y += (p.ty - p.y) * 0.08; }

      if (pass && now >= pass.t0) {
        const t = Math.min(1, (now - pass.t0) / pass.dur);
        const e = ease(t);
        bx = pass.fx + (pass.x - pass.fx) * e; by = pass.fy + (pass.y - pass.fy) * e; bz = Math.sin(Math.PI * t) * pass.lift;
        if (t >= 1) { const after = pass.after; pass = null; after(); }
      }
      draw(); placeBall();
      requestAnimationFrame(frame);
    }
    setTimeout(() => { startPlay(); requestAnimationFrame(frame); }, 700);
  }

  window.VoltaScenes = { signupScene, loginScene };
})();
