/*
 * <resize-fixes>: an animated walkthrough of the four fixes that made resizing smooth,
 * grouped into Layout (fixes 1–3) and Paint (fix 4).
 *
 *   <script src="assets/diagrams/resize-fixes.js"></script>
 *   <resize-fixes></resize-fixes>
 *
 * Keys (when focused): → / Space / PageDown next · ← / PageUp previous · Home / End · P play/pause · Enter replay this step
 * Attributes: step, controls="none", theme="light|dark",
 *   width="720px" height="80vh" (any CSS lengths; the whole component shrinks to fit)
 * Reveal.js: ResizeFixes.bindReveal(Reveal), with one empty .fragment per step after the first.
 */
(() => {
  if (customElements.get('resize-fixes')) return;

  // ------------------------------------------------------------------ data
  const SLOW = 1.4;      // multiplies every animation delay
  const WORDS = 14775;
  // measured layout time per resize, before the fixes (s): µs per word × 14,775 words
  const BEFORE_S = [126.6, 157.6, 263.5, 234.8, 269.8, 301.9, 337.1, 485.8].map((us) => (us * WORDS) / 1e6);
  const FIX1_S = BEFORE_S[0]; // with no dead references, every resize costs what the 1st one did (estimate)
  const TEXT = ['The', 'quick', 'brown', 'fox', 'jumps', 'over', 'the', 'lazy', 'dog', 'again'];

  // ------------------------------------------------------------------ steps
  // at: where we are in the story (fix number; 3.5 = paint before fix 4; 5 = result)
  const STEPS = [
    {
      section: 'layout', at: 1, scene: 'weakBefore', intro: true,
      title: 'Layout · Fix 1 · Before: dead references pile up',
      html: 'Every resize, the page builds new words, and the old ones leave the page. But leaving the page is not being gone: an old word stays in <b>memory</b> as long as something holds it. The list holds each word <b>firmly</b>, so the old words can\'t be freed, and their names on the list are <b>dead references</b>. They pile up, so each resize gets slower: 1.9 s, then up to 7.2 s.',
    },
    {
      section: 'layout', at: 1, scene: 'weakAfter', intro: true,
      title: 'Layout · Fix 1 · After: drop dead references',
      html: 'Now the list holds each word <b>loosely</b> (<code>weak</code>). When the old words leave the page, nothing holds them, so memory frees them, and their names leave the list too. Memory keeps only 10 words, same time every resize. Still slow (≈ 1.9 s), because all the words are rebuilt. Fix 2 deals with that.',
    },
    {
      section: 'layout', at: 2, scene: 'reuse', intro: true,
      title: 'Layout · Fix 2: a wider window doesn\'t change the words',
      html: 'A word\'s box depends on its text and font, <b>not on the window width</b>. So the engine keeps those two kinds of input apart. When only the width changed, it <b>keeps the word boxes</b> and only wraps them into new lines. On the long page: 14,775 → 0 words rebuilt, 59,107 → 11 text measurements.',
    },
    {
      section: 'layout', at: 3, scene: 'shift', intro: true,
      title: 'Layout · Fix 3: lines that only move down are shifted',
      html: 'When a paragraph gets one more line, the paragraphs below it keep their lines: they only <b>move down</b>. So they are shifted as a whole instead of placed again (100 → 10–18 ms). Reading a value also stopped copying the whole store each time (215 → 110 ms). Layout is now <b>~74 ms</b>.',
    },
    {
      section: 'paint', at: 3.5, scene: 'paintAll', intro: true,
      title: 'Paint · Before: paint the whole page',
      html: 'After layout, paint turns every line into drawing items, even the lines far off screen. The long page makes <b>14,822 items</b> in ~78 ms, but you only ever see the part inside the window.',
    },
    {
      section: 'paint', at: 4, scene: 'paintNear', intro: true,
      title: 'Paint · Fix 4: paint only near the window',
      html: 'Now paint covers the window plus <b>2 window heights above and below</b>: ~540 items in ~11 ms. The extra room means a small scroll is already painted. Scroll past it, and paint makes a new area around the window.',
    },
    {
      section: 'result', at: 5, scene: 'result', intro: true,
      title: 'Result',
      html: 'Before: 1.9 s for one resize, growing to 7.2 s. Now: <b>~74 ms layout + ~11 ms paint</b>, the same every time. That is about 10 frames a second while you drag the window edge.',
    },
  ];

  // ------------------------------------------------------------------ helpers
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const fmt = (n) => Math.round(n).toLocaleString('en-US');
  const lerp = (a, b, t) => a + (b - a) * t;
  const ease = (t) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);
  const wordW = (t, f) => Math.round(t.length * f * 0.56 + 12);

  function flow(ix, avail, y0, font) {
    const limit = ix + avail, rowH = font + 16;
    let x = ix, y = y0;
    return TEXT.map((t) => {
      const w = wordW(t, font);
      if (x + w > limit && x > ix) { x = ix; y += rowH; }
      const r = { x, y, w, h: font + 10 };
      x += w + 8;
      return r;
    });
  }

  const card = (x, y, w, h, title = '', sub = '') =>
    `<rect class="card" x="${x}" y="${y}" width="${w}" height="${h}" rx="12"/>` +
    (title ? `<text class="card-title" x="${x + 16}" y="${y + 26}">${title}</text>` : '') +
    (sub ? `<text class="t" x="${x + 16}" y="${y + 44}">${sub}</text>` : '');

  const wordBox = (p, t, cls, f) =>
    `<g class="wb ${cls}"><rect x="${p.x}" y="${p.y}" width="${p.w}" height="${p.h}" rx="5"/>` +
    `<text x="${p.x + p.w / 2}" y="${p.y + p.h / 2 + f * 0.3}" text-anchor="middle" font-size="${f * 0.85}">${t}</text></g>`;

  function arrow(x1, y1, x2, y2, cls = '') {
    const ang = Math.atan2(y2 - y1, x2 - x1), s = 8;
    const p1 = [x2 - s * Math.cos(ang - 0.45), y2 - s * Math.sin(ang - 0.45)];
    const p2 = [x2 - s * Math.cos(ang + 0.45), y2 - s * Math.sin(ang + 0.45)];
    return `<g class="arr ${cls}"><line x1="${x1}" y1="${y1}" x2="${x2 - 5 * Math.cos(ang)}" y2="${y2 - 5 * Math.sin(ang)}"/>` +
      `<polygon points="${x2},${y2} ${p1.join(',')} ${p2.join(',')}"/></g>`;
  }

  // a before → after row: label, old value (struck once the new one shows), new value
  function compare(x, y, w, label, before, after, show) {
    return `<rect class="row-bg" x="${x}" y="${y}" width="${w}" height="46" rx="8"/>` +
      `<text class="row-label" x="${x + 12}" y="${y + 18}">${label}</text>` +
      `<text class="mono old${show ? ' struck' : ''}" x="${x + 12}" y="${y + 38}">${before}</text>` +
      (show ? `<text class="mono arrow-t" x="${x + 22 + before.length * 8.4}" y="${y + 38}">→</text>` +
        `<text class="mono new" x="${x + w - 12}" y="${y + 38}" text-anchor="end">${after}</text>` : '');
  }

  // ------------------------------------------------------------------ scenes
  // each scene: start() gives the state when the step opens, draw(st) gives its SVG,
  // play(st, ctx) animates it (ctx.wait / ctx.tween stand still while paused)
  const SCENES = {};

  // ---- Layout · fix 1
  const clamp01 = (v) => Math.max(0, Math.min(1, v));
  const stag = (t, i, span = 0.55) => clamp01((t - i * ((1 - span) / 9)) / span);
  const F1 = { P: { x: 20, y: 64, w: 440, h: 180 }, L: { x: 480, y: 64, w: 460, h: 180 }, M: { x: 20, y: 254, w: 920, h: 112 } };
  // where the old words land in memory, in one row
  const MEM_ROW = (() => {
    let x = F1.M.x + 24;
    return TEXT.map((t) => { const w = wordW(t, 20), r = { x, y: F1.M.y + 42, w, h: 30 }; x += w + 8; return r; });
  })();
  const memPileAt = (j) => ({ x: F1.M.x + 24 + (j % 34) * 26, y: F1.M.y + 76 + Math.floor(j / 34) * 12 });
  const namePileAt = (j) => ({ x: F1.L.x + 16 + (j % 16) * 27, y: F1.L.y + 136 + Math.floor(j / 16) * 8 });
  const nameSlot = (i) => ({ x: F1.L.x + 16 + (i % 5) * 88, y: F1.L.y + 40 + Math.floor(i / 5) * 38 });

  // phase 'before' and 'after' are two steps that share one drawing
  const weakScene = (phase) => ({
    start: () => ({
      phase, kb: phase === 'before' ? 0 : BEFORE_S.length, ka: 0, gen: 0, pile: 0,
      move: null, fly: null, slip: null, free: null, tight: false, drag: null,
      words: TEXT.map(() => 'ok'), chips: TEXT.map(() => 'live'),
      status: phase === 'before'
        ? 'every word on the page has a name on the list, tied to it with a string'
        : 'the same page, but now the list holds each word loosely',
    }),
    draw(st) {
      const before = st.phase === 'before', { P, L, M } = F1;
      const availOf = (g) => (g % 2 ? 300 : 390);
      const ix = P.x + 24, avail = availOf(st.gen);
      const pos = flow(ix, avail, P.y + 50, 20);

      // page
      let s = card(P.x, P.y, P.w, P.h, 'Page');
      s += `<g class="phase ${before ? 'bad' : 'blue'}"><rect x="${P.x + 70}" y="${P.y + 9}" width="${before ? 84 : 76}" height="24" rx="12"/>` +
        `<text x="${P.x + 70 + (before ? 42 : 38)}" y="${P.y + 26}" text-anchor="middle">${before ? 'BEFORE' : 'AFTER'}</text></g>`;
      const dragging = st.drag != null;
      const ex = ix + (dragging ? lerp(avail, availOf(st.gen + 1), st.drag) : avail) + 4;
      const ey1 = P.y + 40, ey2 = P.y + P.h - 28, em = (ey1 + ey2) / 2;
      s += `<g class="edge-g${dragging ? ' hot' : ''}"><line class="edge"${dragging ? ` stroke-dashoffset="${(-(performance.now() / 60) % 8).toFixed(1)}"` : ''} x1="${ex.toFixed(1)}" y1="${ey1}" x2="${ex.toFixed(1)}" y2="${ey2}"/>` +
        `<text class="t edge-t" x="${(ex - 6).toFixed(1)}" y="${P.y + 26}" text-anchor="end">window edge</text>` +
        (dragging ? `<g class="grip"><rect x="${(ex - 9).toFixed(1)}" y="${em - 18}" width="18" height="36" rx="5"/>` +
          `<text x="${ex.toFixed(1)}" y="${em + 5}" text-anchor="middle">⇔</text></g>` : '') + '</g>';
      const k = before ? st.kb : st.ka;
      s += `<text class="t" x="${ix}" y="${P.y + P.h - 10}">${k ? `words built by resize #${k}` : 'words built by the first layout'}</text>`;
      s += `<line class="str ${before ? 'firm' : 'loose'} hot" x1="${P.x + P.w - 150}" y1="${P.y + P.h - 14}" x2="${P.x + P.w - 124}" y2="${P.y + P.h - 14}"/>` +
        `<text class="t" x="${P.x + P.w - 118}" y="${P.y + P.h - 10}">${before ? 'the list holds it firmly' : 'the list holds it loosely'}</text>`;

      // list
      s += card(L.x, L.y, L.w, L.h);
      s += `<text class="card-title" x="${L.x + 16}" y="${L.y + 26}">The list: who to warn when <tspan class="mono">p.fontSize</tspan> changes</text>`;
      for (let i = 0; i < TEXT.length; i++) { const p = nameSlot(i); s += `<rect class="slot" x="${p.x}" y="${p.y}" width="80" height="32" rx="6"/>`; }
      if (before && st.pile) {
        s += `<text class="t strong bad" x="${L.x + 16}" y="${L.y + 127}">${st.pile} old names: dead references</text>`;
        for (let j = 0; j < st.pile; j++) { const q = namePileAt(j); s += `<rect class="pile" x="${q.x}" y="${q.y}" width="22" height="6" rx="1"/>`; }
      } else if (!before) {
        s += `<text class="t" x="${L.x + 16}" y="${L.y + 134}">When a word is gone, its name leaves the list too.</text>`;
      }

      // memory
      s += card(M.x, M.y, M.w, M.h, 'Memory: old words the engine still keeps');
      if (before && st.pile) {
        s += `<text class="t strong bad" x="${M.x + M.w - 16}" y="${M.y + 26}" text-anchor="end">${st.pile} old words stuck: the list still holds them</text>`;
        for (let j = 0; j < st.pile; j++) { const q = memPileAt(j); s += `<rect class="pile" x="${q.x}" y="${q.y}" width="22" height="9" rx="2"/>`; }
        const a = namePileAt(Math.min(st.pile, 16) / 2), b = memPileAt(Math.min(st.pile, 34) / 2);
        s += `<line class="str firm hot bundle" x1="${a.x}" y1="${L.y + L.h - 4}" x2="${b.x}" y2="${M.y + 74}"/>`;
      } else if (!before && st.ka) {
        s += `<text class="t strong good" x="${M.x + M.w - 16}" y="${M.y + 26}" text-anchor="end">old words are freed, so memory never fills up</text>`;
      } else if (!before || !st.kb) {
        s += `<text class="t" x="${M.x + M.w - 16}" y="${M.y + 26}" text-anchor="end">a word lives here as long as something holds it</text>`;
      }

      // where each word is now
      const W = st.words.map((c, i) => {
        const b = pos[i], m = MEM_ROW[i];
        let x = b.x, y = b.y, sx = 1, sy = 1, op = 1, cls = c;
        if (st.move != null) {
          const u = ease(stag(st.move, i));
          x = lerp(b.x, m.x, u); y = lerp(b.y, m.y, u);
          if (u > 0) cls = 'dropped';
        }
        if (st.fly != null) {
          const u = ease(stag(st.fly, i)), q = memPileAt(st.pile + i);
          x = lerp(m.x, q.x, u); y = lerp(m.y, q.y, u); sx = lerp(1, 22 / b.w, u); sy = lerp(1, 9 / b.h, u);
        }
        if (st.free != null) op = 1 - stag(st.free, i);
        return { b, x, y, sx, sy, op, cls, show: c !== 'gone' && op > 0.01 };
      });

      // strings: name → word
      for (let i = 0; i < TEXT.length; i++) {
        const w = W[i];
        if (!st.chips[i] || !w.show || st.fly != null) continue;
        if (st.slip != null && stag(st.slip, i) > 0.15) continue;
        const p = nameSlot(i), x1 = p.x, y1 = p.y + 16, x2 = w.x + w.b.w * w.sx, y2 = w.y + (w.b.h / 2) * w.sy;
        const hot = st.tight || st.move != null || st.slip != null;
        if (before) {
          s += `<line class="str firm${hot ? ' hot' : ''}" x1="${x1}" y1="${y1}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}"/>`;
        } else {
          const mx = (x1 + x2) / 2, my = Math.max(y1, y2) + 40;
          s += `<path class="str loose${hot ? ' hot' : ''}" d="M${x1} ${y1} Q${mx.toFixed(1)} ${my.toFixed(1)} ${x2.toFixed(1)} ${y2.toFixed(1)}"/>`;
        }
      }
      s += W.map((w, i) => w.show
        ? `<g opacity="${w.op.toFixed(2)}" transform="translate(${w.x.toFixed(1)},${w.y.toFixed(1)}) scale(${w.sx.toFixed(3)},${w.sy.toFixed(3)}) translate(${-w.b.x},${-w.b.y})">${wordBox(w.b, TEXT[i], w.cls, 20)}</g>`
        : '').join('');

      // names on the list
      for (let i = 0; i < TEXT.length; i++) {
        if (!st.chips[i]) continue;
        const p = nameSlot(i);
        const chip = (cls) => `<g class="nm ${cls}"><rect x="${p.x}" y="${p.y}" width="80" height="32" rx="6"/>` +
          `<text x="${p.x + 40}" y="${p.y + 21}" text-anchor="middle">${TEXT[i]}</text></g>`;
        if (st.fly != null) {
          const e = ease(stag(st.fly, i)), q = namePileAt(st.pile + i);
          s += `<g transform="translate(${lerp(p.x, q.x, e).toFixed(1)},${lerp(p.y, q.y, e).toFixed(1)}) scale(${lerp(1, 22 / 80, e).toFixed(3)},${lerp(1, 6 / 32, e).toFixed(3)}) translate(${-p.x},${-p.y})">${chip(st.chips[i])}</g>`;
        } else if (st.slip != null) {
          s += `<g opacity="${(1 - stag(st.slip, i)).toFixed(2)}">${chip(st.chips[i])}</g>`;
        } else {
          s += chip(st.chips[i]);
        }
      }

      // chart
      const B = { x: 20, y: 376, w: 920, h: 150 }, bx = 200, unit = 5.4;
      s += card(B.x, B.y, B.w, B.h, 'Words kept in memory, and time per resize');
      const row = (y, label, n, kk, time, cls, on) => {
        let r = on ? `<rect class="row-bg" x="${B.x + 12}" y="${y - 4}" width="${B.w - 24}" height="48" rx="8"/>` : '';
        r += `<text class="t strong" x="${B.x + 24}" y="${y + 17}">${label}</text>` +
          `<text class="t" x="${B.x + 24}" y="${y + 34}">${kk ? `after resize #${kk}` : 'not started'}</text>` +
          `<rect class="bar fix" x="${bx}" y="${y + 4}" width="${10 * unit}" height="30" rx="4"/>`;
        if (n > 10) r += `<rect class="bar ghost" x="${bx + 10 * unit}" y="${y + 4}" width="${(n - 10) * unit}" height="30" rx="4"/>`;
        r += `<text class="mono strong" x="${bx + n * unit + 12}" y="${y + 24}">${n} words</text>`;
        if (time) r += `<text class="big-s ${cls}" x="${B.x + B.w - 24}" y="${y + 27}" text-anchor="end">${time}</text>`;
        return r;
      };
      s += row(B.y + (before ? 60 : 36), 'Before', 10 + st.kb * 10, st.kb, st.kb ? `${BEFORE_S[st.kb - 1].toFixed(1)} s` : '', 'bad', before);
      if (!before) s += row(B.y + 84, 'After', 10, st.ka, st.ka ? `≈ ${FIX1_S.toFixed(1)} s` : '', 'blue', !before);
      s += `<rect class="bar fix" x="${bx}" y="${B.y + 132}" width="12" height="12" rx="2"/><text class="t" x="${bx + 18}" y="${B.y + 142}">words on the page</text>` +
        `<rect class="bar ghost" x="${bx + 170}" y="${B.y + 132}" width="12" height="12" rx="2"/><text class="t" x="${bx + 188}" y="${B.y + 142}">old words stuck in memory (dead references)</text>`;
      return s;
    },
    async play(st, { wait, draw, tween }) {
      const ms = (slow, a, b) => (slow ? a : b);
      const build = async (slow) => {
        st.move = null; st.fly = null; st.slip = null; st.free = null; st.drag = null;
        st.gen++; st.words = st.words.map(() => 'new'); st.chips = st.chips.map(() => 'fresh');
        st.status = st.phase === 'before'
          ? `new words are built on the page, each with a new name and string: memory now keeps ${10 + st.kb * 10} words`
          : 'new words are built on the page, each with a new name and string: memory keeps only these 10';
        draw(); await wait(ms(slow, 1500, 350));
        st.words = st.words.map(() => 'ok'); st.chips = st.chips.map(() => 'live'); draw();
      };
      const leave = async (slow, n) => {
        const wider = st.gen % 2 === 1;
        st.status = `resize #${n}: you drag the window edge ${wider ? 'wider' : 'narrower'}`;
        await tween(ms(slow, 1100, 300), (t) => (st.drag = t));
        if (slow) await wait(500);
        st.status = `resize #${n}: the old words leave the page. They are not gone yet: they go to memory`;
        await tween(ms(slow, 1400, 400), (t) => (st.move = t));
        if (slow) await wait(1000);
      };
      const resizeBefore = async (slow) => {
        await leave(slow, st.kb + 1);
        st.status = 'the list still holds them firmly, so memory can\'t free them';
        st.tight = true; draw(); await wait(ms(slow, 2000, 200)); st.tight = false;
        st.chips = st.chips.map(() => 'dying');
        if (slow) { st.status = 'these names point to words that are not on the page: dead references'; draw(); await wait(2000); }
        st.status = 'the old words stay in memory, still held by the list';
        await tween(ms(slow, 1200, 400), (t) => (st.fly = t));
        st.fly = null; st.move = null; st.pile += 10; st.kb++;
        st.words = st.words.map(() => 'gone'); st.chips = st.chips.map(() => null);
        draw(); await wait(ms(slow, 500, 150));
        await build(slow);
      };
      const resizeAfter = async (slow) => {
        await leave(slow, st.ka + 1);
        st.status = 'the loose strings slip: nothing holds the old words now, and their names leave the list';
        await tween(ms(slow, 1400, 400), (t) => (st.slip = t));
        st.chips = st.chips.map(() => null);
        st.status = 'nothing holds them, so memory frees them';
        await tween(ms(slow, 1000, 300), (t) => (st.free = t));
        st.words = st.words.map(() => 'gone'); st.ka++;
        draw(); await wait(ms(slow, 500, 150));
        await build(slow);
      };
      if (st.phase === 'before') {
        await wait(600); st.tight = true; draw(); await wait(1800); st.tight = false;
        await resizeBefore(true); await wait(1000);
        await resizeBefore(true); await wait(800);
        while (st.kb < BEFORE_S.length) { await resizeBefore(false); await wait(150); }
        st.status = `memory keeps ${st.pile + 10} words for a page of 10, and each resize got slower (${BEFORE_S[st.kb - 1].toFixed(1)} s)`; draw();
      } else {
        await wait(600); st.tight = true; draw(); await wait(2200); st.tight = false;
        await resizeAfter(true); await wait(1000);
        await resizeAfter(true); await wait(800);
        while (st.ka < BEFORE_S.length) { await resizeAfter(false); await wait(150); }
        st.status = `memory keeps only 10 words, ≈ ${FIX1_S.toFixed(1)} s per resize. Still slow: every word is rebuilt (fix 2 is next)`; draw();
      }
    },
  });
  SCENES.weakBefore = weakScene('before');
  SCENES.weakAfter = weakScene('after');

  // ---- Layout · fix 2
  const COUNTS = [['words rebuilt', 14775, 0], ['text measurements', 59107, 11], ['font lookups', 23620, 8]];
  SCENES.reuse = {
    start: () => ({ t: 0, k: 0, kept: false, changed: false, decided: false, status: 'the window is about to get wider' }),
    draw(st) {
      const P = { x: 20, y: 64, w: 600, h: 250 };
      const ix = P.x + 24, a0 = 330, a1 = 540, avail = lerp(a0, a1, st.t);
      const pa = flow(ix, a0, P.y + 70, 20), pb = flow(ix, a1, P.y + 70, 20);
      const pos = pa.map((p, i) => ({ x: lerp(p.x, pb[i].x, st.t), y: lerp(p.y, pb[i].y, st.t), w: p.w, h: p.h }));
      let s = card(P.x, P.y, P.w, P.h, 'Page');
      const ex = ix + avail + 4;
      s += `<line class="edge" x1="${ex}" y1="${P.y + 56}" x2="${ex}" y2="${P.y + P.h - 30}"/>` +
        `<text class="t" x="${ex - 6}" y="${P.y + 26}" text-anchor="end">window edge</text>`;
      s += pos.map((p, i) => wordBox(p, TEXT[i], st.kept ? 'kept' : 'ok', 20)).join('');
      s += `<text class="t ${st.kept ? 'good' : ''}" x="${ix}" y="${P.y + P.h - 12}">${st.kept ? 'the same word boxes, wrapped into new lines: nothing rebuilt' : 'word boxes from the last layout'}</text>`;

      const K = { x: 640, y: 64, w: 300, h: 250 };
      s += card(K.x, K.y, K.w, K.h, 'One resize, long page');
      COUNTS.forEach(([label, b, a], j) => {
        s += compare(K.x + 12, K.y + 46 + j * 62, K.w - 24, label, fmt(b), fmt(lerp(b, a, st.k)), st.k > 0);
      });

      const I = { x: 20, y: 332, w: 920, h: 182 };
      s += card(I.x, I.y, I.w, I.h, 'What did this resize change?');
      const group = (x, w, title, chips, result, hot) => {
        let g = `<rect class="grp${hot ? ' hot' : ''}" x="${x}" y="${I.y + 42}" width="${w}" height="126" rx="10"/>` +
          `<text class="t strong" x="${x + 14}" y="${I.y + 64}">${title}</text>`;
        let cx = x + 14;
        chips.forEach(([label, changed]) => {
          const cw = label.length * 7.8 + 86;
          g += `<g class="inp${changed ? ' changed' : ''}"><rect x="${cx}" y="${I.y + 76}" width="${cw}" height="30" rx="15"/>` +
            `<text x="${cx + 14}" y="${I.y + 96}">${label}</text>` +
            `<text class="tag" x="${cx + cw - 12}" y="${I.y + 96}" text-anchor="end">${changed ? 'changed' : 'same'}</text></g>`;
          cx += cw + 10;
        });
        if (st.decided) g += `<text class="res${hot ? ' bad' : ' good'}" x="${x + 14}" y="${I.y + 146}">${result}</text>`;
        return g;
      };
      s += group(I.x + 16, 520, 'Inputs of a word box', [['text', false], ['font size', false], ['font family', false]], '→ keep every word box', false);
      s += group(I.x + 552, 352, 'Inputs of a line', [['window width', st.changed]], '→ wrap the words into lines again', st.changed);
      return s;
    },
    async play(st, { wait, draw, tween }) {
      await wait(500);
      st.status = 'resize: the window gets wider'; st.changed = true; draw(); await wait(1300);
      st.status = 'only the width changed, so every word box is still right'; st.decided = true; draw(); await wait(1700);
      st.kept = true; st.status = 'keep the boxes, only wrap them again';
      await tween(1200, (t) => (st.t = t)); await wait(700);
      st.status = 'what that saves on the long page';
      await tween(1400, (k) => (st.k = k));
      st.status = 'per resize: 14,775 → 0 words rebuilt'; draw();
    },
  };

  // ---- Layout · fix 3
  const P1_BEFORE = [490, 470, 330], P1_AFTER = [410, 415, 405, 60];
  const P_REST = [[380, 350, 200], [400, 260]];
  SCENES.shift = {
    start: () => ({ e: 0, p1After: false, shift: 0, mode: 'idle', k1: false, k2: false, strip: 2, status: 'the window is about to get narrower' }),
    draw(st) {
      const P = { x: 20, y: 64, w: 600, h: 270 };
      const lx = P.x + 60, avail = lerp(500, 420, st.e), LH = 15, GAP = 12;
      let s = card(P.x, P.y, P.w, P.h, 'Page', 'three paragraphs, each line drawn as a bar');
      const ex = lx + avail + 6;
      s += `<line class="edge" x1="${ex}" y1="${P.y + 56}" x2="${ex}" y2="${P.y + P.h - 14}"/>` +
        `<text class="t" x="${ex - 6}" y="${P.y + 26}" text-anchor="end">window edge</text>`;
      const p1 = st.p1After ? P1_AFTER : P1_BEFORE;
      let y = P.y + 62;
      const lineCls = (para) => (st.mode === 'before' ? 'placed' : st.mode === 'now' ? (para === 0 ? 'placed' : 'shifted') : '');
      const paras = [p1, ...P_REST];
      let restTop = 0, restBottom = 0;
      paras.forEach((lines, pi) => {
        const dy = pi > 0 ? st.shift : 0;
        if (pi === 1) restTop = y + dy;
        s += `<text class="t mono" x="${P.x + 22}" y="${y + dy + 10}">¶${pi + 1}</text>`;
        lines.forEach((w, li) => {
          s += `<rect class="ln ${lineCls(pi)}" x="${lx}" y="${y + dy + li * LH}" width="${w}" height="11" rx="3"/>`;
        });
        y += (pi === 0 ? P1_BEFORE.length : lines.length) * LH + GAP;
        if (pi === paras.length - 1) restBottom = y + dy - GAP;
      });
      if (st.mode === 'now' && st.shift > 0) {
        const bx = lx + 412;
        s += `<path class="brace" d="M${bx} ${restTop} h8 V${restBottom} h-8"/>` +
          arrow(bx + 20, restTop, bx + 20, restTop + 18 + st.shift, 'blue') +
          `<text class="t blue" x="${bx + 32}" y="${restTop + 18}">moved down</text>` +
          `<text class="t blue" x="${bx + 32}" y="${restTop + 34}">1 line, as a</text>` +
          `<text class="t blue" x="${bx + 32}" y="${restTop + 50}">whole piece</text>`;
      }
      s += `<rect class="ln placed" x="${P.x + 24}" y="${P.y + P.h - 26}" width="16" height="10" rx="3"/><text class="t" x="${P.x + 46}" y="${P.y + P.h - 17}">placed again</text>` +
        `<rect class="ln shifted" x="${P.x + 150}" y="${P.y + P.h - 26}" width="16" height="10" rx="3"/><text class="t" x="${P.x + 172}" y="${P.y + P.h - 17}">only shifted</text>`;

      const K = { x: 640, y: 64, w: 300, h: 270 };
      s += card(K.x, K.y, K.w, K.h, 'Layout, one resize');
      s += compare(K.x + 12, K.y + 46, K.w - 24, 'placing lines', '100 ms', '10–18 ms', st.k1);
      s += compare(K.x + 12, K.y + 104, K.w - 24, 'reading a value', '215 ms', '110 ms', st.k2);
      if (st.k2) {
        s += `<text class="t" x="${K.x + 16}" y="${K.y + 172}">no copy of the whole store on each read</text>` +
          `<text class="t" x="${K.x + 16}" y="${K.y + 190}">(215 → 110 ms is on the test page)</text>` +
          `<text class="t strong" x="${K.x + 16}" y="${K.y + 216}">+ three smaller fixes</text>`;
      }

      const S = { x: 20, y: 352, w: 920, h: 162 };
      s += card(S.x, S.y, S.w, S.h, 'Layout time for one resize, long page');
      const boxes = [['Before', '1.9 → 7.2 s', 'grows with each resize', 'bad'], ['Fix 1', '≈ 1.9 s', 'flat, every word rebuilt', 'blue'], ['Fixes 2 + 3', '~74 ms', 'flat, words kept', 'good']];
      boxes.forEach(([h, v, sub, cls], j) => {
        const x = S.x + 24 + j * 300, on = j < st.strip;
        s += `<g class="stage${on ? '' : ' off'}"><rect x="${x}" y="${S.y + 42}" width="262" height="100" rx="10"/>` +
          `<text class="t strong" x="${x + 16}" y="${S.y + 66}">${h}</text>` +
          `<text class="big ${cls}" x="${x + 16}" y="${S.y + 106}">${on ? v : '?'}</text>` +
          `<text class="t" x="${x + 16}" y="${S.y + 128}">${on ? sub : ''}</text></g>`;
        if (j < 2) s += arrow(x + 266, S.y + 92, x + 296, S.y + 92);
      });
      return s;
    },
    async play(st, { wait, draw, tween }) {
      await wait(500);
      st.status = 'resize: the window gets narrower';
      await tween(800, (t) => (st.e = t));
      st.p1After = true; st.shift = 15; st.mode = 'before';
      st.status = 'before: ¶1 got one more line, and every line on the page was placed again'; draw(); await wait(2200);
      st.p1After = false; st.shift = 0; st.mode = 'idle'; st.status = 'now, the same resize again'; draw(); await wait(900);
      st.p1After = true; st.mode = 'now'; st.status = '¶1 wraps differently: it gets one more line, so it is placed again'; draw(); await wait(1600);
      st.status = '¶2 and ¶3 keep their lines: they only move down';
      await tween(900, (t) => (st.shift = t * 15)); await wait(1200);
      st.k1 = true; st.status = 'placing lines: 100 ms → 10–18 ms'; draw(); await wait(1500);
      st.k2 = true; st.status = 'reading a value no longer copies the whole store'; draw(); await wait(1500);
      st.strip = 3; st.status = 'layout for one resize: ~74 ms'; draw();
    },
  };

  // ---- Paint
  const LINES = Array.from({ length: 40 }, (_, j) => ({ y: 122 + j * 9.5, w: 200 + ((j * 37) % 9) * 14 - (j % 7 === 6 ? 120 : 0) }));
  const WIN_H = 40;
  function pagePanel(st) {
    const C = { x: 20, y: 64, w: 400, h: 450 };
    let s = card(C.x, C.y, C.w, C.h, 'The whole long page', 'shrunk to fit: each bar is many lines');
    if (st.band) {
      s += `<rect class="band" x="${C.x + 18}" y="${st.band[0]}" width="${C.w - 36}" height="${st.band[1] - st.band[0]}" rx="6"/>` +
        `<text class="t main halo" x="${C.x + C.w - 24}" y="${st.band[0] - 5}" text-anchor="end">painted area</text>`;
    }
    LINES.forEach((l) => {
      let cls;
      if (st.mode === 'all') cls = l.y <= st.brush ? 'painted' : '';
      else cls = st.band && l.y >= st.band[0] && l.y + 5 <= st.band[1] && l.y <= st.brush ? 'painted' : st.band ? 'skipped' : '';
      s += `<rect class="pl ${cls}" x="${C.x + 50}" y="${l.y}" width="${l.w}" height="5" rx="2"/>`;
    });
    if (st.brush > 0 && st.brush < (st.mode === 'all' ? 500 : st.band?.[1] ?? 0)) {
      s += `<line class="brush" x1="${C.x + 34}" y1="${st.brush + 2.5}" x2="${C.x + C.w - 34}" y2="${st.brush + 2.5}"/>`;
    }
    s += `<rect class="win" x="${C.x + 30}" y="${st.win}" width="${C.w - 60}" height="${WIN_H}" rx="4"/>` +
      `<text class="t blue halo" x="${C.x + 34}" y="${st.win - 5}">window: what you see</text>`;
    if (st.band) {
      const mid = (a, b) => (a + b) / 2;
      s += `<text class="t main halo" x="${C.x + C.w - 24}" y="${mid(st.band[0], st.win) + 4}" text-anchor="end">2 heights</text>` +
        `<text class="t main halo" x="${C.x + C.w - 24}" y="${mid(st.win + WIN_H, st.band[1]) + 4}" text-anchor="end">2 heights</text>`;
    }
    return s;
  }

  SCENES.paintAll = {
    start: () => ({ mode: 'all', brush: 0, win: 230, band: null, p: 0, status: 'layout is done: now paint' }),
    draw(st) {
      let s = pagePanel(st);
      const K = { x: 440, y: 64, w: 500, h: 450 };
      s += card(K.x, K.y, K.w, K.h, 'Paint, one resize, long page');
      s += `<text class="row-label" x="${K.x + 24}" y="${K.y + 86}">drawing items made</text>` +
        `<text class="big main" x="${K.x + 24}" y="${K.y + 130}">${fmt(14822 * st.p)}</text>` +
        `<text class="row-label" x="${K.x + 24}" y="${K.y + 180}">paint time</text>` +
        `<text class="big main" x="${K.x + 24}" y="${K.y + 224}">~${Math.round(78 * st.p)} ms</text>`;
      if (st.p >= 1) {
        s += `<text class="t strong" x="${K.x + 24}" y="${K.y + 290}">Only the lines inside the blue window are on screen.</text>` +
          `<text class="t" x="${K.x + 24}" y="${K.y + 310}">Everything above and below it was painted for nothing,</text>` +
          `<text class="t" x="${K.x + 24}" y="${K.y + 330}">and a resize repaints all of it again.</text>`;
      }
      return s;
    },
    async play(st, { wait, draw, tween }) {
      await wait(500);
      st.status = 'paint walks the whole page, top to bottom';
      await tween(3200, (t) => { st.brush = lerp(118, 500, t); st.p = t; });
      st.status = '14,822 drawing items, for one window of content'; draw();
    },
  };

  SCENES.paintNear = {
    start: () => ({ mode: 'near', brush: 0, win: 220, band: null, items: 0, ms: 0, scrolled: 0, status: 'the same resize, with fix 4' }),
    draw(st) {
      let s = pagePanel(st);
      const K = { x: 440, y: 64, w: 500, h: 450 };
      s += card(K.x, K.y, K.w, K.h, 'Paint, one resize, long page');
      s += compare(K.x + 16, K.y + 46, K.w - 32, 'drawing items', '14,822', st.items ? `~${fmt(st.items)}` : '', st.items > 0);
      s += compare(K.x + 16, K.y + 104, K.w - 32, 'paint time', '~78 ms', st.items ? `~${Math.round(st.ms)} ms` : '', st.items > 0);
      const notes = [];
      if (st.scrolled >= 1) notes.push(['strong', 'A small scroll stays inside the painted area:'], ['', 'nothing new to paint.']);
      if (st.scrolled >= 2) notes.push(['', ''], ['strong', 'Scroll past it, and paint makes a new area'], ['', 'around the window: again ~540 items.']);
      if (st.scrolled >= 3) notes.push(['', ''], ['', 'Still to fix: paint still walks all ~1,583 blocks'], ['', 'of the page to find the ones near the window.']);
      notes.forEach(([cls, t], j) => { s += `<text class="t ${cls}" x="${K.x + 24}" y="${K.y + 196 + j * 20}">${t}</text>`; });
      return s;
    },
    async play(st, { wait, draw, tween }) {
      await wait(500);
      st.band = [st.win - 2 * WIN_H, st.win + 3 * WIN_H];
      st.status = 'paint only the window, plus 2 window heights above and below'; draw(); await wait(1500);
      await tween(1400, (t) => { st.brush = lerp(st.band[0], st.band[1], t); st.items = 540 * t; st.ms = 11 * t; });
      st.status = '~540 items instead of 14,822'; draw(); await wait(1600);
      st.status = 'scroll a little';
      await tween(900, (t) => (st.win = lerp(220, 260, t)));
      st.scrolled = 1; st.status = 'still inside the painted area: nothing to paint'; draw(); await wait(1800);
      st.status = 'scroll further';
      await tween(900, (t) => (st.win = lerp(260, 360, t)));
      st.status = 'the window left the painted area'; draw(); await wait(1100);
      st.band = [st.win - 2 * WIN_H, st.win + 3 * WIN_H]; st.brush = 0; st.scrolled = 2;
      st.status = 'paint a new area around the window';
      await tween(1200, (t) => (st.brush = lerp(st.band[0], st.band[1], t)));
      st.scrolled = 3; st.status = 'paint: ~11 ms'; draw();
    },
  };

  // ---- Result
  SCENES.result = {
    start: () => ({ g: 0, status: '' }),
    draw(st) {
      const C = { x: 20, y: 64, w: 920, h: 270 };
      let s = card(C.x, C.y, C.w, C.h, 'Time for one resize, long page');
      const x0 = 210, W = 660, maxS = 7.5, px = (v) => (v / maxS) * W * st.g;
      const rows = [
        ['Before', 'resize #1 → #8'], ['Fix 1 only', 'estimate'], ['All four fixes', 'layout + paint'],
      ];
      rows.forEach(([h, sub], j) => {
        const y = C.y + 70 + j * 70;
        s += `<text class="t strong" x="${C.x + 24}" y="${y + 18}">${h}</text><text class="t" x="${C.x + 24}" y="${y + 36}">${sub}</text>`;
      });
      let y = C.y + 70;
      s += `<rect class="bar ghost" x="${x0}" y="${y}" width="${px(BEFORE_S[7])}" height="34" rx="4"/>` +
        `<rect class="bar bad" x="${x0}" y="${y}" width="${px(BEFORE_S[0])}" height="34" rx="4"/>` +
        `<text class="t mono" x="${x0 + px(BEFORE_S[0]) + 8}" y="${y + 22}">${st.g > 0.6 ? '1.9 s' : ''}</text>` +
        `<text class="t mono strong" x="${x0 + px(BEFORE_S[7]) - 8}" y="${y + 22}" text-anchor="end">${st.g > 0.6 ? '7.2 s at #8' : ''}</text>`;
      y += 70;
      s += `<rect class="bar fix" x="${x0}" y="${y}" width="${px(FIX1_S)}" height="34" rx="4"/>` +
        `<text class="t mono" x="${x0 + px(FIX1_S) + 8}" y="${y + 22}">${st.g > 0.6 ? '≈ 1.9 s, every time' : ''}</text>`;
      y += 70;
      s += `<rect class="bar fix" x="${x0}" y="${y}" width="${Math.max(1, px(0.074))}" height="34" rx="2"/>` +
        `<rect class="bar paint" x="${x0 + px(0.074)}" y="${y}" width="${px(0.011)}" height="34"/>` +
        `<text class="t mono strong" x="${x0 + px(0.085) + 10}" y="${y + 22}">${st.g > 0.6 ? '~85 ms' : ''}</text>`;
      s += `<line class="axis" x1="${x0}" y1="${C.y + 56}" x2="${x0}" y2="${C.y + 250}"/>`;
      return s;
    },
    async play(st, { wait, tween }) {
      await wait(300);
      await tween(1500, (t) => (st.g = t));
    },
  };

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
  .t.bad, .bad { fill: var(--_bad); font-weight: 700; }
  .t.good, .good { fill: var(--_screen); font-weight: 700; }
  .t.blue, .blue { fill: var(--_raster); font-weight: 700; }
  .t.main, .main { fill: var(--_main); font-weight: 700; }
  .halo { paint-order: stroke; stroke: var(--_box); stroke-width: 5px; stroke-linejoin: round; }
  .hl { fill: var(--_screen); font-weight: 700; }

  .card { fill: var(--_box); stroke: var(--_line); stroke-width: 1.4; }
  .card-title { font-size: 15px; font-weight: 700; }
  .row-bg { fill: color-mix(in srgb, var(--_fg) 4%, transparent); }
  .row-label { font-size: 13px; fill: var(--_muted); }
  .old { font-size: 14px; fill: var(--_muted); }
  .old.struck { text-decoration: line-through; }
  .arrow-t { font-size: 14px; fill: var(--_muted); }
  .new { font-size: 18px; font-weight: 800; fill: var(--_screen); }
  .big-s { font-size: 22px; font-weight: 800; font-variant-numeric: tabular-nums; }
  .big { font-size: 34px; font-weight: 800; font-variant-numeric: tabular-nums; }
  .status { font-size: 13px; fill: var(--_fg); font-weight: 600; }

  .tab rect { fill: var(--_box); stroke: var(--_line); stroke-width: 1.4; }
  .tab { opacity: .45; transition: opacity .3s; }
  .tab.cur { opacity: 1; }
  .tab.cur rect { stroke: var(--_fg); stroke-width: 2.2; }
  .tab-label { font-size: 16px; font-weight: 800; }
  .pip circle { fill: var(--_box); stroke: var(--_line); stroke-width: 1.6; }
  .pip text { font-size: 11px; font-weight: 800; fill: var(--_muted); }
  .pip.done circle { fill: color-mix(in srgb, var(--_screen) 22%, var(--_box)); stroke: var(--_screen); }
  .pip.done text { fill: var(--_screen); }
  .pip.cur circle { fill: var(--_main); stroke: var(--_main); }
  .pip.cur text { fill: #fff; }

  .edge { stroke: var(--_muted); stroke-dasharray: 4 4; stroke-width: 1.4; }
  .edge-g.hot .edge { stroke: var(--_main); stroke-width: 2.6; }
  .edge-g.hot .edge-t { fill: var(--_main); font-weight: 800; }
  .grip rect { fill: var(--_main); }
  .grip text { fill: #fff; font-size: 15px; font-weight: 800; }
  .wb rect { stroke-width: 1.6; transition: opacity .4s, fill .2s, stroke .2s; }
  .wb text { font-weight: 600; transition: opacity .4s; }
  .wb.ok rect { fill: var(--_raster-soft); stroke: var(--_raster); }
  .wb.new rect { fill: transparent; stroke: var(--_muted); stroke-dasharray: 4 3; }
  .wb.new text { fill: var(--_muted); }
  .wb.read rect { fill: color-mix(in srgb, var(--_raster) 35%, var(--_box)); stroke: var(--_raster); stroke-width: 3; }
  .wb.kept rect { fill: color-mix(in srgb, var(--_screen) 14%, var(--_box)); stroke: var(--_screen); stroke-width: 2.2; }
  .wb.gone rect, .wb.gone text { opacity: 0; }

  .phase rect { stroke: none; }
  .phase.bad rect { fill: var(--_bad); } .phase.blue rect { fill: var(--_raster); }
  .phase text { fill: #fff; font-size: 12px; font-weight: 800; letter-spacing: .04em; }
  .pile { fill: color-mix(in srgb, var(--_fg) 15%, var(--_box)); stroke: var(--_muted); stroke-width: 1; stroke-dasharray: 2 2; }
  .wb.dropped rect { fill: color-mix(in srgb, var(--_fg) 10%, var(--_box)); stroke: var(--_muted); stroke-dasharray: 4 3; }
  .wb.dropped text { fill: var(--_muted); }
  .str { fill: none; stroke: var(--_muted); stroke-width: 1.4; opacity: .35; }
  .str.firm { stroke: var(--_bad); stroke-width: 2; }
  .str.loose { stroke: var(--_raster); stroke-dasharray: 2 4; stroke-linecap: round; }
  .str.hot { opacity: .9; }
  .str.bundle { stroke-width: 4; opacity: .55; }
  .slot { fill: none; stroke: var(--_line); stroke-dasharray: 3 3; }
  .nm rect { stroke-width: 1.6; }
  .nm text { font-size: 13px; font-weight: 700; fill: #fff; }
  .nm.live rect { fill: var(--_raster); stroke: var(--_raster); }
  .nm.fresh rect { fill: var(--_screen); stroke: var(--_screen); }
  .nm.dying rect { fill: color-mix(in srgb, var(--_fg) 15%, var(--_box)); stroke: var(--_muted); stroke-dasharray: 4 3; }
  .nm.dying text { fill: var(--_muted); text-decoration: line-through; }

  .link line { stroke: var(--_screen); stroke-width: 2; stroke-dasharray: 5 4; }
  .link rect { fill: var(--_box); stroke: var(--_screen); stroke-width: 1.4; }
  .link text { font-size: 12px; font-weight: 700; fill: var(--_screen); }

  .bar.ghost { fill: color-mix(in srgb, var(--_bad) 22%, var(--_box)); }
  .bar.bad { fill: var(--_bad); }
  .bar.fix { fill: var(--_raster); }
  .bar.fix.cur { fill: color-mix(in srgb, var(--_raster) 70%, var(--_fg)); }
  .bar.paint { fill: var(--_main); }
  .axis { stroke: var(--_line); }

  .grp { fill: none; stroke: var(--_line); stroke-width: 1.4; transition: stroke .3s; }
  .grp.hot { stroke: var(--_bad); stroke-width: 2.2; }
  .inp rect { fill: color-mix(in srgb, var(--_fg) 5%, var(--_box)); stroke: var(--_line); }
  .inp text { font-size: 13px; font-weight: 700; }
  .inp .tag { font-size: 11px; fill: var(--_muted); font-weight: 600; }
  .inp.changed rect { fill: color-mix(in srgb, var(--_bad) 14%, var(--_box)); stroke: var(--_bad); stroke-width: 2; }
  .inp.changed .tag { fill: var(--_bad); font-weight: 800; }
  .res { font-size: 14px; }

  .ln { fill: color-mix(in srgb, var(--_fg) 22%, var(--_box)); }
  .ln.placed { fill: var(--_main); }
  .ln.shifted { fill: var(--_raster); }
  .brace { fill: none; stroke: var(--_raster); stroke-width: 1.8; }
  .arr line { stroke: var(--_muted); stroke-width: 2; }
  .arr polygon { fill: var(--_muted); }
  .arr.blue line { stroke: var(--_raster); } .arr.blue polygon { fill: var(--_raster); }
  .stage rect { fill: color-mix(in srgb, var(--_fg) 4%, transparent); stroke: var(--_line); }
  .stage.off { opacity: .4; }

  .pl { fill: color-mix(in srgb, var(--_fg) 14%, var(--_box)); }
  .pl.painted { fill: var(--_main); }
  .pl.skipped { fill: color-mix(in srgb, var(--_fg) 7%, var(--_box)); }
  .band { fill: color-mix(in srgb, var(--_main) 9%, transparent); stroke: var(--_main); stroke-dasharray: 5 4; stroke-width: 1.6; }
  .win { fill: color-mix(in srgb, var(--_raster) 10%, transparent); stroke: var(--_raster); stroke-width: 3; }
  .brush { stroke: var(--_main); stroke-width: 3; }

  .cap { min-height: 5.2em; margin-top: 6px; }
  .cap h3 { margin: 0 0 .15em; font-size: 1.05em; line-height: 1.3; }
  .cap h3 .n { color: var(--_muted); font-weight: 600; margin-right: .4em; font-variant-numeric: tabular-nums; }
  .cap p { margin: 0; color: var(--_fg); }

  .bar-c { display: flex; align-items: center; gap: 6px; margin-top: 10px; flex-wrap: wrap; }
  .bar-c button {
    font: inherit; font-size: 14px; line-height: 1; min-width: 36px; height: 32px; padding: 0 10px;
    border: 1px solid var(--_line); border-radius: 8px; background: var(--_box); color: var(--_fg); cursor: pointer;
  }
  .bar-c button:hover { border-color: var(--_fg); }
  .bar-c button:disabled { opacity: .4; cursor: default; }
  .dots { display: flex; gap: 5px; margin-left: 6px; flex-wrap: wrap; }
  .dots button { min-width: 0; width: 11px; height: 11px; padding: 0; border-radius: 50%;
                 background: var(--_line); border: none; }
  .dots button[aria-current="step"] { background: var(--_main); transform: scale(1.25); }
  .hint { margin-left: auto; font-size: 12px; color: var(--_muted); }
  kbd { font: 11px var(--sp-mono, ui-monospace, Menlo, monospace); border: 1px solid var(--_line);
        border-bottom-width: 2px; border-radius: 4px; padding: 0 4px; }
  :host([controls="none"]) .bar-c { display: none; }
  .sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }

  @media (max-width: 560px) { .hint { display: none; } .cap { min-height: 7em; } }
  @media (prefers-reduced-motion: reduce) { * { transition: none !important; } }`;

  // ------------------------------------------------------------------ element
  const reduceMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  class Cancelled extends Error {}

  function tabsSvg(s) {
    const T = [
      { k: 'layout', x: 20, label: 'Layout', sub: 'build the boxes', fixes: [1, 2, 3] },
      { k: 'paint', x: 490, label: 'Paint', sub: 'turn boxes into drawing', fixes: [4] },
    ];
    return T.map((t) => {
      const cur = s.section === t.k || s.section === 'result';
      const pips = t.fixes.map((f, j) => {
        const cx = t.x + 450 - 24 - (t.fixes.length - 1 - j) * 30;
        const cls = f === s.at ? 'cur' : f < s.at ? 'done' : '';
        return `<g class="pip ${cls}"><circle cx="${cx}" cy="26" r="11"/><text x="${cx}" y="30" text-anchor="middle">${f}</text></g>`;
      }).join('');
      return `<g class="tab${cur ? ' cur' : ''}"><rect x="${t.x}" y="6" width="450" height="40" rx="10"/>` +
        `<text class="tab-label" x="${t.x + 16}" y="32">${t.label}</text>` +
        `<text class="t" x="${t.x + 16 + t.label.length * 10 + 12}" y="31">${t.sub} · fix${t.fixes.length > 1 ? 'es' : ''}</text>${pips}</g>`;
    }).join('');
  }

  class ResizeFixes extends HTMLElement {
    static observedAttributes = ['step', 'width', 'height', 'max-height'];
    #i = 0; #ready = false; #run = 0; #frozen = false; #busyRun = 0;
    #st = null;
    keyboard = true;

    get step() { return this.#i; }
    get length() { return STEPS.length; }

    connectedCallback() {
      if (!this.#ready) this.#build();
      this.#ready = true;
      this.#watchFit(['width', 'height', 'max-height'].some((a) => this.hasAttribute(a)));
      this.go(parseInt(this.getAttribute('step') || '0', 10) || 0, true, true);
    }
    disconnectedCallback() {
      this.#fitRO?.disconnect(); this.#fitRO = null;
      window.removeEventListener('resize', this.#onWinResize);
      this.#run++;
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
      const hpx = `${natH * s}px`;
      if (this.style.height !== hpx) {
        this.style.height = hpx;
        this.dispatchEvent(new Event('fitchange', { bubbles: true }));
      }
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
      if (!this.hasAttribute('aria-label')) this.setAttribute('aria-label', 'Resize fixes walkthrough. Use left and right arrow keys to step, Enter to replay a step.');

      const root = this.attachShadow({ mode: 'open' });
      root.innerHTML = `<style>${CSS}</style><div class="frame">
      <svg viewBox="0 0 960 556" role="img" aria-hidden="true">
        <g class="tabs"></g>
        <g class="scene"></g>
        <text class="status" x="24" y="546"></text>
      </svg>
      <div class="cap"><h3><span class="n"></span><span class="t"></span></h3><p></p></div>
      <div class="sr" aria-live="polite"></div>
      <div class="bar-c">
        <button type="button" data-act="prev" aria-label="Previous step" tabindex="-1">←</button>
        <button type="button" data-act="play" aria-label="Play" tabindex="-1">▶</button>
        <button type="button" data-act="next" aria-label="Next step" tabindex="-1">→</button>
        <button type="button" data-act="replay" aria-label="Replay this step" title="Replay this step (Enter)" tabindex="-1">↻</button>
        <div class="dots">${STEPS.map((s, i) => `<button type="button" data-go="${i}" tabindex="-1" aria-label="Step ${i + 1}: ${esc(s.title)}"></button>`).join('')}</div>
        <span class="hint"><kbd>←</kbd> <kbd>→</kbd> step · <kbd>↵</kbd> replay · <kbd>P</kbd> pause</span>
      </div></div><div class="probe"></div>`;

      const $ = (sel) => root.querySelector(sel);
      this.$ = {
        tabs: $('.tabs'), scene: $('.scene'), status: $('.status'),
        n: $('.cap .n'), t: $('.cap .t'), p: $('.cap p'), live: $('.sr'),
        play: $('[data-act=play]'), prev: $('[data-act=prev]'), next: $('[data-act=next]'), dots: [...root.querySelectorAll('.dots button')],
      };

      root.addEventListener('mousedown', (e) => {
        if (e.target.closest('button')) e.preventDefault();
        if (this.keyboard) this.focus({ preventScroll: true });
      });
      root.addEventListener('click', (e) => {
        const b = e.target.closest('button'); if (!b) return;
        const a = b.dataset.act;
        if (a === 'prev') this.prev();
        else if (a === 'next') this.next();
        else if (a === 'play') this.toggle();
        else if (a === 'replay') this.replay();
        else if (b.dataset.go) this.go(+b.dataset.go);
      });
      this.addEventListener('keydown', (e) => {
        if (!this.keyboard || e.altKey || e.ctrlKey || e.metaKey) return;
        const k = e.key;
        let handled = true;
        if (k === 'ArrowRight' || k === ' ' || k === 'PageDown') this.next();
        else if (k === 'ArrowLeft' || k === 'PageUp') this.prev();
        else if (k === 'Home') this.go(0);
        else if (k === 'End') this.go(STEPS.length - 1);
        else if (k === 'p' || k === 'P') this.toggle();
        else if (k === 'Enter') this.replay();
        else handled = false;
        if (handled) { e.preventDefault(); e.stopPropagation(); }
      });
    }

    replay() { this.go(this.#i, true, true); }
    next() { this.go(this.#i + 1); }
    prev() { this.go(this.#i - 1); }

    go(n, silent = false, force = false) {
      n = Math.max(0, Math.min(STEPS.length - 1, n));
      const changed = n !== this.#i;
      this.#i = n;
      if (this.#ready && (changed || force || !this.#st)) this.#render();
      if (changed && !silent) this.dispatchEvent(new CustomEvent('stepchange', { detail: { step: n }, bubbles: true }));
    }

    // ▶ on a paused animation resumes it; ▶ on a finished step plays it again. ❚❚ freezes it where it is.
    play() {
      if (this.#frozen) { this.#frozen = false; this.#syncBtn(); return; }
      if (!this.playing) this.replay();
    }
    pause() { if (this.playing) { this.#frozen = true; this.#syncBtn(); } }
    get playing() { return !!this.#busyRun && !this.#frozen; }
    toggle() { this.playing ? this.pause() : this.play(); }
    #syncBtn() {
      if (!this.$) return;
      const on = this.playing;
      this.$.play.textContent = on ? '❚❚' : '▶';
      this.$.play.setAttribute('aria-label', on ? 'Pause' : 'Play');
    }

    #render() {
      const s = STEPS[this.#i], $ = this.$;
      this.#run++; this.#frozen = false;
      this.#st = SCENES[s.scene].start();
      $.tabs.innerHTML = tabsSvg(s);
      $.n.textContent = `${this.#i + 1}/${STEPS.length}`;
      $.t.textContent = s.title;
      $.p.innerHTML = s.html;
      $.live.textContent = `Step ${this.#i + 1} of ${STEPS.length}: ${s.title}. ${$.p.textContent}`;
      $.prev.disabled = this.#i === 0;
      $.next.disabled = this.#i === STEPS.length - 1;
      $.dots.forEach((d, i) => d.setAttribute('aria-current', i === this.#i ? 'step' : 'false'));
      this.#draw();
      this.#script();
    }

    #draw() {
      const s = STEPS[this.#i];
      this.$.scene.innerHTML = SCENES[s.scene].draw(this.#st);
      this.$.status.textContent = this.#st.status ? `▸ ${this.#st.status}` : '';
    }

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

    // calls fn(t) with t going 0 → 1 (eased), redrawing each frame; stands still while paused
    #tween(ms, run, fn) {
      const total = reduceMotion() ? 0 : ms * SLOW;
      let done = 0, last = performance.now();
      return new Promise((res, rej) => {
        const tick = () => {
          if (run !== this.#run) return rej(new Cancelled());
          const now = performance.now();
          if (!this.#frozen) done += now - last;
          last = now;
          const k = total ? Math.min(1, done / total) : 1;
          fn(ease(k)); this.#draw();
          if (k >= 1) return res();
          requestAnimationFrame(tick);
        };
        tick();
      });
    }

    async #script() {
      const s = STEPS[this.#i];
      if (!s.intro) { this.#busyRun = 0; this.#syncBtn(); return; }
      const run = this.#run;
      this.#busyRun = run; this.#syncBtn();
      const ctx = {
        wait: (ms) => this.#wait(ms, run),
        tween: (ms, fn) => this.#tween(ms, run, fn),
        draw: () => { if (run === this.#run) this.#draw(); },
      };
      try { await SCENES[s.scene].play(this.#st, ctx); }
      catch (e) { if (!(e instanceof Cancelled)) throw e; }
      finally { if (this.#busyRun === run) { this.#busyRun = 0; this.#syncBtn(); } }
    }

    // --- Reveal.js integration: follow fragments placed inside the element
    static bindReveal(deck) {
      const sync = () => {
        const slide = deck.getCurrentSlide?.();
        if (!slide) return;
        slide.querySelectorAll('resize-fixes').forEach((el) => {
          el.keyboard = false;
          el.go(el.querySelectorAll('.fragment.visible').length);
        });
      };
      ['ready', 'slidechanged', 'fragmentshown', 'fragmenthidden'].forEach((ev) => deck.on(ev, sync));
      // the element only knows its height after it has fit itself, so centre the slide again then
      document.addEventListener('fitchange', (e) => {
        if (e.target.localName === 'resize-fixes' && deck.isReady?.()) deck.layout?.();
      });
      if (deck.isReady?.()) sync();
    }
  }

  customElements.define('resize-fixes', ResizeFixes);
  window.ResizeFixes = ResizeFixes;
})();
