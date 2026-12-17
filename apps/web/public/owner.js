/* Fourside owner page. Reads /api/owner/* (the server only answers the owner account). Charts are plain SVG. */
(function () {
  'use strict';
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const fmt = (n) => (n == null ? '–' : Number(n).toLocaleString('en'));
  const short = (n) => (Math.abs(n) >= 1e6 ? (n / 1e6).toFixed(1).replace(/\.0$/, '') + 'M' : Math.abs(n) >= 1e4 ? Math.round(n / 1e3) + 'k' : Math.abs(n) >= 1e3 ? (n / 1e3).toFixed(1).replace(/\.0$/, '') + 'k' : String(Math.round(n)));
  const SERIES = ['var(--s1)', 'var(--s2)', 'var(--s3)', 'var(--s4)', 'var(--s5)', 'var(--s6)'];
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const monthName = (m) => MONTHS[Number(m.slice(5, 7)) - 1] + ' ' + m.slice(2, 4);
  const dayName = (d) => Number(d.slice(8, 10)) + ' ' + MONTHS[Number(d.slice(5, 7)) - 1];
  const PLAN = ['', 'Club', 'Pro', 'Legend'];

  async function api(path, body) {
    const r = await fetch(path, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {});
    const j = await r.json().catch(() => ({}));
    if (r.status === 401 || r.status === 404 && path === '/api/owner/overview') { location.replace('/login'); throw new Error('not owner'); }
    if (!r.ok) throw new Error(j.error || 'Something went wrong.');
    return j;
  }

  // ─── tooltip ───
  const tip = $('#tip');
  function showTip(html, x, y) {
    tip.innerHTML = html; tip.hidden = false;
    const w = tip.offsetWidth, h = tip.offsetHeight;
    tip.style.left = Math.min(window.innerWidth - w - 8, Math.max(8, x + 14)) + 'px';
    tip.style.top = Math.max(8, y - h - 12) + 'px';
  }
  const hideTip = () => { tip.hidden = true; };
  document.addEventListener('scroll', hideTip, { passive: true });

  const svgEl = (tag, attrs = {}) => { const e = document.createElementNS('http://www.w3.org/2000/svg', tag); for (const k in attrs) e.setAttribute(k, attrs[k]); return e; };
  // a top for the y axis that splits into 4 round steps (0, 50, 100, 150, 200)
  function niceMax(v) { const raw = Math.max(1, v) / 4; const p = Math.pow(10, Math.floor(Math.log10(raw))); for (const m of [1, 2, 2.5, 5, 10]) if (m * p >= raw) return Math.max(4, m * p * 4); return 40 * p; }
  function tableOf(labels, series) {
    return `<details class="o-tbl"><summary>Show as a table</summary><div class="o-scroll"><table class="o-table"><tr><th></th>${series.map((s) => `<th class="n">${esc(s.name)}</th>`).join('')}</tr>${labels.map((l, i) => `<tr><td>${esc(l)}</td>${series.map((s) => `<td class="n">${fmt(s.values[i])}</td>`).join('')}</tr>`).join('')}</table></div></details>`;
  }
  function legend(series) { return series.length < 2 ? '' : `<ul class="o-legend">${series.map((s) => `<li><i style="background:${s.color}"></i>${esc(s.name)}</li>`).join('')}</ul>`; }

  /** Line chart with a crosshair and tooltip. series: [{ name, values, color }] */
  function lineChart(host, labels, series, { fmtLabel = (x) => x } = {}) {
    host.innerHTML = '';
    const W = host.clientWidth || 600, H = host.clientHeight || 220, L = 34, R = 10, T = 10, B = 24;
    const max = niceMax(Math.max(1, ...series.flatMap((s) => s.values)));
    const x = (i) => L + (labels.length < 2 ? 0 : (i / (labels.length - 1)) * (W - L - R));
    const y = (v) => T + (1 - v / max) * (H - T - B);
    const svg = svgEl('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': series.map((s) => s.name).join(' and ') });
    const grid = svgEl('g', { class: 'grid' }), axis = svgEl('g', { class: 'axis' });
    for (let k = 0; k <= 4; k++) { const v = (max / 4) * k; grid.append(svgEl('line', { x1: L, x2: W - R, y1: y(v), y2: y(v) })); const t = svgEl('text', { x: L - 6, y: y(v) + 4, 'text-anchor': 'end' }); t.textContent = short(v); axis.append(t); }
    const step = Math.ceil(labels.length / Math.max(2, Math.floor((W - L) / 70)));
    labels.forEach((l, i) => { if (i % step && i !== labels.length - 1) return; if (i === labels.length - 1 && i % step && i % step < step * 0.6) return; const t = svgEl('text', { x: x(i), y: H - 6, 'text-anchor': i === 0 ? 'start' : i === labels.length - 1 ? 'end' : 'middle' }); t.textContent = fmtLabel(l); axis.append(t); });
    svg.append(grid, axis);
    for (const s of series) {
      svg.append(svgEl('path', { d: s.values.map((v, i) => (i ? 'L' : 'M') + x(i).toFixed(1) + ' ' + y(v).toFixed(1)).join(''), fill: 'none', stroke: s.color, 'stroke-width': 2, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }));
    }
    const xl = svgEl('line', { class: 'xline', y1: T, y2: H - B, visibility: 'hidden' });
    const dots = series.map((s) => { const c = svgEl('circle', { r: 4, fill: s.color, stroke: 'var(--surface)', 'stroke-width': 2, visibility: 'hidden' }); svg.append(c); return c; });
    svg.append(xl);
    const hit = svgEl('rect', { class: 'hit', x: L, y: T, width: W - L - R, height: H - T - B });
    const move = (ev) => {
      const r = svg.getBoundingClientRect(); const px = ((ev.clientX - r.left) / r.width) * W;
      const i = Math.max(0, Math.min(labels.length - 1, Math.round(((px - L) / (W - L - R)) * (labels.length - 1))));
      xl.setAttribute('x1', x(i)); xl.setAttribute('x2', x(i)); xl.setAttribute('visibility', 'visible');
      dots.forEach((d, k) => { d.setAttribute('cx', x(i)); d.setAttribute('cy', y(series[k].values[i])); d.setAttribute('visibility', 'visible'); });
      showTip(`<b>${esc(fmtLabel(labels[i]))}</b>${series.map((s) => `<div><i style="background:${s.color}"></i>${esc(s.name)}: ${fmt(s.values[i])}</div>`).join('')}`, ev.clientX, ev.clientY);
    };
    hit.addEventListener('pointermove', move); hit.addEventListener('pointerdown', move);
    hit.addEventListener('pointerleave', () => { xl.setAttribute('visibility', 'hidden'); dots.forEach((d) => d.setAttribute('visibility', 'hidden')); hideTip(); });
    svg.append(hit);
    host.append(svg);
    host.insertAdjacentHTML('afterend', '');
    const extra = document.createElement('div'); extra.className = 'chart-extra';
    extra.innerHTML = legend(series) + tableOf(labels.map(fmtLabel), series);
    if (host.nextElementSibling && host.nextElementSibling.classList.contains('chart-extra')) host.nextElementSibling.remove();
    host.after(extra);
  }

  /** Bar chart (one series) with rounded tops and a tooltip. */
  function barChart(host, labels, values, { name = '', color = 'var(--s1)', fmtLabel = (x) => x, unit = '' } = {}) {
    host.innerHTML = '';
    const W = host.clientWidth || 600, H = host.clientHeight || 220, L = 40, R = 6, T = 10, B = 24;
    const max = niceMax(Math.max(1, ...values));
    const y = (v) => T + (1 - v / max) * (H - T - B);
    const bw = (W - L - R) / labels.length, gap = Math.min(18, bw * 0.3);
    const svg = svgEl('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': name });
    const grid = svgEl('g', { class: 'grid' }), axis = svgEl('g', { class: 'axis' });
    for (let k = 0; k <= 4; k++) { const v = (max / 4) * k; grid.append(svgEl('line', { x1: L, x2: W - R, y1: y(v), y2: y(v) })); const t = svgEl('text', { x: L - 6, y: y(v) + 4, 'text-anchor': 'end' }); t.textContent = short(v); axis.append(t); }
    svg.append(grid, axis);
    labels.forEach((l, i) => {
      const x0 = L + i * bw + gap / 2, w = bw - gap, v = values[i], top = y(v), h = H - B - top;
      const r = Math.min(4, w / 2, h);
      if (h > 0) svg.append(svgEl('path', { d: `M${x0} ${H - B}V${top + r}Q${x0} ${top} ${x0 + r} ${top}H${x0 + w - r}Q${x0 + w} ${top} ${x0 + w} ${top + r}V${H - B}Z`, fill: color }));
      const t = svgEl('text', { x: x0 + w / 2, y: H - 6, 'text-anchor': 'middle' }); t.textContent = fmtLabel(l); axis.append(t);
      const hit = svgEl('rect', { class: 'hit', x: L + i * bw, y: T, width: bw, height: H - T - B });
      const on = (ev) => showTip(`<b>${esc(fmtLabel(l))}</b>${esc(name)}: ${unit}${fmt(v)}`, ev.clientX, ev.clientY);
      hit.addEventListener('pointermove', on); hit.addEventListener('pointerdown', on); hit.addEventListener('pointerleave', hideTip);
      svg.append(hit);
    });
    host.append(svg);
    if (host.nextElementSibling && host.nextElementSibling.classList.contains('chart-extra')) host.nextElementSibling.remove();
    const extra = document.createElement('div'); extra.className = 'chart-extra';
    extra.innerHTML = tableOf(labels.map(fmtLabel), [{ name, values }]);
    host.after(extra);
  }

  /** Bars that go up for growth and down for shrinking, around a zero line (one axis, % a day). */
  function growthChart(host, labels, values, { fmtLabel = (x) => x } = {}) {
    host.innerHTML = '';
    const W = host.clientWidth || 600, H = host.clientHeight || 220, L = 44, R = 6, T = 10, B = 24;
    const vals = values.map((v) => v || 0);
    const top = niceMax(Math.max(1, ...vals.map(Math.abs)));
    const y = (v) => T + ((top - v) / (2 * top)) * (H - T - B);
    const bw = (W - L - R) / labels.length, gap = Math.max(2, Math.min(10, bw * 0.3));
    const svg = svgEl('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': 'Economy growth, % a day' });
    const grid = svgEl('g', { class: 'grid' }), axis = svgEl('g', { class: 'axis' });
    for (const v of [-top, -top / 2, 0, top / 2, top]) {
      grid.append(svgEl('line', { x1: L, x2: W - R, y1: y(v), y2: y(v), ...(v === 0 ? { style: 'stroke:rgba(241,230,207,.45)' } : {}) }));
      const t = svgEl('text', { x: L - 6, y: y(v) + 4, 'text-anchor': 'end' }); t.textContent = (v > 0 ? '+' : '') + (Math.round(v * 10) / 10) + '%'; axis.append(t);
    }
    svg.append(grid, axis);
    const every = Math.ceil(labels.length / Math.max(2, Math.floor((W - L) / 56)));
    labels.forEach((l, i) => {
      const v = vals[i], x0 = L + i * bw + gap / 2, w = Math.max(1, bw - gap), y0 = y(0), y1 = y(v), h = Math.abs(y1 - y0), r = Math.min(4, w / 2, h);
      if (h > 0.5) {
        const d = v > 0 ? `M${x0} ${y0}V${y1 + r}Q${x0} ${y1} ${x0 + r} ${y1}H${x0 + w - r}Q${x0 + w} ${y1} ${x0 + w} ${y1 + r}V${y0}Z`
          : `M${x0} ${y0}V${y1 - r}Q${x0} ${y1} ${x0 + r} ${y1}H${x0 + w - r}Q${x0 + w} ${y1} ${x0 + w} ${y1 - r}V${y0}Z`;
        svg.append(svgEl('path', { d, fill: v > 0 ? 'var(--s3)' : 'var(--s2)' }));
      }
      if ((labels.length - 1 - i) % every === 0) { const t = svgEl('text', { x: x0 + w / 2, y: H - 6, 'text-anchor': 'middle' }); t.textContent = fmtLabel(l); axis.append(t); }
      const hit = svgEl('rect', { class: 'hit', x: L + i * bw, y: T, width: bw, height: H - T - B });
      const on = (ev) => showTip(`<b>${esc(fmtLabel(l))}</b>${values[i] == null ? 'No coins yet' : (v > 0 ? 'Grew ' : v < 0 ? 'Shrank ' : 'No change ') + (v ? Math.abs(v) + '%' : '')}`, ev.clientX, ev.clientY);
      hit.addEventListener('pointermove', on); hit.addEventListener('pointerdown', on); hit.addEventListener('pointerleave', hideTip);
      svg.append(hit);
    });
    host.append(svg);
    if (host.nextElementSibling && host.nextElementSibling.classList.contains('chart-extra')) host.nextElementSibling.remove();
    const extra = document.createElement('div'); extra.className = 'chart-extra';
    extra.innerHTML = '<ul class="o-legend"><li><i style="background:var(--s3)"></i>Growing</li><li><i style="background:var(--s2)"></i>Shrinking</li></ul>' + tableOf(labels.map(fmtLabel), [{ name: '% change', values }]);
    host.after(extra);
  }

  /** Donut ("pie") chart with a 2 px gap between slices, the total in the middle, and a legend with shares. */
  function donut(host, rows, { label = 'total' } = {}) {
    const total = rows.reduce((t, r) => t + r.value, 0);
    if (!total) { host.innerHTML = '<p class="o-empty">Nothing yet.</p>'; return; }
    const colors = rows.map((r, i) => (r.label === 'Other' ? 'var(--other)' : SERIES[i % SERIES.length]));
    const S = 150, C = S / 2, R1 = 70, R0 = 46;
    const svg = svgEl('svg', { viewBox: `0 0 ${S} ${S}`, role: 'img', 'aria-label': rows.map((r) => `${r.label} ${r.value}`).join(', ') });
    let a = -Math.PI / 2;
    const pt = (ang, r) => [C + Math.cos(ang) * r, C + Math.sin(ang) * r];
    const paths = rows.map((r, i) => {
      const sweep = (r.value / total) * Math.PI * 2;
      const pad = rows.length > 1 ? Math.min(0.03, sweep / 4) : 0;
      const a0 = a + pad, a1 = a + sweep - pad; a += sweep;
      let d;
      if (rows.length === 1) d = `M${C} ${C - R1}A${R1} ${R1} 0 1 1 ${C - 0.01} ${C - R1}L${C - 0.01} ${C - R0}A${R0} ${R0} 0 1 0 ${C} ${C - R0}Z`;
      else { const big = a1 - a0 > Math.PI ? 1 : 0; const [x1, y1] = pt(a0, R1), [x2, y2] = pt(a1, R1), [x3, y3] = pt(a1, R0), [x4, y4] = pt(a0, R0); d = `M${x1} ${y1}A${R1} ${R1} 0 ${big} 1 ${x2} ${y2}L${x3} ${y3}A${R0} ${R0} 0 ${big} 0 ${x4} ${y4}Z`; }
      const p = svgEl('path', { d, fill: colors[i] });
      const on = (ev) => { paths.forEach((q) => q.setAttribute('opacity', q === p ? 1 : 0.35)); showTip(`<b>${esc(r.label)}</b>${fmt(r.value)} · ${Math.round((r.value / total) * 100)}%`, ev.clientX, ev.clientY); };
      p.addEventListener('pointermove', on); p.addEventListener('pointerdown', on);
      p.addEventListener('pointerleave', () => { paths.forEach((q) => q.setAttribute('opacity', 1)); hideTip(); });
      svg.append(p); return p;
    });
    const t1 = svgEl('text', { x: C, y: C + 4, 'text-anchor': 'middle', class: 'total' }); t1.textContent = short(total);
    const t2 = svgEl('text', { x: C, y: C + 20, 'text-anchor': 'middle', class: 'total-l' }); t2.textContent = label;
    svg.append(t1, t2);
    host.innerHTML = '';
    host.append(svg);
    host.insertAdjacentHTML('beforeend', `<ul class="o-legend">${rows.map((r, i) => `<li><span><i style="background:${colors[i]}"></i>${esc(r.label)}</span><span>${fmt(r.value)} · ${Math.round((r.value / total) * 100)}%</span></li>`).join('')}</ul>`);
  }

  const kpi = (label, value, sub = '') => `<dl class="o-kpi"><dt>${esc(label)}</dt><dd>${value}</dd>${sub ? `<small>${sub}</small>` : ''}</dl>`;
  // ▲/▼ with the % change; green when it's good news (for reports and bot actions, fewer is good)
  const change = (now, before, fewerIsGood = false) => {
    if (before == null) return '';
    if (!before) return now ? `<span class="${fewerIsGood ? 'down' : 'up'}">▲ new</span>` : '<span>no change</span>';
    const p = Math.round(((now - before) / before) * 100);
    return p === 0 ? '<span>no change</span>' : `<span class="${(p > 0) !== fewerIsGood ? 'up' : 'down'}">${p > 0 ? '▲' : '▼'} ${Math.abs(p)}%</span>`;
  };

  // ─── data ───
  let A = null, O = null;
  const loaded = new Set();

  async function loadMain() {
    [O, A] = await Promise.all([api('/api/owner/overview'), api('/api/owner/analytics')]);
    $('#updated').textContent = 'Live · ' + new Date(A.generatedAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', second: '2-digit' });
    renderOverview();
    loaded.clear(); loaded.add('overview');
    $('#main').removeAttribute('aria-busy');
  }

  function renderOverview() {
    const t = A.totals, c = (k) => A.compare.find((x) => x.key === k);
    const rev = c('revenueNGN');
    // the pulse: one health number for the whole game, read like the inflation thermostat
    const pct = (a, b) => (b ? Math.round(((a - b) / b) * 100) : a ? 100 : 0);
    const sg = c('signups'), mt = c('matches') || { thisMonth: t.matches, lastMonthSameDays: null };
    const actW = Math.min(t.activeWeek, t.managers), activeShare = t.managers ? actW / t.managers : 0, gSign = pct(sg.thisMonth, sg.lastMonthSameDays), gRev = pct(rev.thisMonth, rev.lastMonthSameDays), gMatch = mt.lastMonthSameDays == null ? 0 : pct(mt.thisMonth, mt.lastMonthSameDays);
    const backlog = O.moderation.openReports + O.moderation.openFlags;
    const clampN = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
    const health = Math.round(clampN(activeShare * 60, 0, 35) + clampN((gSign + 50) / 4, 0, 25) + clampN((gMatch + 50) / 5, 0, 20) + clampN((gRev + 50) / 10, 0, 10) + clampN(t.activeToday ? (t.online / t.activeToday) * 20 : 0, 0, 10) - Math.min(10, backlog));
    const hv = clampN(health, 0, 100), lvl = hv < 20 ? 'quiet' : hv < 40 ? 'slow' : hv < 60 ? 'steady' : hv < 80 ? 'growing' : 'thriving';
    $('#pulse-status').textContent = { quiet: 'Quiet', slow: 'Slow', steady: 'Steady', growing: 'Growing', thriving: 'Thriving' }[lvl]; $('#pulse-status').dataset.level = lvl;
    $('#pulse-say').textContent = !t.managers ? 'No managers yet besides you. The pulse starts moving with the first sign-ups.' + (backlog ? ` ${fmt(backlog)} reports or flags wait for you.` : '') : `${fmt(t.managers)} managers, ${fmt(actW)} active this week (${Math.round(activeShare * 100)}%). New managers are ${gSign >= 0 ? 'up' : 'down'} ${Math.abs(gSign)}% on the same days last month, matches ${gMatch >= 0 ? 'up' : 'down'} ${Math.abs(gMatch)}%.` + (backlog ? ` ${fmt(backlog)} reports or flags wait for you.` : ' Nothing waits for you.');
    const pg = $('#pulse-gauge'); pg.setAttribute('aria-label', `Game health ${hv} out of 100: ${lvl}`);
    pg.innerHTML = `<div class="bar"></div><div class="mark" style="left:${hv}%"><b style="${hv < 6 ? 'left:0;transform:translate(0,-100%)' : hv > 94 ? 'left:auto;right:0;transform:translate(0,-100%)' : ''}">${hv}</b></div><div class="zones"><span>Quiet</span><span>Slow</span><span>Steady</span><span>Growing</span><span>Thriving</span></div>`;
    const sigRow = (v, title, sub) => `<li><span class="ar ${v > 2 ? 'up' : v < -2 ? 'down' : 'flat'}" aria-hidden="true">${v > 2 ? '↑' : v < -2 ? '↓' : '→'}</span><span><b>${title}</b>${sub}</span></li>`;
    $('#pulse-signals').innerHTML = [
      sigRow(activeShare >= 0.5 ? 5 : activeShare >= 0.25 ? 0 : -5, Math.round(activeShare * 100) + '% active', 'of all managers played or logged in this week'),
      sigRow(gSign, (gSign > 0 ? '+' : '') + gSign + '% new managers', 'against the same days last month'),
      sigRow(gMatch, (gMatch > 0 ? '+' : '') + gMatch + '% matches', 'against the same days last month'),
      sigRow(gRev, (gRev > 0 ? '+' : '') + gRev + '% revenue', '₦' + fmt(rev.thisMonth) + ' so far this month'),
      sigRow(backlog ? -5 : 5, fmt(backlog) + ' waiting', 'reports and flags to look at'),
      sigRow(O.economy && O.economy.meter && /hot|cold/.test(O.economy.meter.status || '') ? -5 : 5, 'Economy ' + esc((O.economy && O.economy.meter && O.economy.meter.status) || 'learning'), 'the inflation thermostat (its own tab)'),
    ].join('');
    $('#kpis').innerHTML = [
      kpi('Managers', fmt(t.managers), `${fmt(c('signups').thisMonth)} new this month ${change(c('signups').thisMonth, c('signups').lastMonthSameDays)}`),
      kpi('Active today', fmt(t.activeToday), `${fmt(t.activeWeek)} this week`),
      kpi('Online now', fmt(t.online), `${fmt(O.server.connections)} connections`),
      kpi('Revenue this month', '₦' + fmt(rev.thisMonth), change(rev.thisMonth, rev.lastMonthSameDays) + ' vs same days last month'),
      kpi('Matches', fmt(t.matches), `${t.avgGoals} goals a game`),
      kpi('MW with managers', short(t.coinsInGame), O.economy && O.economy.meter ? esc(O.economy.meter.status || '') : ''),
      kpi('Players', fmt(t.players), `${fmt(t.freeAgents)} free agents`),
      kpi('Waiting for you', fmt(O.moderation.openReports + O.moderation.openFlags), `${fmt(O.feedback.new)} new feedback`),
    ].join('');
    $('#cmp-note').textContent = `${monthName(A.month)} so far against the same days of ${monthName(A.lastMonth)}`;
    $('#compare').innerHTML = `<tr><th>What</th><th class="n">${monthName(A.month)} so far</th><th class="n">Same days ${monthName(A.lastMonth)}</th><th class="n">Change</th><th class="n">All of ${monthName(A.lastMonth)}</th></tr>` +
      A.compare.map((r) => `<tr><td>${esc(r.label)}</td><td class="n">${fmt(r.thisMonth)}</td><td class="n">${r.lastMonthSameDays == null ? '–' : fmt(r.lastMonthSameDays)}</td><td class="n">${r.lastMonthSameDays == null ? '' : change(r.thisMonth, r.lastMonthSameDays, r.key === 'reports' || r.key === 'botActions')}</td><td class="n">${fmt(r.lastMonth)}</td></tr>`).join('');
    lineChart($('#ch-managers'), A.days, [{ name: 'Active managers', values: A.daily.active, color: 'var(--s1)' }, { name: 'New managers', values: A.daily.signups, color: 'var(--s2)' }], { fmtLabel: dayName });
    barChart($('#ch-matches-m'), A.months, A.monthly.matches, { name: 'Matches', fmtLabel: monthName });
    barChart($('#ch-signups-m'), A.months, A.monthly.signups, { name: 'New managers', fmtLabel: monthName, color: 'var(--s2)' });
    donut($('#pie-plans'), A.pies.plans, { label: 'clubs' });
    donut($('#pie-countries'), A.pies.countries, { label: 'clubs' });
    donut($('#pie-kinds'), A.pies.matchKinds, { label: 'matches' });
    lineChart($('#ch-community'), A.days, [{ name: 'Lounge messages', values: A.daily.chat, color: 'var(--s3)' }, { name: 'News posts', values: A.daily.posts, color: 'var(--s4)' }], { fmtLabel: dayName });
  }

  async function renderMoney() {
    const P = await api('/api/owner/payments');
    const c = A.compare.find((x) => x.key === 'revenueNGN');
    const ngn = (P.totals.NGN || { amount: 0, count: 0 });
    $('#kpis-money').innerHTML = [
      kpi('Revenue this month', '₦' + fmt(c.thisMonth), change(c.thisMonth, c.lastMonthSameDays) + ' vs same days'),
      kpi('Last month', '₦' + fmt(c.lastMonth)),
      kpi('All-time (NGN)', '₦' + fmt(Math.round(ngn.amount)), `${fmt(ngn.count)} payments`),
      kpi('Waiting or failed', fmt((P.byStatus.pending || 0) + (P.byStatus.failed || 0) + (P.byStatus.mismatch || 0)), `${fmt(P.byStatus.mismatch || 0)} amount mismatches`),
    ].join('');
    const E = A.economy;
    const sign = (v) => (v == null ? '–' : (v > 0 ? '+' : '') + v + '%');
    $('#eco-level').textContent = { new: 'New', hot: 'Growing fast', growing: 'Growing', steady: 'Steady', shrinking: 'Shrinking' }[E.verdict.level] || '';
    $('#eco-level').dataset.level = E.verdict.level;
    $('#eco-verdict').textContent = E.verdict.text;
    $('#eco-kpis').innerHTML = [
      kpi('MW in circulation', fmt(E.inCirculation), `${fmt(E.people)} with people · ${fmt(E.ai)} with AI managers`),
      kpi('Bought with real money', fmt(E.bought), 'still unspent'),
      kpi('Growth', sign(E.weekGrowthPct), `this week · ${sign(E.dayGrowthPct)} a day`),
      kpi('Per active manager', fmt(E.perActiveManager), `this month ${sign(E.monthGrowthPct)}`),
    ].join('');
    lineChart($('#ch-supply'), A.days, [{ name: 'MW in the game', values: E.daily.supply, color: 'var(--s1)' }], { fmtLabel: dayName });
    growthChart($('#ch-growth'), A.days, E.daily.growthPct, { fmtLabel: dayName });
    barChart($('#ch-revenue'), A.months, A.revenue.NGN || A.months.map(() => 0), { name: 'Revenue', fmtLabel: monthName, unit: '₦', color: 'var(--s3)' });
    const others = Object.entries(A.revenue).filter(([k]) => k !== 'NGN');
    $('#rev-other').textContent = others.length ? 'Also: ' + others.map(([k, v]) => `${k} ${fmt(v.reduce((a, b) => a + b, 0))}`).join(', ') : '';
    donut($('#pie-payments'), A.pies.payments, { label: 'payments' });
    const m = O.economy.meter || {};
    $('#meter').innerHTML = `<div class="o-meter"><b>${esc(m.status || 'Not enough data yet')}</b><p class="o-note">${esc(m.advice || m.summary || 'The economy bot compares MW made and spent every day and suggests a change when the game gets too rich or too poor.')}</p><p class="o-note">Made today ${fmt(O.economy.madeToday)} MW · spent today ${fmt(O.economy.spentToday)} MW</p></div>`;
    lineChart($('#ch-mw'), A.days, [{ name: 'MW earned', values: A.daily.mwMade, color: 'var(--s1)' }, { name: 'MW spent', values: A.daily.mwSpent, color: 'var(--s2)' }], { fmtLabel: dayName });
    donut($('#pie-sources'), A.pies.coinSources, { label: 'MW earned' });
    donut($('#pie-sinks'), A.pies.coinSinks, { label: 'MW spent' });
    $('#payments').innerHTML = P.items.length ? `<tr><th>When</th><th>Club</th><th>What</th><th class="n">Amount</th><th>Status</th></tr>` + P.items.slice(0, 20).map((p) => `<tr><td>${new Date(p.at).toLocaleString([], { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}</td><td>${esc(p.club || '–')}</td><td>${esc(p.label)}</td><td class="n">${esc(p.currency)} ${fmt(p.amount)}</td><td><span class="o-tag">${esc(p.status)}</span></td></tr>`).join('') : '<tr><td class="o-empty">No payments yet.</td></tr>';
  }

  async function renderPlayers() {
    const B = await api('/api/owner/balance');
    const pool = Object.values(B.counts.pool).reduce((a, b) => a + b, 0);
    $('#bal-reason').textContent = B.plan.reason;
    $('#bal-kpis').innerHTML = [
      kpi('Free agents', fmt(pool), `target ${fmt(B.plan.target)} · tops up under ${fmt(B.plan.low)}`),
      kpi('Managers', fmt(B.counts.managers), `${fmt(B.counts.activeManagers)} active this week`),
      kpi('Players in the game', fmt(Object.values(B.counts.total).reduce((a, b) => a + b, 0)), `${fmt(B.roster)} hand-made · ${fmt(B.madeByBot)} added by the bot`),
      kpi('Duplicates', B.duplicates ? `<span class="down">${fmt(B.duplicates)}</span>` : '<span class="up">0</span>', 'every player exists once'),
    ].join('');
    const pct = Math.min(100, (pool / Math.max(1, B.plan.target)) * 100), lowPct = (B.plan.low / Math.max(1, B.plan.target)) * 100;
    $('#bal-gauge').innerHTML = `<span style="width:${pct}%"></span><em style="left:${lowPct}%"></em>`;
    donut($('#pie-pool'), A.pies.freeAgents, { label: 'free agents' });
    donut($('#pie-owned'), A.pies.playersOwned, { label: 'at clubs' });
    donut($('#pie-transfers'), A.pies.transfers, { label: 'moves' });
    lineChart($('#ch-sales'), A.days, [{ name: 'Transfers', values: A.daily.sales, color: 'var(--s1)' }], { fmtLabel: dayName });
    $('#bal-runs').innerHTML = B.runs.length ? '<tr><th>When</th><th class="n">Free agents</th><th class="n">Target</th><th class="n">Added</th><th>Why</th></tr>' + B.runs.map((r) => `<tr><td>${new Date(r.at).toLocaleString([], { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}</td><td class="n">${fmt(r.poolSize)}</td><td class="n">${fmt(r.target)}</td><td class="n">${fmt(r.added)}</td><td style="white-space:normal">${esc(r.reason)}</td></tr>`).join('') : '<tr><td class="o-empty">The bot checks every hour. Press Check now to run it.</td></tr>';
  }

  async function renderCodes() {
    const { codes } = await api('/api/owner/codes');
    $('#codes').innerHTML = codes.length ? '<tr><th>Code</th><th>Gives</th><th class="n">Used</th><th>Ends</th><th>State</th><th></th></tr>' + codes.map((c) => `<tr><td><b>${esc(c.code)}</b></td><td>${c.kind === 'mw' ? fmt(c.mw) + ' MW' : esc(PLAN[c.tier]) + ' for ' + c.days + ' days'}</td><td class="n">${fmt(c.uses)} / ${fmt(c.maxUses)}</td><td>${c.expiresAt ? new Date(c.expiresAt).toLocaleDateString() : '–'}</td><td><span class="o-tag">${c.active ? 'On' : 'Off'}</span></td><td>${c.active ? `<button class="o-btn o-small" data-off="${esc(c.code)}">Switch off</button>` : ''}</td></tr>`).join('') : '<tr><td class="o-empty">No codes yet.</td></tr>';
  }

  async function renderSafety() {
    const [R, F, FB] = await Promise.all([api('/api/owner/reports?status=escalated'), api('/api/owner/flags?status=open'), api('/api/owner/feedback')]);
    const open = await api('/api/owner/reports?status=open');
    const reports = [...R.items, ...open.items];
    $('#kpis-safety').innerHTML = [
      kpi('Reports waiting', fmt(reports.length)), kpi('Open flags', fmt(F.items.length)),
      kpi('Bot actions today', fmt(O.moderation.botActionsToday)), kpi('New feedback', fmt(O.feedback.new)),
    ].join('');
    $('#reports').innerHTML = reports.length ? reports.slice(0, 10).map((r) => `<div class="o-item"><b>${esc(r.reason)} · ${esc(r.targetType)}${r.target ? ' · ' + esc(r.target) : ''}</b><p>${esc(r.details || r.outcome || '')}</p><div class="o-acts">${['dismiss', 'warn', 'mute', 'suspend'].map((d) => `<button class="o-btn o-small" data-decide="${esc(r.id)}" data-d="${d}">${d[0].toUpperCase() + d.slice(1)}</button>`).join('')}</div></div>`).join('') + (reports.length > 10 ? `<p class="o-note">And ${reports.length - 10} more after these.</p>` : '') : '<p class="o-empty">Nothing waiting. The referee bot is on it.</p>';
    $('#flags').innerHTML = F.items.length ? F.items.slice(0, 10).map((f) => `<div class="o-item"><b>${esc(f.summary)}</b><p><span class="o-tag">${esc(f.kind)}</span> ${esc(f.club || '')}</p><div class="o-acts"><button class="o-btn o-small" data-flag="${esc(f.id)}" data-s="cleared">Clear</button><button class="o-btn o-small" data-flag="${esc(f.id)}" data-s="actioned">Mark handled</button></div></div>`).join('') + (F.items.length > 10 ? `<p class="o-note">And ${F.items.length - 10} more after these.</p>` : '') : '<p class="o-empty">No open flags.</p>';
    $('#feedback').innerHTML = FB.items.length ? FB.items.slice(0, 40).map((f) => `<div class="o-item"><b>${esc(f.club || 'A manager')}</b><p>${esc(f.text)}</p><div class="o-acts"><span class="o-tag">${esc(f.status)}</span>${f.status === 'new' ? `<button class="o-btn o-small" data-fb="${esc(f.id)}" data-s="planned">Plan it</button><button class="o-btn o-small" data-fb="${esc(f.id)}" data-s="done">Done</button>` : ''}</div></div>`).join('') : '<p class="o-empty">No feedback yet.</p>';
    donut($('#pie-bots'), A.pies.botActions, { label: 'actions' });
    lineChart($('#ch-bots'), A.days, [{ name: 'Bot actions', values: A.daily.botActions, color: 'var(--s5)' }, { name: 'Reports', values: A.daily.reports, color: 'var(--s4)' }], { fmtLabel: dayName });
  }

  async function renderBots() {
    const J = await api('/api/owner/jobs');
    $('#jobs').innerHTML = '<tr><th>Bot or job</th><th>What it does</th><th>Every</th><th>Last run</th><th></th></tr>' + J.items.map((j) => `<tr><td><b>${esc(j.name)}</b></td><td style="white-space:normal;min-width:220px">${esc(j.about || '')}</td><td>${j.everyMinutes ? (j.everyMinutes >= 60 ? j.everyMinutes / 60 + ' h' : j.everyMinutes + ' min') : esc(j.at || 'daily')}</td><td>${j.last ? `<span class="${j.last.ok ? 'up' : 'down'}">${j.last.ok ? '●' : '✕'}</span> ${new Date(j.last.lastRunAt).toLocaleString([], { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}` : '–'}</td><td><button class="o-btn o-small" data-job="${esc(j.name)}">Run now</button></td></tr>`).join('');
  }

  const when = (t) => (t ? new Date(t).toLocaleString([], { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : '–');
  const ICON = { online: '●', offline: '○', match: '⚽', league: '🏆', train: '💪', buy: '➕', sell: '🏷', chat: '💬', post: '📰', daily: '🎁' };
  let aiTimer = null;
  const dialSay = (p) => (p >= 100 ? 'Full strength: AI sides play at their real level.' : p >= 80 ? 'A little easier: AI sides are a few levels down.' : p >= 60 ? 'Easier: AI sides are clearly weaker and slower to react.' : 'Much easier: AI sides are well below their level.');
  async function renderDial() {
    const D = await api('/api/owner/ai/dial'), p = Math.round(D.dial * 100);
    $('#dial-in').value = p; $('#dial-v').textContent = p + '%'; $('#dial-say').textContent = dialSay(p);
    $('#dial-when').textContent = D.at ? 'Changed ' + when(D.at) : 'Never changed';
  }
  document.addEventListener('input', (ev) => { if (ev.target.id === 'dial-in') { const p = Number(ev.target.value); $('#dial-v').textContent = p + '%'; $('#dial-say').textContent = dialSay(p) + ' (not saved yet)'; } });
  async function renderAi() {
    renderDial().catch(() => {});
    const S = await api('/api/owner/ai');
    const ms = S.managers;
    $('#ai-all').textContent = S.enabled ? 'Pause all' : 'Resume all';
    $('#ai-all').dataset.on = S.enabled ? '0' : '1';
    $('#ai-lede').textContent = !ms.length ? 'No AI managers yet. They join when the server starts (AI_MANAGERS in .env, 10 by default).'
      : S.enabled ? `${ms.filter((m) => m.online).length} of ${ms.length} are in the game right now.` : 'All AI managers are paused. They stay in the game but do nothing.';
    $('#ai-kpis').innerHTML = [
      kpi('AI managers', fmt(ms.length), `${ms.filter((m) => m.on).length} switched on`),
      kpi('Online now', fmt(ms.filter((m) => m.online).length), 'signed in and playing'),
      kpi('Matches today', fmt(ms.reduce((a, m) => a + m.matchesToday, 0)), 'since midnight, Lagos'),
      kpi('Actions today', fmt(ms.reduce((a, m) => a + m.actionsToday, 0)), 'matches, training, trades, chat, posts'),
    ].join('');
    $('#ai-table').innerHTML = ms.length ? '<tr><th>Manager</th><th>Club</th><th>Now</th><th>Usual hours (Lagos)</th><th class="n">W-D-L</th><th class="n">Rating</th><th class="n">Coins</th><th class="n">Matches today</th><th>Last seen</th><th></th></tr>' + ms.map((m) => `<tr>
      <td><b>${esc(m.manager)}</b> <span class="o-note">${esc(m.country || '')}</span></td><td>${esc(m.club)}</td>
      <td>${!m.on ? '<span class="o-note">Off</span>' : m.online ? '<span class="up">● Online</span>' : '<span class="o-note">○ Away</span>'}</td>
      <td>${esc(m.usualHours)}</td><td class="n">${esc(m.record)}</td><td class="n">${fmt(m.mmr)}</td><td class="n">${fmt(m.coins)}</td><td class="n">${fmt(m.matchesToday)}</td><td>${when(m.lastSeen)}</td>
      <td><button class="o-btn o-small" data-ai="${esc(m.id)}" data-on="${m.on ? '0' : '1'}">${m.on ? 'Turn off' : 'Turn on'}</button></td></tr>`).join('')
      : '<tr><td class="o-empty">No AI managers yet.</td></tr>';
    $('#ai-feed').innerHTML = S.recent.length ? S.recent.map((x) => `<li><span class="o-feed-i" aria-hidden="true">${ICON[x.kind] || '•'}</span><span><b>${esc(x.club || '')}</b> ${esc(x.text)}</span><time>${when(x.at)}</time></li>`).join('') : '<li class="o-empty">Nothing yet. They start doing things a few minutes after the server starts.</li>';
    $('#ai-upd').textContent = 'Updates every 30 s';
    clearTimeout(aiTimer);
    aiTimer = setTimeout(() => { if (current === 'ai') renderAi().catch(() => {}); }, 30_000);
  }

  // ─── Inflation thermostat ───
  const KIND_NAME = { rewards: 'Rewards', prizes: 'Prizes', bought: 'Bought MW', interest: 'Interest', fees: 'Entry fees', club: 'Training & upkeep', shop: 'Shop', market: 'Transfer tax', gifts: 'Gift fees', loans: 'Loans', savings: 'Savings', groups: 'Groups', shootouts: 'Shootouts', other: 'Other' };
  async function renderInflation() {
    const E = await api('/api/owner/economy');
    const r = E.reading || {};
    const word = { learning: 'Learning', calm: 'Calm', warm: 'Warm', hot: 'Hot', cool: 'Cool', cold: 'Cold' }[r.status] || 'Learning';
    $('#inf-status').textContent = word; $('#inf-status').dataset.level = r.status || 'learning';
    $('#inf-say').textContent = r.say || 'Still learning.';
    const heat = r.heat == null ? 50 : r.heat;
    const g = $('#inf-gauge'); g.setAttribute('aria-label', `Economy heat ${heat} out of 100: ${word}`);
    g.innerHTML = `<div class="bar"></div><div class="mark" style="left:${heat}%"><b style="${heat < 6 ? "left:0;transform:translate(0,-100%)" : heat > 94 ? "left:auto;right:0;transform:translate(0,-100%)" : ""}">${heat}</b></div><div class="zones"><span>Cold</span><span>Cool</span><span>Calm</span><span>Warm</span><span>Hot</span></div>`;
    $('#inf-auto-text').textContent = E.auto ? 'Automatic: it moves the levers by itself every night.' : 'Paused: it only suggests; you set the levers.';
    $('#inf-auto').textContent = E.auto ? 'Pause' : 'Turn on'; $('#inf-auto').dataset.auto = E.auto ? '0' : '1';
    const sign = (v) => (v == null ? '–' : (v > 0 ? '+' : '') + v + '%');
    const okTxt = (v, lo, hi) => (v == null ? 'not enough data yet' : v > hi ? '<span class="down">above target</span>' : v < lo ? '<span class="down">below target</span>' : '<span class="up">on target</span>');
    const last = E.days[E.days.length - 1] || {};
    $('#inf-kpis').innerHTML = [
      kpi('MW per manager', fmt(last.perManager), `${sign(r.moneyWeeklyPct)} this week · ${okTxt(r.moneyWeeklyPct, -2, 4)}`),
      kpi('Player prices', sign(r.priceWeeklyPct), `this week · ${okTxt(r.priceWeeklyPct, -1, 3)}`),
      kpi('Spent per MW made', r.sinkRatio == null ? '–' : Math.round(r.sinkRatio * 100) + '%', 'last 7 days · near 100% is balanced'),
      kpi('MW spent per day', r.velocity == null ? '–' : r.velocity + '%', 'of all MW · how fast it moves'),
    ].join('');
    $('#inf-levers').innerHTML = Object.entries(E.leverSpec).map(([k, L]) => {
      const v = E.levers[k], T = E.leverText[k], pos = (x) => ((x - L.min) / (L.max - L.min)) * 100;
      return `<div class="o-lever"><h3>${esc(T.name)}</h3><div class="v">${v}%</div><div class="o-note" style="margin:0">${esc(T.hint)}</div>
        <div class="track"><div class="fill" style="left:0;width:${pos(v)}%"></div><div class="start" style="left:${pos(L.start)}%" title="Normal: ${L.start}%"></div></div>
        <div class="ends"><span>${L.min}%</span><span>normal ${L.start}%</span><span>${L.max}%</span></div>
        <div class="acts"><button type="button" class="o-btn" data-lever="${k}" data-to="${v - L.step}" ${v - L.step < L.min ? 'disabled' : ''} aria-label="Lower ${esc(T.name)}">−${L.step}</button><button type="button" class="o-btn" data-lever="${k}" data-to="${v + L.step}" ${v + L.step > L.max ? 'disabled' : ''} aria-label="Raise ${esc(T.name)}">+${L.step}</button></div></div>`;
    }).join('');
    const days = E.days.map((d) => d.day);
    if (days.length) {
      lineChart($('#ch-inf-per'), days, [{ name: 'MW per active manager', values: E.days.map((d) => d.perManager || 0), color: 'var(--s1)' }], { fmtLabel: dayName });
      growthChart($('#ch-inf-price'), days, E.days.map((d) => d.priceWeeklyPct || 0), { fmtLabel: dayName });
    } else { $('#ch-inf-per').innerHTML = '<p class="o-empty">The first reading comes tonight at 12:05 AM.</p>'; $('#ch-inf-price').innerHTML = '<p class="o-empty">No player sales to compare yet.</p>'; }
    const sum = (key) => { const out = {}; for (const d of E.days.slice(-7)) for (const [k, v] of Object.entries(d[key] || {})) out[k] = (out[k] || 0) + v; return Object.entries(out).filter((x) => x[1] > 0).sort((a, b) => b[1] - a[1]); };
    const flows = (host, rows, color) => { const max = Math.max(1, ...rows.map((x) => x[1])); host.innerHTML = rows.length ? rows.map(([k, v]) => `<div class="o-flow"><span>${esc(KIND_NAME[k] || k)}</span><span class="t"><i style="width:${(v / max) * 100}%;background:${color}"></i></span><span class="n">${short(v)}</span></div>`).join('') : '<p class="o-empty">No data yet.</p>'; };
    flows($('#inf-faucets'), sum('faucets'), 'var(--s1)');
    flows($('#inf-sinks'), sum('sinks'), 'var(--s2)');
    $('#inf-history').innerHTML = E.history.length ? E.history.slice(0, 30).map((h) => `<li><span class="o-bot">${esc((E.leverText[h.lever] || {}).name || h.lever)}</span><span>${h.from}% → ${h.to}% · ${esc(h.why || '')}</span><time>${esc(h.day ? dayName(h.day) : '')}</time></li>`).join('') : '<li class="o-empty">No changes yet: everything is within target, or it is still learning.</li>';
  }

  // ─── Bot logs: every autonomous bot in one feed ───
  const BOTS = [['all', 'All'], ['balance', 'Balance bot'], ['ai', 'AI managers'], ['referee', 'Referee & moderation'], ['market', 'Market'], ['economy', 'Economy'], ['jobs', 'Timed jobs']];
  let logBot = 'all', logTimer = null;
  async function renderLogs() {
    const L = await api('/api/owner/botlog?limit=300&bot=' + logBot);
    const all = logBot === 'all' ? L.counts : null;
    $('#log-filter').innerHTML = BOTS.map(([k, n]) => `<button type="button" data-logbot="${k}" aria-pressed="${k === logBot}">${esc(n)}${all && k !== 'all' && all[k] ? ' · ' + fmt(all[k]) : ''}</button>`).join('');
    const name = Object.fromEntries(BOTS);
    const detail = (e) => {
      const d = e.detail || {};
      if (e.bot === 'balance' && d.made && d.made.length) return `<details><summary>${fmt(d.made.length)} new player${d.made.length === 1 ? '' : 's'} and why</summary><p style="margin:6px 0 0">${esc(d.reason || '')}</p><ul class="o-made">${d.made.map((m) => `<li><b>${esc(m.name)}</b> · ${esc(m.rarity)} ${esc(m.pos)} ${m.ovr ? fmt(m.ovr) + ' OVR' : ''}${m.focus ? ' · best at ' + esc(m.focus) : ''}${m.playstyles && m.playstyles.length ? ' · ' + esc(m.playstyles.join(', ')) : ''}<br><span>${esc(m.why || '')}</span></li>`).join('')}</ul></details>`;
      const bits = Object.entries(d).filter(([, v]) => v != null && v !== '' && typeof v !== 'object');
      return bits.length ? `<details><summary>Details</summary>${bits.map(([k, v]) => `<div>${esc(k)}: ${esc(String(v))}</div>`).join('')}</details>` : '';
    };
    $('#log-list').innerHTML = L.items.length ? L.items.map((e) => `<li><span class="o-bot">${esc(name[e.bot] || e.bot)}</span><span class="${e.ok ? '' : 'o-bad'}">${esc(e.title)}</span><time>${when(e.at)}</time>${detail(e)}</li>`).join('') : '<li class="o-empty">Nothing logged yet.</li>';
    $('#log-upd').textContent = `${fmt(L.total)} entries`;
    clearTimeout(logTimer);
    logTimer = setTimeout(() => { if (current === 'logs') renderLogs().catch(() => {}); }, 20_000);
  }
  document.addEventListener('click', (ev) => { const b = ev.target.closest('[data-logbot]'); if (b) { logBot = b.dataset.logbot; renderLogs().catch(() => {}); } });


  // ─── Habits ───
  const hbars = (rows, { color = 'var(--s1)', max = null, val = (r) => fmt(r.value), sub = () => '' } = {}) => {
    const m = max || Math.max(1, ...rows.map((r) => r.value));
    return rows.length ? rows.map((r) => `<div class="o-hbar"><b>${esc(r.label)}</b><span class="t"><i style="width:${Math.max(r.value ? 2 : 0, Math.round((r.value / m) * 100))}%;background:${color}"></i></span><span class="v">${val(r)}</span>${sub(r) ? `<small>${sub(r)}</small>` : ''}</div>`).join('') : '<p class="o-empty">Nothing yet.</p>';
  };
  const hourName = (h) => (h % 12 || 12) + (h < 12 ? 'am' : 'pm');
  const WEEK = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  function renderHabits() {
    const I = A.insights;
    const r7 = I.retention.find((r) => r.days === 7);
    $('#kpis-habits').innerHTML = [
      kpi('Back after a week', r7 && r7.pct != null ? r7.pct + '%' : '–', r7 && r7.cohort ? `${fmt(r7.back)} of ${fmt(r7.cohort)} managers` : 'needs a week of sign-ups'),
      kpi('Matches per active manager', I.matchesPerActive != null ? fmt(I.matchesPerActive) : '–', 'this week'),
      kpi('New today', fmt(I.newToday), `${fmt(I.returningToday)} returning`),
      kpi('Busiest hour', I.peakHour != null ? hourName(I.peakHour) : '–', 'Lagos time, by matches started'),
    ].join('');
    $('#hb-retention').innerHTML = hbars(I.retention.map((r) => ({ label: r.days === 1 ? 'The next day' : r.days + ' days', value: r.pct || 0, r })), { max: 100, color: 'var(--s3)', val: (x) => (x.r.pct == null ? '–' : x.r.pct + '%'), sub: (x) => (x.r.cohort ? `${fmt(x.r.back)} of ${fmt(x.r.cohort)} who joined at least ${x.r.days} day${x.r.days === 1 ? '' : 's'} ago` : 'Nobody has been here that long yet') });
    $('#hb-funnel').innerHTML = hbars(I.funnel, { max: Math.max(1, I.funnel[0].value), color: 'var(--s1)', val: (r) => `${fmt(r.value)} · ${r.pct}%` });
    barChart($('#ch-hours'), I.hours.map((_, h) => h), I.hours, { name: 'Matches started', fmtLabel: hourName, color: 'var(--s1)' });
    barChart($('#ch-weekdays'), WEEK, I.weekdays, { name: 'Matches', color: 'var(--s4)' });
    donut($('#pie-devices'), I.devices, { label: 'managers' });
    $('#hb-usage').innerHTML = hbars(I.usage.map((u) => ({ label: u.area, value: u.people, u })), { color: 'var(--s2)', val: (x) => `${fmt(x.u.people)} people · ${fmt(x.u.taps)} taps` });
  }

  // ─── Suspicious activity ───
  let secTimer = null;
  async function renderSecurity() {
    const S = await api('/api/owner/security');
    $('#sec-status').textContent = { calm: 'Calm', medium: 'Busy', high: 'Look now' }[S.verdict.level] || S.verdict.level;
    $('#sec-status').dataset.level = S.verdict.level;
    $('#sec-say').textContent = S.verdict.text;
    const week = S.perDay.slice(-7).reduce((a, b) => a + b, 0);
    $('#kpis-sec').innerHTML = [
      kpi('Refused or flagged today', fmt(S.today)), kpi('This week', fmt(week)),
      kpi('High-risk networks', fmt(S.topIps.filter((o) => o.level === 'high' && !o.blocked).length)), kpi('Blocked networks', fmt(S.blocked.length)),
      kpi('Coin-watch flags open', fmt(S.openFlags), 'on the Safety tab'),
    ].join('');
    lineChart($('#ch-sec'), S.days, [{ name: 'Suspicious events', values: S.perDay, color: 'var(--s5)' }], { fmtLabel: dayName });
    const label = (kind) => (S.byKind.find((x) => x.kind === kind) || {}).label || kind;
    const kindsOf = (k) => Object.entries(k).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([kind, n]) => `${esc(label(kind))} ×${fmt(n)}`).join(', ');
    $('#sec-ips').innerHTML = S.topIps.length ? '<tr><th>Network</th><th>Risk</th><th>What it did</th><th>Clubs on it</th><th>Last seen</th><th></th></tr>' + S.topIps.map((o) => `<tr><td><b>${esc(o.mask)}</b><br><span class="o-note">${esc(o.hash.slice(0, 10))}</span></td><td><span class="o-risk ${esc(o.level)}">${esc(o.level)} · ${fmt(o.score)}</span></td><td style="white-space:normal;min-width:200px">${kindsOf(o.kinds)}</td><td style="white-space:normal">${o.accounts.filter(Boolean).map((a) => esc(a.club)).join(', ') || '–'}</td><td>${when(o.last)}</td><td style="white-space:nowrap">${o.blocked ? `<button class="o-btn o-small" data-unblock="${esc(o.hash)}">Unblock</button>` : `<button class="o-btn o-small" data-block="${esc(o.hash)}" data-h="24">Block 24 h</button> <button class="o-btn o-small" data-block="${esc(o.hash)}" data-h="0">Block for good</button>`}</td></tr>`).join('') : '<tr><td class="o-empty">Nothing suspicious yet. When something is refused it shows up here.</td></tr>';
    $('#sec-kinds').innerHTML = hbars(S.byKind.map((k) => ({ label: k.label, value: k.count, k })), { color: 'var(--s5)', sub: (x) => esc(x.k.about) });
    $('#sec-accounts').innerHTML = S.topAccounts.length ? S.topAccounts.map((a) => `<div class="o-item"><b>${esc(a.club || '(no club)')} <span class="o-risk ${esc(a.level)}">${esc(a.level)} · ${fmt(a.score)}</span>${a.status === 'suspended' ? ' <span class="o-tag">suspended</span>' : ''}</b><p>${kindsOf(a.kinds)} · last ${when(a.last)}</p>${a.role === 'owner' ? '' : `<div class="o-acts"><button class="o-btn o-small" data-sacc="${esc(a.id)}" data-do="signout">Sign out everywhere</button>${a.status === 'suspended' ? `<button class="o-btn o-small" data-sacc="${esc(a.id)}" data-do="lift">Lift suspension</button>` : `<button class="o-btn o-small" data-sacc="${esc(a.id)}" data-do="suspend">Suspend 7 days</button>`}</div>`}</div>`).join('') : '<p class="o-empty">No account stands out.</p>';
    $('#sec-recent').innerHTML = S.recent.length ? '<tr><th>What</th><th class="n">Times</th><th>Network</th><th>Club</th><th>Details</th><th>When</th></tr>' + S.recent.map((r) => `<tr><td>${esc(r.label)}</td><td class="n">${fmt(r.count)}</td><td>${esc(r.ipMask || '–')}</td><td>${esc(r.account ? r.account.club : '–')}</td><td style="white-space:normal;max-width:260px">${esc(r.detail || '')}</td><td>${when(r.last)}</td></tr>`).join('') : '<tr><td class="o-empty">Nothing logged yet.</td></tr>';
    $('#sec-blocked').innerHTML = S.blocked.length ? S.blocked.map((b) => `<div class="o-item"><b>${esc(b.mask)} <span class="o-note">${esc(b.hash.slice(0, 10))}</span></b><p>${b.until ? 'Until ' + when(b.until) : 'For good'}${b.reason ? ' · ' + esc(b.reason) : ''}</p><div class="o-acts"><button class="o-btn o-small" data-unblock="${esc(b.hash)}">Unblock</button></div></div>`).join('') : '<p class="o-empty">No networks blocked.</p>';
    $('#sec-guards').innerHTML = S.guards.map((g) => `<li>${esc(g)}</li>`).join('');
    clearTimeout(secTimer);
    secTimer = setTimeout(() => { if (current === 'security') renderSecurity().catch(() => {}); }, 30_000);
  }
  // ─── Feedback ───
  const FBK = { bug: 'Bug', idea: 'Idea', other: 'Other' }, FBS = { new: 'New', planned: 'Planned', done: 'Done', wont_do: "Won't do" };
  let FBD = null;
  const fbQuery = () => { const p = new URLSearchParams(); for (const [k, id] of [['q', '#fb-q'], ['kind', '#fb-kind'], ['status', '#fb-status'], ['order', '#fb-order']]) { const v = $(id).value.trim(); if (v) p.set(k, v); } return p.toString(); };
  const mark = (text, q) => { let h = esc(text); for (const w of String(q || '').toLowerCase().split(/\s+/).filter((x) => x.length > 1)) h = h.replace(new RegExp('(' + esc(w).replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ')', 'gi'), '<mark>$1</mark>'); return h; };
  async function renderFeedback() {
    const D = FBD = await api('/api/owner/feedback?' + fbQuery());
    const st = Object.fromEntries(D.byStatus.map((r) => [r.label, r.value])), kd = Object.fromEntries(D.byKind.map((r) => [r.label, r.value]));
    const openBugs = D.items.length === D.matching && !$('#fb-q').value && !$('#fb-kind').value && !$('#fb-status').value ? D.items.filter((f) => f.kind === 'bug' && (f.status === 'new' || f.status === 'planned')).length : null;
    $('#kpis-fb').innerHTML = [
      kpi('New', fmt(st.new || 0), `waiting for you · ${fmt(D.total)} in all`),
      kpi('This week', fmt(D.week), 'sent in the last 7 days'),
      kpi('Bugs', fmt(kd.bug || 0), openBugs != null ? `${fmt(openBugs)} still open` : ''),
      kpi('Ideas', fmt(kd.idea || 0), `all feedback: ${fmt(st.planned || 0)} planned · ${fmt(st.done || 0)} done`),
    ].join('');
    const q = $('#fb-q').value.trim();
    $('#fb-count').textContent = q || $('#fb-kind').value || $('#fb-status').value ? `${fmt(D.matching)} of ${fmt(D.total)} match` : `${fmt(D.total)} messages`;
    $('#fb-words').innerHTML = D.topWords.length ? '<span class="o-note" style="align-self:center">Most used words:</span>' + D.topWords.map((w) => `<button type="button" class="o-chip" data-fbw="${esc(w.word)}" aria-pressed="${q.toLowerCase().split(/\s+/).includes(w.word)}">${esc(w.word)}<small>${fmt(w.n)}</small></button>`).join('') : '';
    const acts = (f) => Object.entries({ planned: 'Plan it', done: 'Done', wont_do: "Won't do", new: 'Reopen' }).filter(([k]) => k !== f.status && !(k === 'new' && f.status === 'new')).map(([k, l]) => `<button class="o-btn o-small" data-fb="${esc(f.id)}" data-s="${k}">${l}</button>`).join('');
    $('#fb-list').innerHTML = D.items.length ? D.items.map((f) => `<div class="o-item"><b>${esc(f.club || 'A manager')} <span class="o-tag ${esc(f.kind)}">${esc(FBK[f.kind] || f.kind)}</span> <span class="o-tag">${esc(FBS[f.status] || f.status)}</span></b><p>${mark(f.text, q)}</p><span class="o-note">${when(f.createdAt)}${f.page ? ' · from ' + mark(f.page, q) : ''}</span><div class="o-acts">${acts(f)}</div></div>`).join('') : `<p class="o-empty">${D.total ? 'Nothing matches. Try fewer words.' : 'No feedback yet. Managers send it from Settings → Send feedback.'}</p>`;
    lineChart($('#ch-fb'), D.days, [{ name: 'Feedback', values: D.perDay, color: 'var(--s2)' }], { fmtLabel: dayName });
    donut($('#pie-fb'), D.byKind.map((r) => ({ label: FBK[r.label] || r.label, value: r.value })), { label: 'messages' });
    $('#fb-pages').innerHTML = hbars(D.byPage.map((r) => ({ label: r.label === 'unknown' ? 'Not known' : r.label, value: r.value })), { color: 'var(--s2)' });
  }
  $('#fb-form').addEventListener('submit', (ev) => { ev.preventDefault(); renderFeedback().catch((e) => console.error(e)); });
  ['#fb-kind', '#fb-status', '#fb-order'].forEach((id) => $(id).addEventListener('change', () => renderFeedback().catch((e) => console.error(e))));
  $('#fb-csv').addEventListener('click', () => {
    if (!FBD) return;
    const cell = (v) => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
    const rows = [['When', 'Club', 'Kind', 'Status', 'Page', 'Message'], ...FBD.items.map((f) => [f.createdAt, f.club || '', f.kind, f.status, f.page || '', f.text])];
    const url = URL.createObjectURL(new Blob([rows.map((r) => r.map(cell).join(',')).join('\n')], { type: 'text/csv' }));
    const a = document.createElement('a'); a.href = url; a.download = 'fourside-feedback.csv'; a.click(); setTimeout(() => URL.revokeObjectURL(url), 2000);
  });

  // a second tap confirms anything strong (block for good, suspend)
  const armed = new WeakMap();
  function confirmTap(b, text) {
    if (armed.get(b)) return true;
    const was = b.textContent; armed.set(b, true); b.textContent = text;
    setTimeout(() => { armed.delete(b); if (b.isConnected) b.textContent = was; }, 3500);
    return false;
  }

  const RENDER = { feedback: renderFeedback, habits: renderHabits, security: renderSecurity, overview: renderOverview, money: renderMoney, inflation: renderInflation, players: renderPlayers, codes: renderCodes, safety: renderSafety, ai: renderAi, logs: renderLogs, bots: renderBots };
  let current = 'overview';
  async function show(tab) {
    current = tab;
    $$('.o-tabs button').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.tab === tab)));
    $$('.o-page').forEach((p) => { p.hidden = p.dataset.page !== tab; });
    if (!loaded.has(tab)) { loaded.add(tab); try { await RENDER[tab](); } catch (e) { loaded.delete(tab); console.error(e); } }
    else if (tab !== 'codes') RENDER[tab]();   // redraw charts at the new width
  }
  $$('.o-tabs button').forEach((b) => b.addEventListener('click', () => { show(b.dataset.tab); history.replaceState(null, '', '#' + b.dataset.tab); }));

  // ─── actions ───
  document.addEventListener('click', async (ev) => {
    const b = ev.target.closest('button'); if (!b) return;
    try {
      if (b.dataset.off) { b.disabled = true; await api('/api/owner/codes/off', { code: b.dataset.off }); await renderCodes(); }
      else if (b.dataset.decide) { b.disabled = true; await api('/api/owner/reports/decide', { id: b.dataset.decide, decision: b.dataset.d, minutes: b.dataset.d === 'mute' ? 60 * 24 : b.dataset.d === 'suspend' ? 60 * 24 * 7 : 0 }); await renderSafety(); }
      else if (b.dataset.flag) { b.disabled = true; await api('/api/owner/flags/status', { id: b.dataset.flag, status: b.dataset.s }); await renderSafety(); }
      else if (b.dataset.fb) { b.disabled = true; await api('/api/owner/feedback/status', { id: b.dataset.fb, status: b.dataset.s }); await (current === 'feedback' ? renderFeedback() : renderSafety()); }
      else if (b.dataset.fbw) { const q = $('#fb-q'), w = b.dataset.fbw, has = q.value.toLowerCase().split(/\s+/).includes(w); q.value = has ? q.value.split(/\s+/).filter((x) => x.toLowerCase() !== w).join(' ') : (q.value.trim() + ' ' + w).trim(); await renderFeedback(); }
      else if (b.dataset.ai) { b.disabled = true; await api('/api/owner/ai', { id: b.dataset.ai, on: b.dataset.on === '1' }); await renderAi(); }
      else if (b.id === 'dial-save') { b.disabled = true; await api('/api/owner/ai/dial', { dial: Number($('#dial-in').value) / 100 }); await renderDial(); b.disabled = false; }
      else if (b.id === 'ai-all') { b.disabled = true; await api('/api/owner/ai', { all: b.dataset.on === '1' }); await renderAi(); b.disabled = false; }
      else if (b.dataset.job) { b.disabled = true; b.textContent = 'Running…'; await api('/api/owner/jobs/run', { name: b.dataset.job }); await renderBots(); }
      else if (b.id === 'bal-run') { b.disabled = true; b.textContent = 'Checking…'; await api('/api/owner/balance/run', {}); A = await api('/api/owner/analytics'); await renderPlayers(); b.disabled = false; b.textContent = 'Check now'; }
      else if (b.id === 'inf-auto') { b.disabled = true; await api('/api/owner/economy/auto', { auto: b.dataset.auto === '1' }); await renderInflation(); b.disabled = false; }
      else if (b.dataset.lever) { b.disabled = true; await api('/api/owner/economy/lever', { lever: b.dataset.lever, value: Number(b.dataset.to) }); await renderInflation(); }
      else if (b.dataset.block) { if (b.dataset.h === '0' && !confirmTap(b, 'Tap again to block')) return; b.disabled = true; await api('/api/owner/security/block', { hash: b.dataset.block, hours: Number(b.dataset.h) }); await renderSecurity(); }
      else if (b.dataset.unblock) { b.disabled = true; await api('/api/owner/security/unblock', { hash: b.dataset.unblock }); await renderSecurity(); }
      else if (b.dataset.sacc) { if (b.dataset.do === 'suspend' && !confirmTap(b, 'Tap again to suspend')) return; b.disabled = true; const r = await api('/api/owner/security/account', { accountId: b.dataset.sacc, action: b.dataset.do }); showTip(`<b>Done</b>${esc(r.message || '')}`, window.innerWidth / 2 - 100, 140); setTimeout(hideTip, 2500); await renderSecurity(); }
      else if (b.id === 'refresh') { b.disabled = true; await loadMain(); await show(current); b.disabled = false; }
    } catch (e) { b.disabled = false; alertMsg(e.message); }
  });
  function alertMsg(text) { showTip(`<b>Couldn't do that</b>${esc(text)}`, window.innerWidth / 2 - 100, 140); setTimeout(hideTip, 3000); }

  const form = $('#code-form');
  form.addEventListener('change', () => { const plan = form.kind.value === 'plan'; $$('[data-for="mw"]', form).forEach((e) => { e.hidden = plan; }); $$('[data-for="plan"]', form).forEach((e) => { e.hidden = !plan; }); });
  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const f = new FormData(form), msg = $('#code-msg');
    const body = { code: f.get('code'), kind: f.get('kind'), maxUses: Number(f.get('maxUses')), expiresAt: f.get('expiresAt') ? f.get('expiresAt') + 'T23:59:59+01:00' : null };
    if (body.kind === 'mw') body.mw = Number(f.get('mw')); else { body.tier = Number(f.get('tier')); body.days = Number(f.get('days')); }
    try { const c = await api('/api/owner/codes', body); msg.className = 'o-msg'; msg.textContent = `${c.code} is ready.`; form.code.value = ''; await renderCodes(); }
    catch (e) { msg.className = 'o-msg err'; msg.textContent = e.message; }
  });
  $('#announce-form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const msg = $('#announce-msg');
    try { const r = await api('/api/owner/announce', { text: ev.target.text.value }); msg.className = 'o-msg'; msg.textContent = `Sent to ${r.sentTo} online.`; ev.target.text.value = ''; }
    catch (e) { msg.className = 'o-msg err'; msg.textContent = e.message; }
  });

  let rt; window.addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => { if (A && !['codes', 'bots', 'ai', 'security'].includes(current)) RENDER[current](); }, 200); });

  // Live: every 10 seconds (while this tab is open and visible) the numbers are fetched again and the open tab redrawn,
  // so everything on the page follows the game as it happens. A form being typed in, or an open details row, is left alone.
  async function liveTick() {
    if (document.hidden || !A) return;
    const a = document.activeElement;
    if (a && /^(INPUT|SELECT|TEXTAREA)$/.test(a.tagName)) return;
    const page = $(`.o-page[data-page="${current}"]`);
    if (page && page.querySelector('details[open]')) return;
    try {
      [O, A] = await Promise.all([api('/api/owner/overview'), api('/api/owner/analytics')]);
      $('#updated').textContent = 'Live · ' + new Date(A.generatedAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', second: '2-digit' });
      if (!['codes', 'bots'].includes(current)) await RENDER[current]();
    } catch (e) { $('#updated').textContent = 'Reconnecting…'; }
  }
  setInterval(liveTick, 10_000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) liveTick(); });

  loadMain().then(() => { const h = location.hash.slice(1); if (RENDER[h] && h !== 'overview') show(h); }).catch((e) => console.error(e));
})();
