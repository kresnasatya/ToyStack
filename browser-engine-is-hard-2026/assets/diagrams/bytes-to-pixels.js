/*
 * <bytes-to-pixels>: one tiny page followed through every stage of the rendering pipeline,
 * from the bytes off the network to a frame on screen.
 *
 *   <script src="assets/diagrams/bytes-to-pixels.js"></script>
 *   <bytes-to-pixels></bytes-to-pixels>
 *
 * Keys (when focused): → / Space / PageDown next · ← / PageUp previous · Home / End · P play/pause · Enter replay
 * Attributes: step, controls="none", theme="light|dark",
 *   width="720px" height="80vh" (any CSS lengths; the whole component shrinks to fit)
 * Reveal.js: BytesToPixels.bindReveal(Reveal), with one empty .fragment per step after the first.
 */
(() => {
  if (customElements.get('bytes-to-pixels')) return;

  const TAG = 'bytes-to-pixels';
  const STAGES = ['Parse', 'Style', 'Layout', 'Paint', 'Layerize', 'Raster', 'Composite', 'Present'];
  const SOURCE = '<h1>Hello</h1><p>World</p>';

  // ------------------------------------------------------------------ steps
  // step 0 is the raw bytes; step k (1..8) is STAGES[k - 1]
  const STEPS = [
    {
      title: 'It all starts as bytes',
      html: 'The network sends bytes to the engine: <code>3C 68 31 3E</code> is <code>&lt;h1&gt;</code>. Our page is one heading and one paragraph, plus a small stylesheet.',
    },
    {
      title: 'Parse: bytes → tokens → DOM',
      html: 'The tokenizer turns bytes into <b>tokens</b>, and the tree builder turns tokens into the <b>DOM tree</b>. Notice <code>html</code> and <code>body</code>: they are not in the source, the parser adds them. The CSS bytes become the <b>CSSOM</b>.',
    },
    {
      title: 'Style: a computed style for every node',
      html: 'Match the selectors against the DOM, then resolve the cascade, inheritance and specificity. Values that are not in <code>style.css</code> come from the browser\'s own default stylesheet: <code>display: block</code>, <code>margin: 8px</code> on <code>body</code>, and the big bold <code>h1</code>. Every node ends up with a full <em>computed style</em>; text nodes inherit theirs from the parent.',
    },
    {
      title: 'Layout: where is every box?',
      html: 'Compute the x, y, width and height of every box, using the computed style and the viewport width: <code>body</code> is 400 − 8 − 8 = <b>384 px</b> wide. The result is the <b>layout tree</b>. Resize the window and this whole step runs again.',
    },
    {
      title: 'Paint: a list of drawing commands',
      html: 'Walk the layout tree and record a <b>display list</b>: “draw a gold box at (8, 64)”. Nothing has been drawn yet. There are no pixels.',
    },
    {
      title: 'Layerize: split into layers',
      html: 'Cut the display list into <b>layers</b>. Here <code>will-change: transform</code> tells the browser “this box will move soon”, so <code>p</code> gets its own layer in advance. Nothing moves yet; but if <code>p</code> is animated later, only Composite has to run again.',
    },
    {
      title: 'Raster: commands → pixels, tile by tile',
      html: 'Turn each layer’s display list into real pixels. Layers are cut into <b>tiles</b> that are drawn in parallel, often on the GPU. Only tiles that are visible, or about to be, get drawn.',
    },
    {
      title: 'Composite: stack the layers into one frame',
      html: 'Stack the layers, each at its position, into one frame: layer B lands on top of A. If <code>p</code> is animated with <code>transform</code> or <code>opacity</code>, only this step runs again. No style, no layout, no paint, no raster. That is why it is cheap.',
    },
    {
      title: 'Present: on screen, on time',
      html: 'Hand the frame to the display at the next <b>Vsync</b>, the moment the screen refreshes. At 60 Hz that is every 16.7 ms, and all the work for one frame must fit. Miss it, and the screen shows the old frame again: jank.',
    },
  ];
  const LAST = STEPS.length - 1;

  // ---------------------------------------------------------------- helpers
  const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  // a group that animates in when its panel shows; `d` is the delay in seconds
  const inG = (d, body) => `<g class="in" style="--d:${d}">${body}</g>`;

  // The rendered page, in page units (400 × 200). parts: 'bg', 'h1', 'p'
  function page(parts = ['bg', 'h1', 'p']) {
    let s = '';
    if (parts.includes('bg')) s += `<rect class="pg" x="0" y="0" width="400" height="200"/>`;
    if (parts.includes('h1')) s += `<text class="pg-h1" x="8" y="40">Hello</text>`;
    if (parts.includes('p')) s += `<rect class="pg-p" x="8" y="64" width="384" height="28"/><text class="pg-pt" x="12" y="83">World</text>`;
    return s;
  }

  // DOM tree drawn indented, one node per row
  const TREE = [
    { l: 'Document', d: 0 }, { l: 'html', d: 1 }, { l: 'body', d: 2 },
    { l: 'h1', d: 3 }, { l: '"Hello"', d: 4, text: true },
    { l: 'p', d: 3 }, { l: '"World"', d: 4, text: true },
  ];
  function tree(x0, y0, rowH, delay, step, badges = {}) {
    const rows = TREE.map((n, i) => ({ ...n, x: x0 + n.d * 30, y: y0 + i * rowH, w: n.l.length * 9.5 + 22 }));
    let s = '';
    rows.forEach((n, i) => {
      let body = '';
      const parent = rows.slice(0, i).reverse().find((p) => p.d === n.d - 1);
      if (parent) {
        const px = parent.x + 12;
        body += `<path class="edge" d="M${px} ${parent.y + 30} L${px} ${n.y + 15} L${n.x} ${n.y + 15}"/>`;
      }
      body += `<rect class="tn${n.text ? ' text' : ''}" x="${n.x}" y="${n.y}" width="${n.w}" height="30" rx="7"/>
        <text class="tl" x="${n.x + n.w / 2}" y="${n.y + 20}" text-anchor="middle">${esc(n.l)}</text>`;
      if (badges[i]) {
        const bx = x0 + 232;
        body += `<path class="edge dot" d="M${n.x + n.w + 4} ${n.y + 15} L${bx - 6} ${n.y + 15}"/>
          <text class="badge" x="${bx}" y="${n.y + 20}">${badges[i]}</text>`;
      }
      s += inG(delay + i * step, body);
    });
    return s;
  }

  function codeLines(x, y, lines, delay, step, cls = () => '') {
    return lines.map((l, i) => inG(delay + i * step,
      `<text class="code ${cls(i)}" x="${x}" y="${y + i * 34}"><tspan class="ln">${i + 1}</tspan>  ${esc(l)}</text>`)).join('');
  }
  const DISPLAY_LIST = [
    'drawRect(x=0, y=0, 400, 200, white)',
    'drawText("Hello", x=8, y=40, red, bold 32px)',
    'drawRect(x=8, y=64, 384, 28, gold)',
    'drawText("World", x=12, y=83, black, 16px)',
  ];

  function arrow(x1, y1, x2, y2, cls = '') {
    const a = Math.atan2(y2 - y1, x2 - x1), s = 9;
    const p1 = [x2 - s * Math.cos(a - 0.45), y2 - s * Math.sin(a - 0.45)];
    const p2 = [x2 - s * Math.cos(a + 0.45), y2 - s * Math.sin(a + 0.45)];
    return `<g class="arr ${cls}"><line x1="${x1}" y1="${y1}" x2="${x2 - 6 * Math.cos(a)}" y2="${y2 - 6 * Math.sin(a)}"/><polygon points="${x2},${y2} ${p1} ${p2}"/></g>`;
  }

  // ----------------------------------------------------------------- panels
  const PANELS = [];

  // 0 · bytes
  PANELS[0] = (() => {
    const bytes = [...SOURCE];
    const per = 13, cw = 68, x0 = (960 - per * cw) / 2 + 2;
    let s = `<text class="ph" x="${x0}" y="92">index.html, as it arrives from the network</text>`;
    bytes.forEach((ch, i) => {
      const r = Math.floor(i / per), c = i % per;
      const x = x0 + c * cw, y = 112 + r * 92;
      s += inG(0.05 + i * 0.04, `<rect class="byte" x="${x}" y="${y}" width="${cw - 8}" height="70" rx="8"/>
        <text class="hex" x="${x + (cw - 8) / 2}" y="${y + 32}" text-anchor="middle">${ch.charCodeAt(0).toString(16).toUpperCase()}</text>
        <text class="chr" x="${x + (cw - 8) / 2}" y="${y + 56}" text-anchor="middle">${esc(ch)}</text>`);
    });
    const css = 'h1 { color: red }  p { background: gold; will-change: transform }';
    const hex = [...'h1{color:red}p{background:gold;…'].map((c) => c === '…' ? '…' : c.charCodeAt(0).toString(16).toUpperCase()).join(' ');
    s += inG(1.3, `<text class="ph" x="${x0}" y="338">style.css</text>
      <text class="mono-sm" x="${x0}" y="366">${hex}</text>
      <text class="chr" x="${x0}" y="392">${esc(css)}</text>`);
    return s;
  })();

  // 1 · parse
  PANELS[1] = (() => {
    const toks = ['StartTag  h1', 'Character "Hello"', 'EndTag  h1', 'StartTag  p', 'Character "World"', 'EndTag  p'];
    let s = `<text class="ph" x="40" y="82">Tokens</text>`;
    toks.forEach((t, i) => {
      s += inG(0.05 + i * 0.12, `<rect class="tok" x="40" y="${94 + i * 40}" width="250" height="32" rx="7"/>
        <text class="code" x="56" y="${115 + i * 40}">${esc(t)}</text>`);
    });
    s += inG(0.8, arrow(310, 200, 380, 200));
    s += inG(0.85, `<text class="ph" x="400" y="82">DOM tree</text>`);
    s += tree(400, 94, 42, 0.9, 0.12);
    s += inG(1.8, `<text class="ph" x="640" y="82">CSSOM</text>
      <rect class="tok" x="640" y="94" width="290" height="110" rx="8"/>
      <text class="code" x="656" y="124">h1 {</text><text class="code" x="676" y="146">color: red }</text>
      <text class="code" x="656" y="172">p {</text><text class="code" x="676" y="194">background: gold; … }</text>`);
    return s;
  })();

  // 2 · style
  PANELS[2] = (() => {
    let s = `<text class="ph" x="60" y="82">DOM tree + computed style</text>`;
    s += tree(60, 96, 44, 0.05, 0.05, {
      2: 'display: block · margin: 8px',
      3: 'display: block · font-size: 32px · font-weight: bold · color: <tspan class="red">red</tspan>',
      4: 'color: <tspan class="red">red</tspan> · font-size: 32px   <tspan class="muted">(inherited)</tspan>',
      5: 'display: block · font-size: 16px · background: <tspan class="gold">gold</tspan> · will-change: transform',
      6: 'color: black · font-size: 16px   <tspan class="muted">(inherited)</tspan>',
    });
    return s;
  })();

  // 3 · layout
  PANELS[3] = (() => {
    const sx = 1.05, ox = 40, oy = 100;
    const box = (x, y, w, h, cls) => `<rect class="${cls}" x="${ox + x * sx}" y="${oy + y * sx}" width="${w * sx}" height="${h * sx}"/>`;
    let s = `<text class="ph" x="${ox}" y="82">Viewport (400 × 200)</text>`;
    s += inG(0.05, box(0, 0, 400, 200, 'vp'));
    s += inG(0.3, box(8, 8, 384, 84, 'lb body'));
    s += inG(0.55, box(8, 8, 384, 40, 'lb h1') + `<text class="gl" x="${ox + 300 * sx}" y="${oy + 32 * sx}">h1</text>`);
    s += inG(0.8, box(8, 64, 384, 28, 'lb p') + `<text class="gl" x="${ox + 300 * sx}" y="${oy + 83 * sx}">p</text>`);
    s += inG(1.0, `<g class="ghost">${box(8, 14, 84, 32, 'lb t')}${box(12, 70, 46, 18, 'lb t')}</g>`);
    const rows = [
      ['body', 'x 8   y 8    w 384  h 84', 0.3],
      ['  h1', 'x 8   y 8    w 384  h 40', 0.55],
      ['    "Hello"', 'x 8   y 14   w 84   h 32', 1.0],
      ['  p', 'x 8   y 64   w 384  h 28', 0.8],
      ['    "World"', 'x 12  y 70   w 46   h 18', 1.0],
    ];
    s += inG(0.2, `<text class="ph" x="520" y="82">Layout tree</text>`);
    rows.forEach(([n, g, d], i) => {
      s += inG(d, `<text class="code" x="520" y="${120 + i * 40}" xml:space="preserve">${esc(n)}</text>
        <text class="code geo" x="680" y="${120 + i * 40}" xml:space="preserve">${g}</text>`);
    });
    return s;
  })();

  // 4 · paint
  PANELS[4] = (() => {
    let s = `<text class="ph" x="40" y="82">Display list</text>`;
    s += inG(0.05, `<rect class="tok" x="40" y="96" width="490" height="160" rx="10"/>`);
    s += codeLines(58, 130, DISPLAY_LIST, 0.25, 0.3);
    s += inG(0.1, `<text class="ph" x="580" y="82">Screen</text>
      <g transform="translate(580 96) scale(0.85)"><rect class="vp empty" x="0" y="0" width="400" height="200"/>
      <text class="nopx" x="200" y="108" text-anchor="middle">no pixels yet</text></g>`);
    s += inG(1.5, `<text class="note" x="40" y="300">Just a recording: “what to draw, where”. Cheap to make, cheap to replay.</text>`);
    return s;
  })();

  // 5 · layerize
  PANELS[5] = (() => {
    const layerOf = (i) => (i < 2 ? 'la' : 'lb2');
    let s = `<text class="ph" x="40" y="82">Display list</text>`;
    s += inG(0, `<rect class="tok" x="40" y="96" width="480" height="160" rx="10"/>`);
    s += codeLines(56, 130, DISPLAY_LIST, 0, 0, layerOf);
    s += inG(0.3, `<rect class="tag la" x="40" y="276" width="14" height="14" rx="3"/><text class="lgnd" x="62" y="288">layer A: the page</text>
      <rect class="tag lb2" x="230" y="276" width="14" height="14" rx="3"/><text class="lgnd" x="252" y="288">layer B: p (will-change: transform)</text>`);
    const iso = (y) => `translate(610 ${y}) skewX(-35) scale(0.78 0.42)`;
    s += inG(0.5, `<g transform="${iso(220)}"><rect class="plane la" x="-6" y="-6" width="412" height="212"/>${page(['bg', 'h1'])}</g>
      <text class="lgnd la-t" x="890" y="275">A</text>`);
    s += inG(0.9, `<g transform="${iso(110)}"><rect class="plane lb2 ghost-plane" x="-6" y="-6" width="412" height="212"/>${page(['p'])}</g>
      <text class="lgnd lb-t" x="890" y="160">B</text>`);
    return s;
  })();

  // 6 · raster
  PANELS[6] = (() => {
    const sc = 0.95;
    let s = '';
    const grid = (ox, oy, cols, rows, w, h, d0) => {
      let g = '';
      for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
        const i = r * cols + c;
        g += `<rect class="cover" style="--d:${d0 + i * 0.18}" x="${ox + c * w}" y="${oy + r * h}" width="${w}" height="${h}"/>`;
        g += `<rect class="tile" x="${ox + c * w}" y="${oy + r * h}" width="${w}" height="${h}"/>`;
      }
      return g;
    };
    s += `<text class="ph" x="40" y="82">Layer A · 8 tiles</text>`;
    s += inG(0, `<g transform="translate(40 100) scale(${sc})">${page(['bg', 'h1'])}${grid(0, 0, 4, 2, 100, 100, 0.3)}</g>`);
    s += `<text class="ph" x="520" y="82">Layer B · 4 tiles</text>`;
    s += inG(0, `<g transform="translate(520 100) scale(${sc})">${page(['p'])}${grid(8, 64, 4, 1, 96, 28, 0.5)}</g>`);
    s += inG(1.8, `<text class="note" x="40" y="340">Each tile is drawn on its own, in parallel, by raster workers or the GPU.</text>`);
    return s;
  })();

  // 7 · composite
  PANELS[7] = (() => {
    let s = '';
    s += inG(0, `<text class="ph" x="40" y="82">Layer A</text><g transform="translate(40 100) scale(0.45)">${page(['bg', 'h1'])}</g>`);
    s += inG(0.15, `<text class="op" x="235" y="155" text-anchor="middle">+</text>`);
    s += inG(0.25, `<text class="ph" x="260" y="82">Layer B</text><g transform="translate(260 100) scale(0.45)"><rect class="vp empty" x="0" y="0" width="400" height="200"/>${page(['p'])}</g>`);
    s += inG(0.4, `<text class="op" x="470" y="155" text-anchor="middle">=</text>`);
    s += inG(0.5, `<text class="ph" x="500" y="82">Frame</text><g transform="translate(500 100) scale(1.05)">${page(['bg', 'h1'])}</g>`);
    s += `<g class="slide"><g transform="translate(500 100) scale(1.05)">${page(['p'])}</g></g>`;
    s += inG(1.6, `<text class="note" x="40" y="360">Animate <tspan class="mono">transform</tspan> on layer B → only this step runs again.</text>
      <text class="note muted" x="40" y="388">No style, no layout, no paint, no raster.</text>`);
    return s;
  })();

  // 8 · present
  PANELS[8] = (() => {
    let s = inG(0, `<rect class="bezel" x="40" y="90" width="420" height="230" rx="14"/>
      <g transform="translate(55 105) scale(0.975)">${page()}</g>
      <rect class="bezel" x="220" y="320" width="60" height="26"/><rect class="bezel" x="180" y="344" width="140" height="10" rx="5"/>`);
    const x0 = 520, step = 100, y = 200;
    s += inG(0.2, `<text class="ph" x="${x0}" y="82">Vsync at 60 Hz</text>
      <line class="axis" x1="${x0}" y1="${y}" x2="${x0 + 4 * step}" y2="${y}"/>`);
    for (let i = 0; i <= 4; i++) {
      s += inG(0.2, `<line class="tick" style="--k:${i}" x1="${x0 + i * step}" y1="${y - 70}" x2="${x0 + i * step}" y2="${y + 10}"/>
        <text class="tk" x="${x0 + i * step}" y="${y + 30}" text-anchor="middle">${(i * 16.7).toFixed(1)}</text>`);
    }
    s += inG(0.2, `<text class="tk" x="${x0 + 4 * step + 14}" y="${y + 30}">ms</text>`);
    for (let i = 0; i < 4; i++) {
      const miss = i === 2;
      s += inG(0.5 + i * 0.35, `<rect class="fr${miss ? ' miss' : ''}" x="${x0 + i * step + 6}" y="${y - 54}" width="${step - 12}" height="40" rx="6"/>
        <text class="frt" x="${x0 + i * step + step / 2}" y="${y - 29}" text-anchor="middle">${miss ? 'frame 2 again' : `frame ${i < 2 ? i + 1 : i}`}</text>`);
    }
    s += inG(2.0, `<text class="note" x="${x0}" y="${y + 80}">Each frame must be ready before its tick.</text>
      <text class="note bad" x="${x0}" y="${y + 108}">Too late? The old frame is shown again: jank.</text>`);
    return s;
  })();

  // -------------------------------------------------------------------- CSS
  const MONO = 'var(--sp-mono, ui-monospace, "SF Mono", Menlo, monospace)';
  const CSS = `
  :host {
    --_bg: var(--sp-bg, #fbfaf7); --_fg: var(--sp-fg, #1f2328); --_muted: var(--sp-muted, #6b7280);
    --_line: var(--sp-line, #c3c7cd); --_box: var(--sp-box, #ffffff);
    --_accent: var(--sp-accent, #1971c2); --_a: var(--sp-layer-a, #1971c2); --_b: var(--sp-layer-b, #7048e8);
    --_done: var(--sp-done, #2f9e44); --_bad: var(--sp-bad, #e03131);
    display: block; position: relative; box-sizing: border-box; color: var(--_fg);
    font: var(--sp-font-size, 16px)/1.5 var(--sp-font, system-ui, -apple-system, "Segoe UI", sans-serif);
    text-align: left; max-width: 100%;
  }
  .frame { box-sizing: border-box; background: var(--_bg); border: 1px solid var(--_line);
           border-radius: 14px; padding: 14px 16px 12px; }
  :host([data-fit]) { overflow: hidden; }
  :host([data-fit]) .frame { position: absolute; top: 0; left: 0; width: var(--sp-design-width, 960px); transform-origin: 0 0; }
  .probe { position: absolute; visibility: hidden; width: 0; pointer-events: none; }
  @media (prefers-color-scheme: dark) {
    :host(:not([theme="light"])) {
      --_bg: var(--sp-bg, #16181d); --_fg: var(--sp-fg, #e6e6e6); --_muted: var(--sp-muted, #9aa0a6);
      --_line: var(--sp-line, #3a3f47); --_box: var(--sp-box, #1f232a);
      --_accent: var(--sp-accent, #5aa9f0); --_a: var(--sp-layer-a, #5aa9f0); --_b: var(--sp-layer-b, #a48bff);
      --_done: var(--sp-done, #69db7c);
    }
  }
  :host([theme="dark"]) {
    --_bg: var(--sp-bg, #16181d); --_fg: var(--sp-fg, #e6e6e6); --_muted: var(--sp-muted, #9aa0a6);
    --_line: var(--sp-line, #3a3f47); --_box: var(--sp-box, #1f232a);
    --_accent: var(--sp-accent, #5aa9f0); --_a: var(--sp-layer-a, #5aa9f0); --_b: var(--sp-layer-b, #a48bff);
    --_done: var(--sp-done, #69db7c);
  }
  :host(:focus) { outline: none; }
  :host(:focus-visible) { outline: 2px solid var(--_accent); outline-offset: 3px; }
  * { box-sizing: border-box; }
  code { font-family: ${MONO}; font-size: .9em; background: color-mix(in srgb, var(--_fg) 8%, transparent); padding: .05em .35em; border-radius: 4px; }

  svg { display: block; width: 100%; height: auto; overflow: visible; user-select: none; -webkit-user-select: none; }
  svg text { fill: var(--_fg); font-family: inherit; }

  /* stage pills */
  .pill { cursor: pointer; }
  .pill rect { fill: var(--_box); stroke: var(--_line); stroke-width: 1.5; transition: fill .3s, stroke .3s; }
  .pill text { font-size: 14px; font-weight: 600; fill: var(--_muted) !important; transition: fill .3s; }
  .pill.done rect { fill: color-mix(in srgb, var(--_done) 12%, var(--_box)); stroke: var(--_done); }
  .pill.done text { fill: var(--_done) !important; }
  .pill.cur rect { fill: var(--_accent); stroke: var(--_accent); }
  .pill.cur text { fill: #fff !important; }
  .pill:hover rect { stroke-width: 2.5; }
  .chev { fill: var(--_line); }

  /* panels */
  .panel { opacity: 0; visibility: hidden; transition: opacity .3s, visibility 0s .3s; }
  .panel.on { opacity: 1; visibility: visible; transition: opacity .3s; }
  .panel.on .in { animation: pop .45s ease-out both; animation-delay: calc(var(--d, 0) * 1s); }
  @keyframes pop { from { opacity: 0; transform: translateY(8px); } }
  .ph { font-size: 13px; font-weight: 700; letter-spacing: .04em; text-transform: uppercase; fill: var(--_muted) !important; }
  .note { font-size: 15px; }
  .note.muted, .muted { fill: var(--_muted) !important; }
  .note.bad { fill: var(--_bad) !important; font-weight: 600; }
  .mono, .code, .mono-sm, .hex { font-family: ${MONO} !important; }
  .code { font-size: 15px; }
  .code .ln { fill: var(--_muted); }
  .code.geo { fill: var(--_accent) !important; }
  .code.la { fill: var(--_a) !important; font-weight: 600; }
  .code.lb2 { fill: var(--_b) !important; font-weight: 600; }
  .mono-sm { font-size: 12px; fill: var(--_muted) !important; }

  .byte { fill: var(--_box); stroke: var(--_line); stroke-width: 1.2; }
  .hex { font-size: 20px; font-weight: 700; }
  .chr { font-family: ${MONO}; font-size: 14px; fill: var(--_muted) !important; }
  .tok { fill: var(--_box); stroke: var(--_line); stroke-width: 1.2; }
  .tn { fill: color-mix(in srgb, var(--_accent) 10%, var(--_box)); stroke: var(--_accent); stroke-width: 1.5; }
  .tn.text { fill: var(--_box); stroke-dasharray: 4 3; stroke: var(--_muted); }
  .tl { font-family: ${MONO}; font-size: 14px; font-weight: 600; }
  .edge { fill: none; stroke: var(--_line); stroke-width: 1.5; }
  .edge.dot { stroke-dasharray: 2 4; }
  .badge { font-family: ${MONO}; font-size: 13.5px; }
  .red { fill: #e03131; font-weight: 700; } .gold { fill: #c99700; font-weight: 700; }
  .arr line { stroke: var(--_fg); stroke-width: 2; } .arr polygon { fill: var(--_fg); }

  /* the rendered page (always white, like a real web page) */
  .pg { fill: #fff; stroke: #c3c7cd; stroke-width: 1.5; }
  .pg-h1 { font-size: 32px; font-weight: 800; fill: #e03131 !important; }
  .pg-p { fill: #f2c94c; }
  .pg-pt { font-size: 16px; fill: #1f2328 !important; }
  .vp { fill: #fff; stroke: var(--_fg); stroke-width: 1.5; }
  .vp.empty { stroke: var(--_line); stroke-dasharray: 6 5; fill: transparent; }
  .lb { fill: none; stroke-width: 2; }
  .lb.body { stroke: var(--_muted); stroke-dasharray: 5 4; }
  .lb.h1 { stroke: #e03131; fill: color-mix(in srgb, #e03131 8%, transparent); }
  .lb.p { stroke: #c99700; fill: color-mix(in srgb, #f2c94c 20%, transparent); }
  .lb.t { stroke: var(--_accent); stroke-dasharray: 3 3; stroke-width: 1.5; }
  .gl { font-family: ${MONO}; font-size: 13px; fill: var(--_muted) !important; }
  .nopx { font-size: 20px; font-weight: 600; fill: var(--_muted) !important; }

  .tag.la, .plane.la { fill: color-mix(in srgb, var(--_a) 15%, transparent); stroke: var(--_a); stroke-width: 2.5; }
  .tag.lb2, .plane.lb2 { fill: color-mix(in srgb, var(--_b) 10%, transparent); stroke: var(--_b); stroke-width: 2.5; }
  .ghost-plane { stroke-dasharray: 8 6; }
  .lgnd { font-size: 14px; }
  .la-t { fill: var(--_a) !important; font-size: 22px; font-weight: 800; }
  .lb-t { fill: var(--_b) !important; font-size: 22px; font-weight: 800; }

  .tile { fill: none; stroke: var(--_accent); stroke-width: 1.2; stroke-dasharray: 4 3; }
  .cover { fill: color-mix(in srgb, var(--_fg) 10%, var(--_bg)); }
  .panel.on .cover { animation: uncover .35s ease-out both; animation-delay: calc(var(--d) * 1s); }
  @keyframes uncover { to { opacity: 0; } }

  .op { font-size: 34px; font-weight: 300; fill: var(--_muted) !important; }
  .slide { opacity: 0; }
  .panel.on .slide { animation: slidein .8s cubic-bezier(.2,.8,.2,1) .9s both; }
  @keyframes slidein { from { opacity: .0; transform: translateY(-60px); } 30% { opacity: 1; } to { opacity: 1; transform: none; } }

  .bezel { fill: color-mix(in srgb, var(--_fg) 85%, var(--_bg)); }
  .axis { stroke: var(--_fg); stroke-width: 2; }
  .tick { stroke: var(--_done); stroke-width: 2; }
  .panel.on .tick { animation: tick 2s linear infinite; animation-delay: calc(var(--k) * .5s); }
  @keyframes tick { 0%, 10% { stroke-width: 5; } 25%, 100% { stroke-width: 2; } }
  .tk { font-family: ${MONO}; font-size: 12px; fill: var(--_muted) !important; }
  .fr { fill: color-mix(in srgb, var(--_done) 18%, var(--_box)); stroke: var(--_done); stroke-width: 1.5; }
  .fr.miss { fill: color-mix(in srgb, var(--_bad) 14%, var(--_box)); stroke: var(--_bad); stroke-dasharray: 4 3; }
  .frt { font-size: 12.5px; font-weight: 600; }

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
  .dots button[aria-current="step"] { background: var(--_done); transform: scale(1.25); }
  .hint { margin-left: auto; font-size: 12px; color: var(--_muted); }
  kbd { font: 11px ${MONO}; border: 1px solid var(--_line); border-bottom-width: 2px; border-radius: 4px; padding: 0 4px; }
  :host([controls="none"]) .bar { display: none; }
  .sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }

  @media (max-width: 560px) { .hint { display: none; } .cap { min-height: 7em; } }
  @media (prefers-reduced-motion: reduce) {
    .panel.on .in, .panel.on .cover, .panel.on .slide, .panel.on .tick { animation: none; }
    .cover { opacity: 0; } .slide { opacity: 1; }
    * { transition: none !important; }
  }`;

  function pillsSvg() {
    const w = 100, gap = 18, x0 = (960 - (STAGES.length * w + (STAGES.length - 1) * gap)) / 2;
    return STAGES.map((name, i) => {
      const x = x0 + i * (w + gap);
      const chev = i < STAGES.length - 1
        ? `<polygon class="chev" points="${x + w + 5},20 ${x + w + 13},27 ${x + w + 5},34"/>` : '';
      return `<g class="pill" data-step="${i + 1}"><rect x="${x}" y="10" width="${w}" height="34" rx="17"/>
        <text x="${x + w / 2}" y="32" text-anchor="middle">${name}</text></g>${chev}`;
    }).join('');
  }

  // ---------------------------------------------------------------- element
  class BytesToPixels extends HTMLElement {
    static observedAttributes = ['step', 'width', 'height', 'max-height'];
    #i = 0; #ready = false; #timer = null; #$ = {};
    keyboard = true;

    get step() { return this.#i; }
    get length() { return STEPS.length; }

    connectedCallback() {
      if (!this.#ready) this.#build();
      this.#ready = true;
      this.#watchFit(['width', 'height', 'max-height'].some((a) => this.hasAttribute(a)));
      this.go(parseInt(this.getAttribute('step') || '0', 10) || 0, true);
    }
    disconnectedCallback() { this.#fitRO?.disconnect(); this.#fitRO = null; window.removeEventListener('resize', this.#onWinResize); this.pause(); }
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
      if (!this.hasAttribute('aria-label')) this.setAttribute('aria-label', 'From bytes to pixels: the rendering pipeline, step by step. Use left and right arrow keys to step, Enter to replay a step.');

      const root = this.attachShadow({ mode: 'open' });
      root.innerHTML = `<style>${CSS}</style><div class="frame">
      <svg viewBox="0 0 960 430" role="img" aria-hidden="true">
        ${pillsSvg()}
        ${PANELS.map((p, i) => `<g class="panel" data-panel="${i}">${p}</g>`).join('')}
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
        n: q('.cap .n'), t: q('.cap .t'), p: q('.cap p'), live: q('.sr'),
        prev: q('[data-a=prev]'), next: q('[data-a=next]'), play: q('[data-a=play]'),
        dots: [...root.querySelectorAll('.dots button')],
        pills: [...root.querySelectorAll('.pill')],
        panels: [...root.querySelectorAll('.panel')],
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
          const pill = e.target.closest('.pill');
          if (pill) { this.pause(); this.go(+pill.dataset.step); }
        }
      });
      root.addEventListener('mousedown', (e) => {
        if (e.target.closest('button,.pill')) e.preventDefault();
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

    // restart the current step's animations
    replay() {
      this.pause();
      const panel = this.#$.panels[this.#i];
      panel.classList.remove('on'); void panel.getBoundingClientRect(); panel.classList.add('on');
    }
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

      $.panels.forEach((g, i) => g.classList.toggle('on', i === n));
      $.pills.forEach((g, i) => {
        g.classList.toggle('cur', i + 1 === n);
        g.classList.toggle('done', i + 1 < n);
      });

      $.n.textContent = `${n + 1}/${STEPS.length}`;
      $.t.textContent = st.title;
      $.p.innerHTML = st.html;
      $.prev.disabled = n === 0; $.next.disabled = n === LAST;
      $.dots.forEach((d, i) => (i === n ? d.setAttribute('aria-current', 'step') : d.removeAttribute('aria-current')));
      $.live.textContent = `Step ${n + 1} of ${STEPS.length}: ${st.title}. ${$.p.textContent}`;
      if (changed && !silent) this.dispatchEvent(new CustomEvent('stepchange', { detail: { step: n }, bubbles: true }));
    }

    static bindReveal(deck) {
      const sync = () => {
        const slide = deck.getCurrentSlide?.();
        if (!slide) return;
        slide.querySelectorAll(TAG).forEach((el) => {
          el.keyboard = false;
          el.go(el.querySelectorAll('.fragment.visible').length);
        });
      };
      ['ready', 'slidechanged', 'fragmentshown', 'fragmenthidden'].forEach((ev) => deck.on(ev, sync));
      if (deck.isReady?.()) sync();
    }
  }

  customElements.define(TAG, BytesToPixels);
  window.BytesToPixels = BytesToPixels;
})();
