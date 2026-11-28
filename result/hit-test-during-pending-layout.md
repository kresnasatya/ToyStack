# Clicking while layout is pending no longer crashes

## Symptom

With async layout on (`TOYSTACK_ASYNC_LAYOUT=1`), clicking anywhere in the "Easing functions"
section of `www/vita/index.html` crashed in a debug build:

```
Engine/LayoutTree.swift:924: Fatal error: Read dirty field block(...).width
  LayoutTree.readCGFloat            LayoutTree.swift:924
  LayoutTree.width                  LayoutTree.swift:934
  LayoutTree.contentRect            LayoutTree.swift:1132
  LayoutTree.blockSelfRect          BlockLayoutPass.swift:1921
  LayoutTree.selfRect               LayoutTree.swift:1119
  LayoutTree.hitTest                LayoutPaintPass.swift:55
  Frame.click                       Frame.swift:1950
```

## Root cause

- The dirty block is the `.keyframe-narrow` div in "CSS animation". Its text is
  "This is a test line…", which matches the `inlineItems` in `output.txt`. Its `width`
  keyframe animation runs on every frame.
- Each animation frame calls `noteStyleChange` and `consumeStyleChanges(for:)` on the
  installed tree (`Frame.swift:1205-1206`). That marks the block's `width` field dirty on the
  main thread. Layout then runs on a copy (`startAsyncLayout`, `Frame.swift:1354`). The
  installed tree keeps the dirty mark until `finishAsyncLayout` swaps the new tree in, and then
  the recorded edits mark it dirty again.
- With an infinite animation, the installed tree almost always has a dirty field somewhere.
  The trace confirms this: the last events before the crash are `layout.async.start` →
  `layout.async.document` with no matching `layout.async.finish`.
- `hitTest` walks the children in reverse paint order. Because of that, a click in "Easing
  functions" also visits the animated block lower on the page. `readCGFloat` asserts that no
  field is read while dirty. That assertion protects layout-pass ordering, but hit testing is
  not a layout pass, so the input path tripped it.

The stored values behind a dirty mark are still the last committed geometry. Main-thread
invalidation only sets flags; it never rewrites values or creates layout nodes. That
geometry is exactly what is on screen.

## Design decision

| | Option A: hit test against committed geometry (chosen) | Option B: wait for layout, then hit test |
|---|---|---|
| Behaviour | The click targets what the user sees on screen | The click targets the next layout |
| Async layout | Works while a job is in flight | The click must be queued until a clean tree is installed |
| Continuous animations | Always resolves | Can wait forever: every frame marks the tree dirty again, and recorded edits are replayed on install |
| Cost | One task-local read, and only when a field is dirty | A pending-click queue plus a resolve point in `finishAsyncLayout` that runs JS halfway through installing the tree |

Recommendation: Option A. This is also how Servo works, where the script thread hit tests
against the last rendered display list. Option B would block clicks on any page with an
endless animation.

## Files changed

- `Sources/Engine/Layouts/CommittedGeometry.swift` (new): a `@TaskLocal` scope that marks
  reads as "committed geometry". The background layout task is detached, so it never
  inherits the flag. The layout-pass assertion stays fully active there.
- `Sources/Engine/Layouts/LayoutTree.swift`: `readCGFloat`, `font` and `inlineContent` skip
  the dirty-read assertion only inside that scope.
- `Sources/Engine/Layouts/LayoutPaintPass.swift`: `hitTest` is now a non-recursive entry
  that opens the scope. The recursion moved to the private `hitTestBox`. `linkHref`, hover
  (`Frame.resolveHover`) and `Frame.click` all go through `hitTest`.
- `Sources/Engine/Core/Frame.swift`: the iframe click branch reads
  `absoluteContentOrigin` inside the same scope, because it is the other geometry read on
  the click path.
- `Tests/ToyStackTests/Layouts/HitTestPendingLayoutTests.swift` (new).

```diff
--- a/Sources/Engine/Layouts/LayoutPaintPass.swift
+++ b/Sources/Engine/Layouts/LayoutPaintPass.swift
     @MainActor
     func hitTest(_ id: LayoutID, x: CGFloat, y: CGFloat) -> LayoutHit? {
+        return CommittedGeometry.read({ hitTestBox(id, x: x, y: y) })
+    }
+
+    @MainActor
+    private func hitTestBox(_ id: LayoutID, x: CGFloat, y: CGFloat) -> LayoutHit? {
         var x: CGFloat = x
 ...
-            if let hit: LayoutHit = hitTest(child, x: x, y: childY) {
+            if let hit: LayoutHit = hitTestBox(child, x: x, y: childY) {

--- a/Sources/Engine/Layouts/LayoutTree.swift
+++ b/Sources/Engine/Layouts/LayoutTree.swift
     func readCGFloat(_ field: LayoutField, at id: LayoutID) -> CGFloat {
-        if isDirty(field, at: id) {
+        if isDirty(field, at: id), !CommittedGeometry.isReading {
 ...
     func font(_ id: LayoutID) -> BrowserFont {
-        if isDirty(.font, at: id) {
+        if isDirty(.font, at: id), !CommittedGeometry.isReading {
 ...
     func inlineContent(_ id: LayoutID) -> UInt64 {
-        if isDirty(.inlineContent, at: id) {
+        if isDirty(.inlineContent, at: id), !CommittedGeometry.isReading {

--- a/Sources/Engine/Core/Frame.swift
+++ b/Sources/Engine/Core/Frame.swift
-                    let origin: Point = tree.absoluteContentOrigin(layoutID)
+                    let origin: Point = CommittedGeometry.read({ tree.absoluteContentOrigin(layoutID) })
```

## Tests

`HitTestPendingLayoutTests`:

- `boxAwaitingRelayoutIsHitAtItsPaintedSize`: marks a laid-out box's `width` dirty through
  the same path the animation frame uses, then hit tests near its painted right edge. Before
  the fix this trapped with the exact `output.txt` message (`LayoutTree.swift:924`, `block.width`).
- `linkInsideBoxAwaitingRelayoutStillResolves`: `linkHref` over a link inside the dirty box
  still returns its `href`.

## Verification

- `swift test --filter "HitTestPendingLayoutTests|BorderLayoutTests|InlineBoxTests|EmbedBoxModelTests|InlineBoxModelTests|PaddingLayoutTests|ScrollBoxTests"`:
  55 tests passed. These are the new suite plus every existing suite that calls `hitTest`.
- `TOYSTACK_ASYNC_LAYOUT=1 swift run ToyStackHeadless file://$PWD/www/vita/index.html`
  with nine clicks on the nav link, Run and Reset while the keyframe width animation was
  running: no trap. The mid-transition screenshot shows the five boxes at different positions,
  one per easing curve.
