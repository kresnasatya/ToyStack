## Browsers in the world

<table>
  <thead>
    <tr><th>Browser</th><th class="fragment" data-fragment-index="1">Engine</th><th class="fragment" data-fragment-index="2">Language</th></tr>
  </thead>
  <tbody>
    <tr><td class="icons">
      <img class="icon" src="assets/images/browsers/google-chrome.webp" alt="Chrome" title="Chrome" /><img class="icon" src="assets/images/browsers/ms-edge.png" alt="Edge" title="Edge" /><img class="icon" src="assets/images/browsers/brave.jpeg" alt="Brave" title="Brave" /><img class="icon" src="assets/images/browsers/opera.png" alt="Opera" title="Opera" />
      <img class="icon" src="assets/images/browsers/helium.svg" alt="Helium" title="Helium" /></td><td class="fragment" data-fragment-index="1">Blink</td><td class="fragment" data-fragment-index="2">C++</td></tr>
    <tr><td class="icons"><img class="icon" src="assets/images/browsers/firefox.webp" alt="Firefox" title="Firefox" /></td><td class="fragment" data-fragment-index="1">Gecko</td><td class="fragment" data-fragment-index="2">C++ · Rust</td></tr>
    <tr><td class="icons"><img class="icon" src="assets/images/browsers/safari.png" alt="Safari" title="Safari" /></td><td class="fragment" data-fragment-index="1">WebKit</td><td class="fragment" data-fragment-index="2">C++</td></tr>
    <tr><td class="icons"><img class="icon" src="assets/images/browsers/servo.png" alt="Servo" title="Servo" /></td><td class="fragment" data-fragment-index="1">Servo</td><td class="fragment" data-fragment-index="2">Rust</td></tr>
    <tr><td class="icons"><img class="icon" src="assets/images/browsers/ladybird.png" alt="Ladybird" title="Ladybird" /></td><td class="fragment" data-fragment-index="1">LibWeb</td><td class="fragment" data-fragment-index="2">C++ → Rust</td></tr>
  </tbody>
</table>

<p class="fragment small" data-fragment-index="3">So far they all use <strong>C/C++</strong>, and now <strong class="accent">Rust</strong>.</p>

<p class="fragment small" data-fragment-index="4">“Engine” here means the <strong class="accent">rendering engine</strong>, not the script engine.<br /><span class="muted">JavaScript runs in a separate engine: V8, SpiderMonkey, JavaScriptCore, LibJS.</span></p>

---

<div class="cols" style="align-items: start">
  <figure class="clip">
    <figcaption><strong>DHH in August 2026</strong> (recorded)<br /><span class="muted">courtesy LexClips</span></figcaption>
    <img src="assets/images/dhh-i-hate-rust-august-2026.png" alt="DHH in August 2026: I hate Rust" width="2000" height="1142" />
  </figure>
  <figure class="clip fragment">
    <figcaption><strong>DHH in September 2026</strong> (recorded)<br /><span class="muted">courtesy Rails World 2026</span></figcaption>
    <img src="assets/images/dhh-i-love-rust-sept-2026.png" alt="DHH in September 2026: I love Rust" width="1992" height="1122" />
  </figure>
</div>

---

Ok! Let's focus! 🎯

---

## Anatomy of a browser

![Browser contains Chrome and Tabs. A Tab holds a Frame. The Frame has a Viewport (the part you see) and the layout tree for the whole page: DocumentLayout, BlockLayout, LineLayout, then TextLayout and EmbedLayout.](assets/images/browser_anatomy_layout_tree.svg) <!-- .element: class="figure" style="max-height: 620px" -->

Note:
From the outside in: the Browser holds the Chrome (the browser's own UI) and Tabs. Each tab loads a page into a Frame. An iframe, like an embedded YouTube video, is a page inside a page, so it gets its own Frame inside the parent Frame, with its own layout tree and scroll. The Frame keeps two things. The Viewport is the part of the page you can see right now, the size of the window; scrolling moves it down the page. The layout tree covers the whole page, not only what you see: DocumentLayout → BlockLayout → LineLayout → TextLayout and EmbedLayout. A BlockLayout can hold other BlockLayouts, like body holds div holds p. A block that holds only text makes LineLayouts, one per line.

---

## Parts of a browser

![Browser UI, rendering engine (DOM, style, layout, paint, composite), script engine, networking and storage, then OS compositor and display.](assets/images/web_browser_major_parts.svg) <!-- .element: class="figure" style="max-height: 600px" -->

Note:
Five parts. The browser UI, or chrome, is the tabs, the address bar and the window. It takes your clicks and typing and passes them to the page. The rendering engine is the core: it turns HTML, CSS and JS into pixels in five stages: DOM, style, layout, paint, composite. It calls on two helpers. The script engine runs JavaScript: V8 in Chrome, JavaScriptCore in Safari, SpiderMonkey in Firefox. Networking and storage download the page's files and keep things for each site: copies of files so the next visit is faster, and cookies so you stay logged in. One site can't read another site's cookies. The last box sits outside the browser: the operating system's compositor (WindowServer on macOS) puts the browser window together with the other windows and sends a new picture to the screen every 16 ms on a 60 Hz display. If the browser is not ready in time, the old picture is shown again: that is a dropped frame. Don't mix up the two: Composite in the engine combines the layers of one page; the OS compositor combines whole windows.

---

## Honest Disclaimer

- These slides are a **human + AI collaboration** <span class="muted">(human in the loop)</span>
- Don't expect to understand everything in one night
- I don't understand it all either: there's **too much information** (TMI) here

Note:
Before we go deeper: these slides were made by me together with AI, with me in the loop checking every step. You won't understand everything tonight, and that's fine. Honestly, I don't understand it all either; there's too much information here.
