# Data-Oriented Design

## What is Data-Oriented Design?

Data-oriented design (DOD) designs a program around the questions **"what data goes in, what data comes out, and how is that data laid out in memory?"** It does not start from "which objects exist and how do they call each other?". A program is a series of **transformations over data**. The idea was popularised by Mike Acton ("Data-Oriented Design and C++", CppCon 2014) and Richard Fabian's book *Data-Oriented Design*.

The reason is hardware. A CPU is much faster than RAM. A read from the L1 cache takes about 1 ns, while a cache miss that goes to RAM can take about 100 ns. The CPU fetches memory one **cache line** at a time (64 bytes; 128 bytes on Apple Silicon). So speed is usually decided by the **memory access pattern**, not by the instruction count.

Core principles:

| Principle | Classic OOP approach | DOD approach |
|---|---|---|
| Identity | Pointer/reference to a heap object | **Handle/index**: an integer into an array |
| Storage | Objects scattered on the heap, pointing at each other | **Arena**: one contiguous array per kind of data |
| Layout | AoS (*Array of Structs*): all fields of one object together | **SoA (*Struct of Arrays*)**: one array per frequently read (*hot*) field |
| Rare data | An optional field on every object, mostly `nil` | **Side table**: only nodes that have the data are listed |
| Dispatch | Virtual method / protocol per object | `switch` over an enum, processed in batches |
| Change tracking | `isDirty` flags and callbacks spread around | Bitmasks, revision numbers, effect queues |

AoS vs SoA:

```swift
// AoS: reading isElement also pulls tag, attributes and children into the cache
struct Node { var isElement: Bool; var tag: String; var attributes: [String: String]; var children: [NodeID] }
var nodes: [Node]

// SoA: a loop "find every element" touches only a dense array of Bool
var isElement: [Bool]
var tags: [String]
```

The DOD motto is *"where there's one, there's many"*. Design for processing thousands of items at once, not one object at a time.

## Why it matters for a rendering engine

A rendering engine is a **pipeline of data transformations** (see [00-rendering-engine.md](00-rendering-engine.md)). ToyStack follows the same flow:

```mermaid
flowchart LR
  A[bytes] --> B[DOM tree] --> C[computed style] --> D[layout tree] --> E[display list] --> F[tiles / pixels]
```

Every stage reads a large table (thousands of nodes) and produces a new one. This repeats every frame (60 fps means a budget of about 16 ms), often for only a small part of the nodes that changed.

That is why real engines move toward DOD. Servo/Stylo computes style in parallel, WebRender uses a flat display list, and Blink LayoutNG uses immutable fragments. They all face the same problem: a tree of pointers going both ways (parent↔child) is unfriendly to the cache, hard to send across threads, and prone to dangling references.

## DOD in ToyStack

ToyStack uses an **arena + handle** model. It is pragmatic DOD: not full SoA yet, but the foundation is there.

### 1. Integer handles, not references

- `Sources/Engine/Core/NodeID.swift`: `NodeID` holds only `raw: UInt32`. It is 4 bytes, needs no ARC retain/release, and is `Sendable`.
- `Sources/Engine/Parsing/DOMRef.swift`: `DOMRef` = `id` + `dom`. It is a *view*, not the owner of data. Every property (`style`, `parent`, `isHovered`) forwards to `DOMTree` by id.
- `Sources/Engine/Parsing/DOMBase.swift`: `parent: NodeID?` and `children: [NodeID]`. The tree is linked by index, so there are no reference cycles and no `weak var parent`.

### 2. Arena: one array per tree

- `Sources/Engine/Parsing/DOMTree.swift`: `nodes: [DOMNode?]`. `node(_:)` is a bounds check plus an array index.
- `Sources/Engine/Layouts/LayoutTree.swift`: `nodes: [LayoutNode]`, `reserveCapacity(1024)`, and `LayoutID(raw: nodes.count)`. The id is the position in the array.
- Removal uses a **tombstone**, not a free: `LayoutNode.removed` (`Sources/Engine/Layouts/LayoutNode.swift`), and `detached` / `needsSweep` in `LayoutTree` mark nodes to sweep later. An old ID stays safe to use because it never points at freed memory.

### 3. SoA columns for frequently read data

`Sources/Engine/Parsing/DOMTree.swift`:

```swift
private struct DOMNodeLookup {
    var styles: [StyleFields]
    var isElement: [Bool]
    var changedAt: [UInt64]
}
```

