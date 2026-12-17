    /* ── Man marking on the match setup: your team on your half, theirs on the other. Tap yours, then theirs. ── */
    let mmUi = { mmOn: false, mmDots: [], theirDots: [], mmLines: '', mmHint: '' };
    {
      const canMark = !!(s.setupOpen && !su.shootout && !su.online && !(REAL && su.real && su.fixtureId) && !su.tutorial);
      const fresh = s.suMarksFor === s.setup, marks = fresh ? s.suMarks || {} : {}, sel = fresh ? s.suMarkSel : null;
      const sample = [['GK', 'Tunde Okoro', 'Okoro', 74, 50, 12], ['DEF', 'Chidi Balogun', 'Balogun', 72, 50, 32], ['MID', 'Kwame Eze', 'Eze', 75, 30, 44], ['FWD', 'Musa Ibrahim', 'Ibrahim', 77, 70, 44]];
      const ro = REAL ? (s.rOpp && s.rOpp.data) : null;
      const theirs = ro ? ro.players.map((p) => ({ i: p.i, role: p.role, name: p.name, short: p.short, ovr: p.ovr, x: Math.round(100 - p.hy * 100), y: Math.round(4 + Math.min(0.7, p.hx) / 0.7 * 42) }))
        : sample.map(([role, name, short, ovr, x, y], i) => ({ i, role, name, short, ovr, x, y: Math.round(4 + [0.04, 0.236, 0.437, 0.437][i] / 0.7 * 42) }));
      const oppKit = ro ? ro.kit : oppKitOf(su.opp && su.opp.startsWith('Fourside AI') ? 'Fourside AI' : su.opp);
      const oppGk = ro ? ro.gkKit : { c1: '#C9A24A', c2: '#7A5E22', trim: '#141A26' };
      const nameOf = (i) => { const t = theirs.find((x) => x.i === i); return t ? t.short : ''; };
      const depth = (y) => Math.min(0.7, 0.055 + ((88 - y) / 66) * 0.6);
      const mine = dots.map((d, i) => ({ ...d, i, y: Math.round(100 - (4 + (i === 0 ? 0.04 : depth(d.y)) / 0.7 * 42)) }));
      const setMark = (a, b) => { const m = { ...marks }; for (const k of Object.keys(m)) if (m[k] === b) delete m[k]; m[a] = b; return m; };
      const mmDots = mine.map((d) => ({ x: d.x, y: d.y, ovr: d.ovr, bg: d.bg, ink: d.ink, ring: sel === d.i ? '0 0 0 3px #F1E6CF' : 'none', short: d.short, tag: marks[d.i] != null ? ' · on ' + nameOf(marks[d.i]) : '', cur: d.i === 0 ? 'default' : 'pointer',
        tap: () => { if (!canMark || d.i === 0) return; if (sel === d.i) { this.setState({ suMarkSel: null }); return; } if (marks[d.i] != null && sel == null) { const m = { ...marks }; delete m[d.i]; this.setState({ suMarks: m, suMarksFor: s.setup }); return; } this.setState({ suMarkSel: d.i, suMarks: marks, suMarksFor: s.setup }); } }));
      const theirDots = theirs.map((t) => { const by = Object.keys(marks).find((k) => marks[k] === t.i); const kt = t.role === 'GK' ? oppGk : oppKit;
        return { x: t.x, y: t.y, ovr: t.ovr, short: t.short, bg: kt ? kt.c1 : '#8A2F3B', ink: kt ? kt.trim || kt.c2 : '#F1E6CF', ring: by != null ? '0 0 0 3px #E2CB95' : 'none', cur: t.role === 'GK' ? 'default' : 'pointer', tag: by != null ? ' · marked' : '',
          tap: () => { if (!canMark || t.role === 'GK' || sel == null) { if (sel == null && t.role !== 'GK') this.setState({ suMarkSel: null }); return; } this.setState({ suMarks: setMark(sel, t.i), suMarkSel: null, suMarksFor: s.setup }); } }; });
      const mmLines = Object.keys(marks).map((k) => { const a = mine.find((d) => d.i === Number(k)), b = theirs.find((t) => t.i === marks[k]); return a && b ? `M${a.x} ${a.y} L${b.x} ${b.y}` : ''; }).join(' ');
      const n = Object.keys(marks).length;
      mmUi = {
        mmOn: canMark, mmOff: !canMark, mmDots, theirDots, mmLines, mmOpp: ro ? ro.name : su.opp,
        mmHint: !canMark ? '' : REAL && !ro ? 'Loading their squad…' : sel != null ? 'Now tap the player he should follow.' : n ? n + (n === 1 ? ' man-marking job' : ' man-marking jobs') + ' set. Tap one of yours to change it.' : 'Man marking: tap one of your players, then the opponent he should follow.',
        mmClear: () => this.setState({ suMarks: {}, suMarkSel: null, suMarksFor: s.setup }), mmHas: n > 0, mmSend: canMark && n ? marks : undefined,
      };
    }
