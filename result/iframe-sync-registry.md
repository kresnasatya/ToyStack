# Scripts that add many elements no longer stall on iframe bookkeeping

## Symptom

A page whose script appends 20,000 elements to one parent spent about 27.7 s in
`BrowserTab.load.exec`, about 1.4 ms per `appendChild`, even with no `<iframe>` on the page.

## Root cause

A `sample` profile of `ToyStackHeadless` during the script put 99% of the `_appendChild` callback
(`Sources/Engine/Platform/JSRuntime.swift:280-310`) in `Frame.syncIframes()`, and 77% in
`treeToList(nodes)` alone.

`syncIframes` flattened the whole document with `treeToList`, then checked every node for an
`<iframe>`. Every DOM-changing JS API calls it: `textContent`, `innerHTML`, `appendChild`,
`removeChild`, `replaceChildren`, and `insertBefore`. The n-th append therefore walked about n
nodes, so a script with n appends cost O(n²).

## Design decision

| | Option A: call `syncIframes` only when the changed subtree has an `<iframe>` | Option B: keep a list of `<iframe>` nodes in the DOM (chosen) |
|---|---|---|
| Cost per call | O(changed subtree) | O(iframes × depth) |
| Call sites | each of the six APIs must pick the right subtree, including old children before they are dropped | unchanged |
| Risk | a wrong subtree check leaves a frame loaded or never loads one | the list must cover every way an element is created |

Every element is created through `DOMTree.createElement`, including parsing, `createElement` from
JS, and `cloneSubtree` for `innerHTML`. So one registration point covers every path. This is the
side-table pattern: rare data kept outside the node, listing only the nodes that have it.

## Change

- `Sources/Engine/Parsing/DOMSideTables.swift`: `EmbedTable.iframes` lists every `<iframe>`
  node in creation order.
- `Sources/Engine/Parsing/DOMTree.swift`: `createElement` appends to that list when the tag is
  `iframe`. Nodes are never freed, so an ID is listed once and stays valid. New
  `treeIndexPath(of:)` returns the child index at each level from the root.
- `Sources/Engine/Core/Frame.swift`: `syncIframes` walks the list instead of the document. An
  iframe counts only while connected (`isInclusiveAncestor(dom.root, of:)`). Frames to load are
  collected first and, when there is more than one, sorted by `treeIndexPath`. That keeps the
  old tree-order loading, so frame IDs are still handed out in document order. The
  `iframes.examined` counter records each iframe checked.
- `profiling.md`: documents `iframes.examined` under "Profiler counts outside a window".

```diff
--- a/Sources/Engine/Core/Frame.swift
+++ b/Sources/Engine/Core/Frame.swift
         var live: Set<NodeID> = []
-        for node in treeToList(nodes) {
-            guard let iframe = node.element, iframe.tag == "iframe" else { continue }
-            guard let src = iframe.attributes["src"] else {
+        var pending: [(iframe: ElementRef, documentURL: WebURL, source: String)] = []
+        for id in dom.side.embeds.iframes {
+            profiler.count("iframes.examined")
+            guard dom.isInclusiveAncestor(dom.root, of: id), let iframe: ElementRef = dom.ref(id).element else { continue }
+            guard let src: String = iframe.attributes["src"] else {
 ...
-            live.insert(iframe.id)
+            live.insert(id)
             if iframe.frame != nil, iframe.frameSource != src {
                 unloadIframe(iframe)
             }
             if iframe.frame == nil {
-                loadIframe(iframe, documentURL: documentURL, source: src)
+                pending.append((iframe: iframe, documentURL: documentURL, source: src))
             }
         }
+
+        if pending.count > 1 {
+            pending.sort(by: {
+                dom.treeIndexPath(of: $0.iframe.id).lexicographicallyPrecedes(dom.treeIndexPath(of: $1.iframe.id))
+            })
+        }
+        for load in pending {
+            loadIframe(load.iframe, documentURL: load.documentURL, source: load.source)
+        }
```

## Tests

`Tests/ToyStackTests/Core/IframeSyncTests.swift` (new). Each test loads a page through
`PageSourceOverride` and drives it from JS.

- `appendingNodeExaminesOnlyIframes`: a page with 50 paragraphs and one iframe appends a `<p>`.
  `iframes.examined` must be 1. With the counter added to the old document walk, it failed
  with 105.
- `parsedIframeLoads`, `scriptInsertedIframeLoads`, `innerHTMLIframeLoads`: an iframe that
  arrives by parsing, `appendChild`, or `innerHTML` gets a frame.
- `iframeInDetachedSubtreeLoadsOnceConnected`: an iframe inside a detached `<div>` has no frame
  until the `<div>` is appended to the document.
- `iframesLoadInTreeOrder`: `replaceChildren(b, a)` with `a` created first loads `b` first.
  Its frame ID is lower.
- `removedIframeUnloads`: removing the iframe's parent drops its frame from the element and the
  tab.
- `iframeWithoutSourceUnloads`: after `src` is removed, the next sync unloads the frame.

Only the first test failed before the change. The others guard the new connectedness check,
the creation hook, and load order.

## Verification

- `swift test --filter "IframeSyncTests|DOMTreeTests|FrameLinksTests|AppendChildTests|InsertBeforeTests|StreamedSectionSwapTests|PageScriptTests"`:
  39 tests in 7 suites passed.
- `swift test --filter "Embed|BorderPaintTests|LayoutDependencyTests|LayoutOracleTests|LayoutSweepTests|Accessibility|Focus|Frame"`:
  96 tests in 23 suites passed.

## Measurement

`ToyStackHeadless` release build. The baseline was built from `0f2f0b1` and measured first; then
the change was applied, rebuilt, and measured the same way. Each page got one warm-up run.
`wide-js` and `large` got three runs each and the table shows medians in ms. The iframe pages
got one run each, for screenshots.

| Page | Metric | Before | After | Change |
|---|---|---|---|---|
| `wide-js` (20,000 `appendChild`) | `BrowserTab.load.exec` | 27660.85 | 253.80 | −99.1% (109× faster) |
| `wide-js` | `BrowserTab.style` | 202.54 | 200.50 | noise |
| `wide-js` | `BrowserTab.layout` | 869.23 | 917.13 | noise |
| `www/bench/large.html` | `BrowserTab.load.iframes` | 1.79 | 0.01 | −99% |
| `www/bench/large.html` | `BrowserTab.style` | 83.44 | 55.45 | baseline runs were noisy (61–110) |
| `www/bench/large.html` | `BrowserTab.layout` | 214.35 | 181.53 | baseline runs were noisy (192–246) |

Screenshots are byte-identical before and after (`cmp`) for `wide-js`, `www/bench/large.html`,
`www/ch15/example15-aspectratio.html`, `www/ch15/top.html` (nested iframes), and
`www/ch16/example16-replace-children.html`.

## Still open

- `wide-js` still spends about 254 ms in the script, about 13 µs per `appendChild`. It has not
  been profiled again.
- `Frame` has more stored properties than the four-property limit in `AGENTS.md`. This change
  only touched `syncIframes`, so the class was left as it is.
