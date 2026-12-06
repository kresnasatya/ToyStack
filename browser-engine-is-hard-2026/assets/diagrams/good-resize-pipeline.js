/*!
 * <good-resize-pipeline> — interactive, keyboard-driven walkthrough of the window-resize
 * pipeline after the fixes. Same path as <bad-resize-pipeline>, cheaper boxes.
 * Each step lights only the area its caption talks about; the others are dimmed.
 * Framework-free Web Component (classic script, no imports).
 *
 * Usage:
 *   <script src="/rendering-engine/good-resize-pipeline.js" defer></script>
 *   <good-resize-pipeline>fallback content (image / text) for no-JS readers</good-resize-pipeline>
 *
 * Attributes:
 *   step="0"         initial step (0-based)
 *   controls="none"  hide the button bar (e.g. in slides)
 *   theme="light|dark"  force a theme (default: follows prefers-color-scheme)
 *   width="720px"       size of the whole component (any CSS length). With width
 *   height="80vh"       and/or height set, everything (box, drawing, caption,
 *                       buttons) shrinks together, like a zoomed-out screenshot,
 *                       to fit inside that box and inside its container.
 *
 * Keyboard (when focused): → / Space / PageDown next · ← / PageUp prev ·
 *   Home first · End last · P play/pause · Enter replay this step
 *
 * JS API: el.next(), el.prev(), el.go(n), el.step, el.length,
 *   'stepchange' event (detail: { step }).
 *
 * Reveal.js: GoodResizePipeline.bindReveal(Reveal) — the component then follows
 *   the `.fragment` elements placed inside it (one fragment per step after 0).
 *
 * Theming: same custom properties as <bad-resize-pipeline> (--sp-bg, --sp-fg, …).
 */
