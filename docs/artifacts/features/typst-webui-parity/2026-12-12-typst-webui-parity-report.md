# Execution report: Typst web-app parity (zoom, jump, decoupled scroll, line numbers, highlighting)

- **Plan:** docs/artifacts/features/typst-webui-parity/2026-12-12-typst-webui-parity-plan.md
- **Spec:** docs/artifacts/features/typst-webui-parity/2026-12-12-typst-webui-parity-design.md
- **Branch:** `feat/typst-webui-parity`, cut from `main` before Task 1
- **Reviewed head:** `872d19f` (all feature work); close-out commits (this report, decision records, version bump) follow on the same branch
- **Date:** 2026-12-12
- **Outcome:** shipped. All six planned user-visible features landed; one review blocker (Task 4, hidden pane stayed visible) fixed via amend; structure-review quick fixes applied; ship-bump 0.9.0 -> 0.10.0 across all three version sources with the changelog entry kept under `[Unreleased]` (repo policy: release cutting is deliberate and user-invoked).

## Summary

The plan ran in five execution waves, one docs sweep, and one structure-review commit:

1. **Rust jump backend** (Task 1, `689093f`): `typst-ide` 0.15.1 dependency; `PreviewCache` holding the last successful compile (world + `PagedDocument`) behind a monotonic generation counter, managed by Tauri; `typst_jump_from_click` and `typst_jump_from_cursor` commands; `TypstResult` extended with `gen` and `page_sizes`.
2. **IPC wrappers and offset helpers** (Task 2, `9804cc4`): new `src/textpos.ts` converting CodeMirror UTF-16 offsets to and from UTF-8 bytes (surrogate-aware, clamped); jump wrappers, `JumpTarget`/`PagePoint`/`PageSize` types, and the extended `TypstResult` mirror in `src/fileio.ts`.
3. **Editor languages** (Task 3, `4aa5ab1`): line numbers for every tab and file type; typst via the bare Lezer grammar from `codemirror-lang-typst/lezer`; markdown via plain `markdown()`; new `src/highlight.ts` with one HighlightStyle whose colors are CSS variables (light palette from typst.app, dark palette derived).
4. **Preview zoom** (Task 4, `27f3864`, amended from `2ba3301`): CSS `zoom` on `.typst-doc`, fit-width default (`settings.previewZoom: 0`), Ctrl+wheel and corner controls (minus, label, plus, Fit), persisted, ResizeObserver-driven re-fit; pages nested inside `.typst-doc`; TS-built zoom bar as the last child of `#preview`; `index.html` untouched. One review blocker (CSS specificity made a hidden pane visible) was fixed and the task amended.
5. **Bidirectional jump and scroll decoupling** (Task 5, `51b6c8e`): click rendered text to place the cursor at the source (with a line flash), including jumps into imported files (opens or switches to that tab; unresolvable imports are silent no-ops); `View > Jump to Preview` (Ctrl+J) scrolls the render to the cursor with a marker flash; `syncPreviewScroll` deleted so no preview kind follows editor scrolling; preview scroll preserved across re-renders for typst, markdown, and CSV; typst-only edit-follow that scrolls only when the edited location is off-screen.
6. **Docs and catalogs** (Task 6, `6e42fc3`): README (Zoom, Jump to source, Scrolling subsections plus editor section), CHANGELOG `[Unreleased]` Added entries, AGENTS.md key facts and component table (new `src/highlight.ts` and `src/textpos.ts` rows).

Close-out (this report): execution report, nine decision records plus index rows, ship-bump to 0.10.0 in `src-tauri/tauri.conf.json` (canonical), `package.json`, and `src-tauri/Cargo.toml` (sync targets), plus the mechanically derived `src-tauri/Cargo.lock` version for the `klad` package. No tag, no release, no push.

## Branch and commits

