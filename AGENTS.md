# ToyStack

This is a project to build a toy browser engine with Swift programming language.

## Coding Conventions

- Functions, methods, and initializers take at most four parameters by default. More than four requires either splitting the function or groupping parameters that form one named concept with a clear invariant.
- Do NOT create a catch-all `Context` or `Parameters` struct only to satisfy the count.
- Each struct or class has at most four instance stored properties by default. Group by cohesion, not by count; computed properties and static constants do not count.
- More than four is allowed only when the fields form one record whose shape is fixed elsewhere, and the type names that source:
  1. A record defined by a published spec, cited by section (e.g. the cookie fields of `RFC 6265 §5.3`).
  2. A set of parallel columns indexed by the same ID (data-oriented storage such as tree link columns).
- Never split such a record into groups that have no name of their own in the domain.
- Existing types that break the stored property limit are cleaned up only while their file is already being changed for other work. Never refactor them all at once only to satisfy the limit.
- Always put explicit type information to make Swift compiler fast to compile. Reference: https://developer.apple.com/documentation/xcode/improving-build-efficiency-with-good-coding-practices#Provide-the-Swift-compiler-with-explicit-type-information
- One concept per file. Name each file after the main type it holds, don't leave a type inside a file named after something else (e.g. `BrowserFont` lives in `BrowserFont.swift`).
- When a file grows several unrelated types, split each into its own file. A type belongs where its name says its belong, NOT where it happened to be first written.
- Only small helpers that are truly support one type may share that type's file, grouped under a `// MARK: -` section (e.g. `ScrollbarGeometry` and `scrollbarBarRect` in `Scrollbar.swift`).
- Use `+=` for counts, indexes, sizes, offsets, and quantities; overflow is a bug and must trap.
- Use `&+=` only for generation, revision, or sequence tokens where wrapping is accepted and the value is used for equality or difference. Never use `&+=` to hide an overflow bug.
- Only two kinds of comments are allowed in `Sources/` and `Tests/`, `//` and `///` alike. Delete everything else, including notes that explain why, doc comments without a spec citation, commented-out code, and change-log or history notes.
  1. `// MARK: - Name` section markers, written with the dash: at the top of a file naming its main type, around helpers (see the helper rule above), or to split a large type into sections.
  2. Comments that cite a published spec by name, level, and exact section number: W3C/CSSWG (e.g. `CSS 2.1 §9.5.2`, `CSS Backgrounds 3 §3.2`), WHATWG (`HTML §13.2.6.5`, `DOM §4.4`, `URL Standard §4.4`, `Fetch §2.2.6`), or IETF (`RFC 6265 §5.3`).
- A spec comment must match the spec text at that section: CSS 2.1 at w3.org/TR/CSS2, CSS modules at their Editor's Draft, WHATWG at the living standard, RFCs at rfc-editor.org. It may add a short note on what ToyStack does because of that rule, worded as engine behaviour and never credited to the spec.

## Expected Result

This project is intended to be used as learning purpose to understand how to make the actual browser engine with Swift programming language. The thinking process must be experienced web browser engineer. The output of code must be high quality and must follow the **Coding Conventions** section.

## Workflow

1. Work in `main` branch directly instead of separated branch.

2. The implementation must follow the **Domain Architecture** as defined in [./README.md](README.md) and **Coding Conventions** that defined in [./AGENTS.md](AGENTS.md).

3. Every fix or feature starts with a test in `Tests/`. Write the failing test first, confirm it fails for the intended reason, then implement in `Sources/` until it passes. Tests are the blood contract and the simulation harness: cover the failure paths, not only the happy path. Exercise malformed input, I/O errors, cancellation, stale async results, and resource pressure where the code can encounter them. Do not implement behavior that has no test.

4. Tests follow the **Domain Architecture** too. Put each test file in `Tests/ToyStackTests/<Domain>/`, where `<Domain>` is the `Sources/Engine/` folder that holds the code under test. That means the code that does the work, not the type the test happens to call. For example, `appendChild` tests go in `Platform/` because `JSRuntime` does the work, even though the test calls it through `Frame`. Tests that check trace or profile output go in `Diagnostic/`. Helpers shared by tests from more than one domain go in `Tests/ToyStackTests/Support/`. Keep one test suite per file and name the file after the suite. If a suite tests two domains, split it.

5. When a task touches multiple files, list which files will change and why before writing any code. If there's a real design decision, present it as Option A / Option B with a recommendation and the trade-off — don't pick silently.

6. When modifying existing code, always show the changes as a unified diff (+/-) rather than separate Old/New code blocks.

Example:

```diff
- let role = oldRole
+ let role = newRole
```

7. Break work into small, ordered steps that each leave the project building.

8. Reference existing code by file:line so I can navigate to it.

9. After implementation finish, save it in markdown file in the `result` directory.

## Commit Style

Write the message for someone who forgot this code, not for the compiler. Lead with the
effect; keep the mechanism in the body.

1. Subject = what a user or developer feels, not how you built it. Prefer "make long
   pages scroll smoothly" over "cache scroll targets per layout".
2. Body = three beats: what was wrong -> why -> what changed. The "why" is what makes it
   understandable; the "what" alone is not enough.
3. Use plain words. No function names, file names, or metric/span names in the subject.
   They are fine in the body.
4. One idea per commit. If the subject needs "and", split the commit.
5. Conventional type (`fix` / `perf` / `feat` / `refactor` / `docs`) is just a category;
   it does not excuse a technical description.

Commit example.

```
perf: smooth scrolling on long pages

Scrolling a long page stuttered (4-60fps) because each wheel event
rescanned the whole layout tree. Remember the scrollable targets at
layout time instead, so a scroll just looks them up.
```

## Debugging

Use two options to debugging the browser engine.

1. Use `browser.trace` in the root directory.
2. Use `ToyStackHeadless` to debug visual appearance. 

For profiling conventions (Profiler, metric names, `--no-profile`, how to to read the trace) are documented in [profiling.md](./profiling.md).

## Additional Information

If you're using any colors that are not exist in this browser engine (BrowserColor.swift) then put those colors into the markdown file.
