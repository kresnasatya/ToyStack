/*!
 * <bad-resize-pipeline> — interactive, keyboard-driven walkthrough of the slow
 * window-resize pipeline (commit d653b1a). Framework-free Web Component
 * (classic script, no imports).
 *
 * Usage:
 *   <script src="/rendering-engine/bad-resize-pipeline.js" defer></script>
 *   <bad-resize-pipeline>fallback content (image / text) for no-JS readers</bad-resize-pipeline>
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
 * Reveal.js: ResizePipeline.bindReveal(Reveal) — the component then follows
 *   the `.fragment` elements placed inside it (one fragment per step after 0).
 *
 * Theming: override any of --sp-bg, --sp-fg, --sp-muted, --sp-line, --sp-box,
 *   --sp-main, --sp-main-soft, --sp-raster, --sp-raster-soft, --sp-screen,
 *   --sp-bad, --sp-font, --sp-mono, --sp-font-size on the element.
 */
(() => {
  if (customElements.get('bad-resize-pipeline')) return;

  // ---------------------------------------------------------------- numbers (from the trace)
  const WORDS = 14775, MEASURES = 59107, FONTS = 23620, ITEMS = 14822;
  const PAINT_MS = 78, FRAME_MS = 1000 / 60;
  // [resize #, layout ms] measured for all 8 resizes (resize-flow-d653b1a-to-bbee952.md).
  const MEASURED = [[1, 1870], [2, 2329], [3, 3893], [4, 3469], [5, 3987], [6, 4460], [7, 4981], [8, 7178]];
  const BARS = [1, 3, 6, 8]; // shown as bars on the "slower each time" step
  const layoutMs = (k) => {
    k = Math.max(1, Math.min(8, k));
    for (let i = 1; i < MEASURED.length; i++) {
      const [k0, t0] = MEASURED[i - 1], [k1, t1] = MEASURED[i];
      if (k <= k1) return t0 + ((t1 - t0) * (k - k0)) / (k1 - k0);
    }
    return MEASURED[MEASURED.length - 1][1];
  };

  // ---------------------------------------------------------------- geometry
  const NODES = [
    { id: 'resize', x: 34,  y: 80, w: 164, h: 100, t: 'main',   title: 'Resize event',     sub: ['only 8 in ~29 s', ''], live: 1, step: 3 },
    { id: 'layout', x: 232, y: 80, w: 176, h: 100, t: 'main',   title: 'Layout',           sub: ['rebuild 14,775 words', '1.9–7.2 s, growing', ''], live: 2, step: 1 },
    { id: 'paint',  x: 450, y: 80, w: 170, h: 100, t: 'main',   title: 'Paint whole page', sub: ['~78 ms', '14,822 items'],                              step: 4 },
    { id: 'raster', x: 672, y: 80, w: 140, h: 100, t: 'raster', title: 'Raster + present', sub: ['pixels → screen'],                                         step: 5 },
    { id: 'screen', x: 852, y: 80, w: 90,  h: 100, t: 'screen', title: 'Screen',           sub: [''],                                                     step: 5 },
  ];
  const ARROWS = {
    'a-ev':     [[198, 130], [232, 130]],
    'a-lay':    [[408, 130], [450, 130]],
    'a-paint':  [[620, 130], [672, 130]],
    'a-screen': [[812, 130], [852, 130]],
  };
  const BADGE_POS = {
    resize: [116, 56], layout: [320, 56], paint: [535, 56], raster: [742, 56], screen: [897, 56],
  };

  // ---------------------------------------------------------------- timelines
  const X0 = 80, WD = 860;

  // 8 resizes over the drag: layout → paint → raster, one after another
  const drag = (() => {
    let t = 0; const main = [], raster = [], delivered = [];
    for (let k = 1; k <= 8; k++) {
      const d = layoutMs(k);
      delivered.push(t);
      main.push({ s: t, e: t + d, l: (d / 1000).toFixed(1), k: 'layout' });
      main.push({ s: t + d, e: t + d + PAINT_MS, l: '', k: 'paint' });
      raster.push({ s: t + d + PAINT_MS, e: t + d + PAINT_MS + 120, l: '', k: 'raster' });
      t += d + PAINT_MS + 40;
    }
    return {
      title: '~29 s of dragging: 8 resizes reach the engine',
      note: 'seconds per layout · all 8 measured',
      T: 36000, axis: true, axisStep: 5000, reveal: 3, labels: ['main', 'raster', 'resize'],
      main, raster, band: { s: 0, e: 29000, l: '' },
      delivered,
      extras: `<text class="tl-note strong" x="${X0}" y="546">grey = edge moving for ~29 s, macOS drops the sizes in between · ● = latest size delivered when the main thread is free</text>`,
    };
  })();

  // "same work, more time": the four measured resizes as bars
  const slowerSvg = (() => {
    const T = 8000, x = (t) => X0 + (t / T) * WD;
    let s = '';
    MEASURED.filter(([k]) => BARS.includes(k)).forEach(([k, ms], i) => {
      const us = ((ms * 1000) / WORDS).toFixed(0);
      const y = 424 + i * 30, w = x(ms) - X0;
      const ord = k === 1 ? '1st' : k === 3 ? '3rd' : `${k}th`;
      s += `<text class="tl-row" x="72" y="${y + 16}" text-anchor="end">${ord}</text>` +
        `<rect class="blk m k-layout grow" style="--d:${i * 0.45}s;animation-duration:${(0.3 + ms / 4000).toFixed(2)}s" x="${X0}" y="${y}" width="${w}" height="22" rx="3"/>` +
        `<g class="fade" style="--d:${(i * 0.45 + 0.3 + ms / 4000).toFixed(2)}s">` +
        `<text class="blk-label" x="${X0 + 10}" y="${y + 16}">14,775 words · ${(ms / 1000).toFixed(2)} s</text>` +
        `<text class="tl-note strong" x="${X0 + w + 8}" y="${y + 16}">${us} µs per word</text></g>`;
    });
    for (let t = 0; t <= T; t += 1000) {
      s += `<line class="axis" x1="${x(t)}" y1="552" x2="${x(t)}" y2="557"/>` +
        `<text class="tl-note" x="${x(t)}" y="572" text-anchor="${t === 0 ? 'start' : t === T ? 'end' : 'middle'}">${t === 0 ? '0' : t / 1000 + ' s'}</text>`;
    }
    return s + `<line class="axis" x1="${X0}" y1="552" x2="${X0 + WD}" y2="552"/>`;
  })();

  // ---------------------------------------------------------------- steps
  const STALE = { pic: 280, lay: 0.5, left: WORDS * 3, stale: true };
  const STEPS = [
    {
      title: 'The resize pipeline',
      html: 'Four steps on two threads, then the screen. Resize event, layout and paint (orange) run on the <b>main thread</b>; raster + present (blue) has <b>its own thread</b>. The test: open a long page (1,773 blocks of text), then drag the window edge narrower and wider. Engine version: commit <code>d653b1a</code>.',
      active: null, flows: [], badges: {}, demo: {}, queue: 0,
      tl: { title: 'Main thread over time', custom: '<text class="tl-empty" x="480" y="480" text-anchor="middle">Press → to follow a resize through the pipeline</text>' },
    },
    {
      title: 'Layout rebuilds every word, even though no word changed',
      html: '<b>It starts here:</b> on every resize, layout throws away all <b>14,775 word boxes</b> (one per word: text, font, size, position) and builds them again: <b>23,620</b> font lookups and <b>59,107</b> text measurements. But a wider window changes no word, only <b>where lines break</b>. One layout: <b>1.9 to 7.2 s</b>, against a 16 ms frame.',
      active: ['layout'], flows: [], badges: { layout: '14,775 words · 1.9–7.2 s' }, live: true,
      tl: {
        title: 'One layout vs one frame', note: 'to scale', T: 2400, reveal: 0, growDur: 1.8, axis: true, labels: ['main', 'raster', '60 Hz'],
        main: [{ s: 0, e: 1870, l: 'Layout #1 · 1.87 s · all 14,775 word boxes rebuilt', k: 'layout' }], raster: [],
        extras: `<rect class="budget" x="${X0}" y="510" width="${(16 / 2400) * WD}" height="16" rx="1"/>` +
          `<text class="tl-note strong" x="${X0 + 14}" y="523">← one 60 Hz frame is ~16 ms · one layout = 110 to 430 frames</text>`,
      },
    },
    {
      title: 'Resizes keep getting slower',
      html: '<b>And it gets worse.</b> Every resize rebuilds the same 14,775 words, yet the 1st takes <b>1.9 s</b> and the 8th <b>7.2 s</b>. Same work, more time: <b>something piles up</b>. Old words <b>stay on the invalidations list</b> (the fields layout must mark dirty when a value changes). More on that list in a moment.',
      active: ['layout'], flows: [], badges: { layout: 'old words pile up' }, queue: 8,
      demo: { pic: 280, lay: 1, left: WORDS * 7, stale: true, staleTxt: 'screen showing the old picture' },
      tl: { title: 'Same 14,775 words rebuilt every time', note: 'measured in the trace', custom: slowerSvg },
    },
    {
      title: 'Only a few resize events arrive',
      html: '<b>So you drag, and nothing happens.</b> macOS sends each new size to the <b>main thread</b>, but it is stuck in layout for seconds. macOS doesn\'t queue them: it <b>drops the sizes in between</b> (red dots) and keeps only the newest. In <b>~29 s</b> of dragging, only <b>8 sizes</b> reach the engine.',
      active: ['resize', 'layout'], flows: ['a-ev'], badges: { resize: '8 events in ~29 s' }, live: true,
      tl: drag,
    },
    {
      title: 'Paint redoes the whole page too',
      html: '<b>Then paint redoes the whole page too.</b> It turns the boxes into drawing instructions, one per word plus backgrounds and borders: <b>14,822</b> in all, though you only see one window\'s worth. <b>~78 ms</b>, about <b>5×</b> the 16 ms budget.',
      active: ['paint'], flows: ['a-lay'], badges: { paint: '14,822 instructions · ~78 ms' }, pulse: ['paint'], queue: 8,
      demo: { pic: 280, lay: 1, paint: 0.6, left: WORDS, stale: true, staleTxt: 'screen showing the old picture' },
      tl: {
        title: 'One paint vs one frame', note: 'to scale', T: 100, reveal: 0, growDur: 0.8, axis: true, axisStep: 20, labels: ['main', 'raster', '60 Hz'],
        main: [{ s: 0, e: PAINT_MS, l: 'Paint · ~78 ms · 14,822 drawing instructions', k: 'paint' }], raster: [],
        extras: `<rect class="budget" x="${X0}" y="510" width="${(16 / 100) * WD}" height="16" rx="2"/>` +
          `<text class="blk-label" x="${X0 + (8 / 100) * WD}" y="522" text-anchor="middle">16 ms</text>` +
          `<text class="tl-note strong" x="${X0 + 16 + (16 / 100) * WD}" y="523">← one 60 Hz frame · paint alone is ~5× over budget</text>`,
      },
    },
    {
      title: 'Raster and the screen sit waiting',
      html: '<b>The other thread can\'t help.</b> Raster (drawing instructions → pixels) and present run on their own thread, but have <b>nothing new to draw</b> until the main thread finishes layout and paint. So the screen <b>repeats the old picture</b>, 60 times a second.',
      active: ['raster', 'screen'], flows: ['a-paint', 'a-screen'], badges: { raster: 'nothing to draw yet', screen: 'old picture' },
      live: true, freeze: true,
      tl: {
        title: 'One resize', note: 'schematic · each mark is one 60 Hz frame', T: 1000, reveal: 2.5, labels: ['main', 'raster', 'screen'],
        main: [{ s: 0, e: 850, l: 'Layout (seconds)', k: 'layout' }, { s: 850, e: 900, l: '', k: 'paint' }],
        raster: [{ s: 900, e: 930, l: '', k: 'raster' }], frames: 930,
        extras: `<text class="tl-note bad" x="${X0 + 0.45 * WD}" y="546" text-anchor="middle">old picture repeated, frame after frame</text>` +
          `<text class="tl-note strong" x="${X0 + 0.93 * WD}" y="546" text-anchor="middle">new frame</text>`,
      },
    },
    {
      title: 'In short',
      html: '<b>One thread redoes everything, every time.</b> Each resize rebuilds every word, paints the whole page, and leaves its old words on the invalidations list, so the next one is slower. Result: a new picture about once every <b>4 s</b> (0.24 fps).',
      active: null, flows: [], freeze: true, live: true,
      badges: { resize: '8 in ~29 s', layout: 'rebuilds every word', paint: '~78 ms', screen: 'old picture' },
      tl: { ...drag, title: 'Result: few resizes, each slower than the last' },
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
      const live = n.live === i;
      const attr = n.id === 'screen' ? ' data-screen-sub' : live ? ' data-live-sub' : '';
      s += `<text class="sub"${attr} x="${n.x + n.w / 2}" y="${ty + 20 + i * 16}" text-anchor="middle">${line}</text>`;
    });
    // sizes macOS has dropped since the last one it delivered
    if (n.id === 'resize') {
      for (let i = 0; i < 8; i++) s += `<circle class="qdot" cx="${n.x + n.w / 2 - 35 + i * 10}" cy="${n.y + 86}" r="3.5"/>`;
    }
    return s + '</g>';
  }

  function badgeSvg(id, text) {
    const [cx, cy] = BADGE_POS[id];
    const w = text.length * 6.7 + 18;
    return `<g class="badge"><rect x="${cx - w / 2}" y="${cy - 11}" width="${w}" height="22" rx="11"/>` +
      `<text x="${cx}" y="${cy + 4}" text-anchor="middle">${esc(text)}</text></g>`;
  }

  function timelineSvg(spec) {
    const x = (t) => X0 + (t / spec.T) * WD;
    let s = `<text class="tl-title" x="20" y="410">${esc(spec.title)}</text>` +
      `<text class="tl-note" x="940" y="410" text-anchor="end">${esc(spec.note || '')}</text>`;
    if (spec.custom) return s + spec.custom;

    const labels = spec.labels || ['main', 'raster', 'resize'];
    [425, 466, 507].forEach((y, i) => { s += `<text class="tl-row" x="72" y="${y + (i === 2 ? 13 : 21)}" text-anchor="end">${labels[i]}</text>`; });
    s += `<rect class="lane-bg" x="${X0}" y="425" width="${WD}" height="33" rx="4"/>` +
         `<rect class="lane-bg" x="${X0}" y="466" width="${WD}" height="33" rx="4"/>`;

    // reveal: blocks grow in time order, over `reveal` seconds (in step with the frames below)
    const rv = spec.reveal != null;
    const at = (t) => (rv ? (t / spec.T) * spec.reveal : 0);
    const delay = (d, dur) => (rv ? ` style="--d:${d.toFixed(2)}s${dur ? `;animation-duration:${dur.toFixed(2)}s` : ''}"` : '');
    const blocks = (list, y, cls) => list.forEach((b) => {
      const bx = x(b.s), bw = Math.max(1.5, x(b.e) - bx);
      const d = at(b.s), dur = spec.growDur ?? Math.max(0.35, at(b.e) - d);
      s += `<rect class="blk ${cls} k-${b.k}${rv ? ' grow' : ''}"${delay(d, dur)} x="${bx}" y="${y}" width="${bw}" height="33" rx="3"/>`;
      if (b.l && bw > b.l.length * 6.4 + 10) {
        s += `<text class="blk-label${rv ? ' fade' : ''}"${delay(d + dur)} x="${bx + bw / 2}" y="${y + 21}" text-anchor="middle">${esc(b.l)}</text>`;
      }
    });
    blocks(spec.main || [], 425, 'm');
    blocks(spec.raster || [], 466, 'r');

    if (spec.frames != null) {
      for (let t = 0; t < spec.T; t += FRAME_MS) {
        const fresh = t >= spec.frames;
        s += `<rect class="frm${fresh ? ' new' : ''}${rv ? ' fade' : ''}"${delay(at(t), 0.15)} x="${x(t) + 1}" y="508" width="${Math.max(2, x(FRAME_MS) - X0 - 3)}" height="16" rx="1.5"/>`;
      }
    }
    if (spec.band) {
      const b = spec.band;
      s += `<rect class="band" x="${x(b.s)}" y="508" width="${x(b.e) - x(b.s)}" height="16" rx="3"/>` +
           (b.l ? `<text class="band-label" x="${(x(b.s) + x(b.e)) / 2}" y="520" text-anchor="middle">${esc(b.l)}</text>` : '');
    }
    (spec.delivered || []).forEach((t) => { s += `<circle class="tick${rv ? ' fade' : ''}"${delay(at(t))} cx="${x(t) + 4}" cy="516" r="4.5"/>`; });
    if (spec.extras) s += spec.extras;

    if (spec.axis) {
      const stepMs = spec.axisStep || (spec.T > 1000 ? 500 : 250);
      for (let t = 0; t <= spec.T + 1e-9; t += stepMs) {
        const label = t === 0 ? '0' : spec.T >= 2000 ? (t % 1000 === 0 ? `${t / 1000} s` : `${(t / 1000).toFixed(1)} s`) : `${t} ms`;
        const anchor = t === 0 ? 'start' : x(t) > X0 + WD - 20 ? 'end' : 'middle';
        s += `<line class="axis" x1="${x(t)}" y1="552" x2="${x(t)}" y2="557"/>` +
             `<text class="tl-note" x="${x(t)}" y="572" text-anchor="${anchor}">${label}</text>`;
      }
      s += `<line class="axis" x1="${X0}" y1="552" x2="${X0 + WD}" y2="552"/>`;
    }
    return s;
  }

  // "Window vs picture" panel + "work for this resize" meters, drawn under the nodes
  const WIN = { x: 40, y: 268, maxW: 400, minW: 220, h: 92 };
  const METER = { x: 500, w: 430 };
  const METERS = [
    ['lay', 'Word boxes rebuilt', WORDS],
    ['meas', 'Text measured', MEASURES],
    ['font', 'Font lookups', FONTS],
    ['paint', 'Paint items', ITEMS],
  ];
  function demoSvg() {
    let lines = '';
    for (let i = 0; i < 5; i++) lines += `<rect class="txt" x="${WIN.x + 10}" y="${WIN.y + 24 + i * 12}" height="6" rx="3"/>`;
    let meters = '';
    METERS.forEach(([id, label, total], i) => {
      const y = 274 + i * 26;
      meters += `<text class="t" x="${METER.x}" y="${y}">${label}</text>` +
        `<text class="t mono" x="${METER.x + METER.w}" y="${y}" text-anchor="end" data-m-txt="${id}">0 / ${fmt(total)}</text>` +
        `<rect class="track" x="${METER.x}" y="${y + 5}" width="${METER.w}" height="8" rx="4"/>` +
        `<rect class="meter${id === 'paint' ? ' m-paint' : ''}" data-m="${id}" x="${METER.x}" y="${y + 5}" width="0" height="8" rx="4"/>`;
    });
    return `<g class="demo">
      <text class="t strong" x="34" y="252">Window vs. picture on screen</text>
      <text class="t" x="460" y="252" text-anchor="end" data-win-label></text>
      <rect class="desk" x="30" y="262" width="430" height="104" rx="8"/>
      <rect class="gapfill" x="${WIN.x}" y="${WIN.y}" width="0" height="${WIN.h}"/>
      <rect class="picbg" x="${WIN.x}" y="${WIN.y}" width="${WIN.maxW}" height="${WIN.h}" rx="3"/>
      <rect class="titlebar" x="${WIN.x}" y="${WIN.y}" width="${WIN.maxW}" height="12" rx="3"/>${lines}
      <rect class="winframe" x="${WIN.x}" y="${WIN.y}" width="${WIN.maxW}" height="${WIN.h}" rx="3"/>
      <rect class="grip" x="${WIN.x + WIN.maxW - 3}" y="${WIN.y + WIN.h / 2 - 16}" width="6" height="32" rx="3"/>
      <text class="t" x="34" y="386" data-stale-txt></text>

      <text class="t strong" x="${METER.x}" y="252">Main thread work for one resize</text>
      ${meters}
      <text class="t" x="${METER.x}" y="386" data-left-txt></text>
    </g>`;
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
  .node .sub[data-live-sub] { fill: var(--_bad); font-weight: 600; }
  .node.hot .box { stroke-width: 3.5; }
  .node.dim { opacity: .28; }
  .node:hover .box { stroke-width: 3; }

  .arrow { transition: opacity .35s; }
  .arrow path { fill: none; stroke: var(--_line); stroke-width: 2.2; }
  .arrow polygon { fill: var(--_line); }
  .arrow.dim { opacity: .3; }
  .arrow.flow path { stroke: var(--_fg); stroke-dasharray: 6 5; animation: flow .5s linear infinite; }
  .arrow.flow polygon { fill: var(--_fg); }
  .frozen .arrow[data-id="a-ev"] path, .frozen .arrow[data-id="a-lay"] path { stroke: var(--_bad); stroke-dasharray: 6 5; animation: flow .35s linear infinite; }
  .frozen .arrow[data-id="a-ev"] polygon, .frozen .arrow[data-id="a-lay"] polygon { fill: var(--_bad); }
  @keyframes flow { to { stroke-dashoffset: -11; } }

  .qdot { fill: var(--_bad); opacity: 0; transition: opacity .2s; }
  .qdot.on { opacity: 1; }
  .node.pulse-node .box { animation: pulse .6s ease-in-out infinite; }
  @keyframes pulse { 50% { stroke-width: 6; stroke-opacity: .55; } }
  .grow { transform-box: fill-box; transform-origin: left center;
          animation: grow .6s cubic-bezier(.2, .7, .3, 1) both; animation-delay: var(--d, 0s); }
  @keyframes grow { from { transform: scaleX(0); } }
  .fade { animation: fade .3s ease-out both; animation-delay: var(--d, 0s); }
  @keyframes fade { from { opacity: 0; } }

  .badge rect { fill: var(--_bad); }
  .badge text { fill: #fff; font-size: 12px; font-weight: 600; }

  .freeze-overlay { opacity: 0; transition: opacity .12s; pointer-events: none; }
  .freeze-overlay rect { fill: var(--_bad); fill-opacity: .12; stroke: var(--_bad); stroke-width: 2.5; }
  .freeze-overlay text { fill: var(--_bad); font-size: 13px; font-weight: 800; letter-spacing: .06em; }
  .frozen .freeze-overlay { opacity: 1; }
  .frozen .node.screen .box { stroke: var(--_bad); fill: color-mix(in srgb, var(--_bad) 14%, var(--_box)); }
  .frozen [data-screen-sub] { fill: var(--_bad); font-weight: 700; }

  .demo .t { font-size: 12px; fill: var(--_muted); }
  .demo .t.strong { font-weight: 700; fill: var(--_fg); }
  .demo .t.mono { font-family: var(--sp-mono, ui-monospace, "SF Mono", Menlo, monospace); font-variant-numeric: tabular-nums; }
  .demo .t.bad { fill: var(--_bad); font-weight: 700; }
  .desk { fill: color-mix(in srgb, var(--_fg) 4%, transparent); stroke: var(--_line); stroke-dasharray: 5 4; }
  .picbg { fill: var(--_box); }
  .titlebar { fill: color-mix(in srgb, var(--_fg) 12%, var(--_box)); }
  .txt { fill: color-mix(in srgb, var(--_fg) 22%, var(--_box)); }
  .gapfill { fill: color-mix(in srgb, var(--_bad) 16%, transparent); }
  .winframe { fill: none; stroke: var(--_fg); stroke-width: 2; }
  .grip { fill: var(--_fg); }
  .track { fill: color-mix(in srgb, var(--_fg) 8%, transparent); }
  .meter { fill: var(--_main); }
  .meter.m-paint { fill: color-mix(in srgb, var(--_main) 60%, var(--_fg)); }

  .tl-title { font-size: 13px; font-weight: 700; }
  .tl-note { font-size: 11.5px; fill: var(--_muted); }
  .tl-note.strong { fill: var(--_fg); font-weight: 600; }
  .tl-note.bad { fill: var(--_bad); font-weight: 600; }
  .tl-row { font-size: 12px; fill: var(--_muted); }
  .tl-empty { font-size: 15px; fill: var(--_muted); }
  .lane-bg { fill: color-mix(in srgb, var(--_fg) 5%, transparent); }
  .blk.m { fill: var(--_main); } .blk.r { fill: var(--_raster); }
  .blk.k-paint { fill: color-mix(in srgb, var(--_main) 60%, var(--_fg)); }
  .blk-label { font-size: 12px; font-weight: 600; fill: #fff !important; }
  .band { fill: color-mix(in srgb, var(--_fg) 10%, transparent); }
  .band-label { font-size: 11px; fill: var(--_muted) !important; }
  .tick { fill: var(--_fg); stroke: var(--_bg); stroke-width: 1.5; }
  .frm { fill: color-mix(in srgb, var(--_bad) 45%, transparent); } .frm.new { fill: var(--_screen); }
  .axis { stroke: var(--_line); }
  .budget { fill: var(--_screen); }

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
    .arrow.flow path, .frozen .arrow path, .pulse-node .box, .grow, .fade { animation: none !important; }
    * { transition: none !important; }
  }`;

  // ---------------------------------------------------------------- element
  const reduceMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const LINE_FRACS = [0.92, 0.78, 0.95, 0.6, 0.85];

  class ResizePipeline extends HTMLElement {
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
      if (!this.hasAttribute('aria-label')) this.setAttribute('aria-label', 'Slow resize pipeline walkthrough. Use left and right arrow keys to step, Enter to replay a step.');

      const root = this.attachShadow({ mode: 'open' });
      root.innerHTML = `<style>${CSS}</style><div class="frame">
      <svg viewBox="0 0 960 580" role="img" aria-hidden="true">
        <rect class="lane main" x="20" y="10" width="620" height="195" rx="12"/>
        <text class="lane-label main" x="34" y="32">MAIN THREAD</text>
        <rect class="lane raster" x="656" y="10" width="172" height="195" rx="12"/>
        <text class="lane-label raster" x="742" y="32" text-anchor="middle">other thread</text>
        <g class="freeze-overlay">
          <rect x="20" y="10" width="620" height="195" rx="12"/>
          <text x="626" y="32" text-anchor="end">MAIN THREAD BUSY FOR SECONDS</text>
        </g>
        ${Object.entries(ARROWS).map(([id, p]) => arrowSvg(id, p)).join('')}
        ${NODES.map(nodeSvg).join('')}
        ${demoSvg()}
        <g class="badges"></g>
        <g class="tl"></g>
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
      this.$ = {
        svg: $('svg'), badges: $('.badges'), tl: $('.tl'), n: $('.cap .n'), t: $('.cap .t'), p: $('.cap p'),
        live: $('.sr'), play: $('[data-act=play]'), prev: $('[data-act=prev]'), next: $('[data-act=next]'),
        dots: $$('.dots button'), nodes: $$('.node'), arrows: $$('.arrow'),
        qdots: $$('.qdot'), screenSub: $('[data-screen-sub]'), resizeSub: liveSubs[0], layoutSub: liveSubs[1],
        frame: $('.winframe'), grip: $('.grip'), gap: $('.gapfill'),
        picbg: $('.picbg'), titlebar: $('.titlebar'), lines: $$('.txt'), winLabel: $('[data-win-label]'),
        meters: Object.fromEntries(METERS.map(([id]) => [id, $(`[data-m="${id}"]`)])),
        meterTxt: Object.fromEntries(METERS.map(([id]) => [id, $(`[data-m-txt="${id}"]`)])),
        staleTxt: $('[data-stale-txt]'), leftTxt: $('[data-left-txt]'),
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
      this.#timer = setInterval(() => (this.#i >= STEPS.length - 1 ? this.pause() : this.next()), 7000);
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
        g.classList.toggle('pulse-node', !!s.pulse?.includes(id));
      });
      const flows = new Set(s.flows);
      $.arrows.forEach((g) => {
        const id = g.dataset.id;
        g.classList.toggle('flow', flows.has(id));
        g.classList.toggle('dim', !!act && !flows.has(id) && !s.freeze);
      });
      $.badges.innerHTML = Object.entries(s.badges).map(([id, t]) => badgeSvg(id, t)).join('');
      $.tl.innerHTML = timelineSvg(s.tl);
      $.n.textContent = `${this.#i + 1}/${STEPS.length}`;
      $.t.textContent = s.title;
      $.p.innerHTML = s.html;
      $.live.textContent = `Step ${this.#i + 1} of ${STEPS.length}: ${s.title}. ${$.p.textContent}`;
      $.prev.disabled = this.#i === 0;
      $.next.disabled = this.#i === STEPS.length - 1;
      $.dots.forEach((d, i) => d.setAttribute('aria-current', i === this.#i ? 'step' : 'false'));

      this.#setQueue(s.queue || 0);
      this.#stopSim();
      if (s.live && !reduceMotion()) this.#startSim();
      else this.#drawStatic(s);
    }

    // --- static picture for non-live steps (and for live steps under reduced motion)
    #drawStatic(s) {
      const d = { win: WIN.maxW, pic: WIN.maxW, lay: 0, paint: 0, left: 0, stale: false, ...(s.live ? STALE : s.demo) };
      if (s.live) this.#setQueue(8);
      this.#setFrozen(!!s.freeze);
      this.$.resizeSub.textContent = '';
      this.$.layoutSub.textContent = '';
      this.#drawDemo({ ...d, staleTxt: d.staleTxt || (d.stale ? 'screen showing the old picture' : 'screen up to date') });
    }

    #setQueue(n) { this.$.qdots.forEach((d, i) => d.classList.toggle('on', i < n)); }
    #setFrozen(on) {
      const s = STEPS[this.#i];
      this.$.svg.classList.toggle('frozen', on && !!s.freeze);
      this.$.screenSub.textContent = s.freeze ? (on ? 'old picture' : 'new frame') : '';
    }

    #drawDemo({ win, pic, lay, paint, left, staleTxt, stale }) {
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
      const prog = { lay, meas: lay, font: lay, paint };
      METERS.forEach(([id, , total]) => {
        $.meters[id].setAttribute('width', METER.w * prog[id]);
        $.meterTxt[id].textContent = `${fmt(total * prog[id])} / ${fmt(total)}`;
      });
      $.staleTxt.textContent = staleTxt;
      $.staleTxt.classList.toggle('bad', !!stale);
      $.leftTxt.textContent = `old words left on the invalidations list: ${fmt(left)}`;
      $.leftTxt.classList.toggle('bad', left > 0);
    }

    // --- live simulation: the edge keeps moving; macOS drops the sizes in between while the
    //     main thread is busy, and hands over only the latest size when it is free
    #startSim() {
      this.#sim = {
        last: performance.now(), t: 0, nextMove: 0, pending: null, merged: 0, dropped: 0, delivered: 0, done: 0,
        job: null, pic: WIN.minW, win: WIN.minW, presentedAt: 0,
      };
      const tick = (ts) => {
        const sim = this.#sim; if (!sim) return;
        const dt = Math.min(64, ts - sim.last); sim.last = ts; sim.t += dt;

        // drag: the OS moves the window frame right away
        sim.win = WIN.minW + (WIN.maxW - WIN.minW) * (0.5 - 0.5 * Math.cos(sim.t / 1400));
        while (sim.t >= sim.nextMove) {
          if (sim.pending !== null) { sim.merged++; sim.dropped++; }
          sim.pending = sim.win;
          sim.nextMove += FRAME_MS;
        }

        // main thread free → macOS delivers only the latest size
        if (!sim.job && sim.pending !== null) {
          sim.delivered++; sim.dropped = 0;
          sim.job = { phase: 'layout', start: sim.t, dur: layoutMs(sim.delivered), n: sim.delivered, target: sim.pending };
          sim.pending = null;
        }
        let lay = 0, paint = 0;
        const job = sim.job;
        if (job) {
          const p = (sim.t - job.start) / job.dur;
          if (job.phase === 'layout') {
            lay = Math.min(1, p);
            if (p >= 1) { job.phase = 'paint'; job.start = sim.t; job.dur = PAINT_MS; lay = 1; }
          } else {
            lay = 1; paint = Math.min(1, p);
            if (p >= 1) { sim.pic = job.target; sim.presentedAt = sim.t; sim.done++; sim.job = null; }
          }
        }
        const busy = !!sim.job;
        const age = sim.t - sim.presentedAt;
        this.#setFrozen(busy);
        this.$.resizeSub.textContent = `${sim.delivered} sent · ${fmt(sim.merged)} dropped`;
        this.#setQueue(Math.min(8, Math.ceil(sim.dropped / 12)));
        this.$.layoutSub.textContent = job ? `layout #${job.n} · ${(job.dur / 1000).toFixed(1)} s` : '';
        this.#drawDemo({
          win: sim.win, pic: sim.pic, lay, paint, left: WORDS * sim.done, stale: busy,
          staleTxt: busy ? `old picture for ${(age / 1000).toFixed(1)} s · ${fmt(age / FRAME_MS)} frames missed` : 'new frame on screen',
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
        slide.querySelectorAll('bad-resize-pipeline').forEach((el) => {
          el.keyboard = false;
          el.go(el.querySelectorAll('.fragment.visible').length);
        });
      };
      ['ready', 'slidechanged', 'fragmentshown', 'fragmenthidden'].forEach((ev) => deck.on(ev, sync));
      if (deck.isReady?.()) sync();
    }
  }

  customElements.define('bad-resize-pipeline', ResizePipeline);
  window.ResizePipeline = ResizePipeline;
})();
