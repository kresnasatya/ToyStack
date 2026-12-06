/*!
 * <enhanced-resize-pipeline> — interactive, keyboard-driven walkthrough of the window-resize
 * pipeline after layout moved to its own thread (commit 1072def), compared with bbee952.
 * Framework-free Web Component (classic script, no imports).
 *
 * Usage:
 *   <script src="/rendering-engine/enhanced-resize-pipeline.js" defer></script>
 *   <enhanced-resize-pipeline>fallback content for no-JS readers</enhanced-resize-pipeline>
 *
 * Attributes:
 *   step="0"         initial step (0-based)
 *   controls="none"  hide the button bar (e.g. in slides)
 *   theme="light|dark"  force a theme (default: follows prefers-color-scheme)
 *   width="720px"       size of the whole component (any CSS length). With width
 *   height="80vh"       and/or height set, everything (box, drawing, caption,
 *                       buttons) shrinks together to fit inside that box.
 *
 * Keyboard (when focused): → / Space / PageDown next · ← / PageUp prev ·
 *   Home first · End last · P play/pause · Enter replay this step
 *
 * JS API: el.next(), el.prev(), el.go(n), el.step, el.length,
 *   'stepchange' event (detail: { step }).
 *
 * Reveal.js: EnhancedResizePipeline.bindReveal(Reveal) — the component then follows
 *   the `.fragment` elements placed inside it (one fragment per step after 0).
 *
 * Theming: same custom properties as <good-resize-pipeline>, plus --sp-layout.
 */
