# Easing and the interval test run smoothly together

## Symptom

On `www/vita/index.html`, running "Easing functions" and "Set interval timing test" at the
same time made the animations stutter. Your `browser.trace` (GUI, debug build, about 40 s):

| Period | Frames/s | Main-thread cost |
|---|---|---|
| Easing only (s 12–13) | 58–60 | paint ~17 ms |
| Both running (s 15–31) | 27–44 | `runSetInterval` 16 ms × 13/s, `BrowserTab.style` 20 ms × 10/s, paint growing 17 → 35 ms |
| After "Stop" (s 33–39) | ~40 | paint stays at 38–40 ms |

## Root causes

### 1. Every log row reparsed all CSS and restyled the whole document

Each interval tick calls `appendLog`, which does `row.innerHTML = msg` and
`logEl.appendChild(row)`. Both JS bindings (`JSRuntime.swift` `_innerHTML`, `_appendChild`)
called `Frame.reloadStylesheets()` unconditionally. That function:

- resets the rules to the default sheet,
- reparses every `<style>` and stylesheet `<link>` in the page,
- bumps the rules revision, which rebuilds the `RuleIndex` and recomputes `:has`,
- calls `StyleInvalidation.markDocument`, which marks every node for restyle.

So one row cost two CSS parses inside the JS task (`runSetInterval` 16 ms), then a full
restyle of the whole document on the next frame (`style.applied` = all 443 nodes, 20 ms). The
full restyle also grew with every row.

HTML §4.2.6 updates a style block only when a `style` element becomes connected or
disconnected, or when its children change. A plain `<div>` row never touches a style sheet.

### 2. Paint built every log row, including rows scrolled out of the box

`PaintSceneBuilder.appendNode` limits its work to the paint window (`scroll ± 2 ×
frameHeight`). It built every child of a scroll container that fell inside that window, even
though `PaintPass` then painted only the children inside the scrollport. With the log
scrolled to the bottom, every old row was still built on every paint. The scene grew from 345
to 750 nodes (990 in the headless baseline), and `paint.scene.build` from 15 ms to 38 ms.
That cost stayed after "Stop".

## Fix

### Reload style sheets only when an edit reaches one

`Frame.touchesStylesheets(_:)` returns true when the node or one of its ancestors is a
`style` element, or when the node's subtree contains a `style` element or a stylesheet
`link`. The five JS mutation bindings now reload only when it returns true:

| Binding | Checked |
|---|---|
| `_innerHTML` | the element before and after its children are replaced |
| `_appendChild` | the inserted node, and its old parent when it was moved |
| `_insertBefore` | the inserted node, and its old parent when it was moved |
| `_removeChild` | the removed node, before removal |
| `_replaceChildren` | the element before and after, and the old parents of moved children |

```diff
--- a/Sources/Engine/Platform/JSRuntime.swift (_appendChild)
                 frame.runNewScripts(in: frame.dom.ref(child))
-                frame.reloadStylesheets()
+                if frame.touchesStylesheets(frame.dom.ref(child))
+                    || oldParent.map({ frame.touchesStylesheets(frame.dom.ref($0)) }) == true
+                {
+                    frame.reloadStylesheets()
+                }
```

### Build only the scrollport's children of a scroll box

`PaintWindow.scrollport(_:offset:)` holds the rule that `PaintPass` already used: the padding
box shifted by the scroll offset. `PaintSceneBuilder.appendNode` now skips children of a
scroll container that miss its scrollport, and `PaintPass` uses the same helper. The builder
keeps every child that the paint pass would paint.

```diff
--- a/Sources/Engine/Display/PaintSceneBuilder.swift
         let outerWindow: PaintWindow = window
+        let scrollport: PaintWindow? = scrollport(tree, id)
         if tree.isBlock(id) {
             window = window.scrolled(by: tree.blockScrollOffset(id))
         }
         for child in childIDs {
+            if let scrollport, !scrollport.intersects(tree.selfRect(child)) { continue }
```

## Files changed

- `Sources/Engine/Core/Frame.swift`: `touchesStylesheets(_:)`.
- `Sources/Engine/Platform/JSRuntime.swift`: the reload in `_innerHTML`, `_appendChild`,
  `_insertBefore`, `_removeChild` and `_replaceChildren` is now gated.
- `Sources/Engine/Display/PaintWindow.swift`: `scrollport(_:offset:)`.
- `Sources/Engine/Display/PaintSceneBuilder.swift`: scrollport culling in `appendNode`,
  plus the `scrollport(_:_:)` helper.
- `Sources/Engine/Display/PaintPass.swift`: uses `PaintWindow.scrollport` for its existing
  visible-children filter. Same behaviour as before.
- `Tests/ToyStackTests/Platform/StylesheetMutationTests.swift` (new):
  - `appendingAPlainRowLeavesUnrelatedStylesClean`: fails before the fix, because the
    unrelated `#other` was marked dirty.
  - `appendedStyleElementAppliesItsRules`, `rewritingAStyleElementReplacesItsRules`,
    `removedStyleElementDropsItsRules`: guard that real style-sheet edits still apply.
- `Tests/ToyStackTests/Display/PaintCullingTests.swift`:
  `rowsOutsideAScrollBoxAreLeftOutOfTheScene`. Before the fix it fails: 126 scene nodes, and
  the last row is in the scene.

## Verification

- `swift test`: 1033 tests passed. The `TOYSTACK_BACKGROUND_LAYOUT_TEST` suites are skipped
  without that variable.
- Headless scenario, the same for every row below. It uses `TOYSTACK_ASYNC_LAYOUT=1` and an
  800×1200 viewport, clicks the section link, Start at 1.0 s, Run, Reset and Run again, and
  Stop at 10.5 s.

| Span (main thread) | Debug, before (avg / p95) | Debug, after | Release, after |
|---|---|---|---|
| `runSetInterval` | 109.4 / 194.3 ms | 2.50 / 3.48 ms | 0.45 / 0.52 ms |
| `BrowserTab.style` | 150.5 / 309.9 ms | 1.08 / 1.29 ms | 0.46 / 0.56 ms |
| `BrowserTab.paint` | 32.6 / 50.3 ms | 25.5 / 29.7 ms | 0.95 / 1.03 ms |
| Scene nodes at the end | 994 and growing | ~433, flat | ~433, flat |
| Frames done in the run | 364 of 660 (stopped after 829 s wall time) | 660 | 660 |

The release screenshot at 9.0 s shows the log filling with mostly green rows while the five
easing boxes move.

## Remaining cost

- **Busy loop:** the interval test's rAF loop burns 5 ms per frame by design. It shows as
  `BrowserTab.animFrame` at about 4–5 ms.
- **Debug paint:** in a debug build (`swift run ToyStack`), paint for this page still takes
  17–25 ms. Each `LayoutTree` field read copies the `LayoutNode` storage without
  optimization. Add the 5 ms loop and a debug build still misses 60 fps while both tests run.
  The release build (`build-app.sh`, or `swift run -c release ToyStack`) paints in about
  1 ms and fits the frame budget.
