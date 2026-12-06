<!-- .slide: class="divider" -->

<p class="kicker">Challenge #3</p>

## Shifting paradigm

<p>OOP → <strong class="accent">data-oriented</strong> + <strong class="accent">protocol-oriented</strong> + a bit of OOP</p>

<p class="small muted">Still ~10 fps when resizing. An experiment to test Casey Muratori (<em>The Big OOPs: Anatomy of a Thirty-five-year Mistake</em>) and Dave Abrahams (WWDC15 <em>Protocol-Oriented Programming in Swift</em>).</p>

---

## My misconception

<blockquote>
  <strong>2. Everything is object.</strong><br />
  The web has Document Object Model (DOM). Swift has Object Oriented Programming. There's correlation between those terms.
  <cite>— my own ToyStack README</cite>
</blockquote>

<p class="fragment">That's a <strong class="bad">coincidence of words</strong>, not a design idea.<br /><span class="small">The DOM is a tree with a few kinds of nodes — <strong>data</strong>, not a paradigm.</span></p>

---

## Layout tree: class → data

<div class="cols lt-cols">
<div>
<p class="code-label bad">Before · a graph of objects</p>
<svg class="lt" viewBox="0 0 560 300"><defs><marker id="lt-ab" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="#c2410c"/></marker><marker id="lt-ag" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0L10 5L0 10z" fill="#8a8a92"/></marker><marker id="lt-aa" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0L10 5L0 10z" fill="#0d7f78"/></marker></defs><rect class="fence" x="3" y="3" width="554" height="294" rx="12"/><text class="note bad" x="16" y="26">@MainActor · only the main thread may touch it</text><path class="domptr" d="M148 62 L428 59"/><path class="domptr" d="M294 114 L428 119"/><path class="domptr" d="M164 178 L428 125"/><path class="domptr" d="M148 254 L428 199"/><path class="domptr" d="M314 254 L428 259"/><path class="ptr" d="M100 82 L198 94"/><path class="ptr" d="M200 134 L132 158"/><path class="ptr" d="M86 198 L86 234"/><path class="ptr" d="M130 198 L226 234"/><rect class="obj" x="24" y="44" width="124" height="36" rx="8"/><text class="lbl" x="86.0" y="67" text-anchor="middle">DocumentLayout</text><rect class="obj" x="170" y="96" width="124" height="36" rx="8"/><text class="lbl" x="232.0" y="119" text-anchor="middle">BlockLayout</text><rect class="obj" x="40" y="160" width="124" height="36" rx="8"/><text class="lbl" x="102.0" y="183" text-anchor="middle">LineLayout</text><rect class="obj" x="24" y="236" width="124" height="36" rx="8"/><text class="lbl" x="86.0" y="259" text-anchor="middle">TextLayout</text><rect class="obj" x="190" y="236" width="124" height="36" rx="8"/><text class="lbl" x="252.0" y="259" text-anchor="middle">TextLayout</text><rect class="dom" x="430" y="44" width="110" height="36" rx="8"/><text class="lbl" x="485.0" y="67" text-anchor="middle">#document</text><rect class="dom" x="430" y="104" width="110" height="36" rx="8"/><text class="lbl" x="485.0" y="127" text-anchor="middle">&lt;p&gt;</text><rect class="dom" x="430" y="184" width="110" height="36" rx="8"/><text class="lbl" x="485.0" y="207" text-anchor="middle">"Hello"</text><rect class="dom" x="430" y="244" width="110" height="36" rx="8"/><text class="lbl" x="485.0" y="267" text-anchor="middle">"world"</text><text class="note" x="485" y="32" text-anchor="middle">DOM (objects too)</text></svg>
<p class="lt-cap">Each layout box (the red ones) is a separate heap object · solid arrows = parent/child pointers, dashed = pointer to DOM node</p>
</div>
<div class="fragment">
<p class="code-label accent">After · one array of values</p>
<svg class="lt" viewBox="0 0 560 300"><rect class="arr" x="3" y="3" width="554" height="294" rx="12"/><text class="note good" x="16" y="26">nodes: [LayoutNode] · one array of plain values</text><rect class="cell" x="16" y="44" width="100" height="150" rx="8"/><text class="idx" x="66" y="64" text-anchor="middle">[0]</text><rect class="kind" x="22" y="74" width="88" height="24" rx="12"/><text class="lbl" x="66" y="91" text-anchor="middle">document</text><text class="mono" x="26" y="124">parent —</text><text class="mono" x="26" y="148">kids [1]</text><text class="mono" x="26" y="172">dom #1</text><rect class="cell" x="122" y="44" width="100" height="150" rx="8"/><text class="idx" x="172" y="64" text-anchor="middle">[1]</text><rect class="kind" x="128" y="74" width="88" height="24" rx="12"/><text class="lbl" x="172" y="91" text-anchor="middle">block</text><text class="mono" x="132" y="124">parent 0</text><text class="mono" x="132" y="148">kids [2]</text><text class="mono" x="132" y="172">dom #2</text><rect class="cell" x="228" y="44" width="100" height="150" rx="8"/><text class="idx" x="278" y="64" text-anchor="middle">[2]</text><rect class="kind" x="234" y="74" width="88" height="24" rx="12"/><text class="lbl" x="278" y="91" text-anchor="middle">line</text><text class="mono" x="238" y="124">parent 1</text><text class="mono" x="238" y="148">kids [3, 4]</text><text class="mono" x="238" y="172">dom #2</text><rect class="cell" x="334" y="44" width="100" height="150" rx="8"/><text class="idx" x="384" y="64" text-anchor="middle">[3]</text><rect class="kind" x="340" y="74" width="88" height="24" rx="12"/><text class="lbl" x="384" y="91" text-anchor="middle">text</text><text class="mono" x="344" y="124">parent 2</text><text class="mono" x="344" y="148">kids [ ]</text><text class="mono" x="344" y="172">dom #3</text><rect class="cell" x="440" y="44" width="100" height="150" rx="8"/><text class="idx" x="490" y="64" text-anchor="middle">[4]</text><rect class="kind" x="446" y="74" width="88" height="24" rx="12"/><text class="lbl" x="490" y="91" text-anchor="middle">text</text><text class="mono" x="450" y="124">parent 2</text><text class="mono" x="450" y="148">kids [ ]</text><text class="mono" x="450" y="172">dom #4</text><path class="link" d="M172 196 Q119.0 271.55555555555554 72 200"/><path class="link" d="M278 196 Q225.0 271.55555555555554 178 200"/><path class="link" d="M384 196 Q331.0 271.55555555555554 284 200"/><path class="link" d="M490 196 Q384.0 295.1111111111111 284 200"/><text class="note" x="16" y="280">parent and kids are numbers (array positions), not pointers · dom is a NodeID</text></svg>
<p class="lt-cap"><code>enum LayoutKind { case document, block, line, text, embed }</code></p>
</div>
</div>
<div class="fragment lt-bottom">
<p class="lt-cap">Pointers can't be copied cheaply, so layout was stuck on the main thread. An array can: copy it, lay it out on another thread, swap it in.</p>
<svg class="lt lt-hand" viewBox="0 0 1180 176"><text class="lane bad" x="0" y="31">before · main</text><rect class="frz" x="140" y="10" width="330" height="32" rx="6"/><text class="lbl" x="305" y="31" text-anchor="middle">layout ~75 ms · window frozen</text><rect class="cell" x="476" y="10" width="58" height="32" rx="6"/><text class="lbl" x="505" y="31" text-anchor="middle">draw</text><rect class="frz" x="540" y="10" width="330" height="32" rx="6"/><text class="lbl" x="705" y="31" text-anchor="middle">layout ~75 ms · window frozen</text><rect class="cell" x="876" y="10" width="58" height="32" rx="6"/><text class="lbl" x="905" y="31" text-anchor="middle">draw</text><rect class="lose" x="975" y="6" width="195" height="40" rx="20"/><text class="win-t" x="1072" y="32" text-anchor="middle">resize ~10 fps</text><line class="sep" x1="0" y1="56" x2="1180" y2="56"/><text class="lane good" x="0" y="90">after · main</text><text class="lane good" x="0" y="146">after · layout</text><rect class="cell" x="140" y="68" width="790" height="34" rx="6"/><text class="lbl" x="535" y="90" text-anchor="middle">keeps drawing pictures from tree v1 · the window stays responsive</text><rect class="kind" x="940" y="68" width="230" height="34" rx="6"/><text class="lbl" x="1055" y="90" text-anchor="middle">draws from tree v2</text><path class="link" d="M160 104 L160 122"/><rect class="kind" x="140" y="124" width="140" height="34" rx="6"/><text class="lbl" x="210" y="146" text-anchor="middle">copy the array</text><rect class="cell" x="290" y="124" width="560" height="34" rx="6"/><text class="lbl" x="570" y="146" text-anchor="middle">lay out the copy → tree v2 (no one else touches it)</text><path class="link" d="M852 141 Q900 141 936 106"/><text class="note good" x="905" y="152">install</text><rect class="win" x="975" y="120" width="195" height="42" rx="21"/><text class="win-t" x="1072" y="147" text-anchor="middle">resize ~47 fps</text></svg>
</div>

