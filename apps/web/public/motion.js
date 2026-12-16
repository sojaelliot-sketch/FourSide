// FS.motion: the small movements that make the site feel alive.
//   FS.animate(root)   numbers count up from zero, bars fill, lists fade in one after another
//   FS.countTo(node, from, to)   count a number from one value to another (MW balance)
//   FS.okFlash(node)   a soft green ring when something saved
(() => {
  const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const NUM = /^([+\-−]?)(\d{1,3}(?:,\d{3})+|\d+)(\.\d+)?(\s?%|\s?MW)?$/;
  const ease = (k) => 1 - (1 - k) ** 3;

  function countTo(node, from, to, { ms = 900, suffix = '', prefix = '', commas = true, dec = 0 } = {}) {
    const out = (v) => prefix + (dec ? v.toFixed(dec) : commas ? Math.round(v).toLocaleString('en') : String(Math.round(v))) + suffix;
    if (calm() || from === to) { node.textContent = out(to); return; }
    const t0 = performance.now();
    const step = (t) => { const k = Math.min(1, (t - t0) / ms); node.textContent = out(from + (to - from) * ease(k)); if (k < 1) requestAnimationFrame(step); };
    requestAnimationFrame(step);
  }

  // numbers in these places count up when a page opens
  const SEL = '.fs-stat dd, .fs-ovr, .fs-num, [data-count], .ap-chips b, .count-up';
  function animate(root) {
    if (!root) return;
    for (const n of root.querySelectorAll(SEL)) {
      if (n.children.length || n.dataset.counted) continue;
      const txt = n.textContent.trim(), m = txt.match(NUM);
      if (!m) continue;
      const to = Number((m[2] + (m[3] || '')).replace(/,/g, ''));
      if (!Number.isFinite(to) || to === 0) continue;
      n.dataset.counted = '1';
      n.style.fontVariantNumeric = 'tabular-nums';
      countTo(n, 0, to, { prefix: m[1], suffix: m[4] || '', commas: m[2].includes(',') || to >= 10000, dec: m[3] ? m[3].length - 1 : 0, ms: to > 1000 ? 1100 : 800 });
    }
    // rows and cards drift in one after another
    if (!calm()) {
      let i = 0;
      for (const n of root.querySelectorAll('.fs-card, .card, .fs-row, .fs-stat')) {
        if (n.dataset.inDone || i > 40) continue;
        n.dataset.inDone = '1';
        n.style.animation = `pagein .45s cubic-bezier(.2,.7,.2,1) ${Math.min(i, 14) * 30}ms both`;
        i++;
      }
    }
  }

  function okFlash(node) { if (!node) return; node.classList.remove('ap-ok'); void node.offsetWidth; node.classList.add('ap-ok'); }

  // the page fades out before the next one fades in
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  async function leave(node) { if (!node || calm() || !node.firstChild) return; node.classList.add('ap-leave'); await sleep(140); node.classList.remove('ap-leave'); }
  function enter(node) { if (!node || calm()) return; node.classList.remove('ap-enter'); void node.offsetWidth; node.classList.add('ap-enter'); }

  // a loading placeholder in the shape of a page
  const skeleton = () => `<div class="sk-page" aria-busy="true" aria-label="Loading"><div class="sk-row"><div class="sk sk-card"></div><div class="sk sk-card"></div><div class="sk sk-card"></div></div><div class="sk sk-card tall"></div><div class="sk sk-card"></div></div>`;

  window.FSMotion = { animate, countTo, okFlash, leave, enter, skeleton, calm };
})();
