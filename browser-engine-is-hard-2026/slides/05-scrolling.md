<!-- .slide: class="divider" -->

<p class="kicker">Challenge #1</p>

## Smooth scrolling

---

<p class="small muted video-title">Slow Scroll vs Fast Scroll</p>

<video src="assets/videos/slow-scroll-vs-fast-scroll.mp4" title="Slow Scroll vs Fast Scroll" class="clip-video" muted loop playsinline controls></video>

---

<!-- .slide: class="diagram" -->

<bad-scroll-pipeline theme="light" height="700px"></bad-scroll-pipeline>

Note:
Why is it slow? The main thread does almost everything. Scrolling far repaints the whole page (freezes of ~470 ms, 34 times, 300–837 ms each: 15.9 s out of 30.6 s). Nothing is reused. SwiftUI redraws all the time; one Canvas redraw took ~250 ms before commit eb5cd01. Scrolling ignores your fingers: always 100 px.

---

<p class="kicker">The result of vibe coding</p>

<img class="meme-img" src="assets/images/krabby-patty-but-chumb-bucket.webp" alt="Looks like a Krabby Patty, tastes like Chum Bucket" />

<p class="small">Before fixing anything: <strong>refactor and set rules for the AI</strong>.</p>

<div class="cols cols-3">
  <div class="card fragment"><h3>1. Separate from SwiftUI</h3><p>Protocol <code>Renderer</code>: <code>CGRenderer</code> in the engine, <code>SwiftUIRenderer</code> in the app. Bonus: render to PNG without a window.</p></div>
  <div class="card fragment"><h3>2. Max. 4 parameters</h3><p>Per function and per struct. <code>rasterIfNeeded</code> had 8 arguments, <code>CommitData</code> 13. “Which values belong together?”</p></div>
  <div class="card fragment"><h3>3. One folder per domain</h3><p>Networking → Parsing → Style → Layouts → Display → Raster → Presentation. Rename: <code>RasterThread</code> → <code>RasterScheduler</code>.</p></div>
</div>

Note:
Looks like a Krabby Patty, tastes like Chum Bucket. Before fixing anything: refactor and set rules for the AI.

---

<!-- .slide: class="refactor" -->

<p class="kicker">Rule 2 · Max. 4 parameters</p>

<h2><code>rasterIfNeeded</code>: 8 → 4</h2>

<div class="cols code-cols">
<div>
<p class="code-label bad">Before · e5ca898</p>
<pre class="code"><div class="src">func rasterIfNeeded(
    scale: CGFloat,
    store: TileStore,
    <span class="g1">hintTop: CGFloat,</span>
    <span class="g1">hintBottom: CGFloat,</span>
    <span class="g1">visibleTop: CGFloat,</span>
    <span class="g1">visibleBottom: CGFloat,</span>
    budget: RasterBudget,
    <span class="dead">visibleOnly: Bool = false</span>
)</div></pre>
</div>
<div class="fragment">
<p class="code-label accent">After · ed173f2</p>
<pre class="code"><div class="src">struct <span class="g1">RasterWindow</span> {
    <span class="g1">let hintTop: CGFloat</span>
    <span class="g1">let hintBottom: CGFloat</span>
    <span class="g1">let visibleTop: CGFloat</span>
    <span class="g1">let visibleBottom: CGFloat</span>
}
func rasterIfNeeded(
    scale: CGFloat,
    store: TileStore,
    <span class="g1">window: RasterWindow,</span>
    budget: RasterBudget
)</div></pre>
</div>
</div>

<p class="small fragment">Four numbers that always travel together = one concept: <strong>the window to rasterize</strong>. <span class="dead-inline">visibleOnly</span> was gone too: two loops over the layers became one.</p>

Note:
The AI rule in AGENTS.md: at most four parameters. Not "make a Context struct to hide them", but ask which values belong together. hintTop, hintBottom, visibleTop, visibleBottom always travel together: that is the raster window. The visibleOnly flag only existed because we looped over the layers twice, so it went away.

---

<!-- .slide: class="refactor" -->

<p class="kicker">Rule 2 · Max. 4 properties per struct</p>

<h2><code>CommitData</code>: 13 → 3</h2>

<div class="cols code-cols">
<div>
<p class="code-label bad">Before · 47cf03b^</p>
<pre class="code"><div class="src">class CommitData {
    <span class="dead">let url: WebURL</span>
    <span class="g1">let scroll: CGFloat</span>
    <span class="dead">let height: CGFloat</span>
    <span class="dead">let layoutHeight: CGFloat</span>
    <span class="g1">let maxScroll: CGFloat</span>
    <span class="g2">let displayList: [Any]</span>
    <span class="g2">let compositedUpdates: [ObjectIdentifier: VisualEffect]?</span>
    <span class="dead">let accessibilityTree: AccessibilityNode?</span>
    <span class="dead">let focus: DOMNode?</span>
    <span class="g1">let interestTop: CGFloat</span>
    <span class="g2">let paintEpoch: Int</span>
    <span class="g3">let prefersDark: Bool</span>
    <span class="g3">let forcedColors: Bool</span>
}</div></pre>
</div>
<div class="fragment">
<p class="code-label accent">After · 47cf03b</p>
<pre class="code"><div class="src">class CommitData {
    <span class="g1">let scrollState: ScrollState</span>
    <span class="g2">let paint: PaintResult</span>
    <span class="g3">let theme: ThemeState</span>
}
struct <span class="g1">ScrollState</span> {
    <span class="g1">let scroll, interestTop,</span>
    <span class="g1">    interestBottom, maxScroll: CGFloat</span>
}
struct <span class="g2">PaintResult</span> {
    <span class="g2">let displayList: [Any]</span>
    <span class="g2">let compositedUpdates: [ObjectIdentifier: VisualEffect]?</span>
    <span class="g2">let paintEpoch: Int</span>
}
struct <span class="g3">ThemeState</span> {
    <span class="g3">let prefersDark, forcedColors: Bool</span>
}</div></pre>
</div>
</div>