Note:
Before: every layout box is a separate class object pointing to its parent, its children and a DOM node, which is also an object. To give another thread its own copy you'd have to walk every pointer and rebuild the graph, so everything was marked @MainActor. After: the tree is one array of LayoutNode values. Links are array positions, the DOM is referenced by NodeID. Copying the array gives the layout thread a private tree, while the main thread keeps drawing the old one. Timeline: before, the main thread ran layout itself (~75 ms) and the window froze between draws, about 10 fps. After, the main thread keeps drawing tree v1 while the layout thread builds tree v2 on its own copy, then swaps it in: about 47 fps.

---

## Three rules from the refactor

<div class="rules">
<div class="card rule fragment">
<h3>Protocols for <span class="accent">open seams</span></h3>
<p class="rule-why"><strong>Open:</strong> a new kind can be added in any module, without touching the engine.</p>
<pre class="code"><div class="src"><span class="g1">protocol Renderer</span> {
  func draw(_ ops: [DisplayOp])
}
<span class="g2">CoreGraphicsRenderer</span>  <span class="muted">// macOS</span>
<span class="g2">SwiftUIRenderer</span>       <span class="muted">// app</span>
<span class="g2">TestRenderer</span>          <span class="muted">// tests</span></div></pre>
<p class="rule-gain">Add a renderer without touching the engine.</p>
</div>
<div class="card rule fragment">
<h3>Sum types for <span class="accent">closed data</span></h3>
<p class="rule-why"><strong>Closed:</strong> every kind is listed in one place, inside the engine; a new kind is added there.</p>
<pre class="code"><div class="src"><span class="g1">// data: every kind, listed</span>
<span class="g1">enum LayoutKind {</span>
<span class="g1">  case document, block,</span>
<span class="g1">       line, text, embed</span>
<span class="g1">}</span>
<span class="g2">// must handle every kind</span>
<span class="g2">switch node.kind {</span>
<span class="g2">  case .block: …</span>
<span class="g2">}</span>  <span class="g3">// forgot .embed → build error</span></div></pre>
<p class="rule-gain">Before: <code>as? BlockLayout</code> quietly gave <code>nil</code>. Now the compiler catches it.</p>
</div>
<div class="card rule fragment">
<h3>Flat arrays for <span class="accent">hot passes</span></h3>
<p class="rule-why"><strong>Hot pass:</strong> code that visits every node, every frame (layout, paint).</p>
<pre class="code"><div class="src"><span class="g1">// data: side by side in memory</span>
<span class="g1">var nodes: [LayoutNode]</span>
<span class="g2">// hot pass: visits every node</span>
<span class="g2">for i in nodes.indices {</span>
<span class="g2">  layout(&amp;nodes[i])</span>
<span class="g2">}</span></div></pre>
<p class="rule-gain">Fast to walk, cheap to copy → layout can leave the main thread.</p>
</div>
</div>
<p class="fragment rule-test"><strong>Protocol or enum?</strong> Can I name all the cases today, <em>and</em> does no one outside the engine add cases? → <code>enum</code>. Otherwise → <code>protocol</code>.</p>
<p class="tiny muted rule-src">Code simplified from ToyStack.</p>