This is pure SoA. `isElement(_:)` reads only the `Bool` array and never touches the `DOMNode` enum payload. Compare `isText(_:)`, which still goes through `node(id)?.text` and has to load the whole node. Those two functions show AoS vs SoA side by side in this codebase.

### 4. Side tables for rare data

`Sources/Engine/Parsing/DOMSideTables.swift`: `images`, `embeds`, `canvases`, and `scrollOffsets` are stored as `[NodeID: …]`. Only `<img>`, `<iframe>`, or `<canvas>` nodes appear, so `DOMNode` does not carry optional fields that are almost always empty. `LayoutTree.textRuns` follows the same idea.

`EmbedTable.iframes` (added in commit `502c344294`) lists every `<iframe>` node, so `Frame.syncIframes` checks only those nodes instead of walking the whole document. See [Case 2](#case-2-iframe-bookkeeping-on-every-appendchild).

### 5. State as bits, not scattered flags

`Sources/Engine/Layouts/LayoutFieldStore.swift`: `usedBits` and `dirtyBits` are `UInt16`. The dirty and used state for every `LayoutField` of a node fits in 4 bytes. Checking, marking, or clearing is a single `|=` or `&= ~mask`. Geometry fields are also split from inline text fields (`GeometryFields` vs `InlineTextFields`), a *hot/cold split* at the struct level.

### 6. The dependency graph is data

`Sources/Engine/Core/DependencyIndex.swift`: incremental layout does not use observers or callbacks between objects. "Field A depends on field B" is stored as a `FieldKey → Set<FieldKey>` table. The table is copy-on-write through `isKnownUniquelyReferenced`. Invalidation becomes a table query, not a chain of method calls.

### 7. Revisions and effect queues

- `changedAt` and `revision` in `DOMTree` are per-node revision numbers. Compare two numbers to know what must be recomputed.
- `LayoutTree.note` / `takeEffects`: effects are collected into a buffer and processed together. `removeAll(keepingCapacity: true)` reuses the same allocation every frame.

### 8. A flat display list as values

`Sources/Engine/Display/DisplayOp.swift`: `DisplayOp` is a `Sendable` `enum`, a flat array of commands rather than a tree of paint objects. It can be sent to raster threads without locks, and `execute` is one `switch` with no per-object dynamic dispatch.

## Swift: what helps and what gets in the way

**Helps:**

- `struct` and `enum` are value types, so `[LayoutNode]` is stored inline in one buffer.
- `Sendable` and `@MainActor` force clear ownership boundaries. That fits "data flows between stages".
- Copy-on-write makes snapshots cheap, for example a layout tree for the raster thread.

**Gets in the way:**

- **An array inside a struct is not flat.** `children: [NodeID]`, `attributes: [String: String]`, a `String` tag, `Set<Int>` in `DOMFlags`, and `BrowserFont` in `InlineTextFields` are each a pointer to a separate heap buffer. `[LayoutNode]` is contiguous, but its contents still jump to the heap. Every node with children also needs one allocation for them.
- **ARC.** Every copy of a struct that holds an `Array`, a `String`, or a class runs retain/release. That is a hidden cost that POD types in C or Rust do not have.
- **Enum stride.** An enum with payloads is as large as its largest case (see [Stride](#stride)).
- **O(n) sibling access.** `DOMTree.sibling(of:offset:)` runs `firstIndex(of:)` over the parent's children. Classic DOD keeps `firstChild` / `nextSibling` / `previousSibling` as index columns, which makes sibling access O(1) and traversal linear.
- **Dictionary side tables** save space for rare data, but every lookup hashes and the storage is not contiguous.

## Terms

### Contiguous

**Contiguous means side by side in memory, with no gaps.** Element 0, 1, 2 sit at increasing addresses, like seats in one cinema row.

When data is contiguous, one fetch from RAM brings many following elements into the cache, and the CPU can predict (*prefetch*) the next block. When data is scattered, every element can mean a new trip to RAM, about 100× slower than the cache.

**A. Contiguous: `[NodeID]` (POD, stride 4)**

```text
address:  0x1000   0x1004   0x1008   0x100C   0x1010   0x1014   0x1018   0x101C
        ┌────────┬────────┬────────┬────────┬────────┬────────┬────────┬────────┐
value:  │   3    │   7    │   9    │   12   │   15   │   21   │   22   │   30   │
        └────────┴────────┴────────┴────────┴────────┴────────┴────────┴────────┘
          [0]      [1]      [2]      [3]      [4]      [5]      [6]      [7]
        ◄──────────────────── 1 cache line (read by the CPU at once) ──────────►
```

Reading `[0]` brings the whole cache line into the cache, so `[1]` to `[7]` are already there. The next address is always `start + i × stride`.

**B. Not contiguous: a tree of `class` objects (classic OOP)**

```text
                 heap (random addresses)
  ┌──────────────────┐
  │ 0x1000  Node A   │──children──┐
  └──────────────────┘            │
                                  ▼
                       ┌──────────────────┐
                       │ 0x8F40  Node B   │──next──┐
                       └──────────────────┘        │
                                                   ▼
  ┌──────────────────┐                  ┌──────────────────┐
  │ 0x2A10  Node D   │◄──────next───────│ 0x5C00  Node C   │
  └──────────────────┘                  └──────────────────┘

  reading A → B → C → D = 4 distant addresses = up to 4 trips to RAM
```

**C. Mixed: `[LayoutNode]` in ToyStack**

```text
nodes: [LayoutNode]   ◄── this buffer is contiguous ──►
address: 0x1000                0x1080                0x1100
        ┌─────────────────────┬─────────────────────┬─────────────────────┐
        │ node0               │ node1               │ node2               │
        │  kind, dom, state   │  kind, dom, state   │  kind, dom, state   │
        │  children: ptr ─┐   │  children: ptr ─┐   │  children: ptr ─┐   │
        └─────────────────┼───┴─────────────────┼───┴─────────────────┼───┘
                          │                     │                     │
          jump to heap    ▼                     ▼                     ▼
                  ┌──────────────┐     ┌──────────────┐     ┌──────────────┐
                  │ 0x7F20       │     │ 0x3310       │     │ 0xC4A0       │
                  │ [4, 5]       │     │ [6]          │     │ [7, 8, 9]    │
                  └──────────────┘     └──────────────┘     └──────────────┘
                   separate buffers, random addresses, one allocation each
```

Reading `kind` or `dom` of node0 → node1 → node2 stays fast because the buffer is contiguous. Once traversal enters `children`, every node sends the CPU to a new heap address.

**D. DOD version: child and sibling links as index columns**

```text
node index:     0     1     2     3     4     5     6
              ┌─────┬─────┬─────┬─────┬─────┬─────┬─────┐
parent:       │  -  │  0  │  0  │  1  │  1  │  2  │  2  │   ◄── contiguous
              ├─────┼─────┼─────┼─────┼─────┼─────┼─────┤
firstChild:   │  1  │  3  │  5  │  -  │  -  │  -  │  -  │   ◄── contiguous
              ├─────┼─────┼─────┼─────┼─────┼─────┼─────┤
nextSibling:  │  -  │  2  │  -  │  4  │  -  │  6  │  -  │   ◄── contiguous
              └─────┴─────┴─────┴─────┴─────┴─────┴─────┘

next sibling of node 3 = nextSibling[3] = 4   → O(1), no jump to the heap
children of node 1     = firstChild[1] = 3, then nextSibling[3] = 4, then nextSibling[4] = -
```

### POD (Plain Old Data)

**A POD type holds only raw bytes:** numbers, `Bool`, or structs whose contents are also POD.

- Copying it is just copying bytes (`memcpy`).
- It holds no heap pointers to manage.
- It needs no special code when created, copied, or destroyed.

The term comes from C/C++. In Rust the closest idea is a `Copy` type. Swift calls it a *trivial type*.

| Type | POD? | Why |
|---|---|---|
| `NodeID` (`UInt32`) | ✅ | just 4 bytes of number |
| `Point` (`Double`, `Double`) | ✅ | just 16 bytes of numbers |
| `[NodeID]` | ❌ | holds a pointer to a reference-counted heap buffer |
| `String` | ❌ | a long string lives on the heap |
| enum with a `String` / `Dictionary` payload | ❌ | carries heap pointers |

**Link to ARC:** non-POD types in Swift carry a reference count. Copying a struct that holds `[NodeID]` or `String` runs *retain* (count +1), and dropping the copy runs *release* (count −1). Each one is small but atomic, and it happens on every copy. POD types skip all of that: copy the bytes, done. A C struct or a Rust `Copy` type made of numbers has no reference counting. Swift is the same for POD types such as `NodeID`. The ARC cost appears only because `DOMBase` and `LayoutNode` carry arrays, strings, and dictionaries.

### Stride

There are two different sizes:

- **size**: the number of bytes the data actually uses.
- **stride**: the distance from the start of one element to the start of the next **inside an array**. It is the size rounded up to the *alignment*.

**Alignment** is a CPU rule: an 8-byte type must start at a multiple of 8, a 4-byte type at a multiple of 4. The gap that is left over is called *padding*, which is wasted bytes.

Measured with `MemoryLayout` and `_isPOD` (Swift, arm64):

| Type | size | stride | Note |
|---|---|---|---|
| `NodeID` | 4 | 4 | exact, no padding |
| `NodeID?` | 5 | 8 | +1 byte for present/`nil`, rounded up to 8, so 3 bytes wasted |
| `struct { UInt8; UInt64 }` | 16 | 16 | 1 byte of data + 7 bytes of padding so the `UInt64` starts at a multiple of 8 |
| `[NodeID]` | 8 | 8 | just a pointer; the contents are on the heap |
| `String` | 16 | 16 | |
| enum (`element(String, [String:String])` / `text(String)` / `comment`) | 25 | 32 | |
| the same enum as optional (`Kind?`) | 25 | 32 | does not grow |

An array of 10,000 nodes takes **stride × 10,000** bytes, not size × 10,000.

Why an enum's stride is large: the enum reserves room for its **largest case**, plus a tag for the active case. In the table, `.comment` carries no data but still uses 32 bytes per element, because it has to fit `.element`. `DOMNode.kind` behaves the same. A larger stride means fewer nodes per cache line, so a loop over `nodes` misses the cache more often.

`Optional` does not always add a byte. For an enum that holds a `String` or an array, `Kind?` stays at 25 bytes: Swift stores `nil` in an unused tag value or in unused pointer bits (*spare bits*). An extra tag byte appears only for types whose bits are all in use, such as `NodeID?` (4 → 5 bytes, stride 8). The main cost of `[DOMNode?]` is that the largest enum case sets the stride, not the `Optional`.

### How the three fit together

- **Contiguous** decides whether the next data is already in the cache.
- **Stride** decides how many elements fit in one cache line.
- **POD** decides whether each element can be copied cheaply and holds its own data, without heap pointers.

The fastest data to process is a **contiguous array of POD values with a small stride**.

## Should `DOMTree` use firstChild/nextSibling?

Measured on a model of `DOMTree` storage shaped like `www/bench/large.html` (`swiftc -O`):

| Nodes | `body` children | Build (now) | Build (DOD) | Sibling walk (now) | Sibling walk (DOD) |
|---|---|---|---|---|---|
| 6,001 | 2,000 | 1.3 ms | 0.6 ms | 0.73 ms | 0.003 ms |
| 30,001 | 10,000 | 8.5 ms | 2.9 ms | 16.6 ms | 0.023 ms |
| 120,001 | 40,000 | 182 ms | 11.8 ms | 259 ms | 0.054 ms |

Benefits of index columns:

| Operation | Now | DOD (index columns) |
|---|---|---|
| `nextSibling` / `previousSibling` | O(number of siblings) | O(1) |
| `insert(_:before:in:)` | `firstIndex` + array shift: O(n) | update 4 indexes: O(1) |
| `remove`, `detach` | `firstIndex` / `removeAll(where:)`: O(n) | O(1) |
| Adding a child | one heap allocation per parent + copy-on-write | a write into existing columns |
| Whole-tree traversal | jump to each parent's `children` buffer | read a few contiguous columns |
| Mental model | an array of children | the same as Blink, WebKit, and Gecko (parent/child/sibling links) |

Costs: reaching the i-th child (`childNodes[i]` in JS) becomes O(i), counting children becomes O(n) unless the count is stored, and callers that need `[NodeID]` must build it themselves.

**Memory.** Only the tree links shrink, not the whole DOM:

| Nodes | Links now (inline + heap) | Heap allocations | Links DOD (5 `UInt32` columns) | Allocations | Change |
|---|---|---|---|---|---|
| 6,001 | 96,016 + 108,288 = 204,304 B | 2,001 | 122,880 B | 5 | −40% |
| 30,001 | 1,025,552 B | 10,001 | 655,360 B | 5 | −36% |
| 120,001 | 4,102,160 B | 40,001 | 2,621,440 B | 5 | −36% |

- **Now:** each node stores 16 bytes inline (`parent: NodeID?` 8 bytes + the `children` array pointer 8 bytes). Each node with children also owns **its own heap buffer**: a 32-byte Swift array header, 4n bytes of contents, rounded up to 16 bytes by `malloc`, plus spare capacity from doubling growth.
- **DOD:** exactly 20 bytes per node (5 × 4 bytes) with no headers. Per node, DOD is **larger** (20 B vs 16 B). The saving comes from removing thousands of small buffers with their headers and spare capacity.
- **Allocations** drop from 2,001 to 5: fewer `malloc`/`free` calls, fewer ARC retain/release, less heap fragmentation. The memory is "absorbed better": the bytes in use are real data, packed and contiguous.
- **The whole DOM shrinks only a little.** Most DOM memory is text `String`s, `attributes` dictionaries, `StyleFields`, and `animations`. The gain is mostly speed and allocation count.

To keep within the four-stored-property limit, use Gecko's `previousOrLastSibling` trick: for the first child, the column points to the parent's last child, so `lastChild` needs no column of its own. The columns become `parent`, `firstChild`, `nextSibling`, `previousOrLastSibling`.

## The four-stored-property rule and DOD

The rule in `AGENTS.md` limits each struct or class to four stored properties. The idea came from CSS `margin`/`padding` (`top`, `right`, `bottom`, `left`), but that 4 comes from geometry: a box has four sides. CSS itself groups by meaning (the `font` shorthand has 7 parts; `border` has 12 longhands across four sides).

What actually helps readers is **grouping by meaning and naming the group**. Working memory holds about 4 *chunks* (Cowan, 2001), and a named group counts as one chunk. So the benefit comes from naming, not from the number 4.

Where a hard 4 hurts:

- Records defined by a spec. RFC 6265 §5.3 defines a cookie with many fields, and `Cookie` stores the rest in `params: [String: String]`, losing types.
- DOD column sets. Columns number as many as the algorithm needs.

The rule was changed to "4 by default", with exceptions for spec records and parallel columns indexed by the same ID, and with "struct or class" so a `class` cannot be used to get around it. Existing types that break the limit are cleaned up only while their file is already being changed for other work.

## Lessons from profiling ToyStack

### Case 1: copy-on-write in `DOMTree.mutate`

`mutate` copied a node out of `nodes`, edited the copy, and wrote it back. While the copy existed, the `children` buffer had two owners, so `children.append` copied every existing child first. Adding the n-th child cost O(n). Editing the node in place fixed it (commit `0f2f0b11ce`):

| Page | Metric | Before | After |
|---|---|---|---|
| `www/bench/large.html` (~2,000 children) | `load.parse` | 20.01 ms | 18.19 ms (−9%) |
| 40,000 children under `<body>` | `load.parse` | 476.29 ms | 306.52 ms (−36%) |

Lesson: in Swift, **value semantics plus a temporary copy can turn O(1) into O(n)**. Edit values where they live.

### Case 2: iframe bookkeeping on every `appendChild`

Every DOM change from JS called `Frame.syncIframes`, which flattened the whole document with `treeToList` to find `<iframe>` elements. A script with n appends cost O(n²). A side table of iframe nodes in `EmbedTable.iframes` fixed it (commit `502c344294`):

| Page | Metric | Before | After |
|---|---|---|---|
| 20,000 × `appendChild` | `BrowserTab.load.exec` | 27,660.85 ms | 253.80 ms (−99%) |

Lesson: **rare data belongs in a side table**, so code that needs it never walks the whole tree.

### Still open: `markAll()` builds a 143-element `Set`

After Case 2, `appendChild` costs about 11.4 µs and scales linearly. About 57% of that is `StyleFields.markAll()`, which runs `Set(StyleProperty.allCases)` (143 cases) for the new child and for each ancestor on every append. A DOD-style fix keeps "everything is dirty" as one flag or bitmask instead of building the set.

## References

- Mike Acton, "Data-Oriented Design and C++", CppCon 2014.
- Richard Fabian, *Data-Oriented Design*.
- Nelson Cowan, "The magical number 4 in short-term memory", *Behavioral and Brain Sciences*, 2001.
- ToyStack result notes: `result/dom-mutate-in-place.md`, `result/iframe-sync-registry.md`.