<p class="small fragment">Grouping showed the truth: <span class="dead-inline">5 fields</span> were never read. Dead code, deleted.</p>

Note:
CommitData carried 13 fields, and a 13-argument initializer. Asking "which values belong together?" gave three groups: scroll, paint, theme. And five fields nobody read at all: url, height, layoutHeight, accessibilityTree, focus. The rule did not just tidy the code, it found dead code.

---

<!-- .slide: class="refactor" -->

<p class="kicker">Rule 3 · One folder per domain</p>

<h2>85 files in one folder → 14 domains</h2>

<div class="cols folder-cols">
<div>
<p class="code-label bad">Before · Sources/Engine/</p>
<div class="file-wall"><span>AccessibilityBounds</span><span>AccessibilityNode</span><span>AccessibilityThread</span><span>AncestorScope</span><span>Animation</span><span>AnimationSpec</span><span>Blend</span><span>BlurFilter</span><span>Browser</span><span>BrowserBlendMode</span><span>BrowserColor</span><span>BrowserFont</span><span>BrowserTask</span><span>CGRenderer</span><span>CSSOutline</span><span>CSSParser</span><span>ColorAnimation</span><span>CommitData</span><span>CompositedLayer</span><span>CookieJar</span><span>DOMNode</span><span>Direction</span><span>DirectionResolver</span><span>EasingFunction</span><span>FocusNavigation</span><span>ForcedColors</span><span>FrameSignature</span><span>HTMLParser</span><span>HTMLSyntaxHighlighter</span><span>JSRuntime</span><span>KeyframeAnimation</span><span>LayerEffect</span><span>LayerEffectInfo</span><span>LayoutConstants</span><span>MIMEType</span><span>MeasureTime</span><span>NetworkTask</span><span>NetworkTaskRunner</span><span>NumericAnimation</span><span>PageResources</span><span>PaintCommand</span><span>PaintTree</span><span>PlacedLayer</span><span>PlacedLayerKey</span><span>PresentedFrame</span><span>PresentedViewport</span><span>Profiler</span><span>RasterCommit</span><span>RasterFlags</span><span>RasterInput</span><span>RasterOutput</span><span>RasterPlan</span><span>RasterScene</span><span>RasterScheduler</span><span>RasterSettings</span><span>RasterWorkerPool</span><span>Rect</span><span>RenderedContent</span><span>Renderer</span><span>ResponseCache</span><span>RuleIndex</span><span>ScrollAnimation</span><span>ScrollEffect</span><span>ScrollState</span><span>Scrollbar</span><span>SelectorBucketKey</span><span>SelectorMatching</span><span>StyleContext</span><span>StyleResolver</span><span>StyleTransitions</span><span>Tab</span><span>TaskRunner</span><span>ThemeState</span><span>TileBatch</span><span>TileStore</span><span>TileStrip</span><span>TileStripRasterizer</span><span>Transform</span><span>TransitionSpec</span><span>TreeTraversal</span><span>ViewportInfo</span><span>VisualEffect</span><span>WebURL</span><span>WhiteSpace</span><span>Zoom</span></div>
</div>
<div class="fragment">
<p class="code-label accent">After · Sources/Engine/</p>
<ul class="domains">
<li class="pipe"><span>Networking/</span><b>6</b></li>
<li class="pipe"><span>Parsing/</span><b>4</b></li>
<li class="pipe"><span>Style/</span><b>24</b></li>
<li class="pipe"><span>Layouts/</span><b>9</b></li>
<li class="pipe"><span>Display/</span><b>18</b></li>
<li class="pipe"><span>Raster/</span><b>21</b></li>
<li class="pipe"><span>Presentation/</span><b>5</b></li>
<li><span>Core/</span><b>15</b></li>
<li><span>Animation/</span><b>10</b></li>
<li><span>Platform/</span><b>5</b></li>
<li><span>Accessibility/</span><b>3</b></li>
<li><span>Scheduling/</span><b>2</b></li>
<li><span>Diagnostic/</span><b>2</b></li>
<li><span>Resources/</span><b>2</b></li>
</ul>
</div>
</div>

<p class="small fragment">The folders follow the pipeline, so a bug in scrolling points to <code>Raster/</code>. Names say what things are: <code>RasterThread</code> → <code>RasterScheduler</code>.</p>

Note:
Before: 85 Swift files in one flat folder. Where does tile code live? Anywhere. After: one folder per domain, in pipeline order: Networking, Parsing, Style, Layouts, Display, Raster, Presentation, plus the support domains. Together with "one concept per file", the file count went up, but every file is easy to find, for me and for the AI. Same for names: RasterThread was not a thread, it schedules raster work, so it became RasterScheduler.

---

<!-- .slide: class="diagram" -->

<tile-pipeline theme="light" height="700px"></tile-pipeline>

---

## Smooth scrolling

<div class="metric">
  <span class="from">20.3</span><span class="arrow">→</span><span class="to">52.4</span><span class="unit">fps</span>
</div>

<table class="fragment">
  <tr><td>Main thread does everything</td><td>4 workers raster tiles off the main thread</td></tr>
  <tr><td>Scroll far = repaint everything</td><td>Only request missing tiles</td></tr>
  <tr><td>Nothing is reused</td><td>128×128 tiles in <code>TileStore</code></td></tr>
  <tr><td>SwiftUI redraws constantly</td><td>Signal only when output changes</td></tr>
  <tr><td>Ignores your fingers</td><td>Uses the real trackpad delta</td></tr>
</table>
