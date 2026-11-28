# Running the interval test no longer crashes the app

## Symptom

With async layout on, clicking "Start" in the "Set interval timing test" section of
`www/vita/index.html` stopped the app with:

```
Engine/Frame.swift:1226: Fatal error: Animation for width did not dirty a layout field
  Frame.runAnimationFrame      Frame.swift:1226
  BrowserTab.runAnimationFrame BrowserTab.swift:259
  Browser.animationTick        Browser.swift:299
```

The "hang" is the Swift backtracer waiting for a key press ("Press space to interact…")
after the trap.

## Root cause

- Each animation frame, `runAnimationFrame` writes the animated `width` of
  `.keyframe-narrow` into the installed layout tree (`noteStyleChange` +
  `consumeStyleChanges(for:)`). This marks the layout fields that depend on that style as
  needing layout. It then asserts that the tree now needs layout (`Frame.swift:1222-1230`).
- `startAsyncLayout` hands the tree's dependency index to the background job and leaves the
  installed tree with an empty one (`box.tree.dependencies = DependencyIndex()`,
  `Frame.swift:1357`). While a pass is in flight, `consumeStyleChanges(for:)` on the installed
  tree finds no dependents and marks nothing.
- Before "Start", every pass was started by the animation itself. Its own marks stayed on the
  installed tree, so `documentNeedsLayout()` was true and the assertion never fired.
- "Start" adds DOM edits every 100 ms (`appendLog`) and a busy rAF loop. That starts passes
  from style and DOM changes. Those passes are marked on the background copy, so the installed
  tree stays clean. The next animation frame during such a pass marks nothing, and the
  assertion fires.

Marking the installed tree during a pass is wasted work anyway. `finishAsyncLayout` swaps
that tree out, and only recorded `LayoutEdit`s are replayed. The animated value still reaches
the next pass:

- `StyleFields.set` records the property in `layoutChanges` and bumps `StyleRevision`.
- The next `resolveLayoutInputs` rebuilds the inputs. `LayoutInputsBuilder.build` collects
  `takeLayoutChanges()` into `styleChanges`, and the background `layoutDocument` consumes
  them.
- `setNeedsLayout` sets `layoutInFlightDirty`, so a follow-up pass is scheduled when the
  current one is installed.

## Fix

While a pass is in flight, `runAnimationFrame` no longer marks the installed tree for
layout-affecting animated properties. It only requests the follow-up layout. Outside a pass,
the marking and the "did not dirty a layout field" assertion work as before.

```diff
--- a/Sources/Engine/Core/Frame.swift
+++ b/Sources/Engine/Core/Frame.swift
                     node.style.set(value, for: property)
-                    if property.affectsLayout {
+                    if property.affectsLayout, !layoutInFlight {
                         state.layout.tree.box?.tree.noteStyleChange(node.id, property)
                         state.layout.tree.box?.tree.consumeStyleChanges(for: node.id)
                     }
 ...
                     } else if property.affectsLayout {
-                        if document?.documentNeedsLayout() == true {
+                        if layoutInFlight || document?.documentNeedsLayout() == true {
                             needsLayoutUpdate = true
```

## Files changed

- `Sources/Engine/Core/Frame.swift`: the two lines above in `runAnimationFrame`.
- `Tests/ToyStackTests/Core/AsyncResizeRestartTests.swift`: new test
  `animationStartedDuringAPassReachesTheLayout`. It starts a pass from a resize, so the
  installed tree is clean. It then adds a width animation and runs three frames during the
  pass. Finally it checks that the final width (200) is laid out and that the result matches
  a full layout. Before the fix this trapped with the exact `Frame.swift:1226` message. The
  existing `animationDuringAPassReachesTheLayout` did not catch the bug, because its first
  animation step lands before the pass starts and leaves marks behind.

## Verification

- `TOYSTACK_BACKGROUND_LAYOUT_TEST=1 swift test --filter AsyncResizeRestartTests`: all
  14 tests passed.
- `swift test --filter "LayoutInvalidationTests|HitTestPendingLayoutTests"`: passed.
- `TOYSTACK_ASYNC_LAYOUT=1 swift run ToyStackHeadless file://$PWD/www/vita/index.html`
  with clicks on the "Set interval timing test" link, then "Start" at 1.0 s and "Stop" at
  4.5 s: the run finished normally, with 432 async layout installs in the trace.

## Known issues not addressed

- `finishedPassIsPaintedAndTheNextStartsWithoutATick` fails (`paints == 2` got 1) when run
  in parallel with `LayoutInvalidationTests`, both with and without this change. It passes
  when `AsyncResizeRestartTests` runs alone.
- The interval log box scrolled to the bottom but its log rows were not painted. This
  happened with synchronous layout too, so it was unrelated to this crash. It is fixed in
  `interval-log-paint-culling.md`.