Note:
Open seam: a place where other people plug in new kinds. Renderer is the example: CoreGraphics, SwiftUI and the test renderer all draw the same DisplayOps, and you can add another without changing the engine. Closed data: the engine owns the full list, like the five layout kinds. An enum lets the compiler check every switch; with classes a missing case was an as? that silently returned nil. This check happens at build time, before any HTML is loaded: the compiler only reads the code. The enum says there are five kinds, the switch handles one, so if an embed ever shows up there is no path for it. Like a restaurant inspector checking that the kitchen has a recipe for every dish on the menu before it opens, without waiting for someone to order it. Before, the restaurant opened anyway and the embed order just never came (nil). Hot pass: code that runs over every node, every frame. Keeping those nodes in one flat array makes them fast to walk and cheap to copy, which is what let layout move to its own thread.
---

## Two surprises from the refactor

<div class="rules rules-2">
<div class="card rule fragment">
<h3>1 · Rebuilding what didn't change</h3>
<p class="rule-why"><strong>Dependency table:</strong> a list of which box's size waits on which (a parent's height waits on its children). A resize changes the sizes, not this list. Yet the code rebuilt the whole list from scratch, <strong>twice</strong> every layout.</p>
<p class="code-label bad">Before</p>
<pre class="code"><div class="src">func layout() {
  <span class="g3">deps = buildTable(allNodes)</span>  <span class="muted">// every node</span>
  layoutDirtyNodes()
  <span class="g3">deps = buildTable(allNodes)</span>  <span class="muted">// again</span>
}</div></pre>
<p class="code-label accent">After</p>
<pre class="code"><div class="src">func layout() {
  <span class="g1">deps.update(changedLinks)</span>  <span class="muted">// only what moved</span>
  layoutDirtyNodes()
}</div></pre>
<p class="rule-num"><span class="num-lbl">layout</span> <span class="bad">~130 ms</span> → <span class="accent">~33 ms</span><br /><span class="num-lbl">content</span> <span class="bad">5.5 fps</span> → <span class="accent">11.5 fps</span></p>
<p class="rule-why muted">Like reprinting the whole phone book because one number changed. All tests passed: they check the answer is right, not how long it takes.</p>
</div>
<div class="card rule fragment">
<h3>2 · Copying a whole node to change one field</h3>
<p class="rule-why">A <code>LayoutNode</code> is a value of <strong>413 bytes</strong>. Reading it into a variable copies all of it; writing it back copies it again.</p>
<p class="code-label bad">Before</p>
<pre class="code"><div class="src"><span class="g3">var node = tree.nodes[i]</span>   <span class="muted">// copy 413 B: array → node</span>
node.state.width = w        <span class="muted">// change 8 B</span>
<span class="g3">tree.nodes[i] = node</span>       <span class="muted">// copy 413 B: node → array</span></div></pre>
<p class="code-label accent">After</p>
<pre class="code"><div class="src"><span class="g1">tree.nodes[i].state.width = w</span>  <span class="muted">// in place</span></div></pre>
<p class="rule-num"><span class="bad">83% of layout = copying memory</span> → <span class="accent">half the time</span></p>
<p class="rule-why muted">Like rewriting a whole form on a new sheet to fix one box, then filing the new sheet in place of the old one.</p>
</div>
</div>
<p class="tiny muted rule-src">Code simplified from ToyStack (410fed0 and the dependency-table fix).</p>