(() => {
  if (customElements.get('good-resize-pipeline')) return;

  // ---------------------------------------------------------------- numbers (from the traces)
  const WORDS = 14775, MEASURES = 59107, FONTS = 23620, ITEMS = 14822;
  const LAYOUT_MS = 74, PAINT_MS = 11, RASTER_MS = 4, BP_LAYOUT_MS = 530;
  const FRAME_MS = 1000 / 60;

  // ---------------------------------------------------------------- geometry
  const NODES = [
    { id: 'resize', x: 34,  y: 80, w: 164, h: 100, t: 'main',   title: 'Resize event',          sub: ['90 reached the engine', 'in 15 s, with pauses', ''], step: 3 },
    { id: 'layout', x: 232, y: 80, w: 176, h: 100, t: 'main',   title: 'Layout',                sub: ['reuse words, shift lines', '~74 ms median', ''],   step: 1 },
    { id: 'paint',  x: 442, y: 80, w: 190, h: 100, t: 'main',   title: 'Paint near the window', sub: ['~11 ms', '~540 items'],                          step: 2 },
    { id: 'raster', x: 672, y: 80, w: 140, h: 100, t: 'raster', title: 'Raster + present',      sub: ['other queues'],                                    step: 4 },
    { id: 'screen', x: 852, y: 80, w: 90,  h: 100, t: 'screen', title: 'Screen',                sub: [''],                                                step: 4 },
  ];
  const ARROWS = {
    'a-ev':     [[198, 130], [232, 130]],
    'a-lay':    [[408, 130], [442, 130]],
    'a-paint':  [[632, 130], [672, 130]],
    'a-screen': [[812, 130], [852, 130]],
  };
  const BADGE_POS = {
    resize: [116, 56], layout: [320, 56], paint: [537, 56], raster: [742, 56], screen: [897, 56],
  };

  // ---------------------------------------------------------------- timelines
  const X0 = 80, WD = 860;
  const xs = (T) => (t) => X0 + (t / T) * WD;
  const rowLabel = (y, l) => `<text class="tl-row" x="72" y="${y}" text-anchor="end">${l}</text>`;
  const axisSvg = (T, step, fmtT) => {
    const x = xs(T);
    let s = '';
    for (let t = 0; t <= T + 1e-9; t += step) {
      const anchor = t === 0 ? 'start' : x(t) > X0 + WD - 20 ? 'end' : 'middle';
      s += `<line class="axis" x1="${x(t)}" y1="552" x2="${x(t)}" y2="557"/>` +
        `<text class="tl-note" x="${x(t)}" y="572" text-anchor="${anchor}">${t === 0 ? '0' : fmtT(t)}</text>`;
    }
    return s + `<line class="axis" x1="${X0}" y1="552" x2="${X0 + WD}" y2="552"/>`;
  };

  // resize after resize on the main thread; cycles: [{ at, layout }]
  const cyclesSpec = (T, until, bpAt) => {
    const main = [], raster = [], presents = [];
    let t = 0;
    while (t < until) {
      const bp = bpAt != null && t >= bpAt && !main.some((b) => b.bp);
      const lay = bp ? BP_LAYOUT_MS : LAYOUT_MS;
      main.push({ s: t, e: t + lay, l: bp ? 'crossing 800 px · all words rebuilt · ~0.7 s' : 'layout', k: 'layout', bp });
      main.push({ s: t + lay, e: t + lay + PAINT_MS, l: '', k: 'paint' });
      raster.push({ s: t + lay + PAINT_MS, e: t + lay + PAINT_MS + RASTER_MS, l: '', k: 'raster' });
      presents.push(t + lay + PAINT_MS + RASTER_MS);
      t += lay + PAINT_MS;
    }
    return { T, main, raster, presents };
  };

  // step 1: the work that reusing words removes
  const wordsSvg = (() => {
    const rows = [['words', 'word boxes rebuilt', WORDS], ['fonts', 'font lookups', FONTS], ['widths', 'text measurements', MEASURES]];
    const max = MEASURES;
    let s = '';
    rows.forEach(([l, what, n], i) => {
      const y = 425 + i * 42;
      s += rowLabel(y + 12, l) + rowLabel(y + 30, '') +
        `<rect class="bar-before" x="${X0}" y="${y}" width="${(n / max) * WD}" height="16" rx="3"/>` +
        `<text class="blk-label" x="${X0 + 8}" y="${y + 12}">before: ${n.toLocaleString('en-US')} ${what}</text>` +
        `<rect class="bar-after" x="${X0}" y="${y + 19}" width="3" height="16" rx="1.5"/>` +
        `<text class="tl-note good" x="${X0 + 10}" y="${y + 31}">after: kept from the last layout</text>`;
    });
    return s + `<text class="tl-note" x="${X0}" y="562">per resize, to scale · a wider window changes no word, no font and no width</text>`;
  })();

  // step 2: paint the whole page vs paint near the window
  const paintSvg = (() => {
    const x = xs(ITEMS), winS = 5200, winE = 5320, nearS = 5000, nearE = 5540;
    let s = rowLabel(458, 'before') + rowLabel(520, 'after') +
      `<rect class="blk m k-paint" x="${X0}" y="440" width="${WD}" height="26" rx="3"/>` +
      `<text class="blk-label" x="${X0 + 10}" y="458">whole page · 14,822 items · ~78 ms</text>` +
      `<rect class="lane-bg" x="${X0}" y="502" width="${WD}" height="26" rx="3"/>` +
      `<rect class="blk m k-paint" x="${x(nearS)}" y="502" width="${x(nearE) - x(nearS)}" height="26" rx="2"/>` +
      `<text class="tl-note strong" x="${x(nearE) + 10}" y="520">← near the window · ~540 items · ~11 ms</text>` +
      `<rect class="winmark" x="${x(winS)}" y="432" width="${x(winE) - x(winS)}" height="104" rx="2"/>` +
      `<text class="tl-note" x="${x(winS) - 6}" y="434" text-anchor="end">window</text>`;
    return s + `<text class="tl-note" x="${X0}" y="562">the whole page as one strip of paint items, to scale · dashed = what the window shows</text>`;
  })();

  // step 4: one trace each, 5 s of dragging
  const resultSvg = (() => {
    const T = 5000, x = xs(T);
    let s = rowLabel(450, 'before') + rowLabel(512, 'after') +
      `<text class="tl-note strong" x="${X0}" y="432">bad resize · 0.24 fps · ~4.1 s from resize to new picture (median)</text>` +
      `<rect class="blk m k-layout" x="${X0}" y="438" width="${x(4100) - X0}" height="20" rx="3"/>` +
      `<text class="blk-label" x="${X0 + 10}" y="452">layout + paint, main thread busy</text>` +
      `<rect class="pic" x="${x(4100)}" y="434" width="4" height="28" rx="1"/>` +
      `<text class="tl-note strong" x="${X0}" y="494">good resize · 10.3 fps · 158 ms from resize to new picture (median)</text>` +
      `<rect class="lane-bg" x="${X0}" y="500" width="${WD}" height="20" rx="3"/>`;
    for (let t = 158; t < T; t += 1000 / 10.3) s += `<rect class="pic" x="${x(t)}" y="500" width="3" height="20" rx="1"/>`;
    return s + `<text class="tl-note" x="${X0}" y="540">green mark = a new picture with the new width</text>` +
      axisSvg(T, 1000, (t) => `${t / 1000} s`);
  })();

  // ---------------------------------------------------------------- before → after panel
  const CMP = [
    ['layout', 'Layout (median)', 3940, 74, '3,940 ms', '74 ms'],
    ['paint', 'Paint', 78, 11, '~78 ms', '~11 ms'],
    ['items', 'Paint items', ITEMS, 540, '14,822', '~540'],
    ['events', 'Resize events', 8 / 29, 90 / 15, '8 in ~29 s', '90 in 15 s'],
  ];

  // ---------------------------------------------------------------- steps
  const ALL = CMP.map((r) => r[0]);
  const live = (tl) => ({ title: 'One second of dragging', note: 'schematic, to scale · each block starts with the latest size', labels: ['main', 'raster', '60 Hz'], axis: true, axisStep: 100, ...tl });
  // focus: which areas under the pipeline stay lit ('win' = window demo, 'cmp' = before → after
  // panel, 'tl' = bottom chart); the others are dimmed so the eye goes where the caption points.
  // Captions are written to be said out loud: where to look first, then one or two short sentences.
  const STEPS = [
    {
      title: 'Same pipeline, cheaper boxes',
      html: 'The path is the same as before: resize, layout and paint on the main thread. What changed is the <b>cost inside each box</b>. On the right: <b class="c-bad">red</b> is before, <b class="c-good">green</b> is after.',
      active: null, flows: [], badges: {}, rows: ALL, focus: ['cmp'],
      tl: { title: '', custom: '<g/>' },
    },
    {
      title: 'Layout: 3,940 ms → 74 ms',
      html: 'These are the three layout fixes from the last slide, together. The biggest win is at the bottom: a wider window doesn\'t change any word, so <b>no word is rebuilt</b> any more.',
      active: ['layout'], flows: [], badges: { layout: '3,940 ms → 74 ms' }, rows: ['layout'], focus: ['cmp', 'tl'],
      tl: { title: 'Work removed from every resize', note: 'to scale', custom: wordsSvg },
    },
    {
      title: 'Paint: 78 ms → 11 ms',
      html: 'At the bottom, the whole page is one long strip. The dashed box is the window. Paint now draws <b>only near the window</b>: about 540 items instead of 14,822.',
      active: ['paint'], flows: ['a-lay'], badges: { paint: '~540 items · ~11 ms' }, rows: ['paint', 'items'], focus: ['cmp', 'tl'],
      tl: { title: 'What paint draws', note: '', custom: paintSvg },
    },
    {
      title: 'More resizes get through',
      html: 'The main thread is free again after about <b>85 ms</b>, so macOS hands over many more sizes. In the middle, the picture now <b>follows the window edge</b>. At the bottom, each <b class="c-good">green</b> mark is a new picture.',
      active: ['resize', 'layout', 'paint'], flows: ['a-ev', 'a-lay'], badges: { resize: '90 events in 15 s' }, rows: ['events'], live: true, focus: ['win', 'tl'],
      tl: live(cyclesSpec(1000, 1000)),
    },
    {
      title: '0.24 → 10.3 frames per second',
      html: 'Same page, same drag, one trace each. Before: <b>one new picture every 4 seconds</b>. After: <b>about 10 every second</b>. That is about 42 times more.',
      active: ['raster', 'screen'], flows: ['a-paint', 'a-screen'], badges: { screen: '10.3 fps' }, rows: ALL, focus: ['tl'],
      tl: { title: 'Bad vs good resize, while dragging', note: 'medians from the two traces', custom: resultSvg },
    },
    {
      title: 'Still far from 60 fps',
      html: 'About 85 ms per resize means <b>at most about 12 fps</b>. And when the window crosses the <b class="c-bad">800 px line</b>, every word is rebuilt again: <b class="c-bad">watch the red flash</b>. The next step: move layout off the main thread.',
      active: null, flows: [], badges: { layout: '~85 ms per resize', screen: '≤ ~12 fps' }, rows: ALL, live: true, bp: true, focus: ['win', 'tl'],
      tl: live({ ...cyclesSpec(1200, 1200, 300), title: 'One second of dragging, crossing the 800 px line', axisStep: 200 }),
    },
  ];

  // ---------------------------------------------------------------- helpers
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const fmt = (n) => Math.round(n).toLocaleString('en-US');

  function arrowSvg(id, pts) {
    const [a, b] = pts.slice(-2);
    const ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
    const s = 9;
    const p1 = [b[0] - s * Math.cos(ang - 0.45), b[1] - s * Math.sin(ang - 0.45)];
    const p2 = [b[0] - s * Math.cos(ang + 0.45), b[1] - s * Math.sin(ang + 0.45)];
    const end = [b[0] - 6 * Math.cos(ang), b[1] - 6 * Math.sin(ang)];
    const d = 'M' + [...pts.slice(0, -1), end].map((p) => p.join(' ')).join(' L');
    return `<g class="arrow" data-id="${id}"><path d="${d}"/><polygon points="${b.join(',')} ${p1.join(',')} ${p2.join(',')}"/></g>`;
  }

  function nodeSvg(n) {
    const ty = n.y + 34;
    let s = `<g class="node ${n.t}" data-id="${n.id}" data-step="${n.step}">` +
      `<rect class="box" x="${n.x}" y="${n.y}" width="${n.w}" height="${n.h}" rx="10"/>` +
      `<text class="title" x="${n.x + n.w / 2}" y="${ty}" text-anchor="middle">${n.title}</text>`;
    n.sub.forEach((line, i) => {
      const lv = (n.id === 'resize' || n.id === 'layout') && i === 2;
      const attr = n.id === 'screen' ? ' data-screen-sub' : lv ? ' data-live-sub' : '';
      s += `<text class="sub"${attr} x="${n.x + n.w / 2}" y="${ty + 20 + i * 16}" text-anchor="middle">${line}</text>`;
    });
    return s + '</g>';
  }

  function badgeSvg(id, text) {
    const [cx, cy] = BADGE_POS[id];
    const w = text.length * 6.7 + 18;
    return `<g class="badge"><rect x="${cx - w / 2}" y="${cy - 11}" width="${w}" height="22" rx="11"/>` +
      `<text x="${cx}" y="${cy + 4}" text-anchor="middle">${esc(text)}</text></g>`;
  }

  function timelineSvg(spec) {
    const x = xs(spec.T);
    let s = `<text class="tl-title" x="20" y="410">${esc(spec.title)}</text>` +
      `<text class="tl-note" x="940" y="410" text-anchor="end">${esc(spec.note || '')}</text>`;
    if (spec.custom) return s + spec.custom;

    const labels = spec.labels;
    [425, 466, 507].forEach((y, i) => { s += rowLabel(y + (i === 2 ? 13 : 21), labels[i]); });
    s += `<rect class="lane-bg" x="${X0}" y="425" width="${WD}" height="33" rx="4"/>` +
         `<rect class="lane-bg" x="${X0}" y="466" width="${WD}" height="33" rx="4"/>`;
    const blocks = (list, y, cls) => list.forEach((b) => {
      const bx = x(b.s), bw = Math.max(1.5, x(b.e) - bx);
      s += `<rect class="blk ${cls} k-${b.k}${b.bp ? ' bp' : ''}" x="${bx}" y="${y}" width="${bw}" height="33" rx="3"/>`;
      if (b.l && bw > b.l.length * 6.4 + 10) {
        s += `<text class="blk-label" x="${bx + bw / 2}" y="${y + 21}" text-anchor="middle">${esc(b.l)}</text>`;
      }
    });
    blocks(spec.main, 425, 'm');
    blocks(spec.raster, 466, 'r');
    // 60 Hz frames: green when a new picture went up during that frame
    for (let t = 0; t + FRAME_MS <= spec.T + 1e-6; t += FRAME_MS) {
      const fresh = spec.presents.some((p) => p >= t && p < t + FRAME_MS);
      s += `<rect class="frm${fresh ? ' new' : ''}" x="${x(t) + 1}" y="508" width="${Math.max(2, x(FRAME_MS) - X0 - 3)}" height="16" rx="1.5"/>`;
    }
    s += `<text class="tl-note" x="${X0}" y="542">green = a new picture with the new width that frame · grey = the same picture again</text>`;
    return s + axisSvg(spec.T, spec.axisStep, (t) => `${t} ms`);
  }

  // "Window vs picture" panel + "before → after" panel, drawn under the nodes
  const WIN = { x: 40, y: 268, maxW: 400, minW: 220, h: 92 };
  const BP = 318; // where the demo window crosses the page's 800 px breakpoint
  const PANEL = { x: 500, w: 430 };
  function demoSvg() {
    let lines = '';
    for (let i = 0; i < 5; i++) lines += `<rect class="txt" x="${WIN.x + 10}" y="${WIN.y + 24 + i * 12}" height="6" rx="3"/>`;
    let rows = '';
    CMP.forEach(([id, label, before, after, bl, al], i) => {
      const y = 268 + i * 26, bx = PANEL.x + 104, max = Math.max(before, after);
      const w = (v) => Math.max(2, (v / max) * (PANEL.w - 104 - 76));
      rows += `<g class="cmp" data-row="${id}">` +
        `<text class="t" x="${PANEL.x}" y="${y + 13}">${label}</text>` +
        `<rect class="bar-before" x="${bx}" y="${y + 3}" width="${w(before)}" height="8" rx="3"/>` +
        `<text class="t mono" x="${bx + w(before) + 6}" y="${y + 11}">${bl}</text>` +
        `<rect class="bar-after" x="${bx}" y="${y + 13}" width="${w(after)}" height="8" rx="3"/>` +
        `<text class="t mono good" x="${bx + w(after) + 6}" y="${y + 21}">${al}</text></g>`;
    });
    return `<g class="demo"><g class="region" data-region="win">
      <text class="t strong" x="34" y="252">Window vs. picture on screen</text>
      <text class="t" x="460" y="252" text-anchor="end" data-win-label></text>
      <rect class="desk" x="30" y="262" width="430" height="104" rx="8"/>
      <rect class="gapfill" x="${WIN.x}" y="${WIN.y}" width="0" height="${WIN.h}"/>
      <rect class="picbg" x="${WIN.x}" y="${WIN.y}" width="${WIN.maxW}" height="${WIN.h}" rx="3"/>
      <rect class="titlebar" x="${WIN.x}" y="${WIN.y}" width="${WIN.maxW}" height="12" rx="3"/>${lines}
      <rect class="winframe" x="${WIN.x}" y="${WIN.y}" width="${WIN.maxW}" height="${WIN.h}" rx="3"/>
      <rect class="grip" x="${WIN.x + WIN.maxW - 3}" y="${WIN.y + WIN.h / 2 - 16}" width="6" height="32" rx="3"/>
      <g class="bp-mark"><line x1="${WIN.x + BP}" y1="262" x2="${WIN.x + BP}" y2="366"/>
        <text class="t" x="${WIN.x + BP + 4}" y="${WIN.y + WIN.h - 6}">800 px</text></g>
      <text class="t" x="34" y="386" data-stale-txt></text></g>

      <g class="region" data-region="cmp">
      <text class="t strong" x="${PANEL.x}" y="252">Before → after</text>
      <rect class="bar-before" x="${PANEL.x + 200}" y="244" width="10" height="7" rx="3"/><text class="t" x="${PANEL.x + 214}" y="252">bad resize</text>
      <rect class="bar-after" x="${PANEL.x + 290}" y="244" width="10" height="7" rx="3"/><text class="t" x="${PANEL.x + 304}" y="252">good resize</text>
      ${rows}
    </g></g>`;
  }

  // ---------------------------------------------------------------- styles
  const CSS = `
  :host {
    --_bg: var(--sp-bg, #fbfaf7); --_fg: var(--sp-fg, #1f2328); --_muted: var(--sp-muted, #6b7280);
    --_line: var(--sp-line, #c3c7cd); --_box: var(--sp-box, #ffffff);
    --_main: var(--sp-main, #d9480f); --_main-soft: var(--sp-main-soft, #fff1e8);
    --_raster: var(--sp-raster, #1971c2); --_raster-soft: var(--sp-raster-soft, #e7f1fb);
    --_screen: var(--sp-screen, #2f9e44); --_bad: var(--sp-bad, #c92a2a);
    display: block; position: relative; box-sizing: border-box; color: var(--_fg);
    font: var(--sp-font-size, 16px)/1.5 var(--sp-font, system-ui, -apple-system, "Segoe UI", sans-serif);
    text-align: left; max-width: 100%;
  }
  .frame { box-sizing: border-box; background: var(--_bg); border: 1px solid var(--_line);
           border-radius: 14px; padding: 14px 16px 12px; }
  :host([data-fit]) { overflow: hidden; }
  :host([data-fit]) .frame { position: absolute; top: 0; left: 0; width: var(--sp-design-width, 960px);
                             transform-origin: 0 0; }
  .probe { position: absolute; visibility: hidden; width: 0; pointer-events: none; }
  @media (prefers-color-scheme: dark) {
    :host(:not([theme="light"])) {
      --_bg: var(--sp-bg, #16181d); --_fg: var(--sp-fg, #e6e6e6); --_muted: var(--sp-muted, #9aa0a6);
      --_line: var(--sp-line, #3a3f47); --_box: var(--sp-box, #1f232a);
      --_main: var(--sp-main, #ff8a4c); --_main-soft: var(--sp-main-soft, #3a2418);
      --_raster: var(--sp-raster, #5aa9f0); --_raster-soft: var(--sp-raster-soft, #15283d);
      --_screen: var(--sp-screen, #69db7c); --_bad: var(--sp-bad, #ff6b6b);
    }
  }
  :host([theme="dark"]) {
    --_bg: var(--sp-bg, #16181d); --_fg: var(--sp-fg, #e6e6e6); --_muted: var(--sp-muted, #9aa0a6);
    --_line: var(--sp-line, #3a3f47); --_box: var(--sp-box, #1f232a);
    --_main: var(--sp-main, #ff8a4c); --_main-soft: var(--sp-main-soft, #3a2418);
    --_raster: var(--sp-raster, #5aa9f0); --_raster-soft: var(--sp-raster-soft, #15283d);
    --_screen: var(--sp-screen, #69db7c); --_bad: var(--sp-bad, #ff6b6b);
  }
  :host(:focus) { outline: none; }
  :host(:focus-visible) { outline: 2px solid var(--_raster); outline-offset: 3px; }
  * { box-sizing: border-box; }
  code { font-family: var(--sp-mono, ui-monospace, "SF Mono", Menlo, monospace); font-size: .9em;
         background: color-mix(in srgb, var(--_fg) 8%, transparent); padding: .05em .35em; border-radius: 4px; }

  svg { display: block; width: 100%; height: auto; overflow: visible; user-select: none; -webkit-user-select: none; }
  svg text { fill: var(--_fg); font-family: inherit; }
  .lane { fill: transparent; stroke-width: 1.5; stroke-dasharray: 5 4; }
  .lane.main { stroke: var(--_main); fill: color-mix(in srgb, var(--_main) 4%, transparent); }
  .lane.raster { stroke: var(--_raster); fill: color-mix(in srgb, var(--_raster) 4%, transparent); }
  .lane-label { font-size: 12px; font-weight: 700; letter-spacing: .08em; }
  .lane-label.main { fill: var(--_main); } .lane-label.raster { fill: var(--_raster); letter-spacing: .02em; }

  .node { cursor: pointer; transition: opacity .35s; }
  .node .box { fill: var(--_box); stroke-width: 1.6; transition: stroke-width .25s, fill .25s; }
  .node.main .box { stroke: var(--_main); fill: var(--_main-soft); }
  .node.raster .box { stroke: var(--_raster); fill: var(--_raster-soft); }
  .node.screen .box { stroke: var(--_screen); fill: color-mix(in srgb, var(--_screen) 12%, var(--_box)); }
  .node .title { font-size: 15px; font-weight: 700; }
  .node .sub { font-size: 12px; fill: var(--_muted); }
  .node .sub[data-live-sub], .node .sub[data-screen-sub] { fill: var(--_fg); font-weight: 600; }
  .node.hot .box { stroke-width: 3.5; }
  .node.dim { opacity: .28; }
  .node:hover .box { stroke-width: 3; }

  .arrow { transition: opacity .35s; }
  .arrow path { fill: none; stroke: var(--_line); stroke-width: 2.2; }
  .arrow polygon { fill: var(--_line); }
  .arrow.dim { opacity: .3; }
  .arrow.flow path { stroke: var(--_fg); stroke-dasharray: 6 5; animation: flow .5s linear infinite; }
  .arrow.flow polygon { fill: var(--_fg); }
  @keyframes flow { to { stroke-dashoffset: -11; } }

  .badge rect { fill: var(--_screen); }
  .badge text { fill: #fff; font-size: 12px; font-weight: 600; }

  .freeze-overlay { opacity: 0; transition: opacity .12s; pointer-events: none; }
  .freeze-overlay rect { fill: var(--_bad); fill-opacity: .12; stroke: var(--_bad); stroke-width: 2.5; }
  .freeze-overlay text { fill: var(--_bad); font-size: 13px; font-weight: 800; letter-spacing: .06em; }
  .frozen .freeze-overlay { opacity: 1; }
  .frozen .node.screen .box { stroke: var(--_bad); fill: color-mix(in srgb, var(--_bad) 14%, var(--_box)); }
  .frozen [data-screen-sub] { fill: var(--_bad); }

  .demo .t { font-size: 12px; fill: var(--_muted); }
  .demo .t.strong { font-weight: 700; fill: var(--_fg); }
  .demo .t.mono { font-family: var(--sp-mono, ui-monospace, "SF Mono", Menlo, monospace); font-variant-numeric: tabular-nums; font-size: 11.5px; }
  .demo .t.bad { fill: var(--_bad); font-weight: 700; }
  .demo .t.good, .tl-note.good { fill: var(--_screen); font-weight: 700; }
  .desk { fill: color-mix(in srgb, var(--_fg) 4%, transparent); stroke: var(--_line); stroke-dasharray: 5 4; }
  .picbg { fill: var(--_box); }
  .titlebar { fill: color-mix(in srgb, var(--_fg) 12%, var(--_box)); }
  .txt { fill: color-mix(in srgb, var(--_fg) 22%, var(--_box)); transition: fill .3s; }
  .gapfill { fill: color-mix(in srgb, var(--_bad) 16%, transparent); }
  .winframe { fill: none; stroke: var(--_fg); stroke-width: 2; }
  .grip { fill: var(--_fg); }
  .bp-mark { display: none; } .bp .bp-mark { display: inline; }
  .bp-mark line { stroke: var(--_bad); stroke-width: 1.5; stroke-dasharray: 4 3; }
  .bp-mark text { fill: var(--_bad) !important; font-weight: 600; }
  .bar-before { fill: color-mix(in srgb, var(--_bad) 70%, var(--_box)); }
  .bar-after { fill: var(--_screen); }
  .cmp { transition: opacity .35s; } .cmp.dim { opacity: .25; }
  .region { transition: opacity .35s; } .region.off { opacity: .12; }
  .cap .c-bad { color: var(--_bad); } .cap .c-good { color: var(--_screen); }

  .tl-title { font-size: 13px; font-weight: 700; }
  .tl-note { font-size: 11.5px; fill: var(--_muted); }
  .tl-note.strong { fill: var(--_fg); font-weight: 600; }
  .tl-note.bad { fill: var(--_bad); font-weight: 600; }
  .tl-row { font-size: 12px; fill: var(--_muted); }
  .tl-empty { font-size: 15px; fill: var(--_muted); }
  .lane-bg { fill: color-mix(in srgb, var(--_fg) 5%, transparent); }
  .blk.m { fill: var(--_main); } .blk.r { fill: var(--_raster); }
  .blk.k-paint { fill: color-mix(in srgb, var(--_main) 60%, var(--_fg)); }
  .blk.bp { fill: var(--_bad); }
  .blk-label { font-size: 12px; font-weight: 600; fill: #fff !important; }
  .line-redo { fill: var(--_main); } .line-shift { fill: var(--_screen); }
  .winmark { fill: none; stroke: var(--_fg); stroke-width: 1.5; stroke-dasharray: 4 3; }
  .pic { fill: var(--_screen); }
  .frm { fill: color-mix(in srgb, var(--_fg) 15%, transparent); } .frm.new { fill: var(--_screen); }
  .axis { stroke: var(--_line); }

  .cap { min-height: 5.2em; margin-top: 6px; }
  .cap h3 { margin: 0 0 .15em; font-size: 1.05em; line-height: 1.3; }
  .cap h3 .n { color: var(--_muted); font-weight: 600; margin-right: .4em; font-variant-numeric: tabular-nums; }
  .cap p { margin: 0; color: var(--_fg); }

  .bar { display: flex; align-items: center; gap: 6px; margin-top: 10px; flex-wrap: wrap; }
  .bar button {
    font: inherit; font-size: 14px; line-height: 1; min-width: 36px; height: 32px; padding: 0 10px;
    border: 1px solid var(--_line); border-radius: 8px; background: var(--_box); color: var(--_fg); cursor: pointer;
  }
  .bar button:hover { border-color: var(--_fg); }
  .bar button:disabled { opacity: .4; cursor: default; }
  .dots { display: flex; gap: 5px; margin-left: 6px; flex-wrap: wrap; }
  .dots button { min-width: 0; width: 11px; height: 11px; padding: 0; border-radius: 50%;
                 background: var(--_line); border: none; }
  .dots button[aria-current="step"] { background: var(--_main); transform: scale(1.25); }
  .hint { margin-left: auto; font-size: 12px; color: var(--_muted); }
  kbd { font: 11px var(--sp-mono, ui-monospace, Menlo, monospace); border: 1px solid var(--_line);
        border-bottom-width: 2px; border-radius: 4px; padding: 0 4px; }
  :host([controls="none"]) .bar { display: none; }
  .sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }

  @media (max-width: 560px) { .hint { display: none; } .cap { min-height: 7em; } }
  @media (prefers-reduced-motion: reduce) {
    .arrow.flow path { animation: none !important; }
    * { transition: none !important; }
  }`;

  // ---------------------------------------------------------------- element
  const reduceMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const LINE_FRACS = [0.92, 0.78, 0.95, 0.6, 0.85];

  class GoodResizePipeline extends HTMLElement {
    static observedAttributes = ['step', 'width', 'height', 'max-height'];
    #i = 0; #ready = false; #timer = null; #raf = 0; #sim = null;
    keyboard = true;

    get step() { return this.#i; }
    get length() { return STEPS.length; }

    connectedCallback() {
      if (!this.#ready) this.#build();
      this.#ready = true;
      this.#watchFit(['width', 'height', 'max-height'].some((a) => this.hasAttribute(a)));
      this.go(parseInt(this.getAttribute('step') || '0', 10) || 0, true);
    }
    disconnectedCallback() { this.#fitRO?.disconnect(); this.#fitRO = null; window.removeEventListener('resize', this.#onWinResize); this.pause(); this.#stopSim(); }
    attributeChangedCallback(name, _o, v) {
      if (name === 'step') { if (this.#ready) this.go(parseInt(v, 10) || 0); }
      else if (this.#ready) this.#watchFit(['width', 'height', 'max-height'].some((a) => this.hasAttribute(a)));
    }
    // --- size: with width= and/or height=, lay out at the design width and scale
    //     the whole component (box, drawing, caption, buttons) down to fit
    #fitRO = null;
    #onWinResize = () => this.#fit();
    #fit() {
      const root = this.shadowRoot; if (!root) return;
      const frame = root.querySelector('.frame'), probe = root.querySelector('.probe');
      const w = this.getAttribute('width'), h = this.getAttribute('height') || this.getAttribute('max-height');
      const on = !!(w || h);
      this.toggleAttribute('data-fit', on);
      this.style.width = w || '';
      if (!on) { this.style.height = ''; frame.style.transform = ''; return; }
      // tallest caption across all steps, so the size doesn't jump between steps
      const t = root.querySelector('.cap .t'), p = root.querySelector('.cap p');
      const ot = t.textContent, op = p.innerHTML;
      let natH = 0;
      for (const s of STEPS) { t.textContent = s.title; p.innerHTML = s.html; natH = Math.max(natH, frame.offsetHeight); }
      t.textContent = ot; p.innerHTML = op;
      const natW = frame.offsetWidth, availW = this.clientWidth;
      let maxH = Infinity;
      if (h) { probe.style.height = h; maxH = probe.offsetHeight || Infinity; }
      const s = Math.min(availW / natW, maxH / natH);
      this.style.height = `${natH * s}px`;
      frame.style.transform = `translateX(${Math.max(0, (availW - natW * s) / 2)}px) scale(${s})`;
    }
    #watchFit(on) {
      if (on && !this.#fitRO) {
        this.#fitRO = new ResizeObserver(() => this.#fit());
        this.#fitRO.observe(this.parentElement || this);
        window.addEventListener('resize', this.#onWinResize);
        document.fonts?.ready.then(() => this.#fit());
        this.#fit();
      } else if (!on && this.#fitRO) {
        this.#fitRO.disconnect(); this.#fitRO = null;
        window.removeEventListener('resize', this.#onWinResize);
        this.#fit();
      }
    }

    #build() {
      if (!this.hasAttribute('tabindex')) this.tabIndex = 0;
      this.setAttribute('role', 'group');
      this.setAttribute('aria-roledescription', 'interactive diagram');
      if (!this.hasAttribute('aria-label')) this.setAttribute('aria-label', 'Resize pipeline after the fixes, walkthrough. Use left and right arrow keys to step, Enter to replay a step.');

      const root = this.attachShadow({ mode: 'open' });
      root.innerHTML = `<style>${CSS}</style><div class="frame">
      <svg viewBox="0 0 960 580" role="img" aria-hidden="true">
        <rect class="lane main" x="20" y="10" width="620" height="195" rx="12"/>
        <text class="lane-label main" x="34" y="32">MAIN THREAD</text>
        <rect class="lane raster" x="656" y="10" width="172" height="195" rx="12"/>
        <text class="lane-label raster" x="742" y="32" text-anchor="middle">other queues</text>
        <g class="freeze-overlay">
          <rect x="20" y="10" width="620" height="195" rx="12"/>
          <text x="626" y="32" text-anchor="end">CROSSING 800 px · ALL WORDS REBUILT · ~0.7 s</text>
        </g>
        ${Object.entries(ARROWS).map(([id, p]) => arrowSvg(id, p)).join('')}
        ${NODES.map(nodeSvg).join('')}
        ${demoSvg()}
        <g class="badges"></g>
        <g class="tl region" data-region="tl"></g>
      </svg>
      <div class="cap"><h3><span class="n"></span><span class="t"></span></h3><p></p></div>
      <div class="sr" aria-live="polite"></div>
      <div class="bar">
        <button type="button" data-act="prev" aria-label="Previous step" tabindex="-1">←</button>
        <button type="button" data-act="play" aria-label="Play" tabindex="-1">▶</button>
        <button type="button" data-act="next" aria-label="Next step" tabindex="-1">→</button>
        <button type="button" data-act="replay" aria-label="Replay this step" title="Replay this step (Enter)" tabindex="-1">↻</button>
        <div class="dots">${STEPS.map((s, i) => `<button type="button" data-go="${i}" tabindex="-1" aria-label="Step ${i + 1}: ${esc(s.title)}"></button>`).join('')}</div>
        <span class="hint"><kbd>←</kbd> <kbd>→</kbd> step · <kbd>↵</kbd> replay · <kbd>P</kbd> play</span>
      </div></div><div class="probe"></div>`;

      const $ = (sel) => root.querySelector(sel);
      const $$ = (sel) => [...root.querySelectorAll(sel)];
      const liveSubs = $$('[data-live-sub]');
      const lines = $$('.txt');
      this.$ = {
        svg: $('svg'), demo: $('.demo'), badges: $('.badges'), tl: $('.tl'), n: $('.cap .n'), t: $('.cap .t'), p: $('.cap p'),
        live: $('.sr'), play: $('[data-act=play]'), prev: $('[data-act=prev]'), next: $('[data-act=next]'),
        dots: $$('.dots button'), regions: $$('.region'), nodes: $$('.node'), arrows: $$('.arrow'), cmp: $$('.cmp'),
        screenSub: $('[data-screen-sub]'), resizeSub: liveSubs[0], layoutSub: liveSubs[1],
        frame: $('.winframe'), grip: $('.grip'), gap: $('.gapfill'),
        picbg: $('.picbg'), titlebar: $('.titlebar'), lines, winLabel: $('[data-win-label]'),
        staleTxt: $('[data-stale-txt]'),
      };

      // keep focus on the host so keys keep working after clicking a button
      root.addEventListener('mousedown', (e) => {
        if (e.target.closest('button,.node')) e.preventDefault();
        if (this.keyboard) this.focus({ preventScroll: true });
      });
      root.addEventListener('click', (e) => {
        const b = e.target.closest('button');
        if (b?.dataset.act === 'prev') { this.pause(); this.prev(); }
        else if (b?.dataset.act === 'next') { this.pause(); this.next(); }
        else if (b?.dataset.act === 'play') this.toggle();
        else if (b?.dataset.act === 'replay') this.replay();
        else if (b?.dataset.go) { this.pause(); this.go(+b.dataset.go); }
        else {
          const n = e.target.closest('.node');
          if (n) { this.pause(); this.go(+n.dataset.step); }
        }
      });
      this.addEventListener('keydown', (e) => {
        if (!this.keyboard || e.altKey || e.ctrlKey || e.metaKey) return;
        const k = e.key;
        let handled = true;
        if (k === 'ArrowRight' || k === ' ' || k === 'PageDown') { this.pause(); this.next(); }
        else if (k === 'ArrowLeft' || k === 'PageUp') { this.pause(); this.prev(); }
        else if (k === 'Home') { this.pause(); this.go(0); }
        else if (k === 'End') { this.pause(); this.go(STEPS.length - 1); }
        else if (k === 'p' || k === 'P') this.toggle();
        else if (k === 'Enter') this.replay();
        else handled = false;
        if (handled) { e.preventDefault(); e.stopPropagation(); }
      });
    }

    // restart the current step: #render restarts the live resize; also restart CSS animations
    replay() { this.pause(); this.go(this.#i, true); this.shadowRoot.getAnimations?.().forEach((a) => { a.cancel(); a.play(); }); }
    next() { this.go(this.#i + 1); }
    prev() { this.go(this.#i - 1); }

    go(n, silent = false) {
      n = Math.max(0, Math.min(STEPS.length - 1, n));
      const changed = n !== this.#i;
      this.#i = n;
      if (this.#ready) this.#render();
      if (changed && !silent) this.dispatchEvent(new CustomEvent('stepchange', { detail: { step: n }, bubbles: true }));
    }

    play() {
      if (this.#timer) return;
      if (this.#i === STEPS.length - 1) this.go(0);
      this.#timer = setInterval(() => (this.#i >= STEPS.length - 1 ? this.pause() : this.next()), 9000);
      this.$.play.textContent = '❚❚'; this.$.play.setAttribute('aria-label', 'Pause');
    }
    pause() {
      clearInterval(this.#timer); this.#timer = null;
      if (this.$) { this.$.play.textContent = '▶'; this.$.play.setAttribute('aria-label', 'Play'); }
    }
    toggle() { this.#timer ? this.pause() : this.play(); }

    #render() {
      const s = STEPS[this.#i], $ = this.$;
      const act = s.active ? new Set(s.active) : null;
      $.nodes.forEach((g) => {
        const id = g.dataset.id;
        g.classList.toggle('hot', !!act && act.has(id));
        g.classList.toggle('dim', !!act && !act.has(id));
      });
      const flows = new Set(s.flows);
      $.arrows.forEach((g) => {
        const id = g.dataset.id;
        g.classList.toggle('flow', flows.has(id));
        g.classList.toggle('dim', !!act && !flows.has(id));
      });
      const rows = new Set(s.rows);
      $.cmp.forEach((g) => g.classList.toggle('dim', !rows.has(g.dataset.row)));
      const focus = new Set(s.focus || []);
      $.regions.forEach((g) => g.classList.toggle('off', !focus.has(g.dataset.region)));
      $.svg.classList.toggle('bp', !!s.bp);
      $.badges.innerHTML = Object.entries(s.badges).map(([id, t]) => badgeSvg(id, t)).join('');
      $.tl.innerHTML = timelineSvg(s.tl);
      $.n.textContent = `${this.#i + 1}/${STEPS.length}`;
      $.t.textContent = s.title;
      $.p.innerHTML = s.html;
      $.live.textContent = `Step ${this.#i + 1} of ${STEPS.length}: ${s.title}. ${$.p.textContent}`;
      $.prev.disabled = this.#i === 0;
      $.next.disabled = this.#i === STEPS.length - 1;
      $.dots.forEach((d, i) => d.setAttribute('aria-current', i === this.#i ? 'step' : 'false'));

      this.#stopSim();
      if (s.live && !reduceMotion()) this.#startSim(!!s.bp);
      else this.#drawStatic(s);
    }

    // --- static picture for non-live steps (and for live steps under reduced motion)
    #drawStatic(s) {
      this.$.svg.classList.remove('frozen');
      this.$.resizeSub.textContent = '';
      this.$.layoutSub.textContent = '';
      this.$.screenSub.textContent = s.live ? 'new picture' : '';
      this.#drawDemo({ win: WIN.maxW, pic: WIN.maxW, staleTxt: 'screen up to date' });
    }

    #drawDemo({ win, pic, staleTxt, stale }) {
      const $ = this.$;
      $.frame.setAttribute('width', win);
      $.grip.setAttribute('x', WIN.x + win - 3);
      const shown = Math.min(win, pic);
      $.picbg.setAttribute('width', shown);
      $.titlebar.setAttribute('width', win);
      // the words are the same at any width; only where the lines break changes
      $.lines.forEach((l, i) => l.setAttribute('width', Math.max(0, Math.min(pic * LINE_FRACS[i], win) - 20)));
      $.gap.setAttribute('x', WIN.x + shown);
      $.gap.setAttribute('width', Math.max(0, win - shown));
      $.winLabel.textContent = `window ${Math.round(win)} px · picture laid out for ${Math.round(pic)} px`;
      $.staleTxt.textContent = staleTxt;
      $.staleTxt.classList.toggle('bad', !!stale);
    }

    // --- live simulation: the edge keeps moving; macOS drops the sizes in between while the
    //     main thread is busy, and hands over only the latest size when it is free
    #startSim(bp) {
      this.#sim = {
        last: performance.now(), t: 0, nextMove: 0, pending: null, merged: 0, delivered: 0,
        job: null, pic: WIN.minW, win: WIN.minW, presents: [],
      };
      const tick = (ts) => {
        const sim = this.#sim; if (!sim) return;
        const dt = Math.min(64, ts - sim.last); sim.last = ts; sim.t += dt;

        // drag: the OS moves the window frame right away
        sim.win = WIN.minW + (WIN.maxW - WIN.minW) * (0.5 - 0.5 * Math.cos(sim.t / 1400));
        while (sim.t >= sim.nextMove) {
          if (sim.pending !== null) sim.merged++;
          sim.pending = sim.win;
          sim.nextMove += FRAME_MS;
        }

        // main thread free → macOS delivers only the latest size. Phases end at their exact
        // times (not at the next animation frame), so a 74 ms layout doesn't round up to 5 frames.
        let free = sim.job ? null : sim.t;
        for (;;) {
          if (free !== null) {
            if (sim.pending === null) break;
            sim.delivered++;
            const crosses = bp && (sim.pic < BP) !== (sim.pending < BP);
            sim.job = { phase: 'layout', start: free, dur: crosses ? BP_LAYOUT_MS : LAYOUT_MS, n: sim.delivered, target: sim.pending, bp: crosses };
            sim.pending = null;
            free = null;
          }
          const job = sim.job, end = job.start + job.dur;
          if (sim.t < end) break;
          if (job.phase === 'layout') { job.phase = 'paint'; job.start = end; job.dur = PAINT_MS; }
          else { sim.pic = job.target; sim.presents.push(end); sim.job = null; free = end; }
        }
        sim.presents = sim.presents.filter((p) => p > sim.t - 1000);
        const fps = sim.t >= 1000 ? sim.presents.length : null;
        const slow = !!sim.job?.bp;
        this.$.svg.classList.toggle('frozen', slow);
        this.$.resizeSub.textContent = `${sim.delivered} delivered · ${fmt(sim.merged)} merged`;
        this.$.layoutSub.textContent = sim.job ? `resize #${sim.job.n} · ${sim.job.phase}` : '';
        this.$.screenSub.textContent = fps == null ? '' : `${fps} fps`;
        this.#drawDemo({
          win: sim.win, pic: sim.pic, stale: slow,
          staleTxt: slow ? 'crossing the breakpoint: old picture for ~0.7 s'
            : `picture ${Math.abs(Math.round(sim.win - sim.pic))} px behind the edge${fps == null ? '' : ` · ${fps} new pictures in the last second`}`,
        });
        this.#raf = requestAnimationFrame(tick);
      };
      this.#raf = requestAnimationFrame(tick);
    }
    #stopSim() { cancelAnimationFrame(this.#raf); this.#raf = 0; this.#sim = null; }

    // --- Reveal.js integration: follow fragments placed inside the element
    static bindReveal(deck) {
      const sync = () => {
        const slide = deck.getCurrentSlide?.();
        if (!slide) return;
        slide.querySelectorAll('good-resize-pipeline').forEach((el) => {
          el.keyboard = false;
          el.go(el.querySelectorAll('.fragment.visible').length);
        });
      };
      ['ready', 'slidechanged', 'fragmentshown', 'fragmenthidden'].forEach((ev) => deck.on(ev, sync));
      if (deck.isReady?.()) sync();
    }
  }

  customElements.define('good-resize-pipeline', GoodResizePipeline);
  window.GoodResizePipeline = GoodResizePipeline;
})();
