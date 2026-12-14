# Report: Preview zoom top bar

Spec: `2026-12-14-preview-zoom-bar-design.md`
Plan: `2026-12-14-preview-zoom-bar-plan.md`
Branch: `feat/preview-zoom-bar`, cut from `main` at `de0acb1` (`chore(release): v0.10.1`). Date: 2026-12-14.

## Summary

The Typst preview zoom bar moved from a floating corner box to a slim,
full-bleed strip pinned to the top of the preview pane (typst.app style),
fixing the reported bug where the bar scrolled horizontally away with the
paper. Ctrl+wheel zoom is now guarded to the typ preview kind, so it no
longer silently mutates and persists the Typst `previewZoom` setting while
a Markdown or CSV preview is shown (the drive-by bug found in recon). Linux
trackpad pinch stays dead input (WebKitGTK platform limit) and is documented
in the README instead of being "fixed" with pointless Rust work.

Implementation is frontend-only and minimal: `ensureZoomBar()` prepends the
bar instead of appending it, `onPreviewWheel` gains a one-clause kind guard,
and the `.typst-zoom` CSS is rewritten from floating box to sticky strip
(`position: sticky; top: 0; left: 0; z-index: 4; margin: 0 -16px`). No Rust,
no IPC, no new dependencies, no `index.html` change, no capabilities change.

Version untouched at 0.10.1. Expected bump for this work is PATCH (0.10.1 ->
0.10.2), applied at the deliberate, user-invoked release cut (per AGENTS.md
Versioning); no bump, no tag, no push in this close-out.

## Branch and commits

| Hash | Subject |
|------|---------|
| `2d7395b` | feat(preview): pin zoom controls as a top bar in the typst preview |
| `1a490b0` | docs: update changelog and readme for the preview zoom bar |
| `bc43fad` | refactor(preview): drop stale corner-controls wording |
| (this commit) | docs: add preview zoom bar execution report and decision record |