| Commit | Task | Subject |
|--------|------|---------|
| `45631c6` | plan | docs: spec and plan for typst webui parity |
| `689093f` | Task 1 | feat(typst): jump-from-click and jump-from-cursor commands with cached document |
| `4aa5ab1` | Task 3 | feat(editor): line numbers and typst/markdown syntax highlighting |
| `9804cc4` | Task 2 | feat(ipc): typst jump wrappers and utf8 offset helpers |
| `27f3864` | Task 4 | feat(preview): independent typst preview zoom with fit-width default |
| `51b6c8e` | Task 5 | feat(typst): bidirectional jump, decoupled scroll and edit-follow |
| `6e42fc3` | Task 6 | docs: typst preview interaction and editor highlighting |
| `872d19f` | structure review | refactor: deduplicate jump marker placement and apply rustfmt |

Notes: Task 3's commit precedes Task 2's because wave 1 ran Tasks 1 and 3 in parallel and commits landed per wave completion. `27f3864` amended `2ba3301` after the Task 4 review blocker (see Dispatch Log). `872d19f` carries the structure-review quick fixes and is formatting plus deduplication only.

## Files changed (diff stats)

`git diff main...HEAD` at `872d19f`: 28 files changed, 3345 insertions(+), 93 deletions(-).

| Area | Files | Lines changed | Content |
|------|-------|---------------|---------|
| Rust backend | `src-tauri/src/typst_compile.rs` (+362), `src-tauri/src/main.rs` (7), `src-tauri/build.rs` (10, rustfmt only) | ~379 | PreviewCache, generation counter, page sizes, jump commands, `IdeWorld` impl for `SingleFileWorld`, tests; command registration and state management |
| Frontend source | `src/preview.ts` (309), `src/main.ts` (102), `src/editor.ts` (70), `src/styles.css` (118), `src/fileio.ts` (31), `src/settings.ts` (10), `src/highlight.ts` (+26, new), `src/textpos.ts` (+31, new), `src/menu.ts` (2) | ~699 | Pane DOM, zoom, scroll preservation, click-to-jump, markers, edit-follow; editor languages, line numbers, flash; wrappers and types; menu item |
| Tests | 5 new files (+351: `typst-jump` 135, `preview-zoom` 120, `textpos` 37, `editor-language` 34, `editor-flash` 25), `settings.test.ts` (19), `typst-error-bar.test.ts` (24) | ~394 | Jump math, zoom model, offset round-trips, language selection, flash, settings parse, shared fixtures |
| Dependencies | `package.json` (4), `package-lock.json` (168), `src-tauri/Cargo.toml` (1), `src-tauri/Cargo.lock` (20) | ~193 | `typst-ide` 0.15.1; `codemirror-lang-typst` 0.6.0, `@codemirror/lang-markdown`, `@codemirror/language`, `@lezer/highlight` |
| Docs | `README.md` (34), `CHANGELOG.md` (13), `AGENTS.md` (5), spec (202, new), plan (1519, new) | ~1773 | Feature docs, changelog, catalog truth |

`index.html`, `src-tauri/tauri.conf.json`, and `src-tauri/capabilities/default.json` are intentionally unchanged: the zoom bar and markers are TS-built (error-bar precedent, choice 2026-11-09), file associations did not change, and custom commands need no capability entries (choice 2026-09-30).

## Standardization review

The doc-standardizer and code-standardizer ran concurrently after Task 6. Quick fixes were applied by one executor in `872d19f`; the remaining findings are open recommendations.

### Fixed in `872d19f`

- `cargo fmt --check` failed with 14 hunks across `src-tauri` (including `build.rs`). Fixed: formatting-only, `cargo fmt --check` now exits 0.
- Duplicated jump-marker creation and positioning between `flashPreviewMarker` and `ensureEditVisible` in `src/preview.ts`. Fixed: one private `placeJumpMarker` helper; per-caller scroll and removal policies unchanged.
- Duplicated `TypstResult` fixtures: 8 copies in `src/__tests__/typst-error-bar.test.ts` and 4 in `src/__tests__/preview-zoom.test.ts`. Fixed: one module-level const per file, zero assertion changes.

