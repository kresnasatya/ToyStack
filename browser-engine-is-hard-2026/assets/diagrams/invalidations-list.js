/*
 * <invalidations-list>: an interactive walkthrough of a layout field's invalidations list,
 * and why it kept growing on every resize.
 *
 *   <script type="module" src="/rendering-engine/invalidations-list.js"></script>
 *   <invalidations-list></invalidations-list>
 *
 * Keys (when focused): → / Space / PageDown next · ← / PageUp previous · Home / End · P play/pause (pause freezes the step, play replays a finished one)
 *                      Enter replay this step · R resize · F change font size
 * Attributes: step, controls="none", theme="light|dark",
 *   width="720px" height="80vh" (any CSS lengths; the whole component shrinks to fit)
 * Reveal.js: InvalidationsList.bindReveal(Reveal), with one empty .fragment per step after the first.
 */
(() => {
  if (customElements.get('invalidations-list')) return;

  // ------------------------------------------------------------------ data
  const REAL_WORDS = 14775;
  // layout time per word for each of the 8 measured resizes (µs): layout ms ÷ 14,775 words
  const MEASURED = [[1, 126.6], [2, 157.6], [3, 263.5], [4, 234.8], [5, 269.8], [6, 301.9], [7, 337.1], [8, 485.8]];
  const usAt = (k) => {
    for (let i = 1; i < MEASURED.length; i++) {
      const [k0, u0] = MEASURED[i - 1], [k1, u1] = MEASURED[i];
      if (k <= k1) return u0 + ((k - k0) / (k1 - k0)) * (u1 - u0);
    }
    return MEASURED[MEASURED.length - 1][1];
  };
  const MAX_RESIZES = 8;
  const SLOW = 2;        // multiplies every animation delay

  const TEXT = ['The', 'quick', 'brown', 'fox', 'jumps', 'over', 'the', 'lazy', 'dog', 'again'];
  const HEAD = ['Resize', 'test'];

  // ------------------------------------------------------------------ geometry
  const FIELD = { x: 20, y: 30, w: 270, h: 190 };
  const PAGE = { x: 420, y: 30, w: 520, h: 190, ix: 470 };
  const LIST = { x: 20, y: 240, w: 920, h: 172, cx: 40, cy: 276, cw: 18, ch: 22, gap: 4, perRow: 40, rows: 4 };
  const CHART = { x0: 80, base: 570, slot: 78, bw: 50, maxH: 104, maxUs: 500 };
  const availW = (gen) => (gen % 2 ? 320 : 440);
  const wordW = (t, f) => Math.round(t.length * f * 0.56 + 12);

  function layoutWords(gen, font) {
    const limit = PAGE.ix + availW(gen), rowH = font + 14;
    let x = PAGE.ix, y = 100;
    return TEXT.map((t) => {
      const w = wordW(t, font);
      if (x + w > limit && x > PAGE.ix) { x = PAGE.ix; y += rowH; }
      const r = { x, y, w, h: font + 10 };
      x += w + 8;
      return r;
    });
  }

  // ------------------------------------------------------------------ steps
  // base: state to start from (each step starts where the previous one ended) · intro: what plays when the step opens
  const STEPS = [
    {
      title: 'The font size keeps a list of who to warn',
      html: 'A word\'s width depends on the font size. So when a word reads the font size, it tells it: <b>\u201cwarn me if you change.\u201d</b> The font size writes that word\'s name on its <b>invalidation list</b>. 10 words, 10 names.',
      base: { gen: 0, measured: false, gens: [] }, intro: 'measure', focus: 'read',
    },
    {
      title: 'Change the font: only the list gets warned',
      html: 'A script changes the font size: <code>p.style.fontSize = \'20px\'</code>. The font size then warns <b>only the words on its list</b>: \u201cmeasure again.\u201d The heading isn\'t on the list, so it\'s left alone.',
      base: { gen: 0, measured: true, gens: [0] }, intro: 'font', focus: 'set',
    },
    {
      title: 'Resize: new words sign up, old names stay',
      html: 'A resize throws away every word and builds new ones, and each new word signs up again. A resize changes the width, not the font size, so <b>nobody removes the old names</b> (grey).',
      base: { gen: 0, measured: true, gens: [0], font: 20 }, intro: 'resize', focus: 'read',
    },
    {
      title: 'Every resize, the list grows',
      html: 'Each resize adds a full set of names: <b>10</b> here, <b>14,775</b> on the real page. After 8 resizes the list holds <b>132,975</b>, most of them for words that no longer exist.',
      base: { gen: 1, measured: true, gens: [0, 1], font: 20 }, intro: 'resizes', focus: 'list',
    },
    {
      title: 'Why a long list is slow',
      html: 'So what if the list is long? Before signing up, each new word reads the <b>whole list</b>, one name at a time, to make sure its name isn\'t already there. Watch resize #8: more names, longer check, for every one of 14,775 words: <b>127 \u00b5s \u2192 486 \u00b5s</b> per word.',
      base: { gen: MAX_RESIZES - 1, measured: true, gens: 'all', font: 20 }, intro: 'walk', focus: 'list',
    },
    {
      title: 'In short',
      html: 'The list remembers who to warn. Resizing kept adding names and never removed any, so <b>each resize was slower than the last</b>. Try it: press <b>Resize</b> a few times, then <b>Change font size</b>: only then are the old names removed.',
      base: { gen: MAX_RESIZES, measured: true, gens: 'all', font: 20 }, focus: null,
    },
  ];

  // ------------------------------------------------------------------ helpers
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const fmt = (n) => Math.round(n).toLocaleString('en-US');
  const ord = (k) => (k === 1 ? '1st' : k === 2 ? '2nd' : k === 3 ? '3rd' : `${k}th`);

  function arrowSvg(cls, pts, label, ly) {
    const [a, b] = pts.slice(-2);
    const ang = Math.atan2(b[1] - a[1], b[0] - a[0]), s = 9;
    const p1 = [b[0] - s * Math.cos(ang - 0.45), b[1] - s * Math.sin(ang - 0.45)];
    const p2 = [b[0] - s * Math.cos(ang + 0.45), b[1] - s * Math.sin(ang + 0.45)];
    const end = [b[0] - 6 * Math.cos(ang), b[1] - 6 * Math.sin(ang)];
    const d = 'M' + [...pts.slice(0, -1), end].map((p) => p.join(' ')).join(' L');
    return `<g class="arrow ${cls}"><path d="${d}"/><polygon points="${b.join(',')} ${p1.join(',')} ${p2.join(',')}"/>` +
      `<text class="arrow-label" x="${(pts[0][0] + b[0]) / 2}" y="${ly}" text-anchor="middle">${label}</text></g>`;
  }

  // ------------------------------------------------------------------ styles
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
  .mono { font-family: var(--sp-mono, ui-monospace, "SF Mono", Menlo, monospace); font-variant-numeric: tabular-nums; }
  .t { font-size: 12px; fill: var(--_muted); }
  .t.strong { font-weight: 700; fill: var(--_fg); }
  .t.bad { fill: var(--_bad); font-weight: 700; }
  .t.good { fill: var(--_screen); font-weight: 700; }
  .t.blue { fill: var(--_raster); font-weight: 700; }

  .card { fill: var(--_box); stroke: var(--_line); stroke-width: 1.4; transition: stroke .25s, stroke-width .25s, opacity .3s; }
  .panel { transition: opacity .3s; }
  .panel.hot .card { stroke: var(--_fg); stroke-width: 2.4; }
  .panel.dim { opacity: .4; }
  .card-title { font-size: 15px; font-weight: 700; }
  .row-bg { fill: color-mix(in srgb, var(--_fg) 4%, transparent); }
  .row-label { font-size: 13px; fill: var(--_muted); }
  .row-val { font-size: 14px; font-weight: 700; }
  .row-val.flash { fill: var(--_bad); }
  .status { font-size: 12px; fill: var(--_muted); }
  .status.read { fill: var(--_raster); font-weight: 600; }
  .status.set { fill: var(--_bad); font-weight: 600; }

  .arrow { transition: opacity .3s; opacity: .35; }
  .arrow path { fill: none; stroke: var(--_line); stroke-width: 2.2; }
  .arrow polygon { fill: var(--_line); }
  .arrow-label { font-size: 12px; fill: var(--_muted); font-family: var(--sp-mono, ui-monospace, Menlo, monospace); }
  .arrow.on { opacity: 1; }
  .arrow.on path { stroke-dasharray: 6 5; animation: flow .5s linear infinite; }
  .arrow.read.on path { stroke: var(--_raster); } .arrow.read.on polygon { fill: var(--_raster); }
  .arrow.set.on path { stroke: var(--_bad); } .arrow.set.on polygon { fill: var(--_bad); }
  .arrow.on .arrow-label { font-weight: 700; } .arrow.read.on .arrow-label { fill: var(--_raster); } .arrow.set.on .arrow-label { fill: var(--_bad); }
  @keyframes flow { to { stroke-dashoffset: -11; } }

  .edge { stroke: var(--_muted); stroke-dasharray: 4 4; stroke-width: 1.4; transition: transform .45s; }
  .wb rect { stroke-width: 1.6; transition: x .45s, y .45s, width .45s, height .45s, opacity .4s, fill .2s, stroke .2s; }
  .wb text { transition: x .45s, y .45s, opacity .4s; }
  .wb.ok rect { fill: var(--_raster-soft); stroke: var(--_raster); }
  .wb.new rect { fill: transparent; stroke: var(--_muted); stroke-dasharray: 4 3; }
  .wb.new text { fill: var(--_muted); }
  .wb.read rect { fill: color-mix(in srgb, var(--_raster) 35%, var(--_box)); stroke: var(--_raster); stroke-width: 3; }
  .wb.dirty rect { fill: color-mix(in srgb, var(--_bad) 16%, var(--_box)); stroke: var(--_bad); stroke-width: 2.6; }
  .wb.gone rect, .wb.gone text { opacity: 0; }
  .wb.head rect { fill: color-mix(in srgb, var(--_screen) 10%, var(--_box)); stroke: var(--_screen); }
  .wb .dot { fill: var(--_bad); }
  .wb text { font-weight: 600; }

  .link line { stroke-width: 2; stroke-dasharray: 5 4; }
  .link.read line { stroke: var(--_screen); } .link.set line { stroke: var(--_bad); }
  .link rect { fill: var(--_box); stroke-width: 1.4; } .link.read rect { stroke: var(--_screen); } .link.set rect { stroke: var(--_bad); }
  .link text { font-size: 11.5px; font-weight: 700; } .link.read text { fill: var(--_screen); } .link.set text { fill: var(--_bad); }
  .keep { fill: var(--_screen); font-size: 15px; font-weight: 800; }
  .chip { transition: fill .2s, stroke .2s; }
  .chip.live { fill: var(--_raster); }
  .chip.dead { fill: color-mix(in srgb, var(--_fg) 18%, var(--_box)); }
  .chip.fresh { fill: var(--_screen); }
  .chip.mark { fill: var(--_bad); }
  .chip.walk { fill: var(--_main); }
  .chip-x { stroke: color-mix(in srgb, var(--_fg) 45%, transparent); stroke-width: 1.2; }
  .chip-n { font-size: 9.5px; font-weight: 700; fill: #fff !important; pointer-events: none; }
  .chip-n.d { fill: color-mix(in srgb, var(--_fg) 55%, transparent) !important; }
  .cursor { stroke: var(--_main); stroke-width: 2.5; }
  .key { stroke: none; }

  .bar-b { fill: var(--_main); transition: height .4s, y .4s; }
  .bar-b.ghost { fill: color-mix(in srgb, var(--_fg) 8%, transparent); }
  .bar-b.cur { fill: var(--_bad); }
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
  .bar .act { font-size: 13px; }
  .bar .sep { width: 1px; height: 22px; background: var(--_line); margin: 0 4px; }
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
    .arrow.on path { animation: none !important; }
    * { transition: none !important; }
  }`;

  // ------------------------------------------------------------------ element
  const reduceMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  class Cancelled extends Error {}

  class InvalidationsList extends HTMLElement {
    static observedAttributes = ['step', 'width', 'height', 'max-height'];
    #i = 0; #ready = false; #timer = null; #run = 0; #doneAt = 0; #frozen = false; #frozenAt = 0; #busyRun = 0;
    #st = null; // { font, gen, words: [{st}], list: [{g, i, c}], reading, setting, status, sweep, flashVal }
    keyboard = true;

    get step() { return this.#i; }
    get length() { return STEPS.length; }

    connectedCallback() {
      if (!this.#ready) this.#build();
      this.#ready = true;
      this.#watchFit(['width', 'height', 'max-height'].some((a) => this.hasAttribute(a)));
      this.go(parseInt(this.getAttribute('step') || '0', 10) || 0, true);
    }
    disconnectedCallback() {
      this.#fitRO?.disconnect(); this.#fitRO = null;
      window.removeEventListener('resize', this.#onWinResize);
      this.#stopAuto(); this.#run++;
    }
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
      if (!this.hasAttribute('aria-label')) this.setAttribute('aria-label', 'Invalidations list walkthrough. Use left and right arrow keys to step, Enter to replay a step, R to resize, F to change the font size.');

      const head = HEAD.map((t, i) => {
        const x = PAGE.ix + (i ? wordW(HEAD[0], 20) + 8 : 0), w = wordW(t, 20);
        return `<g class="wb head"><rect x="${x}" y="58" width="${w}" height="30" rx="5"/>` +
          `<text x="${x + w / 2}" y="79" text-anchor="middle" font-size="17">${t}</text></g>`;
      }).join('');
      const headEnd = PAGE.ix + wordW(HEAD[0], 20) + wordW(HEAD[1], 20) + 18;

      const root = this.attachShadow({ mode: 'open' });
      root.innerHTML = `<style>${CSS}</style><div class="frame">
      <svg viewBox="0 0 960 600" role="img" aria-hidden="true">
        <g class="panel" data-p="field">
          <rect class="card" x="${FIELD.x}" y="${FIELD.y}" width="${FIELD.w}" height="${FIELD.h}" rx="12"/>
          <text class="card-title mono" x="${FIELD.x + 16}" y="${FIELD.y + 28}">p.fontSize</text>
          <text class="t" x="${FIELD.x + 16}" y="${FIELD.y + 46}">one value + who to warn</text>
          ${['value', 'out of date?', 'invalidation list'].map((l, i) => {
            const y = FIELD.y + 60 + i * 34;
            return `<rect class="row-bg" x="${FIELD.x + 12}" y="${y}" width="${FIELD.w - 24}" height="28" rx="6"/>` +
              `<text class="row-label" x="${FIELD.x + 22}" y="${y + 19}">${l}</text>` +
              `<text class="row-val mono" data-v="${i}" x="${FIELD.x + FIELD.w - 22}" y="${y + 19}" text-anchor="end"></text>`;
          }).join('')}
          <text class="status mono" data-status x="${FIELD.x + 16}" y="${FIELD.y + FIELD.h - 12}"></text>
        </g>
        ${arrowSvg('read', [[PAGE.x - 4, 104], [FIELD.x + FIELD.w + 4, 104]], 'read + sign up', 94)}
        ${arrowSvg('set', [[FIELD.x + FIELD.w + 4, 162], [PAGE.x - 4, 162]], 'change \u2192 warn', 152)}

        <g class="panel" data-p="page">
          <rect class="card" x="${PAGE.x}" y="${PAGE.y}" width="${PAGE.w}" height="${PAGE.h}" rx="12"/>
          <text class="t strong" x="${PAGE.x + 16}" y="${PAGE.y + 20}">Page</text>
          <text class="t mono" x="${PAGE.x + 12}" y="78">&lt;h2&gt;</text>
          <text class="t mono" x="${PAGE.x + 12}" y="118">&lt;p&gt;</text>
          <text class="t" x="${headEnd}" y="78" data-head-note></text>
          ${head}
          <g class="words"></g>
          <line class="edge" x1="0" y1="58" x2="0" y2="${PAGE.y + PAGE.h - 8}"/>
          <text class="t" data-edge-label y="${PAGE.y + 20}" text-anchor="end">window edge</text>
          <text class="t" x="${PAGE.ix}" y="${PAGE.y + PAGE.h - 8}" data-gen></text>
        </g>

        <g class="panel" data-p="list">
          <rect class="card" x="${LIST.x}" y="${LIST.y}" width="${LIST.w}" height="${LIST.h}" rx="12"/>
          <text class="t strong mono" x="${LIST.cx}" y="${LIST.y + 24}">invalidation list of p.fontSize</text>
          <text class="t" x="${LIST.cx + 240}" y="${LIST.y + 24}" data-list-count></text>
          <g class="key">
            <rect class="chip live" x="660" y="${LIST.y + 13}" width="11" height="13" rx="2"/><text class="t" x="676" y="${LIST.y + 24}">word exists</text>
            <rect class="chip dead" x="782" y="${LIST.y + 13}" width="11" height="13" rx="2"/><text class="t" x="798" y="${LIST.y + 24}">word gone</text>
          </g>
          <g class="chips"></g>
          <text class="t" x="${LIST.cx}" y="${LIST.y + LIST.h - 12}" data-real></text>
        </g>

        <g class="panel" data-p="chart">
          <text class="t strong" x="20" y="440">Layout time per word, by resize</text>
          <text class="t" x="940" y="440" text-anchor="end">layout time ÷ 14,775 words · all 8 resizes measured</text>
          <g class="bars"></g>
          <line class="axis" x1="${CHART.x0 - 10}" y1="${CHART.base}" x2="940" y2="${CHART.base}"/>
        </g>
        <g class="links"></g>
      </svg>
      <div class="cap"><h3><span class="n"></span><span class="t"></span></h3><p></p></div>
      <div class="sr" aria-live="polite"></div>
      <div class="bar">
        <button type="button" data-act="prev" aria-label="Previous step" tabindex="-1">←</button>
        <button type="button" data-act="play" aria-label="Play" tabindex="-1">▶</button>
        <button type="button" data-act="next" aria-label="Next step" tabindex="-1">→</button>
        <button type="button" data-act="replay" aria-label="Replay this step" title="Replay this step (Enter)" tabindex="-1">↻</button>
        <div class="dots">${STEPS.map((s, i) => `<button type="button" data-go="${i}" tabindex="-1" aria-label="Step ${i + 1}: ${esc(s.title)}"></button>`).join('')}</div>
        <span class="sep"></span>
        <button type="button" class="act" data-act="resize" tabindex="-1">Resize</button>
        <button type="button" class="act" data-act="font" tabindex="-1">Change font size</button>
        <span class="hint"><kbd>←</kbd> <kbd>→</kbd> step · <kbd>↵</kbd> replay · <kbd>R</kbd> resize · <kbd>F</kbd> font</span>
      </div></div><div class="probe"></div>`;

      const $ = (sel) => root.querySelector(sel);
      const $$ = (sel) => [...root.querySelectorAll(sel)];
      this.$ = {
        svg: $('svg'), links: $('.links'), words: $('.words'), chips: $('.chips'), bars: $('.bars'),
        vals: $$('[data-v]'), status: $('[data-status]'), edge: $('.edge'), edgeLabel: $('[data-edge-label]'),
        gen: $('[data-gen]'), listCount: $('[data-list-count]'), real: $('[data-real]'), headNote: $('[data-head-note]'),
        read: $('.arrow.read'), set: $('.arrow.set'), panels: $$('.panel'),
        n: $('.cap .n'), t: $('.cap .t'), p: $('.cap p'), live: $('.sr'),
        play: $('[data-act=play]'), prev: $('[data-act=prev]'), next: $('[data-act=next]'), dots: $$('.dots button'),
      };

      root.addEventListener('mousedown', (e) => {
        if (e.target.closest('button')) e.preventDefault();
        if (this.keyboard) this.focus({ preventScroll: true });
      });
      root.addEventListener('click', (e) => {
        const b = e.target.closest('button'); if (!b) return;
        const a = b.dataset.act;
        if (a === 'prev') { this.#stopAuto(); this.prev(); }
        else if (a === 'next') { this.#stopAuto(); this.next(); }
        else if (a === 'play') this.toggle();
        else if (a === 'resize') this.resize();
        else if (a === 'font') this.changeFont();
        else if (a === 'replay') this.replay();
        else if (b.dataset.go) { this.#stopAuto(); this.go(+b.dataset.go); }
      });
      this.addEventListener('keydown', (e) => {
        if (!this.keyboard || e.altKey || e.ctrlKey || e.metaKey) return;
        const k = e.key;
        let handled = true;
        if (k === 'ArrowRight' || k === ' ' || k === 'PageDown') { this.#stopAuto(); this.next(); }
        else if (k === 'ArrowLeft' || k === 'PageUp') { this.#stopAuto(); this.prev(); }
        else if (k === 'Home') { this.#stopAuto(); this.go(0); }
        else if (k === 'End') { this.#stopAuto(); this.go(STEPS.length - 1); }
        else if (k === 'p' || k === 'P') this.toggle();
        else if (k === 'r' || k === 'R') this.resize();
        else if (k === 'f' || k === 'F') this.changeFont();
        else if (k === 'Enter') this.replay();
        else handled = false;
        if (handled) { e.preventDefault(); e.stopPropagation(); }
      });
    }

    replay() { this.#stopAuto(); this.go(this.#i, true, true); }
    next() { this.go(this.#i + 1); }
    prev() { this.go(this.#i - 1); }

    go(n, silent = false, force = false) {
      n = Math.max(0, Math.min(STEPS.length - 1, n));
      const changed = n !== this.#i;
      this.#i = n;
      if (this.#ready && (changed || force || !this.#st)) this.#render();
      else if (this.#ready && !changed) this.#render();
      if (changed && !silent) this.dispatchEvent(new CustomEvent('stepchange', { detail: { step: n }, bubbles: true }));
    }

    // ▶ on a paused animation resumes it; ▶ on a finished step plays its animation again.
    // ❚❚ freezes the animation where it is. The button turns back to ▶ when the animation ends.
    play() {
      if (this.#frozen) { this.#thaw(); return; }
      if (this.playing) return;
      if (STEPS[this.#i].intro) this.replay();
    }
    pause() {
      this.#stopAuto();
      if (this.#frozen) return;
      this.#frozen = true; this.#frozenAt = performance.now();
      this.shadowRoot?.getAnimations?.().forEach((a) => a.pause());
      this.#syncBtn();
    }
    get playing() { return !!this.#timer || (!!this.#busyRun && !this.#frozen); }
    toggle() { this.playing ? this.pause() : this.play(); }

    #stopAuto() {
      clearInterval(this.#timer); this.#timer = null;
      this.#syncBtn();
    }
    #thaw() {
      if (!this.#frozen) return;
      this.#frozen = false;
      if (this.#doneAt) this.#doneAt += performance.now() - this.#frozenAt; // keep the rest of the dwell
      this.shadowRoot?.getAnimations?.().forEach((a) => a.play());
      this.#syncBtn();
    }
    #syncBtn() {
      if (!this.$) return;
      const on = this.playing;
      this.$.play.textContent = on ? '❚❚' : '▶';
      this.$.play.setAttribute('aria-label', on ? 'Pause' : 'Play');
      // a step with no animation (the last one) has nothing to play
      this.$.play.disabled = !on && !this.#frozen && !STEPS[this.#i].intro;
    }

    // ---------------------------------------------------------------- state
    #baseState(b) {
      const gens = b.gens === 'all' ? Array.from({ length: b.gen + 1 }, (_, g) => g) : b.gens;
      const list = [];
      gens.forEach((g) => TEXT.forEach((_, i) => list.push({ g, i, c: '' })));
      return {
        font: b.font ?? 16, gen: b.gen, list,
        words: TEXT.map(() => ({ st: b.measured ? 'ok' : 'new' })),
        reading: false, setting: false, status: '', statusCls: '', sweep: -1, flashVal: false, headReused: false, link: null, layoutFont: null, chartGen: null,
      };
    }

    #render() {
      const s = STEPS[this.#i], $ = this.$;
      this.#run++;
      this.#st = this.#baseState(s.base);
      $.n.textContent = `${this.#i + 1}/${STEPS.length}`;
      $.t.textContent = s.title;
      $.p.innerHTML = s.html;
      $.live.textContent = `Step ${this.#i + 1} of ${STEPS.length}: ${s.title}. ${$.p.textContent}`;
      $.prev.disabled = this.#i === 0;
      $.next.disabled = this.#i === STEPS.length - 1;
      $.dots.forEach((d, i) => d.setAttribute('aria-current', i === this.#i ? 'step' : 'false'));
      const focus = { field: ['field'], read: ['field', 'page', 'list'], set: ['field', 'page', 'list'], list: ['list', 'chart'] }[s.focus];
      $.panels.forEach((p) => {
        p.classList.toggle('hot', !!focus && focus.includes(p.dataset.p) && p.dataset.p !== 'chart');
        p.classList.toggle('dim', !!focus && !focus.includes(p.dataset.p));
      });
      this.#draw();
      this.#thaw();
      this.#doneAt = s.intro ? 0 : performance.now();
      if (s.intro) this.#script(s.intro);
      else { this.#busyRun = 0; this.#syncBtn(); }
    }

    #draw() {
      const st = this.#st, $ = this.$;
      const wf = st.layoutFont ?? st.font;
      const pos = layoutWords(st.gen, wf);
      const anyDirty = st.words.some((w) => w.st === 'dirty');

      // field card
      $.vals[0].textContent = `${st.font} px`;
      $.vals[0].classList.toggle('flash', st.flashVal);
      $.vals[1].textContent = 'false';
      $.vals[2].textContent = `${st.list.length} name${st.list.length === 1 ? "" : "s"}`;
      $.status.textContent = st.status;
      $.status.setAttribute('class', `status mono ${st.statusCls}`);
      $.read.classList.toggle('on', st.reading);
      $.set.classList.toggle('on', st.setting);

      // page: one word box per word, wrapped at the window edge
      $.words.innerHTML = st.words.map((w, i) => {
        const p = pos[i];
        return `<g class="wb ${w.st}"><rect x="${p.x}" y="${p.y}" width="${p.w}" height="${p.h}" rx="5"/>` +
          `<text x="${p.x + p.w / 2}" y="${p.y + p.h / 2 + wf * 0.3}" text-anchor="middle" font-size="${wf * 0.85}">${TEXT[i]}</text>` +
          (w.st === 'dirty' ? `<circle class="dot" cx="${p.x + p.w - 2}" cy="${p.y + 2}" r="4.5"/>` : '') + '</g>';
      }).join('');
      const ex = PAGE.ix + availW(st.gen) + 4;
      $.edge.setAttribute('x1', ex); $.edge.setAttribute('x2', ex);
      $.edgeLabel.setAttribute('x', ex - 6);
      $.gen.textContent = st.link ? '' : `each word reads p.fontSize · ${st.gen === 0 ? 'built by the first layout' : `built by resize #${st.gen}`}`;
      $.headNote.textContent = st.headReused ? 'not on the list · left alone' : '';
      let links = '';
      if (st.headReused) {
        let hx = PAGE.ix;
        HEAD.forEach((t) => { const w = wordW(t, 20); links += `<text class="keep" x="${hx + w - 4}" y="60">✓</text>`; hx += w + 8; });
      }
      if (st.link && st.link.k < LIST.perRow * LIST.rows) {
        const { i, k, cls, label } = st.link, p = pos[i];
        const x1 = p.x + p.w / 2, y1 = p.y + p.h;
        const x2 = LIST.cx + (k % LIST.perRow) * (LIST.cw + LIST.gap) + LIST.cw / 2;
        const y2 = LIST.cy + Math.floor(k / LIST.perRow) * (LIST.ch + 6);
        const lw = label.length * 6.9 + 14, mx = (x1 + x2) / 2, my = Math.max(y1 + 16, (y1 + y2) / 2);
        links += `<g class="link ${cls}"><line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/>` +
          `<rect x="${mx - lw / 2}" y="${my - 11}" width="${lw}" height="20" rx="5"/>` +
          `<text class="mono" x="${mx}" y="${my + 3}" text-anchor="middle">${esc(label)}</text></g>`;
      }
      $.links.innerHTML = links;
      $.headNote.setAttribute('class', st.headReused ? 't good' : 't');

      // invalidations list: one chip per entry, grey once its word box is gone
      const cap = LIST.perRow * LIST.rows;
      let chips = '';
      st.list.slice(0, cap).forEach((e, k) => {
        const x = LIST.cx + (k % LIST.perRow) * (LIST.cw + LIST.gap);
        const y = LIST.cy + Math.floor(k / LIST.perRow) * (LIST.ch + 6);
        const dead = e.g < st.gen || (e.g === st.gen && st.words[e.i].st === 'gone');
        const cls = k === st.sweep ? 'walk' : e.c || (dead ? 'dead' : 'live');
        chips += `<rect class="chip ${cls}" x="${x}" y="${y}" width="${LIST.cw}" height="${LIST.ch}" rx="3"/>` +
          (dead && cls === 'dead' ? `<line class="chip-x" x1="${x + 3}" y1="${y + LIST.ch - 3}" x2="${x + LIST.cw - 3}" y2="${y + 3}"/>` : '') +
          `<text class="chip-n${cls === 'dead' ? ' d' : ''}" x="${x + LIST.cw / 2}" y="${y + 15}" text-anchor="middle">${e.g}</text>`;
      });
      if (st.list.length > cap) chips += `<text class="t" x="${LIST.cx + LIST.w - 40}" y="${LIST.cy + LIST.rows * (LIST.ch + 6) - 10}" text-anchor="end">+${st.list.length - cap} more</text>`;
      if (st.sweep >= 0 && st.sweep < Math.min(cap, st.list.length)) {
        const k = st.sweep, x = LIST.cx + (k % LIST.perRow) * (LIST.cw + LIST.gap) + LIST.cw / 2;
        const y = LIST.cy + Math.floor(k / LIST.perRow) * (LIST.ch + 6);
        chips += `<line class="cursor" x1="${x}" y1="${y - 5}" x2="${x}" y2="${y + LIST.ch + 5}"/>`;
      }
      if (!st.list.length) chips += `<text class="t" x="${LIST.cx}" y="${LIST.cy + 16}">empty: no word has read the font size yet</text>`;
      $.chips.innerHTML = chips;

      const deadN = st.list.filter((e) => e.g < st.gen).length;
      const liveN = st.list.length - deadN;
      $.listCount.innerHTML = `${st.list.length} names · <tspan class="blue">${liveN} current words</tspan> · ` +
        `<tspan class="${deadN ? 'bad' : ''}">${deadN} old names</tspan>`;
      $.listCount.setAttribute('class', 't');
      const gensOnList = new Set(st.list.map((e) => e.g)).size;
      const realTotal = REAL_WORDS * gensOnList, realDead = REAL_WORDS * new Set(st.list.filter((e) => e.g < st.gen).map((e) => e.g)).size;
      $.real.textContent = st.list.length
        ? `Real page: every 10 chips here = 14,775 names · ${fmt(realTotal)} on the list, ${fmt(realDead)} for words that no longer exist.`
        : 'Real page: one layout adds 14,775 names, one per word.';

      // chart: time per word, one bar per resize so far
      let bars = '';
      for (let k = 1; k <= MAX_RESIZES; k++) {
        const us = usAt(k), h = (us / CHART.maxUs) * CHART.maxH;
        const x = CHART.x0 + (k - 1) * CHART.slot;
        const shown = k <= (st.chartGen ?? st.gen);
        const measured = MEASURED.some(([m]) => m === k);
        bars += `<rect class="bar-b${shown ? (k === st.gen ? ' cur' : '') : ' ghost'}" x="${x}" y="${CHART.base - (shown ? h : 4)}" width="${CHART.bw}" height="${shown ? h : 4}" rx="3"/>` +
          `<text class="t${k === st.gen ? ' strong' : ''}" x="${x + CHART.bw / 2}" y="${CHART.base + 16}" text-anchor="middle">${ord(k)}</text>` +
          (shown ? `<text class="t mono${measured ? ' strong' : ''}" x="${x + CHART.bw / 2}" y="${CHART.base - h - 6}" text-anchor="middle">${us.toFixed(1)} µs</text>` : '');
      }
      if (st.gen === 0) bars += `<text class="t" x="490" y="${CHART.base - 30}" text-anchor="middle">No resize yet. Press Resize (or R) to add one.</text>`;
      $.bars.innerHTML = bars;
    }

    // ---------------------------------------------------------------- animation
    // a delay that stands still while the animation is paused
    #wait(ms, run) {
      let left = reduceMotion() ? 0 : ms * SLOW, last = performance.now();
      return new Promise((res, rej) => {
        const tick = () => {
          if (run !== this.#run) return rej(new Cancelled());
          const now = performance.now();
          if (!this.#frozen) left -= now - last;
          last = now;
          if (left <= 0 && !this.#frozen) return res();
          setTimeout(tick, this.#frozen ? 50 : Math.max(0, Math.min(50, left)));
        };
        tick();
      });
    }

    async #script(name) {
      const run = ++this.#run;
      this.#busyRun = run; this.#syncBtn();
      try {
        if (name === 'measure') { await this.#wait(500, run); await this.#measure(run); }
        else if (name === 'font') { await this.#wait(600, run); await this.#font(run); }
        else if (name === 'resize') { await this.#wait(700, run); await this.#resize(run); }
        else if (name === 'resizes') {
          await this.#wait(500, run);
          while (this.#st.gen < MAX_RESIZES) { await this.#resize(run, true); await this.#wait(250, run); }
        } else if (name === 'walk') {
          await this.#wait(400, run);
          await this.#walk(run);
        }
        this.#doneAt = performance.now();
      } catch (e) { if (!(e instanceof Cancelled)) throw e; }
      finally { if (this.#busyRun === run) { this.#busyRun = 0; this.#syncBtn(); } }
    }

    // every word box computes its width: fontSize.read(notify: width)
    async #measure(run, fast = false) {
      const st = this.#st;
      let added = 0;
      st.reading = true;
      for (let i = 0; i < TEXT.length; i++) {
        st.words[i].st = 'read';
        // read(notify:) checks the list first, so a reader already on it is not added twice
        let k = st.list.findIndex((e) => e.g === st.gen && e.i === i);
        const known = k >= 0;
        if (known) st.list[k].c = 'fresh';
        else { st.list.push({ g: st.gen, i, c: 'fresh' }); k = st.list.length - 1; }
        added += known ? 0 : 1;
        st.link = { i, k, cls: 'read', label: known ? `"${TEXT[i]}" already on the list` : `${st.gen ? 'new word ' : ''}"${TEXT[i]}" signs up` };
        st.status = known ? `${st.font} px · "${TEXT[i]}" already on the list`
          : st.gen ? `${st.font} px · new word "${TEXT[i]}" signs up` : `${st.font} px · "${TEXT[i]}" signs up`; st.statusCls = 'read';
        this.#draw();
        await this.#wait(fast ? 45 : 230, run);
        st.words[i].st = 'ok';
        st.list[k].c = '';
      }
      st.reading = false; st.link = null;
      st.status = added ? `${TEXT.length} names on the list` : `${TEXT.length} words measured again · no new names`; st.statusCls = '';
      this.#draw();
    }

    // a resize: throw away every word box, build new ones, each reads the font again
    async #resize(run, fast = false) {
      const st = this.#st;
      st.words.forEach((w) => { w.st = 'gone'; });
      st.headReused = false;
      st.status = 'resize: every word thrown away'; st.statusCls = 'set';
      this.#draw();
      await this.#wait(fast ? 200 : 600, run);
      st.gen++;
      st.words = TEXT.map(() => ({ st: 'new' }));
      st.status = 'building new words'; st.statusCls = '';
      this.#draw();
      await this.#wait(fast ? 120 : 450, run);
      await this.#measure(run, fast);
      st.status = `${st.list.length} names, none removed`; st.statusCls = st.gen ? 'set' : '';
      this.#draw();
    }

    // the font size changes, in three beats:
    // 1. change: the value flips, the words keep their old size
    // 2. warn: walk the list, each word on it turns red; the heading is not on it, so it is left alone
    // 3. measure again: the warned words take the new size
    // Old names (words that no longer exist) are dropped between 2 and 3, shown only when there are some.
    async #font(run) {
      const st = this.#st;
      const next = st.font === 16 ? 20 : 16;
      st.layoutFont = st.font;
      st.status = `a script runs: p.style.fontSize = '${next}px'`;
      st.statusCls = 'set';
      this.#draw();
      await this.#wait(1400, run);
      st.status = `font size ${st.font} \u2192 ${next} px`;
      st.font = next; st.flashVal = true; st.setting = true;
      this.#draw();
      await this.#wait(900, run);

      st.headReused = true;
      if (st.list.length <= 20) {
        // small list: follow it name by name so it is clear only the words on it are warned
        for (let k = 0; k < st.list.length; k++) {
          const e = st.list[k];
          e.c = 'mark';
          const alive = e.g === st.gen && st.words[e.i].st !== 'gone';
          if (alive) st.words[e.i].st = 'dirty';
          st.link = alive ? { i: e.i, k, cls: 'set', label: `warn "${TEXT[e.i]}"` } : null;
          st.status = alive ? `warn "${TEXT[e.i]}": measure again` : `name ${k + 1}: word no longer exists`;
          this.#draw();
          await this.#wait(320, run);
        }
        st.link = null;
      } else {
        st.list.forEach((e) => { e.c = 'mark'; });
        st.words.forEach((w) => { w.st = 'dirty'; });
      }
      st.status = `${st.words.length} words warned \u00b7 heading not on the list`;
      this.#draw();
      await this.#wait(1100, run);

      const before = st.list.length;
      st.list = st.list.filter((e) => e.g === st.gen);
      st.list.forEach((e) => { e.c = ''; });
      if (st.list.length < before) {
        st.status = `${fmt(before - st.list.length)} old names removed`;
        this.#draw();
        await this.#wait(1100, run);
      }

      st.layoutFont = null; st.setting = false; st.flashVal = false;
      st.words.forEach((w) => { w.st = 'ok'; });
      st.status = `words measured again at ${st.font} px`; st.statusCls = '';
      this.#draw();
      await this.#wait(600, run);
    }

    // resize #8 in slow motion: every new word reads the whole list before it signs up.
    // "The", "quick", "brown" scan fast, "fox" scans slowly, the rest only sign up; then the 8th bar appears.
    async #walk(run) {
      const st = this.#st, me = TEXT.indexOf('fox');
      st.chartGen = st.gen;
      st.words.forEach((w) => { w.st = 'gone'; });
      st.status = `resize #${st.gen + 1}: words thrown away`; st.statusCls = 'set';
      this.#draw();
      await this.#wait(900, run);
      st.gen++;
      st.words = TEXT.map(() => ({ st: 'new' }));
      st.status = 'building new words'; st.statusCls = '';
      this.#draw();
      await this.#wait(700, run);

      st.reading = true;
      for (let i = 0; i < TEXT.length; i++) {
        const word = TEXT[i], slow = i === me;
        st.words[i].st = 'read'; st.statusCls = 'read';
        if (i <= me) {
          const n = st.list.length;
          for (let k = 0; k < n; k++) {
            st.sweep = k;
            st.link = slow ? { i, k, cls: 'read', label: `"${word}" checks the list` } : null;
            st.status = slow ? `"${word}": name ${k + 1} of ${n}, not "${word}"` : `"${word}" checks ${n} names`;
            this.#draw();
            await this.#wait(slow ? (k < 5 ? 420 : 24) : 4, run);
          }
          st.sweep = -1;
        }
        st.list.push({ g: st.gen, i, c: 'fresh' });
        const k = st.list.length - 1;
        if (slow) {
          st.link = { i, k, cls: 'read', label: `not found \u2192 "${word}" signs up` };
          st.status = `not found \u00b7 "${word}" signs up`; st.statusCls = '';
          this.#draw();
          await this.#wait(1600, run);
        } else {
          st.link = null;
          st.status = i < me ? `"${word}" signs up` : `"${word}": same full check, signs up`;
          this.#draw();
          await this.#wait(i < me ? 250 : 320, run);
        }
        st.words[i].st = 'ok'; st.list[k].c = '';
      }

      st.reading = false; st.link = null; st.chartGen = null;
      st.status = `every word did this: ${usAt(st.gen).toFixed(0)} \u00b5s each`; st.statusCls = 'set';
      this.#draw();
      await this.#wait(600, run);
    }

    // bring a half-played animation to a resting state before a manual action
    #settle() {
      const st = this.#st;
      if (st.words.some((w) => w.st === 'gone')) st.gen++;
      st.words = TEXT.map(() => ({ st: 'ok' }));
      TEXT.forEach((_, i) => { if (!st.list.some((e) => e.g === st.gen && e.i === i)) st.list.push({ g: st.gen, i, c: '' }); });
      const seen = new Set();
      st.list = st.list.filter((e) => { const k = `${e.g}:${e.i}`; if (seen.has(k)) return false; seen.add(k); e.c = ''; return true; });
      Object.assign(st, { layoutFont: null, chartGen: null, reading: false, setting: false, sweep: -1, flashVal: false, link: null, status: '', statusCls: '' });
    }

    resize() { this.#manual((run) => this.#resize(run)); }
    changeFont() { this.#manual((run) => this.#font(run)); }
    async #manual(fn) {
      this.#stopAuto(); this.#thaw();
      const run = ++this.#run;
      this.#settle();
      this.#busyRun = run; this.#syncBtn();
      try { await fn(run); } catch (e) { if (!(e instanceof Cancelled)) throw e; }
      finally { if (this.#busyRun === run) { this.#busyRun = 0; this.#syncBtn(); } }
    }

    // --- Reveal.js integration: follow fragments placed inside the element
    static bindReveal(deck) {
      const sync = () => {
        const slide = deck.getCurrentSlide?.();
        if (!slide) return;
        slide.querySelectorAll('invalidations-list').forEach((el) => {
          el.keyboard = false;
          el.go(el.querySelectorAll('.fragment.visible').length);
        });
      };
      ['ready', 'slidechanged', 'fragmentshown', 'fragmenthidden'].forEach((ev) => deck.on(ev, sync));
      if (deck.isReady?.()) sync();
    }
  }

  customElements.define('invalidations-list', InvalidationsList);
  window.InvalidationsList = InvalidationsList;
})();