Note:
Surprise one: the dependency table is the list of which box's size waits on which other box, for example a parent's height waits on its children. After the refactor, every layout rebuilt that whole table at the start and again at the end. But a resize only changes the sizes; a parent is still the parent of the same children, so the list itself never changed. That cost about 130 ms of layout per resize, and the content showed only 5.5 new pictures per second. The tests all passed because they check that the result is correct, not how long it takes. Updating only the links that changed brought layout to about 33 ms and the content to 11.5 fps. Don't divide 1000 by the ms: the ms is layout only, the fps is the whole pipeline (style, layout, paint, present). Surprise two: values are copied. A layout node is 413 bytes, and the code read a node into a local variable, changed one field, and wrote it back: two full copies to change 8 bytes. 83% of layout time was memory copying. If asked where 413 comes from: Swift's MemoryLayout<LayoutNode>.size on the code before the fix. More than half of it is the kind field: an enum reserves room for its largest case, and the block case is 232 bytes, so even a text node carries those 232 bytes. The size alone doesn't prove the copying; the CPU sample does, with memmove at 30% just from reading nodes out of the array. Writing in place through the array cut layout time in half. Lesson: changing the shape of data changes where the costs are, so you have to measure again.
---

<!-- .slide: class="diagram" -->

<enhanced-resize-pipeline theme="light" height="700px"></enhanced-resize-pipeline>

