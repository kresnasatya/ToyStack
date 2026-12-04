# Adding children to a wide element no longer slows down quadratically

## Symptom

Building a DOM got slower than linear as an element got more children. In a model of
`DOMTree` shaped like `www/bench/large.html` (built with `swiftc -O`), parsing went from 1.3 ms
for 6,001 nodes to 182 ms for 120,001 nodes: 20× the nodes took 140× the time.

## Root cause

`DOMTree.mutate` (`Sources/Engine/Parsing/DOMTree.swift:343`) copied the node out of `nodes`,
ran the edit on that copy, then wrote it back:

```swift
guard id.raw < nodes.count, var node: DOMNode = nodes[Int(id.raw)] else { return }
body(&node)
nodes[Int(id.raw)] = node
```

While the copy existed, two owners shared the `children` buffer: the slot in `nodes` and the
copy. Swift arrays are copy-on-write, so `children.append(child)` saw a shared buffer and copied
every existing child into a new buffer before adding the new one. Adding the n-th child cost
O(n), so building a parent with n children cost O(n²). The same copy happened to
`attributes`, `animations`, and every other heap-backed field edited through `mutate`.

The same pattern measured alone, appending to one parent:

| children | copy out, then write back | edit in place |
|---|---|---|
| 2,000 | 0.257 ms | 0.008 ms |
| 10,000 | 3.545 ms | 0.025 ms |
| 40,000 | 112.660 ms | 0.096 ms |

## Change

`mutate` now edits the node where it lives in `nodes`, so the `children` buffer has a single
owner and grows in place.

```diff
--- a/Sources/Engine/Parsing/DOMTree.swift
+++ b/Sources/Engine/Parsing/DOMTree.swift
     private func mutate(_ id: NodeID, _ body: (inout DOMNode) -> Void) {
-        guard id.raw < nodes.count, var node: DOMNode = nodes[Int(id.raw)] else { return }
-        body(&node)
-        nodes[Int(id.raw)] = node
+        guard id.raw < nodes.count, nodes[Int(id.raw)] != nil else { return }
+        body(&nodes[Int(id.raw)]!)
         revision += 1
         lookup.changedAt[Int(id.raw)] = revision
     }
```

Every `mutate` closure only touches its `inout DOMNode` argument and never reads `self.nodes`.
That matters now: `DOMTree` is a class, and reading `nodes` while `nodes[i]` is being edited
in place would hit Swift's runtime exclusivity check.

## Files changed

- `Sources/Engine/Parsing/DOMTree.swift`: `mutate` edits in place.
- `Tests/ToyStackTests/Parsing/DOMTreeTests.swift`: new `// MARK: - Mutation in place` section.

## Tests

`DOMTreeTests`:

- `appendingChildKeepsSiblingsInTheirBuffer`: grows a parent until its children buffer has
  spare capacity, then appends one more child and checks that the buffer did not move. Before
  the fix it failed: the buffer address changed from `105553165687104` to `105553165687296`,
  which shows every append copied the children.
- `mutationStampsChangeRevision`: an edit still bumps `revision` and the node's
  `changeRevision`. Incremental layout uses these to decide which inputs it can reuse
  (`LayoutInputsBuilder.swift:34`, `StyleSnapshotBuilder.swift:36`).
- `mutatingMissingNodeChangesNothing`: `setText` and `setFlag` on an ID past the end of
  `nodes` do not trap and leave `revision` unchanged.

The last two passed before the fix too. They guard the in-place rewrite.

## Verification

- `swift test --filter "DOMTreeTests|HTMLParserTests|DOMDataTests|AppendChildTests|InsertBeforeTests|StreamedSectionSwapTests|LayoutOracleTests|LayoutSweepTests"`:
  64 tests in 8 suites passed. The last five suites change the DOM from JS (`appendChild`,
  `insertBefore`, `removeChild`).

## Measurement

`ToyStackHeadless` release build, `--frame-limit 5`, one warm-up run, then three runs per
page. The baseline was built and measured first with the old `mutate`; then the fix was applied,
rebuilt, and measured the same way. Values are medians in ms.

Pages:

- `large`: `www/bench/large.html`, 1,000 blocks, about 2,000 children under `<body>`.
- `wide-parse`: the same structure with 20,000 blocks, about 40,000 children under `<body>`
  (generated in `/tmp`, not committed).
- `wide-js`: one inline script that runs `box.appendChild(document.createElement('p'))`
  20,000 times (generated in `/tmp`, not committed).

| Page | Metric | Before | After | Change |
|---|---|---|---|---|
| `large` | `profile.load` → `load.parse.us` | 20.01 | 18.19 | −9% |
| `large` | `BrowserTab.load.parseHTML` | 26.99 | 24.92 | −8% |
| `large` | `BrowserTab.style` | 55.20 | 55.49 | noise |
| `large` | `BrowserTab.layout` | 181.52 | 179.95 | noise |
| `wide-parse` | `profile.load` → `load.parse.us` | 476.29 | 306.52 | −36% |
| `wide-parse` | `BrowserTab.load.parseHTML` | 551.11 | 378.56 | −31% |
| `wide-parse` | `BrowserTab.style` | 1036.19 | 1024.23 | noise |
| `wide-parse` | `BrowserTab.layout` | 3993.66 | 3997.95 | noise |
| `wide-js` | `BrowserTab.load.exec` | 27525.69 | 27660.01 | noise |

- Only parsing changed. Style and layout read the DOM but do not mutate it, so they stayed
  within run-to-run noise.
- `wide-js` did not improve. 20,000 `appendChild` calls take about 27.5 s, about 1.4 ms per
  call. The children copy in `mutate` costs well under a second at this size, so the time goes
  somewhere else on the JS `appendChild` path. That cause is not known yet.
- Screenshots of all three pages are byte-identical before and after (`cmp`).

## Still open

- JS `appendChild` on a wide parent costs about 1.4 ms per call (`wide-js` above). The cause is
  outside `DOMTree.mutate` and still needs a profile.
- `nextSibling` and `previousSibling` still run `firstIndex(of:)` on the parent's children
  (`DOMTree.swift:98-104`), and `insert` and `remove` still search the list. That is Option B:
  store parent, first child, next sibling, and previous-or-last sibling as index columns.
- `setText`, `appendText`, `setAttribute`, and `setAttributes` pull the payload out of the
  `DOMKind` enum (`guard case .text(var data) = node.kind`). While that copy exists, the enum
  still holds the old payload, so `data.text += suffix` copies the whole string before
  appending.
