## I Choose Swift. But Why?

<ol>
  <li class="fragment">I use macOS (MacBook Air M1, base model). How could I never touch Swift?</li>
  <li class="fragment">Saves time on the GUI: AppKit and SwiftUI are there.</li>
  <li class="fragment">Curiosity. Ladybird tried Swift in 2024, then moved to Rust. Let's try it again.</li>
</ol>

Note:
Ladybird tried replacing C++ with Swift in 2024, but Swift's C++ interop and platform support outside the Apple ecosystem didn't meet their expectations, so they picked Rust. I'm trying it again — who knows, maybe I'll learn something.

---

## Starting point

<div class="cols">
  <div class="card warn">
    <h3>WHATWG (Web Hypertext Application Technology Working Group)</h3>
    <p>The official starting point. But very hard to understand.</p>
    <div class="placeholder" style="min-height: 120px; margin-top: 0.6em"><img src="assets/images/whatwg-description.png" /></div>
  </div>
  <div class="card hl fragment">
    <h3>Browser Engineering (book)</h3>
    <p>Theory + practical examples in Python. I read the theory and retyped the code → the <strong>Brownie</strong> repo.</p>
    <p class="muted" style="margin-top: 0.6em">October 2025 → April 2026</p>
  </div>
</div>

---

## 16 chapters, split into 4 parts

<div class="cols" style="grid-template-columns: repeat(4, 1fr); gap: 0.6em">
  <div class="card"><p class="kicker">Part 1</p><h3>Ch 01–10</h3><p>Downloading web pages → keeping data private</p></div>
  <div class="card fragment"><p class="kicker">Part 2</p><h3>Ch 11–14</h3><p>Visual effects → accessibility</p></div>
  <div class="card fragment"><p class="kicker">Part 3</p><h3>Ch 15</h3><p>Embedded content</p></div>
  <div class="card warn fragment"><p class="kicker">Part 4 · last boss</p><h3>Ch 16 💣</h3><p>Invalidation. Careful, minesweeper.</p></div>
</div>

---

## Porting to Swift with AI

<ul>
  <li class="fragment">Started March 2026: <strong>Claude Sonnet</strong> &amp; <strong>Opus</strong></li>
  <li class="fragment">September 2026: <strong>Deepseek v4.1 Flash</strong></li>
  <li class="fragment">Now: <strong>Claude Opus 5.5</strong></li>
  <li class="fragment">I <strong>retype</strong> the AI's code instead of letting it write automatically — to learn Swift syntax and check the AI's naming.</li>
  <li class="fragment">No third-party Swift dependencies. 🙂</li>
</ul>
