# Debug builds paint twice as fast

## Symptom

In a debug build (`swift run ToyStack`), painting `www/vita/index.html` took 17–25 ms per
frame, against about 1 ms in release. With the interval test's 5 ms busy loop on top, the main
thread needed about 39 ms per frame while the easing and interval tests ran together.

## Root cause

A scratch benchmark (363 scene nodes, `PaintSceneBuilder.build` × 20) measured **22 ms** per
build in debug, about 61 µs per node. `sample` showed most of that time in `outlined init with
copy of LayoutNode`, `initializeWithCopy for LayoutNode`, and the matching destroys.

Every geometry or structure read on `LayoutTree` went through:

```swift
subscript(node id: LayoutID) -> LayoutNode {
    _read {
        guard !nodes[id.raw].state.isRemoved else { ... }
        yield nodes[id.raw]
    }
```

`Array`'s subscript is a plain getter, so `nodes[id.raw]` returns a copy of the element. The
release optimizer turns `nodes[i].state.fields.geometry.origin.x` into a single load. An
unoptimized build copies the whole `LayoutNode` instead: the `LayoutKind` payload with its
arrays, the children array, and the `BrowserFont`, with a retain and release for each. That
happened twice per subscript (the `isRemoved` guard and the `yield`). `readCGFloat` makes
three such reads per value (`isDirty`, `isUsed`, stored value), so `x(id)` alone copied the
node six times.

## Fix

### Read nodes through a pointer

`LayoutTree.readNode(_:_:)` passes an `UnsafePointer<LayoutNode>` to a closure, inside
`nodes.withUnsafeBufferPointer`. `pointee` is an addressor, so `node.pointee.state.fields...`
loads only the field it names, even without optimization. It keeps both checks of the old
subscript: id in range, node not removed.

```diff
+    func readNode<Value>(_ id: LayoutID, _ project: (UnsafePointer<LayoutNode>) -> Value) -> Value {
+        return nodes.withUnsafeBufferPointer({ (buffer: UnsafeBufferPointer<LayoutNode>) -> Value in
+            precondition(id.raw >= 0 && id.raw < buffer.count, "LayoutID is out of range")
+            let node: UnsafePointer<LayoutNode> = buffer.baseAddress! + id.raw
+            precondition(!node.pointee.state.isRemoved, "LayoutID points at a removed node")
+            return project(node)
+        })
+    }
```

The hot readers now use it: `kind`, `isDirty`, `isUsed`, `storedCGFloat`, `storedFont`,
`storedInlineContent`, `domID(of:)`, `parentID(of:)`, `previousID(of:)`,
`childrenIDs(of:)` and `hasDirtyDescendants(at:)`. The `_read` of `subscript(document:)`,
`(block:)`, `(line:)`, `(text:)` and `(embed:)` now switches on `kind(id)`. It copies only
the payload, not the whole node.

```diff
     func storedCGFloat(_ field: LayoutField, at id: LayoutID) -> CGFloat {
-        switch field {
-        case .x:
-            return self[node: id].state.fields.geometry.origin.x
+        return readNode(id, { (node: UnsafePointer<LayoutNode>) -> CGFloat in
+            switch field {
+            case .x:
+                return node.pointee.state.fields.geometry.origin.x
```

`subscript(node:)` stays for writes, where `Array`'s `_modify` already works in place, and
for the remaining reads inside layout passes.

### Read a block's box style once per rect

`blockSelfRect` called `paintedPadding` four times and `blockBorderWidths` once. Each call
read `hasExtraNodes` (a `BlockData` copy), `zoom`, and the computed style again. It now reads
each of them once. `paintedPadding` was a line-for-line copy of `padding(_:_:)`; it had no
other callers and is deleted.

```diff
     func blockSelfRect(_ id: LayoutID) -> Rect {
-        let padding: EdgeInsets = EdgeInsets(
-            top: paintedPadding(id, .paddingTop),
-            ...
-        )
-        return contentRect(id).outset(by: padding).outset(by: blockBorderWidths(id))
+        guard !hasExtraNodes(id) else { return contentRect(id) }
+        let zoom: CGFloat = zoom(id)
+        let box: BoxStyle = domView(id).style.computed.box
+        let padding: EdgeInsets = box.spacing.padding.scaled(by: zoom)
+        let clamped: EdgeInsets = EdgeInsets(
+            top: max(0, padding.top),
+            right: max(0, padding.right),
+            bottom: max(0, padding.bottom),
+            left: max(0, padding.left)
+        )
+        let border: EdgeInsets = box.decoration.border.usedWidths.scaled(by: zoom)
+        return contentRect(id).outset(by: clamped).outset(by: border)
     }
```

### Tried and dropped

Matching `isBlock`, `isLine` and the other kind predicates in place (`if case .block =
node.pointee.kind`) did not help: 10.2 ms became 10.1 ms. An unoptimized enum match still
copies the payload, so the predicates keep their one-line form.

## Files changed

- `Sources/Engine/Layouts/LayoutTree.swift`: `readNode(_:_:)` added, and the hot readers and
  the per-kind `_read` accessors use it.
- `Sources/Engine/Layouts/BlockLayoutPass.swift`: `blockSelfRect` reads the style once;
  `paintedPadding` deleted.

There is no new test. These changes keep behaviour the same, and the existing layout, paint
and hit-test suites cover every reader that changed. A wall-clock timing test would not be
deterministic.

## Verification

- `swift test`: 1033 tests passed.
- `TOYSTACK_BACKGROUND_LAYOUT_TEST=1` suites, which run these reads on the layout thread:
  `AsyncResizeRestartTests` passed 14/14 run alone. `BackgroundLayoutTests`,
  `AsyncResizeStyleChangeTests`, `AsyncLayoutTraceTests` and `AsyncResizeCompositeTests`
  passed 10/10. `finishedPassIsPaintedAndTheNextStartsWithoutATick` still fails only when run
  in parallel with other suites; that was already the case before this change.
- Scratch benchmark (`PaintSceneBuilder.build`, 363 nodes, debug):

| Step | Build |
|---|---|
| Baseline | 22.1 ms |
| `readNode` with a `borrowing` parameter | 19.0 ms (copies remained) |
| `readNode` with `UnsafePointer.pointee` | 11.3 ms |
| Per-kind `_read` via `kind(id)` | 10.2 ms |
| `blockSelfRect` reads the style once | 9.2 ms |

- VITA headless scenario in a debug build: Start, Run/Reset twice, Stop, with
  `TOYSTACK_ASYNC_LAYOUT=1` and an 800×1200 viewport.

| Main thread | Before (avg / p95) | After |
|---|---|---|
| `BrowserTab.paint` | 25.5 / 29.7 ms | 11.0 / 11.8 ms |
| Work per frame (animation frame + paint + composite wait), p50 / p95 | 38.6 / 44.1 ms | 23.5 / 26.5 ms |

## Remaining cost

In debug, a frame with both tests running still needs about 23 ms on the main thread:

- the interval test's busy loop, about 5 ms by design;
- paint, about 11 ms: scene build 8.5 ms plus paint pass 2.5 ms;
- waiting for the compositor to install the frame, about 7 ms.

That is roughly 40 fps in debug, up from about 26. The scene-build time left is spread across
`makeContent`, `currentInlineBoxes` and `selfRect`, with no single hotspot. The release build
still paints in about 1 ms and fits 60 fps.
