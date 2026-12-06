<!-- .slide: class="divider" -->

<p class="kicker">This session's focus</p>

## Rendering engine

<p class="fragment">The engine that turns a web page into <strong class="accent">pixels on screen</strong>.</p>

---

<!-- .slide: class="diagram" -->

## From bytes to pixels

<bytes-to-pixels theme="light" height="610px"></bytes-to-pixels>

Note:
Follow one tiny page through the whole pipeline. Bytes → Parse (tokens, DOM, CSSOM) → Style (computed style) → Layout (geometry) → Paint (display list, still no pixels) → Layerize (will-change: transform says "this box will move soon", so p gets its own layer in advance; nothing animates here) → Raster (tiles into pixels) → Composite (stack layers; transform/opacity animations only redo this step) → Present (Vsync, 16.7 ms at 60 Hz). Remember: resize goes back to Layout, scrolling should only need Composite.

---

## What a rendering engine does

<p class="small muted">The pipeline is only the core. Around it, the engine has four jobs.</p>

<div class="cols">
  <div class="card"><h3>1. Keep every frame on time</h3><p>Frame scheduling · invalidation · <strong class="fragment highlight-red" data-fragment-index="1">scrolling</strong> · <strong class="fragment highlight-red" data-fragment-index="1">resize</strong></p><p class="muted">Redo only what changed, within 16 ms.</p></div>
  <div class="card"><h3>2. Respond to you</h3><p>Hit testing &amp; input · script (DOM bindings)</p><p class="muted">What did you click? Then JS changes the page.</p></div>
  <div class="card"><h3>3. Draw everything right</h3><p>Text &amp; fonts · animations &amp; effects · images &amp; iframes</p><p class="muted">Text, effects and embedded content look correct.</p></div>
  <div class="card"><h3>4. Keep it safe &amp; accessible</h3><p>Accessibility tree · security boundaries</p><p class="muted">Screen readers can read it; one site can't read another.</p></div>
</div>

<p class="fragment" data-fragment-index="1">Today's challenges: <span class="pill bad">smooth scrolling</span> <span class="pill bad">smooth resize</span></p>

Note:
The pipeline you just saw is only the core. Around it, the engine does much more: keep every frame on time, respond to clicks and scripts, draw text and effects right, and keep pages safe and accessible. I won't go through each one. Today we zoom into two that sound easy but aren't: smooth scrolling and smooth resize. Both live in the first job: every frame on time.

---

<p class="kicker">A small detour</p>

## The world of FPS (Frames Per Second)

<div class="cols cols-3">
  <figure class="game"><img src="assets/images/genshin.webp" alt="Genshin Impact logo" /><figcaption>Genshin Impact</figcaption></figure>
  <figure class="game"><img src="assets/images/wuwa.png" alt="Wuthering Waves logo" /><figcaption>Wuthering Waves</figcaption></figure>
  <figure class="game"><img src="assets/images/gta-vi.svg.webp" alt="GTA VI logo" /><figcaption>GTA VI</figcaption></figure>
</div>

<p class="fragment"><strong class="accent">60 fps</strong> = one frame every <strong>~16 ms</strong>.<br /><span class="small muted">A browser is a game too: every frame must finish within that budget.</span></p>
