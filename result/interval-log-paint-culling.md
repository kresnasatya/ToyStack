# The interval log shows its rows again

## Symptom

After "Start" in the "Set interval timing test" section of `www/vita/index.html`, the
`#interval-log` box filled up: its scrollbar thumb moved to the bottom. But the box stayed
blank. The same blank box showed with synchronous and with async layout.

## Root cause

Paint skips content far outside the viewport. `Frame.windowForScroll` (`Frame.swift:1091`)
builds a `PaintWindow` of `scroll ± 2 × frameHeight` in page coordinates. Two places test
lines, text, and blocks against it:

- `PaintSceneBuilder.culledAtBuild` (`PaintSceneBuilder.swift:103-117`)
- `PaintPass.paintNode` (`PaintPass.swift:31-35`)

Both compare the node's layout rect, `tree.selfRect(id)`, with the window. Inside an
`overflow: scroll` box, that rect is where the content sits before scrolling. The content
is painted `scrollOffset` higher.

`appendLog` sets `logEl.scrollTop = 10_000_000`, so `blockScrollOffset` clamps it to the end
of the log. The visible rows are the last ones. Their unscrolled rects are hundreds of pixels
below the log, outside the window, so they were culled. The rows still inside the window are
the first ones, which the scroll clip hides. The result was an empty box with a correct
scrollbar.

Small test pages did not show the bug, because their content never left the
`± 2 × frameHeight` window.

## Fix

When building and painting the children of a scroll box, the window is moved down by that
box's scroll offset. A child is kept when its painted position meets the viewport window:
`rect - offset` meets `window` exactly when `rect` meets `window + offset`. Nested scroll
boxes add their offsets, because each level shifts the window it was given.

```diff
--- a/Sources/Engine/Display/PaintWindow.swift
+++ b/Sources/Engine/Display/PaintWindow.swift
     func intersects(_ ink: InkExtent) -> Bool {
         return ink.bottom >= top && ink.top <= bottom
     }
+
+    func scrolled(by offset: CGFloat) -> PaintWindow {
+        return PaintWindow(top: top + offset, bottom: bottom + offset)
+    }
 }

--- a/Sources/Engine/Display/PaintSceneBuilder.swift
+++ b/Sources/Engine/Display/PaintSceneBuilder.swift
         children.reserveCapacity(childIDs.count)
+        let outerWindow: PaintWindow = window
+        if tree.isBlock(id) {
+            window = window.scrolled(by: tree.blockScrollOffset(id))
+        }
         for child in childIDs {
 ...
         }
+        window = outerWindow
         nodes[index] = makeNode(tree, id, parent: parent, children: children, boxes: boxes)

--- a/Sources/Engine/Display/PaintPass.swift
+++ b/Sources/Engine/Display/PaintPass.swift
             ops.append(.beginEffect(scope))
+            var scrolled: PaintSession = session.with(
+                epoch: session.epoch,
+                window: session.window.scrolled(by: block.scrollOffset)
+            )
             for child in paintOrder(visible, frame: frame) {
-                paintNode(child, frame: frame, into: &ops, session: &session)
+                paintNode(child, frame: frame, into: &ops, session: &scrolled)
             }
```

`blockScrollOffset` returns 0 for anything that is not an `overflow: scroll` element. So the
builder shifts the window only for scroll boxes, by the same value the paint pass uses
(`PaintBlock.scrollOffset`). `PaintSession.with` shares the scope allocator, so scope ordinals
keep counting across the scrolled children.

## Files changed

- `Sources/Engine/Display/PaintWindow.swift`: `scrolled(by:)`.
- `Sources/Engine/Display/PaintSceneBuilder.swift`: `appendNode` culls the children of a
  scroll box against the shifted window.
- `Sources/Engine/Display/PaintPass.swift`: the scroll-box branch of `paintChildren` paints
  its children with a session whose window is shifted.
- `Tests/ToyStackTests/Display/PaintCullingTests.swift`: two new tests.
  - `textScrolledIntoABoxFromBelowTheWindowPaints`: a 100 px scroll box holds a 5000 px
    filler, then a paragraph. Scrolled to the end, the paragraph's text must be in the
    display list.
  - `blockScrolledIntoABoxFromBelowTheWindowPaints`: the same setup with an orange block
    instead of the paragraph.

  Both failed before the fix: the display list had no text, and no orange rect.

## Verification

- `swift test --filter "PaintCullingTests|ScrollLayerTilesTests|ScrollBoxTests|ScrollRepaintPresentTests"`:
  35 tests passed.
- `TOYSTACK_ASYNC_LAYOUT=1 swift run ToyStackHeadless file://$PWD/www/vita/index.html`
  with clicks on the "Set interval timing test" link, "Start" at 1.0 s and "Stop" at 4.5 s.
  The screenshot at 4.0 s shows the log scrolled to its newest rows. Fast rows are green and
  slow rows red, which matches the `.interval-fast` and `.interval-slow` rules.

## Notes

- Earlier headless runs of this page clicked a few pixels above the Start button. In the
  isolated repro, the handler never ran. The button sits at CSS y ≈ 570 after jumping to the
  section.
- `setTimeout` and `setInterval` callbacks rarely fire in short headless runs of small pages.
  A test that needs a timer should drive it through the frame loop, not wall-clock delays.