---

## Resize, enhanced

<div class="metric">
  <span class="from">~10</span><span class="arrow">→</span><span class="to">~47</span><span class="unit">fps</span>
</div>

<table class="fragment">
  <tr><th></th><th class="num">Before</th><th class="num">After</th></tr>
  <tr><td>Layout</td><td class="num">~75 ms, main thread</td><td class="num">~16 ms, own thread</td></tr>
  <tr><td>Main thread per picture</td><td class="num">~86 ms</td><td class="num">~5 ms</td></tr>
  <tr><td>Resize → new picture (median)</td><td class="num">155 ms</td><td class="num">38 ms</td></tr>
  <tr><td>Resize events per second</td><td class="num">~6</td><td class="num">~55</td></tr>
</table>

<p class="fragment small">A paradigm doesn't make any single line of code faster. It changes the <strong>shape of the data</strong> — and that shape is what lets layout leave the main thread.</p>

---

## When to use OOP / data-oriented / protocol-oriented?

<table>
  <thead><tr><th>Area</th><th>Before</th><th>After</th></tr></thead>
  <tbody>
    <tr><td>Draw commands</td><td>protocol, 8 conforming types</td><td><code>enum DisplayOp</code></td></tr>
    <tr><td>Paint output</td><td>tree of effect classes</td><td>flat list + <code>beginEffect</code> / <code>endEffect</code></td></tr>
    <tr><td>Style</td><td>string, re-parsed in paint</td><td>typed <code>ComputedStyle</code></td></tr>
    <tr><td>Layout &amp; DOM</td><td>class hierarchy, <code>as?</code> in every pass</td><td>tagged nodes, addressed by ID</td></tr>
    <tr><td>Invalidation</td><td>dependencies discovered on read</td><td>one table, declared once</td></tr>
    <tr><td>Frame state</td><td>one big class</td><td>grouped state + frozen snapshot</td></tr>
    <tr class="fragment"><td><strong>Stays a protocol</strong></td><td colspan="2"><code>Renderer</code> (CoreGraphics, SwiftUI, test renderer) — open seam</td></tr>
  </tbody>
</table>

<p class="tiny muted">Reference: <code>plans/refactoring/oop-findings.md</code> in the ToyStack repo</p>
