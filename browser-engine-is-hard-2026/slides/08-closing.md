## Benefits of using Swift

<div class="rules">
<div class="card rule fragment">
<h3>ARC: memory without a tracing garbage collector</h3>
<p class="rule-why">Each object counts who holds it. At <strong>0</strong> it is freed at once. <code>weak</code> = look, don't hold: it doesn't count.</p>
<pre class="code"><div class="src">class Line { <span class="g1">weak var parent: Block?</span> }
<span class="muted">// count = who holds the block</span>
page.blocks = [block]  <span class="muted">// page holds it  → 1</span>
<span class="g1">line.parent = block</span>    <span class="g1">// weak: no count → 1</span>
page.blocks = []       <span class="g3">// page lets go   → 0</span>
<span class="muted">// 0 → freed now, lines with it</span>
<span class="g3">// strong parent: stays 1, never freed</span></div></pre>
<p class="rule-gain">No GC pause in the middle of a resize. Old boxes don't pile up.</p>
</div>
<div class="card rule fragment">
<h3>SwiftUI: the window comes for free</h3>
<p class="rule-why">The browser shell (address bar, page view) is a few lines of UI code.</p>
<pre class="code"><div class="src">struct BrowserWindow: <span class="g1">View</span> {
  var body: some View {
    VStack {
      <span class="g2">TextField</span>("URL", text: $url)
      <span class="g2">PageView</span>(frame: frame)
    }
  }
}</div></pre>
<p class="rule-gain">Time goes into the engine, not into window code.</p>
</div>
<div class="card rule hl fragment">
<h3>The compiler has my back</h3>
<p class="rule-why"><code>Task.detached</code> = run on another thread. <code>Sendable</code> = safe to give to it.</p>
<pre class="code"><div class="src"><span class="g1">struct Tree</span>  { … }  <span class="muted">// value: copied</span>
<span class="g3">class  Frame</span> { … }  <span class="muted">// reference: shared</span>
let copy = tree     <span class="muted">// thread gets own copy</span>
Task.detached {
  layout(copy)      <span class="g1">// ✓ safe</span>
}
Task.detached {
  layout(frame)     <span class="g3">// ✗ build error</span>
}  <span class="g3">// main thread still uses frame</span></div></pre>
<p class="rule-gain">Before: <code>@unchecked Sendable</code> = “trust me”. Now the compiler checks.</p>
</div>
</div>
<p class="tiny muted rule-src">Code simplified from ToyStack.</p>

Note:
ARC: Swift frees an object as soon as nothing holds it, so there is no garbage collector that might pause in the middle of a resize. Each object counts who holds it. If a line held its block strongly, the block's count would never reach 0 after the page dropped it, and old boxes would pile up. A weak reference lets the line see the block without counting, so dropping the block frees it and then its lines. SwiftUI: the window, address bar and page view are a few lines, so the time went into the engine. The compiler: Sendable marks data that is safe to hand to another thread. A struct copy of the tree belongs to that thread alone, so it can go to Task.detached. Frame is a shared class, so the compiler refuses at build time instead of letting it crash on stage. Before the refactor we had to write @unchecked Sendable, which means "trust me".
---

## Why is it harder than I thought?

<div class="fragment">
<img class="meme-img" src="assets/images/but-you-understand-right.jpg" alt="But you understand it, right?" />
</div>

<p class="fragment">I'm a newbie in Swift. I'm a newbie in browser engineering.<br /><span class="small muted">The AI writes the code; understanding it is still my job.</span></p>

---

## Key takeaways

<ul>
  <li class="fragment">Smooth scrolling &amp; resize at 60 fps is <strong>hard</strong>: know which part runs where, and <strong>when to invalidate</strong>.</li>
  <li class="fragment">The programming paradigm may plays an important role in optimization.</li>
  <li class="fragment">Rules for agents are important for producing quality code.</li>
  <li class="fragment">Write lots of scenario tests. Follow the SQLite way. <span class="muted">(Any SQLite CVEs this month?)</span></li>
</ul>

---

<img class="meme-img" src="assets/images/confusion-ball.webp" alt="SpongeBob confusion ball" />

So? Have you get confusion ball?

---

<img class="meme-img" src="assets/images/frieren-beyond-journey-end.jpg" alt="Frieren: Beyond Journey's End" />

<p class="fragment">Is this the end? <strong>No</strong> — this is <em>the beyond journey's end</em>.</p>

---

<img class="meme-img" src="assets/images/get-excited.jpg" alt="Senku: This is exhilarating!" />

I hope you learned something today. <!-- .element: class="fragment" -->

---

<div class="cols thanks">
<div>
<h1>Thank you!</h1>
<p>It's for a <strong class="accent">demo</strong>: browser + headless browser</p>
<p class="small">
  <a href="https://github.com/kresnasatya/ToyStack">github.com/kresnasatya/ToyStack</a><br />
  <a href="https://iam.kresna.me">iam.kresna.me</a> · <a href="https://dev.kresna.me">dev.kresna.me</a>
</p>
<p class="small">
  Appreciation: <a href="https://trakteer.id/kresnasatya">trakteer.id/kresnasatya</a>
</p>
</div>
<img class="thanks-photo" src="assets/images/kresna-2025.jpg" alt="Kresna Satya" />
</div>