(() => {
  if (customElements.get('enhanced-resize-pipeline')) return;

  // ---------------------------------------------------------------- numbers (from the traces)
  const LAYOUT_MS = 16, BP_LAYOUT_MS = 35, JOB_MS = 0.04, PAINT_MS = 4.9, RASTER_MS = 3.8;
  const EVENT_MS = 1000 / 55;
  const OLD_LAYOUT_MS = 75, OLD_PAINT_MS = 11;
  const FRAME_MS = 1000 / 60;

  // ---------------------------------------------------------------- geometry
  // row A: main thread (y 44–124) · row B: preview (main), browser.layout, other queues (y 172–236)
  const NODES = [
    { id: 'resize',  x: 34,  y: 44,  w: 120, h: 80, t: 'main',   title: 'Resize event', sub: ['from macOS', ''], live: 1, step: 5 },
    { id: 'job',     x: 174, y: 44,  w: 110, h: 80, t: 'main',   title: 'Start job',    sub: ['send a tree copy', '~0.04 ms'], step: 1 },
    { id: 'install', x: 404, y: 44,  w: 110, h: 80, t: 'main',   title: 'Install',      sub: ['the new tree', '~0.04 ms'], step: 1 },
    { id: 'paint',   x: 534, y: 44,  w: 150, h: 80, t: 'main',   title: 'Paint',        sub: ['near the viewport', '~4.9 ms'], step: 4 },
    { id: 'preview', x: 34,  y: 172, w: 120, h: 64, t: 'main',   title: 'Preview',      sub: ['scale the last', 'picture'], step: 2 },
    { id: 'layout',  x: 214, y: 172, w: 260, h: 64, t: 'layout', title: 'Layout on a value tree', sub: ['~16 ms, ~35 ms at the breakpoint', ''], live: 1, step: 1 },
    { id: 'raster',  x: 544, y: 172, w: 120, h: 64, t: 'raster', title: 'Raster',       sub: ['~3.8 ms'], step: 4 },
    { id: 'upload',  x: 684, y: 172, w: 130, h: 64, t: 'raster', title: 'Upload tiles', sub: ['swap when complete'], step: 7 },
    { id: 'screen',  x: 852, y: 44,  w: 90,  h: 192, t: 'screen', title: 'Screen',      sub: [''], step: 7 },
  ];
  const ARROWS = {
    'a-job':     [[154, 84], [174, 84]],
    'a-prev':    [[94, 124], [94, 172]],
    'a-lay':     [[229, 124], [229, 172]],
    'a-install': [[459, 172], [459, 124]],
    'a-paint':   [[514, 84], [534, 84]],
    'a-raster':  [[604, 124], [604, 172]],
    'a-up':      [[664, 204], [684, 204]],
    'a-screen':  [[814, 204], [852, 204]],
    'a-prev-screen': [[94, 236], [94, 256], [897, 256], [897, 236]],
  };
  // row A badges sit on the top edge, row B badges just under the box (clear of the lane labels and live text)
  const BADGE_POS = Object.fromEntries(NODES.map((n) => [n.id, [n.x + n.w / 2, n.y > 150 ? n.y + n.h + 9 : n.y]]));

  // ---------------------------------------------------------------- timelines
  const X0 = 80, WD = 860;
  const LANE_Y = [425, 453, 481], LANE_H = 22;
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
  const blocksSvg = (T, list, y, cls) => {
    const x = xs(T);
    let s = '';
    list.forEach((b) => {
      if (b.s >= T) return; // clip to the visible span
      const bx = x(b.s), bw = Math.max(1.5, x(Math.min(b.e, T)) - bx);
      s += `<rect class="blk ${cls} k-${b.k}${b.bp ? ' bp' : ''}" x="${bx}" y="${y}" width="${bw}" height="${LANE_H}" rx="2"/>`;
      if (b.l && bw > b.l.length * 6.4 + 10) {
        s += `<text class="blk-label" x="${bx + bw / 2}" y="${y + 15}" text-anchor="middle">${b.l}</text>`;
      }
    });
    return s;
  };
  const ceilFrame = (t) => Math.ceil(t / FRAME_MS - 1e-9) * FRAME_MS;

  // 1072def: the main thread starts a job, the layout thread lays out, the main thread installs
  // and paints, raster runs on other queues, the picture goes up at the next frame boundary
  const afterSpec = (T, bpAt) => {
    const main = [], layout = [], raster = [], presents = [];
    let t = 0, n = 0, bpDone = false;
    while (t < T) {
      const bp = bpAt != null && !bpDone && t >= bpAt;
      if (bp) bpDone = true;
      const dur = bp ? BP_LAYOUT_MS : LAYOUT_MS, e = t + JOB_MS + dur;
      main.push({ s: t, e: t + JOB_MS, k: 'job' });
      layout.push({ s: t + JOB_MS, e, k: 'layout', bp, l: bp ? '800 px' : '' });
      main.push({ s: e, e: e + PAINT_MS, k: 'paint' });
      raster.push({ s: e + PAINT_MS, e: e + PAINT_MS + RASTER_MS, k: 'raster' });
      presents.push(ceilFrame(e + PAINT_MS + RASTER_MS) + (++n % 4 === 0 ? FRAME_MS : 0));
      t = e + PAINT_MS;
    }
    return { T, lanes: [['main', main, 'm'], ['layout', layout, 'l'], ['raster', raster, 'r']], presents };
  };
  // bbee952: layout and paint after each other on the main thread
  const beforeMain = (T) => {
    const main = [];
    for (let t = 0; t < T; t += OLD_LAYOUT_MS + OLD_PAINT_MS) {
      main.push({ s: t, e: t + OLD_LAYOUT_MS, k: 'layout', l: 'layout ~75 ms' });
      main.push({ s: t + OLD_LAYOUT_MS, e: t + OLD_LAYOUT_MS + OLD_PAINT_MS, k: 'paint' });
    }
    return main;
  };

  // step 1: the main thread before vs after
  const threadSvg = (() => {
    const T = 500, a = afterSpec(T);
    return rowLabel(LANE_Y[0] + 15, 'before') + rowLabel(LANE_Y[1] + 15, 'main') + rowLabel(LANE_Y[2] + 15, 'layout') +
      LANE_Y.map((y) => `<rect class="lane-bg" x="${X0}" y="${y}" width="${WD}" height="${LANE_H}" rx="3"/>`).join('') +
      blocksSvg(T, beforeMain(T), LANE_Y[0], 'm') +
      blocksSvg(T, a.lanes[0][1], LANE_Y[1], 'm') +
      blocksSvg(T, a.lanes[1][1], LANE_Y[2], 'l') +
      `<text class="tl-note" x="${X0}" y="522">before (bbee952): layout + paint, ~86 ms on the main thread per picture</text>` +
      `<text class="tl-note" x="${X0}" y="538">after (1072def): main thread ~5 ms (start job, install, paint) · layout ~16 ms on browser.layout</text>` +
      axisSvg(T, 100, (t) => `${t} ms`);
  })();

  // step 3: layouts at an older width — thrown away before, shown after
  const keptSvg = (() => {
    const n = 20, gap = 6, w = (WD - gap * (n - 1)) / n;
    let s = rowLabel(452, 'before') + rowLabel(510, 'after');
    for (let i = 0; i < n; i++) {
      const x = X0 + i * (w + gap), last = i === n - 1;
      s += `<rect class="${last ? 'line-shift' : 'thrown'}" x="${x}" y="436" width="${w}" height="24" rx="3"/>` +
        (last ? '' : `<text class="x-mark" x="${x + w / 2}" y="453" text-anchor="middle">✕</text>`) +
        `<rect class="line-shift" x="${x}" y="494" width="${w}" height="24" rx="3"/>`;
    }
    return s + `<text class="tl-note bad" x="${X0}" y="430">963 of 1,013 layouts thrown away: a newer width had arrived meanwhile</text>` +
      `<text class="tl-note good" x="${X0}" y="488">every finished layout is a complete picture, so it is shown</text>` +
      `<text class="tl-note" x="${X0}" y="548">each block is one finished layout · grey ✕ = thrown away · green = shown · schematic</text>`;
  })();

  // step 4: each step got cheaper
  const cheaperSvg = (() => {
    const rows = [
      ['paragraphs', 1407, 41, '1,407 paragraphs broken into lines again', '41 broken into lines again: the others still fit'],
      ['paint', 10.8, 4.9, '~10.8 ms: far-off nodes built too', '~4.9 ms: viewport ± 2 screens only'],
    ];
    let s = '';
    rows.forEach(([l, before, after, bl, al], i) => {
      const y = 425 + i * 44, w = (v) => Math.max(3, (v / before) * WD);
      s += rowLabel(y + 12, l) +
        `<rect class="bar-before" x="${X0}" y="${y}" width="${w(before)}" height="16" rx="3"/>` +
        `<text class="blk-label" x="${X0 + 8}" y="${y + 12}">before: ${bl}</text>` +
        `<rect class="bar-after" x="${X0}" y="${y + 19}" width="${w(after)}" height="16" rx="3"/>` +
        `<text class="tl-note good" x="${X0 + w(after) + 8}" y="${y + 31}">after: ${al}</text>`;
    });
    // raster itself didn't get cheaper: it moved off the main thread
    const ry = 425 + 2 * 44, rw = (RASTER_MS / 10.8) * WD;
    return s + rowLabel(ry + 12, 'raster') +
      `<rect class="bar-same" x="${X0}" y="${ry}" width="${rw}" height="16" rx="3"/>` +
      `<text class="tl-note strong" x="${X0 + rw + 8}" y="${ry + 12}">same ~3.8 ms, but on other queues · tiles uploaded in steps</text>`;
  })();

  // step 6: resize events that reach the engine, against how busy the main thread is
  const eventsSvg = (() => {
    const T = 500, x = xs(T), a = afterSpec(T);
    const ticks = (every, y) => {
      let s = '';
      for (let t = every / 2; t < T; t += every) s += `<rect class="ev" x="${x(t) - 1}" y="${y - 6}" width="2.5" height="${LANE_H + 12}" rx="1"/>`;
      return s;
    };
    return `<text class="tl-note strong" x="${X0}" y="432">bbee952 · main thread busy ~86 ms per picture → ~6 events per second get through</text>` +
      rowLabel(456, 'before') + `<rect class="lane-bg" x="${X0}" y="441" width="${WD}" height="${LANE_H}" rx="3"/>` +
      blocksSvg(T, beforeMain(T), 441, 'm faint') + ticks(1000 / 6, 441) +
      `<text class="tl-note strong" x="${X0}" y="492">1072def · main thread busy ~5 ms per picture → ~55 events per second get through</text>` +
      rowLabel(516, 'after') + `<rect class="lane-bg" x="${X0}" y="501" width="${WD}" height="${LANE_H}" rx="3"/>` +
      blocksSvg(T, a.lanes[0][1], 501, 'm faint') + ticks(EVENT_MS, 501) +
      `<text class="tl-note" x="${X0}" y="545">tall dark mark = a resize event that reached the engine · orange = main thread busy · schematic</text>` +
      axisSvg(T, 100, (t) => `${t} ms`);
  })();

  // step 7: one trace each, 2 s of dragging
  const resultSvg = (() => {
    const T = 2000, x = xs(T);
    let s = rowLabel(452, 'before') + rowLabel(514, 'after') +
      `<text class="tl-note strong" x="${X0}" y="434">bbee952 · ~10 fps · 155 ms from resize to new picture (median)</text>` +
      `<rect class="lane-bg" x="${X0}" y="440" width="${WD}" height="20" rx="3"/>` +
      `<text class="tl-note strong" x="${X0}" y="496">1072def · ~47 fps · 38 ms from resize to new picture (median)</text>` +
      `<rect class="lane-bg" x="${X0}" y="502" width="${WD}" height="20" rx="3"/>`;
    for (let t = 155; t < T; t += 100) s += `<rect class="pic" x="${x(t)}" y="440" width="3" height="20" rx="1"/>`;
    for (let t = 38; t < T; t += 1000 / 47) s += `<rect class="pic" x="${x(t)}" y="502" width="3" height="20" rx="1"/>`;
    return s + `<text class="tl-note" x="${X0}" y="540">green mark = a new picture with the new width · the scaled preview is not counted</text>` +
      axisSvg(T, 500, (t) => `${t / 1000} s`);
  })();

  // ---------------------------------------------------------------- before → after panel
  const CMP = [
    ['layout', 'Layout', 75, 16, '~75 ms', '~16 ms'],
    ['main', 'Main / picture', 86, 5, '~86 ms', '~5 ms'],
    ['bp', 'Breakpoint', 700, 35, '~0.7 s frozen', '~35 ms'],
    ['events', 'Resize events', 6, 55, '~6 per s', '~55 per s'],
    ['fps', 'New pictures', 10, 47, '~10 fps', '~47 fps'],
  ];

  // ---------------------------------------------------------------- steps
  const ALL = CMP.map((r) => r[0]);
  const live = (tl) => ({ title: 'Half a second of dragging', note: 'schematic, to scale · each job takes the latest width', axisStep: 100, ...tl });
  const STEPS = [
    {
      title: 'The resize pipeline, enhanced',
      html: 'In the previous version, layout ran on the <b>main thread</b> (orange), so the window waited for it. Now layout runs on its own thread, <b>browser.layout</b> (purple). The main thread only starts a layout job, installs the result and paints, and a <b>preview</b> keeps the window filled in the meantime. The panel on the right compares <code>bbee952</code> (before) with <code>1072def</code> (after).',
      active: null, flows: [], badges: {}, rows: ALL,
      tl: { title: 'Main thread over time', custom: '<text class="tl-empty" x="480" y="480" text-anchor="middle">Press → to follow the new path</text>' },
    },
    {
      title: 'Layout runs on its own thread',
      html: 'Because the layout tree is now a value, the main thread can <b>send a copy</b> of it to the layout thread (~0.04 ms). The layout thread lays it out (~16 ms), and the main thread <b>installs the finished tree</b> in one step (~0.04 ms). Until then, the old picture stays on screen. Main-thread time per picture went from <b>~86 ms</b> to <b>~5 ms</b>.',
      active: ['job', 'layout', 'install', 'paint'], flows: ['a-lay', 'a-install', 'a-paint'], badges: { layout: '~16 ms off the main thread' }, rows: ['layout', 'main'],
      tl: { title: 'Main thread before vs. after', note: '500 ms, to scale', custom: threadSvg },
    },
    {
      title: 'A preview while layout runs',
      html: 'While a layout is running, the window shows the <b>last picture, scaled</b> to the new size. It is a bit blurry, but the window never shows an empty gap or a frozen picture. Watch the window (slowed down 4×): the text turns pale and the dashed line marks the old width while it is a scaled preview; both disappear when a new picture with the new width arrives.',
      active: ['resize', 'preview', 'screen'], flows: ['a-prev', 'a-prev-screen'], badges: { preview: 'last picture, scaled' }, rows: [], live: true,
      tl: live(afterSpec(500)),
    },
    {
      title: 'Older layouts are shown, not thrown away',
      html: 'A layout that started at an older width is still a <b>complete layout</b>, so it is shown instead of thrown away, and the next job starts at the newest width. Before this change, <b>963 of 1,013</b> layouts in one trace were thrown away, because a newer size had arrived while they were running.',
      active: ['layout', 'install', 'paint'], flows: ['a-install', 'a-paint'], badges: { install: 'older width: still shown' }, rows: ['fps'],
      tl: { title: 'Finished layouts during one drag', note: 'from one trace each', custom: keptSvg },
    },
    {
      title: 'Each step got cheaper',
      html: 'A paragraph <b>keeps its line breaks</b> as long as they still fit the new width, so only about <b>41 of 1,407</b> paragraphs are broken into lines again per step. Paint no longer builds nodes far outside the <b>viewport</b> (it keeps 2 screens above and below): <b>10.8 → 4.9 ms</b>. Raster still takes about <b>3.8 ms</b>, but on other queues, and the tiles are uploaded in steps and swapped in when all are ready.',
      active: ['layout', 'paint', 'raster', 'upload'], flows: ['a-raster', 'a-up'], badges: { layout: '41 of 1,407 paragraphs', paint: '10.8 → 4.9 ms', upload: 'swap when complete' }, rows: ['layout', 'main'],
      tl: { title: 'Work per resize step', note: 'to scale within each row', custom: cheaperSvg },
    },
    {
      title: 'About 55 resize events per second',
      html: 'macOS merges resize events while the main thread is busy. Before, it was busy for ~86 ms per picture, so only about <b>6 events per second</b> got through. Now it is busy for ~5 ms, so about <b>55 per second</b> reach the engine. Each event takes a few microseconds: it scales the preview and, if the layout thread is free, starts a new job.',
      active: ['resize', 'job', 'preview'], flows: ['a-job', 'a-prev'], badges: { resize: '~6 → ~55 per second' }, rows: ['events'], live: true,
      tl: { title: 'Resize events reaching the engine', note: '500 ms, to scale', custom: eventsSvg },
    },
    {
      title: 'The breakpoint no longer freezes the window',
      html: 'Crossing the page\'s <b>800 px CSS breakpoint</b> still costs more: about <b>35 ms</b> of layout (red block below). But that now happens on the layout thread, so the main thread keeps handling resize events and the preview keeps the window filled. Before, it froze the window for about <b>0.7 s</b>. Watch the window cross the dashed line.',
      active: ['layout', 'preview', 'screen'], flows: ['a-prev', 'a-prev-screen'], badges: { layout: '~35 ms at 800 px' }, rows: ['bp'], live: true, bp: true,
      tl: live({ ...afterSpec(500, 200), title: 'Half a second of dragging, crossing the breakpoint' }),
    },
    {
      title: 'From ~10 to ~47 fps',
      html: 'I recorded one trace with each version while dragging the window on the same page. New pictures with the new width went from about <b>10</b> to about <b>47</b> per second, and the time from a resize to its new picture went from <b>155 ms</b> to <b>38 ms</b> (median). Only pictures from a new layout count, not the scaled preview.',
      active: ['raster', 'upload', 'screen'], flows: ['a-up', 'a-screen'], badges: { screen: '~47 fps' }, rows: ALL,
      tl: { title: 'bbee952 vs. 1072def, while dragging', note: 'medians from the two traces', custom: resultSvg },
    },
    {
      title: 'Not 60 fps yet',
      html: 'One layout job still takes about <b>16 ms</b>, almost a whole frame (16.7 ms), so a new picture isn\'t ready for every frame. And uploading a new picture sometimes takes <b>two frames</b>. The grey frames below show the same picture again.',
      active: ['layout', 'upload', 'screen'], flows: [], badges: { layout: '~16 ms ≈ one frame', upload: 'sometimes 2 frames', screen: '~47, not 60' }, rows: ALL, live: true,
      tl: live({ ...afterSpec(200), title: '200 ms of dragging, frame by frame', axisStep: 50 }),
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
    const tall = n.h >= 80, ty = n.id === 'screen' ? n.y + 90 : n.y + (tall ? 32 : 24);
    let s = `<g class="node ${n.t}" data-id="${n.id}" data-step="${n.step}">` +
      `<rect class="box" x="${n.x}" y="${n.y}" width="${n.w}" height="${n.h}" rx="10"/>` +
      `<text class="title" x="${n.x + n.w / 2}" y="${ty}" text-anchor="middle">${n.title}</text>`;
    n.sub.forEach((line, i) => {
      const attr = n.id === 'screen' ? ' data-screen-sub' : n.live === i ? ' data-live-sub' : '';
      s += `<text class="sub"${attr} x="${n.x + n.w / 2}" y="${ty + (tall ? 20 : 17) + i * 15}" text-anchor="middle">${line}</text>`;
    });
    return s + '</g>';
  }

  function badgeSvg(id, text) {
    const [cx, cy] = BADGE_POS[id];
    const w = text.length * 6.7 + 18;
    const x = Math.min(950 - w, cx - w / 2);
    return `<g class="badge"><rect x="${x}" y="${cy - 11}" width="${w}" height="22" rx="11"/>` +
      `<text x="${x + w / 2}" y="${cy + 4}" text-anchor="middle">${esc(text)}</text></g>`;
  }

  function timelineSvg(spec) {
    let s = `<text class="tl-title" x="20" y="410">${esc(spec.title)}</text>` +
      `<text class="tl-note" x="940" y="410" text-anchor="end">${esc(spec.note || '')}</text>`;
    if (spec.custom) return s + spec.custom;
    const x = xs(spec.T);
    spec.lanes.forEach(([label, list, cls], i) => {
      const y = LANE_Y[i];
      s += rowLabel(y + 15, label) + `<rect class="lane-bg" x="${X0}" y="${y}" width="${WD}" height="${LANE_H}" rx="3"/>` +
        blocksSvg(spec.T, list, y, cls);
    });
    // 60 Hz frames: green when a new picture went up during that frame
    s += rowLabel(521, '60 Hz');
    for (let t = 0; t + FRAME_MS <= spec.T + 1e-6; t += FRAME_MS) {
      const fresh = spec.presents.some((p) => p >= t - 1e-6 && p < t + FRAME_MS - 1e-6);
      s += `<rect class="frm${fresh ? ' new' : ''}" x="${x(t) + 1}" y="510" width="${Math.max(2, x(FRAME_MS) - X0 - 3)}" height="14" rx="1.5"/>`;
    }
    s += `<text class="tl-note" x="${X0}" y="540">green = a new picture with the new width that frame · grey = the same picture (or the preview) again</text>`;
    return s + axisSvg(spec.T, spec.axisStep, (t) => `${t} ms`);
  }

  // "Window vs picture" panel + "before → after" panel, drawn under the nodes
  const WIN = { x: 40, y: 268, maxW: 400, minW: 220, h: 92 };
  const BP = 318; // where the demo window crosses the page's 800 px breakpoint
  const toPx = (w) => Math.round((w * 800) / BP); // demo units → page px
  const SLOWMO = 4; // the live window runs 4× slower than real time
  const PANEL = { x: 500, w: 430 };
  function demoSvg() {
    let lines = '';
    for (let i = 0; i < 5; i++) lines += `<rect class="txt" x="${WIN.x + 10}" y="${WIN.y + 24 + i * 12}" height="6" rx="3"/>`;
    let rows = '';
    CMP.forEach(([id, label, before, after, bl, al], i) => {
      const y = 268 + i * 26, bx = PANEL.x + 104, max = Math.max(before, after);
      const w = (v) => Math.max(2, (v / max) * (PANEL.w - 104 - 90));
      rows += `<g class="cmp" data-row="${id}">` +
        `<text class="t" x="${PANEL.x}" y="${y + 13}">${label}</text>` +
        `<rect class="bar-before" x="${bx}" y="${y + 3}" width="${w(before)}" height="8" rx="3"/>` +
        `<text class="t mono" x="${bx + w(before) + 6}" y="${y + 11}">${bl}</text>` +
        `<rect class="bar-after" x="${bx}" y="${y + 13}" width="${w(after)}" height="8" rx="3"/>` +
        `<text class="t mono good" x="${bx + w(after) + 6}" y="${y + 21}">${al}</text></g>`;
    });
    return `<g class="demo" transform="translate(0,60)">
      <text class="t strong" x="34" y="252" data-win-title>Window vs. picture on screen</text>
      <text class="t" x="460" y="252" text-anchor="end" data-win-label></text>
      <rect class="desk" x="30" y="262" width="430" height="104" rx="8"/>
      <rect class="gapfill" x="${WIN.x}" y="${WIN.y}" width="0" height="${WIN.h}"/>
      <rect class="picbg" x="${WIN.x}" y="${WIN.y}" width="${WIN.maxW}" height="${WIN.h}" rx="3"/>
      <rect class="titlebar" x="${WIN.x}" y="${WIN.y}" width="${WIN.maxW}" height="12" rx="3"/>
      <g class="txtlines">${lines}</g>
      <line class="picmark" x1="${WIN.x + WIN.maxW}" y1="${WIN.y + 12}" x2="${WIN.x + WIN.maxW}" y2="${WIN.y + WIN.h}"/>
      <rect class="winframe" x="${WIN.x}" y="${WIN.y}" width="${WIN.maxW}" height="${WIN.h}" rx="3"/>
      <rect class="grip" x="${WIN.x + WIN.maxW - 3}" y="${WIN.y + WIN.h / 2 - 16}" width="6" height="32" rx="3"/>
      <g class="bp-mark"><line x1="${WIN.x + BP}" y1="262" x2="${WIN.x + BP}" y2="366"/>
        <text class="t" x="${WIN.x + BP + 4}" y="${WIN.y + WIN.h - 6}">800 px</text></g>
      <text class="t" x="34" y="386" data-stale-txt></text>

      <text class="t strong" x="${PANEL.x}" y="252">Before → after</text>
      <rect class="bar-before" x="${PANEL.x + 210}" y="244" width="10" height="7" rx="3"/><text class="t" x="${PANEL.x + 224}" y="252">bbee952</text>
      <rect class="bar-after" x="${PANEL.x + 290}" y="244" width="10" height="7" rx="3"/><text class="t" x="${PANEL.x + 304}" y="252">1072def</text>
      ${rows}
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
    --_layout: var(--sp-layout, #7048e8); --_layout-soft: var(--sp-layout-soft, #f1edfd);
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
      --_layout: var(--sp-layout, #9775fa); --_layout-soft: var(--sp-layout-soft, #251d3d);
    }
  }
  :host([theme="dark"]) {
    --_bg: var(--sp-bg, #16181d); --_fg: var(--sp-fg, #e6e6e6); --_muted: var(--sp-muted, #9aa0a6);
    --_line: var(--sp-line, #3a3f47); --_box: var(--sp-box, #1f232a);
    --_main: var(--sp-main, #ff8a4c); --_main-soft: var(--sp-main-soft, #3a2418);
    --_raster: var(--sp-raster, #5aa9f0); --_raster-soft: var(--sp-raster-soft, #15283d);
    --_screen: var(--sp-screen, #69db7c); --_bad: var(--sp-bad, #ff6b6b);
      --_layout: var(--sp-layout, #9775fa); --_layout-soft: var(--sp-layout-soft, #251d3d);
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
  .lines .txt.redo { fill: var(--_main); } .lines .txt.shift { fill: var(--_screen); }
  .gapfill { fill: color-mix(in srgb, var(--_bad) 16%, transparent); }
  .winframe { fill: none; stroke: var(--_fg); stroke-width: 2; }
  .grip { fill: var(--_fg); }
  .bp-mark { display: none; } .bp .bp-mark { display: inline; }
  .bp-mark line { stroke: var(--_bad); stroke-width: 1.5; stroke-dasharray: 4 3; }
  .bp-mark text { fill: var(--_bad) !important; font-weight: 600; }
  .bar-before { fill: color-mix(in srgb, var(--_bad) 70%, var(--_box)); }
  .bar-after { fill: var(--_screen); }
  .cmp { transition: opacity .35s; } .cmp.dim { opacity: .25; }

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

  .lane.layout { stroke: var(--_layout); fill: color-mix(in srgb, var(--_layout) 4%, transparent); }
  .lane-label.layout { fill: var(--_layout); letter-spacing: .02em; }
  .node.layout .box { stroke: var(--_layout); fill: var(--_layout-soft); }
  .blk.l { fill: var(--_layout); } .blk.k-job { fill: var(--_fg); }
  .txtlines.scaled .txt { fill: color-mix(in srgb, var(--_fg) 10%, var(--_box)); }
  .thrown { fill: color-mix(in srgb, var(--_fg) 14%, transparent); }
  .x-mark { font-size: 12px; fill: var(--_muted) !important; }
  .tl text.blk-label { font-size: 11px; }
  .blk.l.bp { fill: var(--_bad); }
  .blk.faint { opacity: .45; }
  .ev { fill: var(--_fg); }
  .bar-same { fill: color-mix(in srgb, var(--_raster) 70%, var(--_box)); }
  .picmark { stroke: var(--_main); stroke-width: 1.5; stroke-dasharray: 3 3; opacity: 0; transition: opacity .15s; }
  .scaled-on .picmark { opacity: 1; }

  @media (max-width: 560px) { .hint { display: none; } .cap { min-height: 7em; } }
  @media (prefers-reduced-motion: reduce) {
    .arrow.flow path { animation: none !important; }
    * { transition: none !important; }
  }`;

  // ---------------------------------------------------------------- element
  const reduceMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const LINE_FRACS = [0.92, 0.78, 0.95, 0.6, 0.85];

  class EnhancedResizePipeline extends HTMLElement {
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
      if (!this.hasAttribute('aria-label')) this.setAttribute('aria-label', 'Resize pipeline with layout on its own thread, walkthrough. Use left and right arrow keys to step, Enter to replay a step.');

      const root = this.attachShadow({ mode: 'open' });
      root.innerHTML = `<style>${CSS}</style><div class="frame">
      <svg viewBox="0 0 960 652" role="img" aria-hidden="true">
        <rect class="lane main" x="20" y="10" width="676" height="124" rx="12"/>
        <text class="lane-label main" x="34" y="28">MAIN THREAD</text>
        <rect class="lane main" x="20" y="144" width="148" height="100" rx="12"/>
        <text class="lane-label main" x="34" y="160">MAIN THREAD</text>
        <rect class="lane layout" x="184" y="144" width="320" height="100" rx="12"/>
        <text class="lane-label layout" x="296" y="160">browser.layout</text>
        <rect class="lane raster" x="524" y="144" width="304" height="100" rx="12"/>
        <text class="lane-label raster" x="626" y="160">other queues</text>
        ${Object.entries(ARROWS).map(([id, p]) => arrowSvg(id, p)).join('')}
        ${NODES.map(nodeSvg).join('')}
        ${demoSvg()}
        <g class="badges"></g>
        <g class="tl" transform="translate(0,72)"></g>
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
        dots: $$('.dots button'), nodes: $$('.node'), arrows: $$('.arrow'), cmp: $$('.cmp'),
        screenSub: $('[data-screen-sub]'), resizeSub: liveSubs[0], layoutSub: liveSubs[1],
        frame: $('.winframe'), grip: $('.grip'), gap: $('.gapfill'),
        picbg: $('.picbg'), titlebar: $('.titlebar'), lines, winLabel: $('[data-win-label]'),
        staleTxt: $('[data-stale-txt]'), txtlines: $('.txtlines'), picmark: $('.picmark'), winTitle: $('[data-win-title]'),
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
      $.demo.classList.toggle('lines', !!s.demo?.lines);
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
      this.$.resizeSub.textContent = '';
      this.$.layoutSub.textContent = '';
      this.$.screenSub.textContent = s.live ? 'new picture' : '';
      this.#drawDemo({ win: WIN.maxW, pic: WIN.maxW, staleTxt: 'screen up to date: the picture matches the window', live: false });
    }

    // the picture always fills the window: a picture laid out for another width is scaled.
    // Widths are drawn in demo units and labelled in page px (the dashed line is 800 px).
    #drawDemo({ win, pic, staleTxt, stale, live }) {
      const $ = this.$, k = win / pic, scaled = Math.abs(win - pic) > 1;
      $.frame.setAttribute('width', win);
      $.grip.setAttribute('x', WIN.x + win - 3);
      $.picbg.setAttribute('width', win);
      $.titlebar.setAttribute('width', win);
      $.lines.forEach((l, i) => l.setAttribute('width', Math.max(0, (pic * LINE_FRACS[i] - 20) * k)));
      $.txtlines.classList.toggle('scaled', scaled);
      $.picmark.setAttribute('x1', WIN.x + pic); $.picmark.setAttribute('x2', WIN.x + pic);
      $.demo.classList.toggle('scaled-on', scaled);
      $.winTitle.textContent = live ? 'Window vs. picture · 4× slower' : 'Window vs. picture on screen';
      $.winLabel.textContent = `window ${toPx(win)} px · picture ${toPx(pic)} px`;
      $.staleTxt.textContent = staleTxt;
      $.staleTxt.classList.toggle('bad', !!stale);
    }

    // --- live simulation: ~55 resize events per second reach the engine. When the layout
    //     thread is free and the width changed, a job starts at the latest width; its picture
    //     goes up at the next frame boundary after paint and raster. Meanwhile: the preview.
    //     Runs SLOWMO times slower than real time, so the preview is visible at all.
    #startSim(bp) {
      const winAt = (t) => WIN.minW + (WIN.maxW - WIN.minW) * (0.5 - 0.5 * Math.cos(t / 320));
      this.#sim = {
        last: performance.now(), t: 0, nextEv: 0, events: 0, evW: null, startedW: null,
        jobs: 0, job: null, freeAt: 0, laid: WIN.minW, pic: WIN.minW, queue: [], frames: [],
      };
      const tick = (ts) => {
        const sim = this.#sim; if (!sim) return;
        const dt = Math.min(64, ts - sim.last) / SLOWMO; sim.last = ts; sim.t += dt;
        const win = winAt(sim.t);

        // every event reaches the engine now: the main thread is almost always free
        while (sim.t >= sim.nextEv) { sim.events++; sim.evW = winAt(sim.nextEv); sim.evAt = sim.nextEv; sim.nextEv += EVENT_MS; }

        // layout thread: phases end at their exact times, not at the next animation frame
        for (;;) {
          if (!sim.job) {
            if (sim.evW === null || Math.abs(sim.evW - sim.startedW) < 0.05) break;
            const crosses = bp && (sim.laid < BP) !== (sim.evW < BP);
            sim.job = { start: Math.max(sim.freeAt, sim.evAt), dur: crosses ? BP_LAYOUT_MS : LAYOUT_MS, target: sim.evW, n: ++sim.jobs, bp: crosses };
            sim.startedW = sim.evW;
          }
          const job = sim.job, end = job.start + JOB_MS + job.dur;
          if (sim.t < end) break;
          // install + paint on the main thread, raster on other queues, then the next frame
          sim.laid = job.target;
          const at = ceilFrame(end + PAINT_MS + RASTER_MS) + (job.n % 8 === 0 ? FRAME_MS : 0);
          sim.queue.push({ at, target: job.target });
          sim.job = null;
          sim.freeAt = end + 3; // the layout thread takes the next job once the main thread has installed this one
        }
        while (sim.queue.length && sim.queue[0].at <= sim.t) {
          const p = sim.queue.shift();
          sim.pic = p.target;
          const f = Math.round(p.at / FRAME_MS);
          if (sim.frames[sim.frames.length - 1] !== f) sim.frames.push(f);
        }
        // new pictures per second of (simulated) dragging, over the last 500 ms
        sim.frames = sim.frames.filter((f) => f * FRAME_MS > sim.t - 500);
        const fps = sim.t >= 500 ? sim.frames.length * 2 : null;
        const slow = !!sim.job?.bp;
        this.$.resizeSub.textContent = `${fmt(sim.events)} so far`;
        this.$.layoutSub.textContent = sim.job ? `job #${sim.job.n} → ${toPx(sim.job.target)} px` : 'waiting for a new width';
        this.$.screenSub.textContent = fps == null ? '' : `~${fps} fps`;
        const scaled = Math.abs(win - sim.pic) > 1;
        this.#drawDemo({
          win, pic: sim.pic, live: true,
          staleTxt: slow ? 'crossing 800 px: ~35 ms layout, the preview fills the window'
            : scaled ? `preview: the ${toPx(sim.pic)} px picture, scaled to ${toPx(win)} px`
            : 'new picture laid out for this width',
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
        slide.querySelectorAll('enhanced-resize-pipeline').forEach((el) => {
          el.keyboard = false;
          el.go(el.querySelectorAll('.fragment.visible').length);
        });
      };
      ['ready', 'slidechanged', 'fragmentshown', 'fragmenthidden'].forEach((ev) => deck.on(ev, sync));
      if (deck.isReady?.()) sync();
    }
  }

  customElements.define('enhanced-resize-pipeline', EnhancedResizePipeline);
  window.EnhancedResizePipeline = EnhancedResizePipeline;
})();
