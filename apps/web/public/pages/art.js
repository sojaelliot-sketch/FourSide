// Kit and badge pictures (SVG), used by the identity editors, the club overview and manager pages.
(() => {
  'use strict';
  const HEX = /^#[0-9A-Fa-f]{6}$/;
  const col = (c, d) => (HEX.test(c || '') ? c : d);
  let n = 0;
  const uid = () => 'a' + (++n) + Math.random().toString(36).slice(2, 6);
  const xml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // a pattern drawn in the second colour over the main colour, inside a w x h box
  function pattern(kind, c2, w, h) {
    switch (kind) {
      case 'stripes': { let s = ''; for (let x = w / 10; x < w; x += w / 5) s += `<rect x="${x}" y="0" width="${w / 10}" height="${h}" fill="${c2}"/>`; return s; }
      case 'pinstripes': { let s = ''; for (let x = w / 12; x < w; x += w / 8) s += `<rect x="${x}" y="0" width="${w / 60}" height="${h}" fill="${c2}"/>`; return s; }
      case 'hoops': { let s = ''; for (let y = h / 10; y < h; y += h / 5) s += `<rect x="0" y="${y}" width="${w}" height="${h / 10}" fill="${c2}"/>`; return s; }
      case 'halves': return `<rect x="${w / 2}" y="0" width="${w / 2}" height="${h}" fill="${c2}"/>`;
      case 'sash': return `<polygon points="0,${h * 0.1} ${w * 0.22},0 ${w},${h * 0.85} ${w},${h} ${w * 0.8},${h}" fill="${c2}"/>`;
      case 'chevrons': return `<polygon points="0,${h * 0.25} ${w / 2},${h * 0.55} ${w},${h * 0.25} ${w},${h * 0.4} ${w / 2},${h * 0.7} 0,${h * 0.4}" fill="${c2}"/>`;
      case 'check': { let s = ''; const sz = w / 6; for (let y = 0, r = 0; y < h; y += sz, r++) for (let x = (r % 2) * sz; x < w; x += sz * 2) s += `<rect x="${x}" y="${y}" width="${sz}" height="${sz}" fill="${c2}"/>`; return s; }
      case 'quarters': return `<rect x="${w / 2}" y="0" width="${w / 2}" height="${h / 2}" fill="${c2}"/><rect x="0" y="${h / 2}" width="${w / 2}" height="${h / 2}" fill="${c2}"/>`;
      case 'split': return `<polygon points="0,${h} ${w},0 ${w},${h}" fill="${c2}"/>`;
      case 'band': return `<rect x="0" y="${h * 0.36}" width="${w}" height="${h * 0.16}" fill="${c2}"/>`;
      case 'panels': return `<rect x="0" y="0" width="${w * 0.2}" height="${h}" fill="${c2}"/><rect x="${w * 0.8}" y="0" width="${w * 0.2}" height="${h}" fill="${c2}"/>`;
      default: return '';
    }
  }

  const SHAPES = {
    shield: 'M10 8 H90 V52 C90 78 70 94 50 104 C30 94 10 78 10 52 Z',
    heater: 'M8 6 H92 V40 C92 72 72 92 50 106 C28 92 8 72 8 40 Z',
    crest: 'M50 4 L92 16 V54 C92 80 72 96 50 106 C28 96 8 80 8 54 V16 Z',
    round: 'M50 6 A48 48 0 1 1 49.9 6 Z',
    diamond: 'M50 4 L96 55 L50 106 L4 55 Z',
    hexagon: 'M50 4 L94 29 V81 L50 106 L6 81 V29 Z',
    square: 'M10 10 H90 V100 H10 Z',
    star: 'M50 4 L62 38 L97 40 L69 62 L79 98 L50 77 L21 98 L31 62 L3 40 L38 38 Z',
  };
  const EMBLEMS = {
    ball: '<circle cx="0" cy="0" r="11" fill="CF" stroke="CS" stroke-width="2"/><polygon points="0,-5 5,-1 3,5 -3,5 -5,-1" fill="CS"/>',
    star: '<polygon points="0,-12 3.5,-4 12,-4 5,1.5 7.5,10 0,5 -7.5,10 -5,1.5 -12,-4 -3.5,-4" fill="CF"/>',
    crown: '<polygon points="-12,7 -12,-6 -6,0 0,-9 6,0 12,-6 12,7" fill="CF"/>',
    anchor: '<g stroke="CF" stroke-width="3" fill="none" stroke-linecap="round"><circle cx="0" cy="-9" r="3"/><line x1="0" y1="-6" x2="0" y2="10"/><line x1="-6" y1="-2" x2="6" y2="-2"/><path d="M-10 3 C-8 10 8 10 10 3"/></g>',
    bolt: '<polygon points="3,-13 -8,2 -1,2 -4,13 8,-3 1,-3" fill="CF"/>',
    wave: '<path d="M-13 2 C-8 -6 -3 -6 0 2 C3 10 8 10 13 2" stroke="CF" stroke-width="3.5" fill="none" stroke-linecap="round"/>',
    castle: '<path d="M-11 11 V-6 H-7 V-2 H-3 V-6 H3 V-2 H7 V-6 H11 V11 H3 V4 H-3 V11 Z" fill="CF"/>',
    tree: '<polygon points="0,-13 10,2 4,2 11,9 -11,9 -4,2 -10,2" fill="CF"/><rect x="-2" y="9" width="4" height="4" fill="CF"/>',
    flame: '<path d="M0 -13 C6 -5 10 0 8 6 C6 12 -6 12 -8 6 C-9 1 -5 -2 -3 -7 C-2 -2 2 -1 0 -13 Z" fill="CF"/>',
  };
  const FONTS = { modern: "'Inter',system-ui,sans-serif", classic: "Georgia,'Times New Roman',serif", athletic: "'Arial Black',Impact,system-ui,sans-serif" };

  function badge(b, size = 96) {
    b = b || {};
    const c1 = col(b.c1, '#1E2738'), c2 = col(b.c2, '#F1E6CF'), c3 = col(b.c3, c2);
    const shape = SHAPES[b.shape] || SHAPES.shield, id = uid();
    const letters = String(b.letters || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
    const layout = b.layout || 'letters-emblem';
    const em = b.emblem && b.emblem !== 'none' && EMBLEMS[b.emblem] ? EMBLEMS[b.emblem].replace(/CF/g, c3).replace(/CS/g, c1) : '';
    const showL = layout !== 'emblem' && letters, showE = layout !== 'letters' && em;
    const fs = letters.length > 3 ? 17 : 21;
    let ly = 60, ey = 60;
    if (showL && showE) { if (layout === 'emblem-letters') { ey = 40; ly = 74; } else { ly = 46; ey = 74; } }
    const ow = { thin: 2.5, bold: 5, double: 2.5 }[b.outline] || 0;
    const stars = Math.max(0, Math.min(3, Number(b.stars) || 0));
    const starRow = Array.from({ length: stars }, (_, i) => `<polygon transform="translate(${50 + (i - (stars - 1) / 2) * 12} 19) scale(.42)" points="0,-12 3.5,-4 12,-4 5,1.5 7.5,10 0,5 -7.5,10 -5,1.5 -12,-4 -3.5,-4" fill="${c3}"/>`).join('');
    return `<svg class="fs-crest" viewBox="0 0 100 110" width="${size}" height="${Math.round(size * 1.1)}" role="img" aria-label="Club badge"><defs><clipPath id="${id}"><path d="${shape}"/></clipPath></defs>
      <g clip-path="url(#${id})"><rect width="100" height="110" fill="${c1}"/>${pattern(b.pattern, c2, 100, 110)}</g>
      ${ow ? `<path d="${shape}" fill="none" stroke="${c3}" stroke-width="${ow}"/>` : ''}${b.outline === 'double' ? `<path d="${shape}" fill="none" stroke="${c3}" stroke-width="1.5" transform="translate(50 55) scale(.88) translate(-50 -55)"/>` : ''}
      ${starRow}
      ${showL ? `<text x="50" y="${ly}" text-anchor="middle" dominant-baseline="middle" font-family="${FONTS[b.font] || FONTS.modern}" font-weight="800" font-size="${fs}" fill="${c3}" stroke="${c1}" stroke-width="3" paint-order="stroke">${xml(letters)}</text>` : ''}
      ${showE ? `<g transform="translate(50 ${ey})">${em}</g>` : ''}
      ${b.est ? `<text x="50" y="${b.shape === 'round' ? 92 : 90}" text-anchor="middle" font-size="7.5" font-family="${FONTS.modern}" font-weight="600" fill="${c3}" stroke="${c1}" stroke-width="2" paint-order="stroke">EST ${xml(b.est)}</text>` : ''}
    </svg>`;
  }

  const SHIRT_S = 'M30 8 L42 4 C45 10 55 10 58 4 L70 8 L94 22 L86 42 L76 37 L76 96 L24 96 L24 37 L14 42 L6 22 Z';
  const SHIRT_L = 'M30 8 L42 4 C45 10 55 10 58 4 L70 8 L88 18 L98 74 L86 76 L76 40 L76 96 L24 96 L24 40 L14 76 L2 74 L12 18 Z';
  function kit(k, size = 120, crest) {
    k = k || {};
    const c1 = col(k.c1, '#1E2738'), c2 = col(k.c2, '#2F4B8A'), trim = col(k.trim, '#F1E6CF'), id = uid();
    const long = k.sleeves === 'long', path = long ? SHIRT_L : SHIRT_S;
    const sc = { c1, c2, trim }[k.sleeve] || c1;
    const sleeves = long
      ? `<path d="M12 18 L30 8 L24 40 L14 76 L2 74 Z M88 18 L70 8 L76 40 L86 76 L98 74 Z" fill="${sc}"/>`
      : `<path d="M30 8 L6 22 L14 42 L24 37 Z M70 8 L94 22 L86 42 L76 37 Z" fill="${sc}"/>`;
    const cuffs = k.cuffs ? (long ? `<path d="M2 74 L14 76 L15 71 L3 69 Z M98 74 L86 76 L85 71 L97 69 Z" fill="${trim}"/>` : `<path d="M6 22 L14 42 L18 40 L10 20 Z M94 22 L86 42 L82 40 L90 20 Z" fill="${trim}"/>`) : '';
    const collar = k.collar === 'vneck' ? `<path d="M42 4 L50 18 L58 4" fill="none" stroke="${trim}" stroke-width="3.5" stroke-linejoin="round"/>`
      : k.collar === 'polo' ? `<path d="M42 4 L50 14 L58 4 L60 9 L50 18 L40 9 Z" fill="${trim}"/><line x1="50" y1="14" x2="50" y2="24" stroke="${trim}" stroke-width="2"/>`
        : `<path d="M42 4 C45 10 55 10 58 4" fill="none" stroke="${trim}" stroke-width="3.5"/>`;
    const sp = k.sponsorOn === false ? '' : xml(String(k.sponsor || 'FOURSIDE').slice(0, 14));
    const spSize = sp.length > 10 ? 6 : 8;
    return `<svg class="fs-kitsvg" viewBox="0 0 100 100" width="${size}" height="${size}" role="img" aria-label="Kit"><defs><clipPath id="${id}"><path d="${path}"/></clipPath></defs>
      <g clip-path="url(#${id})"><rect width="100" height="100" fill="${c1}"/>${pattern(k.pattern, c2, 100, 100)}${sleeves}${cuffs}</g>
      <path d="${path}" fill="none" stroke="${trim}" stroke-width="1.6" stroke-linejoin="round"/>${collar}
      ${k.badgeOn === false ? '' : crest ? `<g transform="translate(57 24) scale(.13)">${crest.replace(/^<svg[^>]*>|<\/svg>$/g, '')}</g>` : `<circle cx="63" cy="30" r="4.5" fill="${trim}"/>`}
      ${sp ? `<text x="50" y="58" text-anchor="middle" font-family="${FONTS.athletic}" font-size="${spSize}" font-weight="900" fill="${trim}" stroke="${c1}" stroke-width="1.6" paint-order="stroke">${sp}</text>` : ''}
    </svg>`;
  }

  window.FSArt = { badge, kit };
})();