Tasks 1 and 2 landed as ONE commit per the plan (Task 1 Step 5 and the
spec's one-logical-change rule); Task 1 has no own commit by design. The
`bc43fad` quick-fix commit closes the code-standardizer finding.

## Files changed

Diff stat vs `main` (before this close-out commit): 10 files, +549/-17.

- `2d7395b` (3 files, +35/-12):
  - `src/preview.ts` (+2/-2): `ensureZoomBar` uses `pane.prepend(zoomBarEl)`
    so the bar's natural flow position is the top of the pane;
    `onPreviewWheel` gains `|| previewKind !== "typ"` in the early return.
  - `src/styles.css` (+8/-8): `.typst-zoom` restyled from floating corner
    box to sticky full-bleed strip (`top: 0; left: 0; z-index: 4;
    margin: 0 -16px`, `padding: 4px 8px 4px 16px`, border-bottom only,
    `user-select: none`); dark theme variant updated; the old `bottom`,
    `margin-left/top: auto`, `width: max-content`, border, radius, and
    shadow declarations removed.
  - `src/__tests__/preview-zoom.test.ts` (+25/-2): child-order assertion
    swapped to first child plus a not-last-child assertion, the structure
    test title reworded to "prepends the zoom bar first", and a new test
    "ignores ctrl+wheel over a markdown preview" (label stays `Fit`,
    `defaultPrevented` is false).
- `1a490b0` (6 files, +512/-3): `README.md` (zoom section rewritten: pinned
  bar, control set, Linux pinch note), `CHANGELOG.md` (`[Unreleased]` Added
  and Fixed entries), `AGENTS.md` (Preview bullet names the pinned top
  bar), `docs/artifacts/choices/2026-12-12-typst-preview-pane-dom-decision.md`
  (partial supersession note appended), plus the design spec (new, +160)
  and the plan (new, +327) committed to git.
- `bc43fad` (2 files, +2/-2): stale "corner controls" wording in the wheel
  test title and the `src/main.ts` init comment replaced with top-bar
  wording.
- this commit: this report (new), the decision record
  `docs/artifacts/choices/2026-12-14-preview-zoom-bar-top-strip-decision.md`
  (new), and one new row in `docs/artifacts/choices/index.md`.

No Rust source, Tauri command, capability, or dependency changes.

## Standardization review

- doc-standardizer: PASS on paths, `docs/artifacts/` layout, AGENTS.md
  accuracy, CHANGELOG placement, Conventional Commits, version-sync policy,
  the em-dash rule, and README freshness. Its only finding was the missing
  close-out tail (execution report, decision entry, index row), which is
  this dispatch and is closed by it.
- code-standardizer: PASS on naming, module placement, dead code,
  boundaries, and test structure. Two items:
  - FIXED (`bc43fad`): stale "corner controls" wording in the
    `preview-zoom.test.ts` wheel test title and the `src/main.ts` comment.
  - NOT FIXED, carried forward as a recommendation (deliberate, out of
    scope): the repo has no prettier/eslint configuration. Pre-existing
    repo-wide gap, not branch-caused; adding a formatter/linter stack means
    new devDependencies and belongs in a separate project-standardization
    change (ponytail: no unrequested dependencies in a feature branch).

## Documentation updates

- `CHANGELOG.md`: `### Added` (zoom controls as a slim bar pinned to the
  top of the preview pane) and `### Fixed` (the bar used to move with the
  paper when panning a zoomed document horizontally; ctrl+wheel over a
  Markdown or CSV preview silently changed the persisted Typst zoom) under
  `[Unreleased]` (commit `1a490b0`). `[Unreleased]` not renamed, no release
  section, no link refs, no version bump: release cutting is deliberate and
  user-invoked.
- `README.md`: Typst preview Zoom section rewritten by Task 3: the controls
  live in a slim bar pinned to the top of the preview pane that never
  scrolls with the document, the bar holds `-`, the current scale (`Fit` or
  `NNN%`), `+`, and `Fit`, and the Linux WebKitGTK trackpad-pinch
  limitation is documented. Freshness check (this close-out, traced against
  the branch diff): every path reference exists, the install/dev/test
  commands are unchanged and valid, the zoom description matches the
  shipped code (sticky top strip, prepend, typ-kind wheel guard), and the
  error-bar, jump, scroll, and package sections remain truthful. No stale
  items found; no edits needed in this close-out.
- `AGENTS.md`: Preview bullet in Key Facts now mentions the controls in a
  bar pinned to the top of the preview pane. Component table untouched per
  the plan (no component boundaries changed). This repo keeps no skills,
  agents, or commands catalogs, and nothing landed in this run that would
  need one.
- `docs/artifacts/choices/`: partial supersession note appended to
  `2026-12-12-typst-preview-pane-dom-decision.md` (commit `1a490b0`); new
  decision entry `2026-12-14-preview-zoom-bar-top-strip-decision.md` plus
  its `index.md` row (this commit). The old entry and its index row stay
  `active` because the supersession is partial (only the child-position
  clause changed) and existing index rows are not altered per the close-out
  instruction; the supersession is recorded in the entry's note and cited
  from the new entry.

## Verifier output

All green, working tree clean before this close-out:

- `npx vitest run src/__tests__/preview-zoom.test.ts`: PASS, 9/9 tests.
- `npm test`: PASS, 25 test files, 182 tests passed (181 on `main`; the +1
  is the new markdown ctrl+wheel test).
- `npx tsc --noEmit`: PASS, clean, exit 0.
- `cd src-tauri && cargo test`: PASS, 29 passed, 0 failed (Rust untouched,
  sanity check).

## Plan deviations and defaults taken

None contradict the design. All were behavior-neutral or plan-conformant
details the plan left open:

1. The structure test title was reworded from "appends the zoom bar last"
   to "prepends the zoom bar first" (plan Task 1 Step 1 only swapped the
   assertion) so the name matches the asserted behavior.
2. The new markdown ctrl+wheel test is placed before the existing typ-kind
   ctrl+wheel test so persisted zoom state from the typ test cannot leak
   into it (the plan did not specify ordering). It calls
   `initPreviewZoom()` before dispatching, because the wheel listener is
   registered there and not in `beforeEach`, exactly as the plan noted.
3. The wheel guard reads the existing module-level `previewKind` state
   written by `setPreviewKind`; no new export or test seam was added, and
   the guard's effect is observed through `.typst-zoom-label` (per the
   plan's no-new-exports interface rule).
4. The bar is prepended, so `#preview-error` (also prepended, z-index 5)
   lands ahead of it and `z-index: 4` keeps the zoom bar below the error
   bar in the sticky overlap; unscrolled they stack in flow. This matches
   the spec exactly; noted as a default in the run material.
5. The wheel test title ("zooms with the corner controls") and the
   `src/main.ts` comment still said "corner controls" after the rename;
   fixed in `bc43fad` as the code-standardizer quick-fix. The plan file is
   a point-in-time document and was not retro-edited.

## Skills loaded

- Structure reviews: doc-standardizer, code-standardizer (post-plan
  read-only audits of the branch diff).
- Close-out: documenter (this report, decision entry, index row).
- project-standardization (rubens-project-standardization) for the report
  and decision-record templates.
- No PR description written: no PR for this branch per instruction.

## ponytail: deferrals

- Formatter/linter stack (prettier/eslint): deliberately not added. The gap
  predates this branch and adding tooling means new devDependencies;
  carried forward as a recommendation for a separate change.
- Nothing else deferred: the change reuses the standing error-bar sticky
  pattern, adds no JS layout logic, no wrapper element, no dependencies,
  and no new IPC surface.

## Unverified items / left for the user

Manual GUI smoke checklist (plan "Manual smoke checklist"; no GUI in the
agent environment, needs a human pass with `npm run tauri dev`) -
UNVERIFIED:

1. Zoom in (bar `+` or ctrl+wheel) until pages overflow horizontally; pan
   left/right: the top bar stays pinned to the pane's top-left, never moves
   with the paper.
2. Scroll down: the bar stays at the top; the first button stays aligned
   with page content.
3. Break the document (syntax error): the error banner stacks above the
   zoom bar, no overlap while unscrolled.
4. `+`, `-`, `Fit`, ctrl+wheel: the label updates immediately.
5. Dark theme: strip background/border contrast is right; button hover
   works.
6. Open a Markdown preview: ctrl+wheel over it does nothing (check
   settings: `previewZoom` unchanged).
7. Linux trackpad pinch: still inert (expected; documented in README).

Also user-invoked (deliberately not done here): the release cut itself -
rename `[Unreleased]` to `## [0.10.2] - <date>`, bump the canonical
`src-tauri/tauri.conf.json` version plus the `package.json` and
`src-tauri/Cargo.toml` sync targets, add the link ref, commit as
`chore(release): v0.10.2`, and tag `v0.10.2`. No push, no tag in this
dispatch.

## Dispatch Log

| Task | Dispatch | Notes |
|------|----------|-------|
| Task 1 (pinned top strip) | executor | no own commit by plan design (Tasks 1+2 are one commit); landed inside `2d7395b` |
| Task 2 (ctrl+wheel kind guard) | executor | commit `2d7395b`, shared with Task 1 per plan Task 1 Step 5 |
| Task 3 (docs, catalogs, supersession note) | executor | commit `1a490b0` |
| Quick fix: stale corner-controls wording | quick-fix executor | code-standardizer finding; commit `bc43fad` |
| Structure reviews | doc-standardizer, code-standardizer | read-only audits of the branch diff; doc PASS (close-out tail = this dispatch), code PASS with two items (one fixed, one carried) |
| Close-out | documenter (this dispatch) | report, decision entry, index row; no bump, no tag, no push |

Self-implementations by the orchestrator: none.

## Choices (candidate ledger)

One new decision record:
`docs/artifacts/choices/2026-12-14-preview-zoom-bar-top-strip-decision.md`
(one row added to `docs/artifacts/choices/index.md`). It captures the
durable design decision and cites the spec. Candidate-by-candidate
disposition:

| # | Candidate | Disposition |
|---|-----------|-------------|
| 1 | Zoom UI is a slim top bar pinned to the top of the preview pane, replacing the floating corner box | Recorded in the new decision entry (the core choice; user decision, typst.app style) |
| 2 | The bar is prepended into `#preview` rather than appended | Recorded in the new decision entry; partial supersession of the 2026-12-12 pane-DOM choice |
| 3 | CSS-only sticky (position sticky, top 0, left 0, z-index 4, margin 0 -16px); no new JS layout logic, no wrapper column | Recorded in the new decision entry; the wrapper-column alternative is rejected there |
| 4 | Control set unchanged: `-`, percentage label (`Fit` or `NNN%`), `+`, `Fit` | Disqualified: restates the standing 2026-12-12 css-zoom choice; "unchanged" constrains nothing new |
| 5 | Zoom mechanism unchanged: CSS zoom on `.typst-doc`, fit-width default 0, clamp 10..500, persisted `previewZoom`, ResizeObserver refit | Disqualified: verbatim carry of `2026-12-12-typst-preview-zoom-css-zoom-decision.md`; nothing new to record |
| 6 | Ctrl+wheel zoom is guarded to the typ preview kind only; Markdown and CSV previews ignore it | Recorded in the new decision entry |
| 7 | No Rust-side gesture neutralization for Linux trackpad pinch; documented in README instead | Recorded in the new decision entry (platform-dead input: wry#544, tauri#13115, WebKit bug 194201) |
| 8 | No index.html change, no capabilities change, no new dependencies, no IPC; the bar stays TS-built | Disqualified: verbatim carry of the 2026-12-12 pane-DOM carried constraint, which the new entry cites |
| 9 | The zoom label needs no refresh mechanism; `refreshZoomUI()` already covers every mutation path | Disqualified: implementation observation, no code landed, constrains nothing |
| 10 | The 2026-12-12 pane-DOM choice is superseded in part (zoom bar last child -> first content child) | Recorded: note on the old entry (commit `1a490b0`) plus citation in the new entry; old entry and index row stay `active` (partial supersession, existing rows not altered) |
| 11 | Formatter/linter tooling deliberately not added in this branch | Disqualified as a decision: deliberate non-action on a pre-existing repo-wide gap; adding tooling later contradicts nothing, so nothing durable to preserve; carried as a recommendation in Standardization review and ponytail deferrals |
