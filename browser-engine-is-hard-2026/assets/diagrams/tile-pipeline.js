/*
 * <tile-pipeline>: an interactive walkthrough of the fixed scroll pipeline.
 *
 *   <script src="/demos/tile-pipeline.js" defer></script>
 *   <tile-pipeline></tile-pipeline>
 *
 * Keys (when focused): → / Space / PageDown next · ← / PageUp previous · Home / End · P play/pause · Enter replay
 * Attributes: step, controls="none", theme="light|dark",
 *   width="720px" height="80vh" (any CSS lengths; the whole component shrinks to fit)
 * Reveal.js: TilePipeline.bindReveal(Reveal), with one empty .fragment per step after the first.
 */
(() => {
  if (customElements.get('tile-pipeline')) return;

  // ----------------------------------------------------------------- layout
  const LANES = [
    { id: 'main',    y: 10,  h: 110, label: 'MAIN THREAD' },
    { id: 'comp',    y: 130, h: 110, label: 'browser.compositor queue' },
    { id: 'workers', y: 250, h: 110, label: 'browser.raster.workers' },
    { id: 'present', y: 370, h: 100, label: 'browser.present queue' },
  ];
  const NODES = [
    { id: 'tab',    x: 20,  y: 36,  w: 150, h: 76, t: 'main',    title: 'BrowserTab',       sub: 'style · layout · paint', step: 1 },
    { id: 'sched',  x: 200, y: 156, w: 150, h: 76, t: 'comp',    title: 'RasterScheduler',  sub: 'plan which tiles',       step: 3, tiles: 'plan' },
    { id: 'pool',   x: 380, y: 270, w: 170, h: 84, t: 'workers', title: 'RasterWorkerPool', sub: '4 workers raster tiles',  step: 4, workers: true },
    { id: 'store',  x: 580, y: 156, w: 150, h: 76, t: 'comp',    title: 'Install tiles',    sub: 'into TileStore cache',   step: 5, tiles: 'store' },
    { id: 'browser',x: 760, y: 36,  w: 150, h: 76, t: 'main',    title: 'Browser',          sub: 'build PresentedFrame',   step: 6 },
    { id: 'pres',   x: 760, y: 392, w: 150, h: 70, t: 'present', title: 'ContentPresenter', sub: 'update layers, commit',  step: 7 },
    { id: 'screen', x: 580, y: 392, w: 150, h: 70, t: 'screen',  title: 'Screen',           sub: '',                       step: 7 },
  ];
  const ARROWS = {
    'a-commit': [[95, 112], [95, 194], [200, 194]],
    'a-sched':  [[275, 232], [275, 312], [380, 312]],
    'a-work':   [[550, 312], [655, 312], [655, 232]],
    'a-out':    [[730, 194], [835, 194], [835, 112]],
    'a-pf':     [[910, 74], [942, 74], [942, 427], [910, 427]],
    'a-screen': [[760, 427], [730, 427]],
  };
  const PLANNED = [1, 2, 3, 4, 5]; // which of the 8 tiles the scheduler picks (illustrative)

  // Schematic one-frame timeline (0..100 units). Lane order matches LANES.
  const TL = { x0: 190, x1: 930, y: 500, row: 24 };
  const TL_BLOCKS = [
    { lane: 0, node: 'tab',     a: 0,  b: 28, label: 'style · layout · paint' },
    { lane: 0, node: 'browser', a: 66, b: 76, label: '' },
    { lane: 1, node: 'sched',   a: 28, b: 34, label: '' },
    { lane: 1, node: 'store',   a: 58, b: 66, label: '' },
    { lane: 2, node: 'pool',    a: 34, b: 55, sub: 0 }, { lane: 2, node: 'pool', a: 35, b: 58, sub: 1 },
    { lane: 2, node: 'pool',    a: 34, b: 52, sub: 2 }, { lane: 2, node: 'pool', a: 36, b: 57, sub: 3 },
    { lane: 3, node: 'pres',    a: 76, b: 88, label: 'commit' },
  ];

  // ------------------------------------------------------------------ steps
  const ALL = NODES.map((n) => n.id);
  const STEPS = [
    {
      title: 'The fixed scroll pipeline',
      html: 'After the fix, the work is split across four lanes: the <b>main thread</b>, the <b>compositor</b> queue, the <b>raster workers</b>, and the <b>present</b> queue. Only <b>BrowserTab</b> and <b>Browser</b> run on the main thread. Drawing tiles and putting them on screen happen somewhere else.',
      active: ALL, flows: [],
    },
    {
      title: 'BrowserTab: style · layout · paint',
      html: '<b>BrowserTab</b> runs style, layout and paint on the main thread. It packs the result into a <code>FrameCommit</code>: the <code>CommitData</code> you just saw, renamed, with its 3 groups: scroll, paint and theme.',
      active: ['tab'], flows: [],
    },
    {
      title: 'The FrameCommit leaves the main thread',
      html: 'The <code>FrameCommit</code> goes to the <code>browser.compositor</code> queue. The main thread has nothing to do until the tiles are ready, so it is free to handle your next scroll.',
      active: ['tab', 'sched'], flows: ['a-commit'], gap: true,
    },
    {
      title: 'RasterScheduler plans which tiles',
      html: '<b>RasterScheduler</b> cuts the page into 128×128 tiles and picks the ones in the <b>raster window</b>: what you see, plus a margin above and below. Tiles already in the <b>TileStore</b> are skipped. Only the missing ones go to the workers, nearest to the screen first.',
      active: ['sched'], flows: [], gap: true,
    },
    {
      title: '4 workers draw tiles at the same time',
      html: '<b>RasterWorkerPool</b> draws the missing tiles into pixels on 4 workers in parallel, on <code>browser.raster.workers</code>. Before the fix, all the drawing happened on the main thread (<code>ImageRenderer</code> and <code>Canvas</code>).',
      active: ['pool'], flows: ['a-sched'], gap: true,
    },
    {
      title: 'Install tiles into the TileStore cache',
      html: 'Back on the compositor queue, the new tiles are installed into the <b>TileStore</b> cache. A <code>RasterOutput</code> goes back to the main thread: the list of layers and which tiles each one uses.',
      active: ['store'], flows: ['a-work'], gap: true,
    },
    {
      title: 'Browser builds the PresentedFrame',
      html: 'On the main thread, <b>Browser</b> builds a small <code>PresentedFrame</code> from the <code>RasterOutput</code>. It describes what the screen should show, but carries no pixels: the tiles are already drawn and waiting in the cache.',
      active: ['browser'], flows: ['a-out'], gap: true,
    },
    {
      title: 'ContentPresenter commits to the screen',
      html: 'The <code>PresentedFrame</code> goes straight from the main thread to <b>ContentPresenter</b> on the <code>browser.present</code> queue. If several pile up, it keeps only the latest. It places each layer\'s tiles from the cache, then commits. The frame is on screen.',
      active: ['pres', 'screen'], flows: ['a-pf', 'a-screen'], gap: true,
    },
    {
      title: 'In short',
      html: '<b>Before:</b> the main thread did style, layout and paint, then drew every layer again with <code>ImageRenderer</code>, then replayed the draw list in <code>Canvas</code>. <b>Now:</b> it does style, layout and paint, and builds the <code>PresentedFrame</code>. Tiles are drawn on 4 workers, and the frame is presented on its own queue.',
      active: ALL, flows: Object.keys(ARROWS), gap: true, loop: true,
    },
  ];
  const LAST = STEPS.length - 1;

  // ---------------------------------------------------------------- helpers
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
    const cx = n.x + n.w / 2;
    const extra = n.tiles || n.workers;
    const ty = extra ? n.y + 22 : n.y + n.h / 2 - (n.sub ? 2 : -5);
    let s = `<g class="node ${n.t}" data-id="${n.id}" data-step="${n.step}">
      <rect class="box" x="${n.x}" y="${n.y}" width="${n.w}" height="${n.h}" rx="10"/>
      <text class="title" x="${cx}" y="${ty}" text-anchor="middle">${n.title}</text>`;
    if (n.sub) s += `<text class="sub" x="${cx}" y="${ty + 16}" text-anchor="middle">${n.sub}</text>`;
    if (n.tiles) {
      const tw = 14, gap = 3, total = 8 * tw + 7 * gap, x0 = cx - total / 2;
      for (let i = 0; i < 8; i++) {
        const planned = PLANNED.includes(i);
        s += `<rect class="tile ${n.tiles} ${planned ? 'p' : ''}" style="--i:${i}" x="${x0 + i * (tw + gap)}" y="${n.y + 48}" width="${tw}" height="${tw}" rx="2"/>`;
      }
    }
    if (n.workers) {
      for (let i = 0; i < 4; i++) {
        const y = n.y + 46 + i * 9;
        s += `<text class="wlbl" x="${n.x + 12}" y="${y + 6.5}">w${i + 1}</text>
          <rect class="track" x="${n.x + 32}" y="${y}" width="${n.w - 44}" height="7" rx="3"/>
          <rect class="fill" style="--d:${[0, .35, .15, .5][i]}s;--t:${[1.1, 1.3, .95, 1.2][i]}s" x="${n.x + 32}" y="${y}" width="${n.w - 44}" height="7" rx="3"/>`;
      }
    }
    return s + '</g>';
  }

  function timelineSvg() {
    const X = (u) => TL.x0 + (TL.x1 - TL.x0) * u / 100;
    const names = ['main thread', 'compositor', 'raster workers', 'present'];
    let s = `<text class="tl-title" x="20" y="${TL.y - 8}">One frame <tspan class="tl-note">(schematic, not to scale)</tspan></text>`;
    names.forEach((nm, i) => {
      const y = TL.y + i * (TL.row + 6);
      s += `<rect class="lane-bg" x="${TL.x0}" y="${y}" width="${TL.x1 - TL.x0}" height="${TL.row}" rx="4"/>
        <text class="tl-row" x="${TL.x0 - 10}" y="${y + 16}" text-anchor="end">${nm}</text>`;
    });
    for (const b of TL_BLOCKS) {
      const lane = TL.y + b.lane * (TL.row + 6);
      const y = b.sub == null ? lane : lane + 1 + b.sub * 5.5;
      const h = b.sub == null ? TL.row : 4.5;
      s += `<rect class="blk ${LANES[b.lane].id}${b.sub == null ? '' : ' thin'}" data-node="${b.node}" x="${X(b.a)}" y="${y}" width="${X(b.b) - X(b.a)}" height="${h}" rx="${b.sub == null ? 4 : 2}"/>`;
      if (b.label) s += `<text class="blk-label" data-node="${b.node}" x="${(X(b.a) + X(b.b)) / 2}" y="${lane + 16}" text-anchor="middle">${b.label}</text>`;
    }
    const gy = TL.y + TL.row / 2;
    s += `<g class="gap"><line x1="${X(29)}" y1="${gy}" x2="${X(65)}" y2="${gy}"/>
      <text x="${X(47)}" y="${gy + 4}" text-anchor="middle">main thread free</text></g>`;
    const yb = TL.y + 3 * (TL.row + 6) + TL.row;
    s += `<g class="playhead"><line x1="${X(0)}" y1="${TL.y - 4}" x2="${X(0)}" y2="${yb + 4}"/>
      <polygon points="${X(0) - 5},${TL.y - 10} ${X(0) + 5},${TL.y - 10} ${X(0)},${TL.y - 3}"/></g>`;
    return s;
  }

  // -------------------------------------------------------------------- CSS
  const MONO = 'var(--sp-mono, ui-monospace, "SF Mono", Menlo, monospace)';
  const CSS = `
  :host {
    --_bg: var(--sp-bg, #fbfaf7); --_fg: var(--sp-fg, #1f2328); --_muted: var(--sp-muted, #6b7280);
    --_line: var(--sp-line, #c3c7cd); --_box: var(--sp-box, #ffffff);
    --_main: var(--sp-main, #d9480f); --_raster: var(--sp-raster, #1971c2);
    --_workers: var(--sp-workers, #7048e8); --_present: var(--sp-present, #0c8599);
    --_screen: var(--sp-screen, #2f9e44);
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
      --_main: var(--sp-main, #ff8a4c); --_raster: var(--sp-raster, #5aa9f0);
      --_workers: var(--sp-workers, #a48bff); --_present: var(--sp-present, #3bc9db);
      --_screen: var(--sp-screen, #69db7c);
    }
  }
  :host([theme="dark"]) {
    --_bg: var(--sp-bg, #16181d); --_fg: var(--sp-fg, #e6e6e6); --_muted: var(--sp-muted, #9aa0a6);
    --_line: var(--sp-line, #3a3f47); --_box: var(--sp-box, #1f232a);
    --_main: var(--sp-main, #ff8a4c); --_raster: var(--sp-raster, #5aa9f0);
    --_workers: var(--sp-workers, #a48bff); --_present: var(--sp-present, #3bc9db);
    --_screen: var(--sp-screen, #69db7c);
  }
  :host(:focus) { outline: none; }
  :host(:focus-visible) { outline: 2px solid var(--_raster); outline-offset: 3px; }
  * { box-sizing: border-box; }
  code { font-family: ${MONO}; font-size: .9em; background: color-mix(in srgb, var(--_fg) 8%, transparent); padding: .05em .35em; border-radius: 4px; }

  svg { display: block; width: 100%; height: auto; overflow: visible; user-select: none; -webkit-user-select: none; }
  svg text { fill: var(--_fg); font-family: inherit; }
  .main { --c: var(--_main); } .comp { --c: var(--_raster); } .workers { --c: var(--_workers); }
  .present { --c: var(--_present); } .screen { --c: var(--_screen); }
  .lane { stroke: var(--c); stroke-width: 1.5; stroke-dasharray: 5 4; fill: color-mix(in srgb, var(--c) 4%, transparent); }
  .lane-label { font-size: 12px; font-weight: 700; letter-spacing: .03em; fill: var(--c) !important; }
  .lbl { font-size: 12px; fill: var(--_muted) !important; }

  .node { cursor: pointer; transition: opacity .35s; }
  .node .box { stroke: var(--c); stroke-width: 1.6; fill: color-mix(in srgb, var(--c) 10%, var(--_box)); transition: stroke-width .25s; }
  .node .title { font-size: 15px; font-weight: 700; }
  .node .sub { font-size: 12px; fill: var(--_muted); }
  .node.hot .box { stroke-width: 3.5; }
  .node.dim { opacity: .28; }
  .node:hover .box { stroke-width: 3; }

  .tile { fill: transparent; stroke: var(--_line); stroke-width: 1.2; transition: fill .3s, stroke .3s; }
  .planned .tile.plan.p { stroke: var(--_raster); stroke-width: 2; fill: color-mix(in srgb, var(--_raster) 25%, transparent); }
  .installed .tile.store.p { fill: var(--_workers); stroke: var(--_workers); transition-delay: calc(var(--i) * 80ms); }
  .wlbl { font-size: 8.5px; fill: var(--_muted) !important; font-family: ${MONO}; }
  .track { fill: color-mix(in srgb, var(--_workers) 15%, transparent); }
  .fill { fill: var(--_workers); transform-box: fill-box; transform-origin: left; transform: scaleX(0); }
  .painted .fill { transform: scaleX(1); }
  .painting .fill { animation: paint var(--t) ease-in-out var(--d) infinite; }
  @keyframes paint { 0% { transform: scaleX(0); } 70%, 100% { transform: scaleX(1); } }

  .arrow { transition: opacity .35s; }
  .arrow path { fill: none; stroke: var(--_line); stroke-width: 2.2; }
  .arrow polygon { fill: var(--_line); }
  .arrow.dim { opacity: .3; }
  .arrow.flow path { stroke: var(--_fg); stroke-dasharray: 6 5; animation: flow .5s linear infinite; }
  .arrow.flow polygon { fill: var(--_fg); }
  @keyframes flow { to { stroke-dashoffset: -11; } }
  .alabel { font-size: 12px; font-weight: 600; transition: opacity .35s; }
  .alabel.dim { opacity: .3; }

  .tl-title { font-size: 13px; font-weight: 700; }
  .tl-note { font-size: 11.5px; font-weight: 400; fill: var(--_muted) !important; }
  .tl-row { font-size: 12px; fill: var(--_muted) !important; }
  .lane-bg { fill: color-mix(in srgb, var(--_fg) 5%, transparent); }
  .blk { transition: opacity .3s; opacity: .15; }
  .blk.main { fill: var(--_main); } .blk.comp { fill: var(--_raster); } .blk.workers { fill: var(--_workers); } .blk.present { fill: var(--_present); }
  .blk.on { opacity: 1; }
  .blk.hot { stroke: var(--_fg); stroke-width: 2; }
  .blk.thin.hot { stroke-width: .8; }
  .blk-label { font-size: 11.5px; font-weight: 600; fill: #fff !important; opacity: 0; transition: opacity .3s; pointer-events: none; }
  .blk-label.on { opacity: 1; }
  .gap { opacity: 0; transition: opacity .35s; }
  .gap line { stroke: var(--_screen); stroke-width: 2; stroke-dasharray: 4 4; }
  .gap text { font-size: 12px; font-weight: 700; fill: var(--_screen) !important; paint-order: stroke; stroke: var(--_bg); stroke-width: 5px; }
  .show-gap .gap { opacity: 1; }
  .playhead { opacity: 0; transition: opacity .3s; pointer-events: none; }
  .playhead line { stroke: var(--_fg); stroke-width: 2; }
  .playhead polygon { fill: var(--_fg); }
  .looping .playhead { opacity: 1; }
  .looping .node.live .box { stroke-width: 3.5; fill: color-mix(in srgb, var(--c) 24%, var(--_box)); }
  .looping .blk.live { stroke: var(--_fg); stroke-width: 2; }
  .looping .blk.thin.live { stroke-width: .8; }

  .cap { min-height: 5.2em; margin-top: 6px; }
  .cap h3 { margin: 0 0 .15em; font-size: 1.05em; line-height: 1.3; }
  .cap h3 .n { color: var(--_muted); font-weight: 600; margin-right: .4em; font-variant-numeric: tabular-nums; }
  .cap p { margin: 0; }

  .bar { display: flex; align-items: center; gap: 6px; margin-top: 10px; flex-wrap: wrap; }
  .bar button {
    font: inherit; font-size: 14px; line-height: 1; min-width: 36px; height: 32px; padding: 0 10px;
    border: 1px solid var(--_line); border-radius: 8px; background: var(--_box); color: var(--_fg); cursor: pointer;
  }
  .bar button:hover { border-color: var(--_fg); }
  .bar button:disabled { opacity: .4; cursor: default; }
  .dots { display: flex; gap: 5px; margin-left: 6px; flex-wrap: wrap; }
  .dots button { min-width: 0; width: 11px; height: 11px; padding: 0; border-radius: 50%; background: var(--_line); border: none; }
  .dots button[aria-current="step"] { background: var(--_screen); transform: scale(1.25); }
  .hint { margin-left: auto; font-size: 12px; color: var(--_muted); }
  kbd { font: 11px ${MONO}; border: 1px solid var(--_line); border-bottom-width: 2px; border-radius: 4px; padding: 0 4px; }
  :host([controls="none"]) .bar { display: none; }
  .sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }

  @media (max-width: 560px) { .hint { display: none; } .cap { min-height: 7em; } }
  @media (prefers-reduced-motion: reduce) {
    .arrow.flow path, .painting .fill { animation: none; }
    .painting .fill { transform: scaleX(1); }
    * { transition: none !important; }
  }`;

  // ---------------------------------------------------------------- element
  class TilePipeline extends HTMLElement {
    static observedAttributes = ['step', 'width', 'height', 'max-height'];
    #i = 0; #ready = false; #timer = null; #$ = {}; #raf = 0;
    keyboard = true;

    get step() { return this.#i; }
    get length() { return STEPS.length; }

    connectedCallback() {
      if (!this.#ready) this.#build();
      this.#ready = true;
      this.#watchFit(['width', 'height', 'max-height'].some((a) => this.hasAttribute(a)));
      this.go(parseInt(this.getAttribute('step') || '0', 10) || 0, true);
    }
    disconnectedCallback() { this.#fitRO?.disconnect(); this.#fitRO = null; window.removeEventListener('resize', this.#onWinResize); this.pause(); this.#stopLoop(); }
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
      if (!this.hasAttribute('aria-label')) this.setAttribute('aria-label', 'Fixed scroll pipeline walkthrough. Use left and right arrow keys to step, Enter to replay a step.');

      const root = this.attachShadow({ mode: 'open' });
      root.innerHTML = `<style>${CSS}</style><div class="frame">
      <svg viewBox="0 0 960 625" role="img" aria-hidden="true">
        ${LANES.map((l) => `<rect class="lane ${l.id}" x="10" y="${l.y}" width="940" height="${l.h}" rx="12"/>
          <text class="lane-label ${l.id}" x="${{ main: 180, comp: 380 }[l.id] ?? 24}" y="${l.y + 18}">${l.label}</text>`).join('')}
        ${Object.entries(ARROWS).map(([id, p]) => arrowSvg(id, p)).join('')}
        <text class="alabel" data-for="a-commit" x="103" y="152">FrameCommit</text>
        <text class="alabel lbl" data-for="a-commit" x="103" y="168">scroll · paint ·</text>
        <text class="alabel lbl" data-for="a-commit" x="103" y="182">theme</text>
        <text class="alabel" data-for="a-out" x="740" y="186">RasterOutput</text>
        <text class="alabel" data-for="a-pf" x="835" y="386" text-anchor="middle">PresentedFrame</text>
        ${NODES.map(nodeSvg).join('')}
        ${timelineSvg()}
      </svg>
      <div class="cap"><h3><span class="n"></span><span class="t"></span></h3><p></p></div>
      <div class="bar">
        <button data-a="prev" tabindex="-1" aria-label="Previous step">◀</button>
        <button data-a="play" tabindex="-1" aria-label="Play">▶︎ Play</button>
        <button data-a="next" tabindex="-1" aria-label="Next step">▶</button>
        <button data-a="replay" tabindex="-1" aria-label="Replay this step" title="Replay this step (Enter)">↻</button>
        <div class="dots">${STEPS.map((s, i) => `<button tabindex="-1" data-go="${i}" aria-label="Step ${i + 1}: ${s.title}"></button>`).join('')}</div>
        <span class="hint"><kbd>←</kbd> <kbd>→</kbd> step · <kbd>↵</kbd> replay · <kbd>P</kbd> play</span>
      </div>
      <div class="sr" aria-live="polite"></div></div><div class="probe"></div>`;

      const q = (s) => root.querySelector(s);
      this.#$ = {
        svg: q('svg'), n: q('.cap .n'), t: q('.cap .t'), p: q('.cap p'), live: q('.sr'),
        prev: q('[data-a=prev]'), next: q('[data-a=next]'), play: q('[data-a=play]'),
        dots: [...root.querySelectorAll('.dots button')],
        nodes: [...root.querySelectorAll('.node')], arrows: [...root.querySelectorAll('.arrow')],
        alabels: [...root.querySelectorAll('.alabel')],
        blks: [...root.querySelectorAll('.blk, .blk-label')],
        head: q('.playhead'), rects: [...root.querySelectorAll('rect.blk')],
      };

      root.addEventListener('click', (e) => {
        const btn = e.target.closest('button');
        if (btn?.dataset.go) { this.pause(); this.go(+btn.dataset.go); return; }
        const a = btn?.dataset.a;
        if (a === 'prev') { this.pause(); this.prev(); }
        else if (a === 'next') { this.pause(); this.next(); }
        else if (a === 'play') this.toggle();
        else if (a === 'replay') this.replay();
        else {
          const node = e.target.closest('.node');
          if (node) { this.pause(); this.go(+node.dataset.step); }
        }
      });
      root.addEventListener('mousedown', (e) => {
        if (e.target.closest('button,.node')) e.preventDefault();
        if (this.keyboard) this.focus({ preventScroll: true });
      });
      this.addEventListener('keydown', (e) => {
        if (!this.keyboard || e.altKey || e.ctrlKey || e.metaKey) return;
        const map = {
          ArrowRight: () => this.next(), ' ': () => this.next(), PageDown: () => this.next(),
          ArrowLeft: () => this.prev(), PageUp: () => this.prev(),
          Home: () => this.go(0), End: () => this.go(LAST), p: () => this.toggle(), P: () => this.toggle(), Enter: () => this.replay(),
        };
        const f = map[e.key];
        if (!f) return;
        e.preventDefault(); e.stopPropagation();
        if (e.key.toLowerCase() !== 'p') this.pause();
        f();
      });
    }

    // restart the current step's animations (the painting tiles, the flowing arrows)
    replay() { this.pause(); this.go(this.#i, true); this.shadowRoot.getAnimations?.().forEach((a) => { a.cancel(); a.play(); }); }
    next() { this.go(this.#i + 1); }
    prev() { this.go(this.#i - 1); }
    play() {
      if (this.#timer) return;
      if (this.#i === LAST) this.go(0);
      this.#timer = setInterval(() => (this.#i === LAST ? this.pause() : this.next()), 5000);
      this.#$.play.textContent = '❚❚ Pause';
    }
    pause() {
      clearInterval(this.#timer); this.#timer = null;
      if (this.#$.play) this.#$.play.textContent = '▶︎ Play';
    }
    toggle() { this.#timer ? this.pause() : this.play(); }

    go(n, silent) {
      if (!this.#ready && !this.shadowRoot) return;
      n = Math.max(0, Math.min(LAST, n | 0));
      const changed = n !== this.#i;
      this.#i = n;
      const st = STEPS[n], $ = this.#$;
      const all = n === 0 || n === LAST;

      $.nodes.forEach((g) => {
        const on = st.active.includes(g.dataset.id);
        g.classList.toggle('hot', on && !all);
        g.classList.toggle('dim', !on);
      });
      $.arrows.forEach((g) => {
        const flow = st.flows.includes(g.dataset.id);
        g.classList.toggle('flow', flow);
        g.classList.toggle('dim', !all && !flow);
      });
      $.alabels.forEach((t) => t.classList.toggle('dim', !all && !st.flows.includes(t.dataset.for)));

      const nodeStep = Object.fromEntries(NODES.map((x) => [x.id, x.step]));
      $.blks.forEach((b) => {
        const id = b.dataset.node;
        b.classList.toggle('on', all || nodeStep[id] <= n);
        b.classList.toggle('hot', !all && st.active.includes(id));
      });

      const c = $.svg.classList;
      c.toggle('planned', n >= 3);
      c.toggle('painting', n === 4 || !!st.loop);
      c.toggle('painted', n >= 5 || n === 0);
      c.toggle('installed', n >= 5 || n === 0);
      c.toggle('show-gap', !!st.gap);
      c.toggle('looping', !!st.loop);
      if (st.loop) this.#startLoop(); else this.#stopLoop();

      $.n.textContent = `${n + 1}/${STEPS.length}`;
      $.t.textContent = st.title;
      $.p.innerHTML = st.html;
      $.prev.disabled = n === 0; $.next.disabled = n === LAST;
      $.dots.forEach((d, i) => (i === n ? d.setAttribute('aria-current', 'step') : d.removeAttribute('aria-current')));
      $.live.textContent = `Step ${n + 1} of ${STEPS.length}: ${st.title}. ${$.p.textContent}`;
      if (changed && !silent) this.dispatchEvent(new CustomEvent('stepchange', { detail: { step: n }, bubbles: true }));
    }

    // last step: a playhead sweeps one frame on the timeline (0..100 units) and
    // lights each node while its block is running, so the whole pipeline replays
    #startLoop() {
      this.#stopLoop();
      const $ = this.#$, span = TL.x1 - TL.x0, CYCLE = 4200, RUN = 0.85;
      const spans = {};
      for (const b of TL_BLOCKS) {
        const r = spans[b.node] || (spans[b.node] = [b.a, b.b]);
        r[0] = Math.min(r[0], b.a); r[1] = Math.max(r[1], b.b);
      }
      spans.screen = spans.pres;
      const draw = (u) => {
        $.head.setAttribute('transform', `translate(${span * u / 100} 0)`);
        $.nodes.forEach((g) => { const r = spans[g.dataset.id]; g.classList.toggle('live', !!r && u >= r[0] && u < r[1]); });
        $.rects.forEach((r) => { const sp = spans[r.dataset.node]; r.classList.toggle('live', !!sp && u >= sp[0] && u < sp[1]); });
      };
      if (matchMedia('(prefers-reduced-motion: reduce)').matches) { draw(100); return; }
      const t0 = performance.now();
      const tick = (now) => {
        const f = ((now - t0) % CYCLE) / CYCLE;
        draw(f < RUN ? (f / RUN) * 100 : 100);
        this.#raf = requestAnimationFrame(tick);
      };
      this.#raf = requestAnimationFrame(tick);
    }
    #stopLoop() {
      cancelAnimationFrame(this.#raf); this.#raf = 0;
      this.#$.nodes?.forEach((g) => g.classList.remove('live'));
      this.#$.rects?.forEach((r) => r.classList.remove('live'));
    }

    static bindReveal(deck) {
      const sync = () => {
        const slide = deck.getCurrentSlide?.();
        if (!slide) return;
        slide.querySelectorAll('tile-pipeline').forEach((el) => {
          el.keyboard = false;
          el.go(el.querySelectorAll('.fragment.visible').length);
        });
      };
      ['ready', 'slidechanged', 'fragmentshown', 'fragmenthidden'].forEach((ev) => deck.on(ev, sync));
      if (deck.isReady?.()) sync();
    }
  }

  customElements.define('tile-pipeline', TilePipeline);
  window.TilePipeline = TilePipeline;
})();