### Open recommendations (not applied, out of scope for this feature)

- No TypeScript linter or formatter config in the repo (tsconfig strict plus `tsc --noEmit` only). Setting one up is a repo-wide change, not a feature change.
- No `rustfmt.toml`, no `[lints]` table, no `rust-toolchain.toml` in `src-tauri`.
- `src/preview.ts` grew from 244 to about 517 lines and could be split into `preview-zoom.ts` and a jump module.

### Doc-standardizer findings (no code fixes needed)

Paths kebab-case, no forbidden paths; AGENTS.md accurate against the shipped code; CHANGELOG `[Unreleased]`/`### Added` compliant; README fresh; all branch commits pass the repo's Conventional Commits regex; zero em-dashes in branch markdown; all three version sources read 0.9.0 at review time (bumped to 0.10.0 by this close-out). The doc-standardizer's decision-record gaps (preview zoom mechanism, `page_sizes` wire name, markdown scroll decoupling) are closed by this report's decision records.

## Deviations and defaults

Taken from executor default-notes; each is a small, documented divergence from the plan text with the behavioral contract intact:

- `computeFitScale` does not round: the plan's own implementation would round to 97 and fail the plan's own `toBeCloseTo(96.7609, 1)` expectation. Explicit zooms still round and clamp to 10..500.
- `setPreviewZoom(0)` keeps 0 (fit) instead of clamping to 10, so the Fit button really restores fit.
- `typst-ide` 0.15.1 API reality differs from the plan sketch: `jump_from_click` needs a `&dyn IdeWorld` (an `IdeWorld` impl was added for `SingleFileWorld`), `PagedPosition` lives in `typst::introspection`, `Point`/`Abs` in `typst::layout`. Behavioral contract unchanged (the plan told executors to verify signatures against docs.rs and adjust shapes).
- The Rust import-click test scopes the cache MutexGuard before calling `jump_from_click_impl` (a std Mutex is not reentrant).
- The frontend jump-to-code path reuses `openPath` (no `openFileAsTab` exists) with a new `quiet` flag: an unresolvable import is a silent no-op while the normal open flow still shows its error dialog.
- The typst-kind check for jump-to-preview uses `docKind(meta) === "typ"` in `main.ts`.
- The CSV render branch also got scroll preservation (the plan named markdown only); the three render branches now share one `withScrollPreserved` helper.
- `syntaxTree(state).topNode.firstChild` replaces the plan's non-existent `syntaxTree(state).firstChild`; the plan's assertions would have been vacuous.
- `createEditor` gained a trailing `kind: DocKind = "none"` default parameter, and `onDocChanged` kept its `() => void` signature (the cursor offset is read from the tab's view inside the existing closure), so no existing call site changed.
- The two feature docs (spec and plan) had their em-dashes mechanically normalized before the first commit because the repo's pre-commit rule P1 bans U+2014 in staged markdown.
- `scrollIntoView` is called optionally in the marker code because jsdom does not implement it; the test patches `Element.prototype.scrollIntoView` so the assertion is still meaningful.

## Documentation updates

- Task 6 (`6e42fc3`) updated: `README.md` (Zoom, Jump to source, Scrolling subsections under Typst preview; editor section for line numbers and highlighting), `CHANGELOG.md` (`[Unreleased]` Added), `AGENTS.md` (key facts: line numbers and highlighting; component table: new Highlighting and Text positions rows, Preview row updated).
- This close-out adds: this execution report; nine decision records under `docs/artifacts/choices/` plus one index row each; the version bump (see below).
- Freshness re-check at close-out: README paths, install commands, development commands (`npm install`, `npm run tauri dev`, `npm test`, `cd src-tauri && cargo test`, `npm run tauri build`), and feature descriptions verified against the branch diff; accurate, no edits needed. AGENTS.md component table, key facts, and versioning section verified; accurate. CHANGELOG `[Unreleased]` entries verified against shipped behavior; accurate. No stale references found.
- Version bump (ship-bump, MINOR per the versioning policy: five `feat` commits since v0.9.0): `src-tauri/tauri.conf.json` 0.9.0 -> 0.10.0 (canonical), synced to `package.json` and `src-tauri/Cargo.toml`, plus `src-tauri/Cargo.lock`'s `klad` package version (mechanically derived, keeps the next cargo invocation from dirtying the lock). Per repo policy the changelog entry stays under `[Unreleased]`: no `## [0.10.0]` heading was created, no tag, no release, no push.

## Verifier output

Evidence re-run at head `872d19f` (orchestrator) and re-run again at close-out on the version-bumped tree (documenter; identical counts, working tree identical to what was committed):

| Command | Result |
|---|---|
| `npm test` (repo root) | 22 test files, 168 tests, all passed |
| `cd src-tauri && cargo test` | 29 passed, 0 failed |
| `cd src-tauri && cargo fmt --check` | exit 0 |
| `npx tsc --noEmit` | exit 0 |
| `cd src-tauri && cargo clippy --all-targets -- -D warnings` | exit 0, zero warnings |

The close-out re-run covers the ship-bumped state; docs-only and version-string changes do not alter behavior.

## Skills loaded

- Structure review: the code-standardization and doc-standardization standards, dispatched as concurrent reviewer agents over the branch.
- Close-out (this documenter): project-standardization references (artifacts layout for the report and decision-record grammar, versioning policy for the bump classification: `feat` commits mean minor in 0.x).
- No `pr-description` or `release-description` output: this run creates no PR body (no push) and cuts no release (repo policy: tagging is user-invoked).

## ponytail: deferrals

Deliberately not done, in the laziest-solution-that-works spirit, all recorded as open recommendations rather than silent omissions:

- No TypeScript linter/formatter setup, no `rustfmt.toml`, `[lints]` table, or `rust-toolchain.toml` (repo-wide config churn, out of feature scope).
- No split of `src/preview.ts` into `preview-zoom.ts` plus a jump module (works as is; split when it hurts).
- No `transform: scale()` fallback for the zoom (CSS `zoom` works on both WebView2 and WebKitGTK per the spec; the fallback stays a documented option, not code).
- No dedicated compile thread feeding the preview cache through a channel (`PreviewCache` is `Send + Sync`, asserted in code; the thread would be complexity without a payoff).
- `Jump::Url` and `Jump::Position` results are no-ops in v1 (out of scope; clicking links in the render does nothing).
- No `codeLanguages` resolver for markdown (the package exposes no such export; plain `markdown()`).
- No bundling of the typst language package's default support (folding/indent/lint plus its own HighlightStyle): stripped to the bare Lezer grammar so the CSS-variable HighlightStyle is the only style source.

## Unverified items

Not verified anywhere (no GUI run; `npm run tauri dev` was not exercised):

- Visual rendering in the Tauri webview: light and dark palette legibility, gutter look, CSS `zoom` behavior in WebKitGTK, sticky zoom bar placement.
- The Ctrl+J path end to end: menu accelerator plus the WebView2 keydown fallback case.

These map to the plan's final manual smoke checklist, which remains for a dev-machine run.

## Dispatch Log

- Task 1 (Rust jump backend): executor dispatched, reviewer dispatched -> PASS.
- Task 3 (editor languages and highlighting): executor dispatched, reviewer dispatched -> PASS.
- Task 2 (IPC wrappers and textpos): executor dispatched, reviewer dispatched -> PASS.
- Task 4 (preview zoom): executor dispatched, reviewer dispatched -> CHANGES REQUESTED. Blocker: `#preview.typst-preview { display: flex }` beat `#preview[hidden] { display: none }` on equal specificity (both (1,1,0), later source order won), so a hidden pane stayed visible. Executor fix (scope the rule as `#preview.typst-preview:not([hidden])`) plus amend of the task commit, reviewer re-check -> PASS.
- Task 5 (bidirectional jump, scroll decoupling, edit-follow): executor dispatched, reviewer dispatched -> PASS.
- Task 6 (catalog and doc sweep): executor dispatched; reviewer ran in parallel with this close-out; doc-standardizer pass included.
- Structure review: doc-standardizer and code-standardizer dispatched concurrently. Quick fixes applied by one executor in `872d19f` (cargo fmt normalization, shared `placeJumpMarker` helper, shared `TypstResult` test fixtures).
- No task was self-implemented by the orchestrator.

## Choices (candidate ledger)

All thirteen run candidates, each either recorded as a decision record or disqualified with a named reason:

| # | Candidate | Disposition |
|---|-----------|-------------|
| 1 | Typst preview zoom is CSS `zoom` on `.typst-doc`, fit-width default (0 = fit), persisted in settings | Recorded: [2026-12-12-typst-preview-zoom-css-zoom-decision.md](../../choices/2026-12-12-typst-preview-zoom-css-zoom-decision.md) |
| 2 | The IPC wire field is `page_sizes` (snake_case, Rust serde verbatim), not the spec's `pageSizes` | Recorded: [2026-12-12-typst-wire-page-sizes-decision.md](../../choices/2026-12-12-typst-wire-page-sizes-decision.md) |
| 3 | Preview cache keeps the last successful compile behind a generation counter; error results carry `gen: 0` and empty `page_sizes` | Recorded: [2026-12-12-typst-preview-cache-generation-decision.md](../../choices/2026-12-12-typst-preview-cache-generation-decision.md) |
| 4 | Pages nested in `.typst-doc`; error bar first child, zoom bar last child of `#preview`; index.html unchanged | Recorded (with #5): [2026-12-12-typst-preview-pane-dom-decision.md](../../choices/2026-12-12-typst-preview-pane-dom-decision.md) |
| 5 | `typst-preview` class scoping with `:not([hidden])` so a hidden pane stays hidden | Recorded within #4's entry (same record covers the layout scoping mechanism born from the Task 4 blocker) |
| 6 | Editor scrolling no longer scrolls the preview (Typst AND Markdown); preview keeps scroll across recompiles; edit-follow only when off-screen | Recorded: [2026-12-12-preview-scroll-decoupling-decision.md](../../choices/2026-12-12-preview-scroll-decoupling-decision.md) |
| 7 | Typst = bare Lezer grammar; markdown = plain `markdown()`; `DocKind` reuses preview kind values plus "none" | Recorded: [2026-12-12-editor-language-selection-decision.md](../../choices/2026-12-12-editor-language-selection-decision.md) |
| 8 | `createEditor` takes a trailing `kind: DocKind = "none"` default so existing call sites keep compiling | Recorded within #7's entry (API shape of the same language wiring) |
| 9 | Highlight colors as CSS variables; light palette typst.app, dark derived | Recorded: [2026-12-12-highlight-palette-css-vars-decision.md](../../choices/2026-12-12-highlight-palette-css-vars-decision.md) |
| 10 | Offsets cross IPC as UTF-8 bytes (`posToUtf8`/`utf8ToPos`, surrogate-aware) | Recorded: [2026-12-12-utf8-offsets-ipc-decision.md](../../choices/2026-12-12-utf8-offsets-ipc-decision.md) |
| 11 | Jump into an imported file opens or switches to that tab; unresolvable import is a silent no-op | Recorded: [2026-12-12-typst-import-jump-tab-decision.md](../../choices/2026-12-12-typst-import-jump-tab-decision.md) |
| 12 | "Jump to Preview" as View-menu item with CmdOrCtrl+J plus the WebView2 keydown fallback case | Disqualified: accelerator wiring follows the established WebView2 keydown-fallback pattern (since 0.3.0); no shortcut was newly contended, constrains nothing |
| 13 | Version bump MINOR (0.9.0 -> 0.10.0); changelog stays under `[Unreleased]`; no tag, no release, no push | Disqualified: mechanical application of the repo's declared versioning policy (AGENTS.md Versioning, project-standardization versioning reference); the outcome is recorded in this report, it is not a design choice |
