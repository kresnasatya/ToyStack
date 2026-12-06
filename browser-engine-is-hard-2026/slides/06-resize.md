<!-- .slide: class="divider" -->

<p class="kicker">Challenge #2</p>

## Smooth resize window

---

<p class="small muted video-title">Super Slow Resize vs Fast Resize</p>

<video src="assets/videos/super-slow-resize-vs-slightly-fast-resize.mp4" title="Super slow resize vs slightly fast resize" class="clip-video" muted loop playsinline controls></video>

---

<!-- .slide: class="diagram" -->

<bad-resize-pipeline theme="light" height="700px"></bad-resize-pipeline>

Note:
On every resize: 14,775 word boxes are thrown away and rebuilt (23,620 font lookups, 59,107 text measurements). Layout goes from 1.9 s to 7.2 s, getting slower over the drag. Only 8 resize events in about 29 seconds. Paint also redoes the whole page (~78 ms, 14,822 items).

---

<img class="meme-img" src="assets/images/two-hardest-problems-in-computer-science.jpg" alt="The two hardest problems in computer science" />

<blockquote>
  “There are only two hard things in Computer Science: <strong class="accent">cache invalidation</strong> and naming things.”
  <cite>— Phil Karlton, Netscape</cite>
</blockquote>

---

<!-- .slide: class="diagram" -->

<invalidations-list theme="light" height="700px"></invalidations-list>

---

## What AI did

<p class="small muted">Two questions: <em>What piles up?</em> · <em>What really changes when the width changes?</em></p>

<table>
  <tr class="fragment" data-fragment-index="0"><td colspan="3" class="muted small"><strong>Layout</strong></td></tr>
  <tr class="fragment" data-fragment-index="0"><td><strong>1. Drop dead references</strong></td><td>Invalidations list becomes a lookup table, back-references become <code>weak</code></td><td class="num">growing ⟶ ≈1.9 s flat</td></tr>
  <tr class="fragment" data-fragment-index="1"><td><strong>2. Width doesn't change words</strong></td><td>Split content vs width dependencies, reuse line &amp; word boxes</td><td class="num">14,775 → 0 words rebuilt</td></tr>
  <tr class="fragment" data-fragment-index="2"><td><strong>3. Make each box cheaper</strong></td><td>Stop copying each box's values on every read · a line whose words stay the same but sits lower on the page only gets a new y position; its words aren't placed again one by one</td><td class="num">215 → 110 ms<br />lines 100 → 10–18 ms<br />layout ~74 ms</td></tr>
  <tr class="fragment" data-fragment-index="3"><td colspan="3" class="muted small"><strong>Paint</strong></td></tr>
  <tr class="fragment" data-fragment-index="3"><td><strong>4. Paint near the window only</strong></td><td>Paint only what's on screen, plus a margin of 2 screens above and 2 below, not the whole page</td><td class="num">~78 → ~11 ms</td></tr>
  <tr class="fragment" data-fragment-index="4"><td colspan="3" class="muted small"><strong>Tests</strong></td></tr>
  <tr class="fragment" data-fragment-index="4"><td><strong>5. This time, with tests</strong></td><td><code>expectIncrementalMatchesFull(page)</code></td><td class="num">509 lines of tests</td></tr>
</table>

---

<resize-fixes theme="light" height="700px"></resize-fixes>

---

<p class="kicker">5. This time, with tests</p>

## Add lots of scenario tests

<p>Since <em>width doesn't change words</em>, layout now <strong>reuses</strong> word and line boxes instead of rebuilding them. The risk: <strong class="bad">reusing something stale</strong>, a box that should have changed but didn't. Cache invalidation again.</p>

<p class="fragment">How do we catch it? After the page changes (a resize, say), <strong>compare two layouts</strong>: the <strong>fast one</strong>, which reuses boxes, and a <strong>fresh one</strong> built from scratch. They must be <strong>exactly the same</strong>; any difference is a stale box.<br /><code class="small">expectIncrementalMatchesFull(page)</code></p>

<p class="fragment">Resize is only <strong>one way a page changes</strong>. Write a test for <strong>each way</strong>: change the font size, edit text, add an element (<code>appendChild</code>), zoom, an image that loads late… and run <strong>the same comparison</strong> in every test: <strong class="accent">the SQLite way</strong>.</p>

Note:
The SQLite way: SQLite tests every situation it can simulate, not only the bug it just fixed. That is why it has hundreds of times more test code than code. Same idea here: one check, run after every kind of change.

---

<!-- .slide: class="diagram" -->

<good-resize-pipeline theme="light" height="700px"></good-resize-pipeline>

---

## Smooth resize window

<div class="metric">
  <span class="from">0.24</span><span class="arrow">→</span><span class="to">10.3</span><span class="unit">fps</span>
</div>

<p class="tiny muted">Large page (1,773 blocks) · d653b1a → bbee952</p>

<table class="fragment">
  <tr><td>Layout gets slower each resize (1.9 → 7.2 s)</td><td>Stable, ~74 ms per resize</td></tr>
  <tr><td>Every word rebuilt (59,107 text measurements)</td><td>Words reused (11 measurements)</td></tr>
  <tr><td>Paint the whole page (14,822 items)</td><td>Paint near the window only (~540 items)</td></tr>
  <tr><td>Hover restyle blocks ~180 ms</td><td>Hover restyle ~10 ms</td></tr>
  <tr><td>8 resize events in ~29 s</td><td>~6 resize events per second</td></tr>
</table>

Note:
On the large page, a new picture after resize went from about 0.24 fps, one every 4 seconds, to about 10.3 fps: roughly 42 times faster. On a small page (113 blocks) it went from about 17 to 58 fps. But 10 fps is still far from 60: layout still runs on the main thread, about 74 ms plus 11 ms paint per picture. That is the next challenge.

---

## How can AI debug &amp; optimize?

<div class="cols">
  <div class="card hl fragment">
    <h3><code>browser.trace</code></h3>
    <p>Numbers for profiling: layout, paint and raster durations, event counts per frame.</p>
  </div>
  <div class="card hl fragment">
    <h3>Headless browser</h3>
    <p>Renders the page to an image without a window, so the AI can see the result.</p>
  </div>
</div>

Without numbers and images, the AI is just guessing. <!-- .element: class="fragment small" -->
