# Report: Preview and editor polish fixes (post v0.10.0)

Spec: `2026-12-13-preview-editor-fixes-design.md`
Plan: `2026-12-13-preview-editor-fixes-plan.md`
Branch: `fix/preview-editor-polish`, cut from `main` at `99fc994` (`chore(release): v0.10.0`). Date: 2026-12-13.

## Summary

Five user-visible polish fixes landed as one `fix(ui)` batch, frontend-only, no Rust/IPC/settings changes:

1. Typst highlight parity with typst.app: the `#` inherits the color of what it introduces (keyword red for `#let`, function blue for `#figure`), and a field-access ident gets the function color only when a call paren follows (`#datetime.today().display()` colors `today`/`display`; plain `x.y` stays default).
2. Preview drag-pan with click suppression: mouse/pen drag pans the zoomed Typst preview (grab/grabbing cursor); a plain click still jumps to the source code; a drag no longer triggers a jump. Touch is excluded so native touch scrolling keeps working.
3. Zoomed left-edge reach: the Typst page is no longer clipped on the left when zoomed past fit-width (auto margins on `.typst-page` instead of `align-items: center` on `.typst-doc`).
4. Active line-number gutter: the cursor line's number is highlighted in light and dark themes.
5. Wrap-mode hanging indent: wrapped rows align at the source line's indent column; toggling wrap off/on from the menu keeps wrapping and the indent decorations in sync (bundled in `wrapCompartment`).

Implementation: a new `typstHighlightDecorations` ViewPlugin and pure helpers in `src/highlight.ts`, a new `src/wrapindent.ts` StateField module, editor wiring in `src/editor.ts`, pointer-pan in `src/preview.ts`, and CSS in `src/styles.css`.

Version untouched at 0.10.0. Expected bump for this work is PATCH (0.10.0 -> 0.10.1), applied at the deliberate, user-invoked release cut (per AGENTS.md Versioning); no bump, no tag in this close-out.

## Branch and commits

| Hash | Subject |
|------|---------|
| `17f3779` | docs: add preview editor polish spec and plan |
| `c3157b0` | fix(ui): typst highlight parity, preview pan reach, active gutter, wrap indent |
| (this commit) | docs: add preview editor polish execution report |

The fix batch is one single commit per the user's "fix commit" request and the single-logical-change rule; the spec and plan were committed as a separate `docs:` commit first so the fix batch stays clean.

## Files changed

Diff stat vs `main`: 10 files, +990/-7.

- `17f3779`: `docs/artifacts/features/preview-editor-fixes/2026-12-13-preview-editor-fixes-design.md` (new, +100), `2026-12-13-preview-editor-fixes-plan.md` (new, +509).
- `c3157b0` (8 files, +381/-7):
  - `src/highlight.ts` (+84): `typstHighlightDecorations` ViewPlugin building mark decorations from the syntax tree; pure helpers `hashColorFor` (keyword kinds -> `--tok-keyword`, everything else -> `--tok-function`) and `fieldAccessColor` (function color only when an `Args` node follows); `buildTypstDecorations` collects `Hash` ends, FieldAccess idents, and `Args` starts.
  - `src/wrapindent.ts` (new, +49): `indentColumns` pure helper (spaces count 1, tabs count tabSize, capped at 40) and `wrapIndentExtension` StateField producing `Decoration.line` per non-blank indented line, rebuilt on doc change/reconfigure, provided to `EditorView.decorations`.
  - `src/editor.ts` (+15/-5): `highlightActiveLineGutter()` after `lineNumbers()`, `typstHighlightDecorations` registered, `wrapIndentExtension` bundled with `EditorView.lineWrapping` inside `wrapCompartment` (both in `createEditor` and in `setWrap`).
  - `src/preview.ts` (+79): `PanState` module state, exported `dragThresholdExceeded(dx, dy, threshold = 4)`, `onPreviewPointerDown/Move/Up/Cancel` handlers (mouse/pen only, left button, zoom-bar clicks excluded, pointer capture only after the threshold is exceeded), a one-shot `suppressNextClick` guard at the top of `onPreviewClick`, and the four pointer listeners registered in `initPreviewInteractions` through one hoisted `const el = pane()`.
  - `src/styles.css` (+15/-1): `.cm-activeLineGutter` rules for light and dark; `align-items: center` dropped from `.typst-doc`; `margin-left/right: auto` added to `.typst-page`; `grab`/`grabbing` cursors plus `user-select: none` on `.typst-doc`.
  - `src/__tests__/highlight-decorations.test.ts` (new, +72): `hashColorFor` / `fieldAccessColor` unit tests plus a jsdom integration test asserting the rendered DOM has the keyword-colored `#` and function-colored `b` in `#a.b(1)`.
  - `src/__tests__/wrapindent.test.ts` (new, +59): `indentColumns` unit tests plus a jsdom integration test asserting the rendered `.cm-line` carries the indent style.
  - `src/__tests__/preview-pan.test.ts` (new, +15): `dragThresholdExceeded` unit tests.
- this commit: this report.
- close-out docs commit: `CHANGELOG.md`, `AGENTS.md`, `README.md`, and a one-line deviation note in the design spec.

No Rust source, Tauri command, capability, or dependency changes.

## Verification

Final state, working tree clean:

- `npm test`: PASS - 25 test files, 181 tests passed, 0 failed (was 168 before the branch; +13 new across the three new test files).
- `npx tsc --noEmit`: PASS - clean, exit 0.
- `cd src-tauri && cargo test`: PASS - 29 passed, 0 failed (backend untouched sanity check).

## Plan deviations

All six were reviewer-approved; none contradicts the design intent.

1. `highlightActiveLineGutter()` used instead of the plan's `activeLineGutter()`: the latter is not exported by `@codemirror/view` 6.43.6 (verified in `node_modules`); `highlightActiveLineGutter` is the shipped extension that marks the active gutter line.
2. `src/wrapindent.ts` adds `provide: (f) => EditorView.decorations.from(f)`: a StateField holding a DecorationSet needs that facet to render at all; without it the fix is inert.
3. In `buildTypstDecorations`, `Args` node start offsets are collected in a separate `argsStarts` Set and `fieldAccessColor(argsStarts.has(to) ? "Args" : undefined)` is used instead of the plan's `nameAt.get(to)`: `Args` and `LeftParen` share a start offset and the later-entered `LeftParen` overwrote `Args` in the generic map, so field-access idents were never colored.
4. The wrap-indent line style is `margin-left:{n}ch; text-indent:-{n}ch` instead of the plan's `padding-left:calc(6px + {n}ch); text-indent:-{n}ch`. Reason: `@codemirror/view` 6.43.6 computes `parseInt(lineStyle.paddingLeft)` for its selection-rect math (`node_modules/@codemirror/view/dist/index.js:9314`) and a calc() value parses to NaN. Visible geometry is identical (base theme `.cm-line { padding: 0 2px 0 6px }`). Note: the app uses native selection, not `drawSelection()`, so that NaN path was latent rather than user-visible.
5. Two jsdom integration tests were added inside the two existing plan test files (no new files): one asserts the rendered `.cm-line` carries the indent style (fails without the `provide` wiring), one asserts the rendered DOM has the keyword-colored `#` and the function-colored `b` in `#a.b(1)` (fails against the broken `nameAt` lookups).
6. `const el = pane()` hoisted in `initPreviewInteractions` so all five listeners register through one element reference (code-standardizer quick-fix, behavior-neutral).

## Standardization review

- Code-standardizer (read-only audit of the branch diff): one finding - the listener registration style in `initPreviewInteractions` (five separate `pane()` calls). Fixed by a quick-fix executor as deviation 6; re-reviewed PASS.
- Reviewer-found defect during execution: the plan's calc() padding produced NaN in CodeMirror's selection-rect math; fixed as deviation 4 by a quick-fix executor; re-reviewed PASS.
- Doc-standardizer (read-only audit of the branch diff): one finding - the design spec's wrap-indent style line disagrees with the shipped code. Fixed in this close-out (one-line deviation note in the spec, see Documentation updates).
- Remaining recommendations: none. Reviewer verdicts: PASS on the fix commit, PASS on the wrap-indent amendment, PASS on the listener-style amendment. No open findings.

## Documentation updates

- `CHANGELOG.md`: `### Fixed` subsection under `[Unreleased]` with the five user-visible fixes, written as user-facing entries (Keep a Changelog 1.1.0). `[Unreleased]` not renamed, no release link refs, no version bump: release cutting is deliberate and user-invoked.
- `AGENTS.md`: new component-table row for `src/wrapindent.ts` (hanging indent for soft-wrapped lines).
- `README.md`: one bullet in the Typst preview section for mouse drag-pan with click suppression. Freshness check against the branch diff: install/dev/test commands and all path references still valid; the Typst-palette and word-wrap descriptions remain truthful (the parity fix makes the "palette follows typst.app" claim more true, no wording change needed). No stale items found beyond the added bullet.
- Design spec `2026-12-13-preview-editor-fixes-design.md`: the wrap-indent style line amended with a one-line deviation note (`margin-left` instead of `padding-left:calc(...)`, reason: CodeMirror parses the computed `paddingLeft` numerically for its selection-rect math) so spec and shipped code agree. The spec's section 5 still names `activeLineGutter()` and its recon notes claim that export exists in 6.43.6; left as historical design text per instruction, with the actual deviation recorded in this report (deviation 1). The plan file is a point-in-time execution document and was not retro-edited.
- No decision record written to `docs/artifacts/choices/`; see Choices below.

## Skills loaded

- Structure reviews: doc-standardizer, code-standardizer (post-plan read-only audits of the branch diff).
- Close-out: documenter (this report, CHANGELOG, catalogs, spec deviation note).
- No PR description written: no PR for this branch per instruction.

## ponytail: deferrals

None new in this run. All five fixes use stock CodeMirror extensions/facets and platform pointer events; no new dependency, no measurement machinery, no forked grammar.

## Unverified items / left for the user

Manual GUI smoke checklist (plan "Final manual smoke checklist"; no GUI in the agent environment, needs a human pass with `npm run tauri dev`) - UNVERIFIED:

1. `#let x = 1`: hash and `let` both keyword red. `#figure(...)` / `#box(...)`: hash and name both function blue.
2. `datetime.today().display()`: `today` and `display` function blue; `datetime` default; plain `x.y` read stays default.
3. Zoom past fit-width (buttons or ctrl+wheel): scroll/drag fully to the left edge of the page; nothing clipped.
4. Trackpad pinch zooms; two-finger scroll pans; mouse drag pans (grab cursor); a plain click still jumps to code; a drag ending on the page does not jump.
5. Cursor line's number is visibly highlighted in light and dark themes.
6. Wrap a long indented paragraph line: wrapped rows align at the indent column; toggle wrap off and on via the menu.

Also user-invoked (deliberately not done here): the release cut itself - rename `[Unreleased]` to `## [0.10.1] - <date>`, bump the canonical `src-tauri/tauri.conf.json` version plus `package.json` and `src-tauri/Cargo.toml` sync targets, add the link ref, commit as `chore(release): v0.10.1`, and tag `v0.10.1` (CI then builds the draft release). No push, no tag in this dispatch.

## Dispatch Log

| Task | Dispatch | Notes |
|------|----------|-------|
| Task 1 (all five fixes, one commit) | executor + reviewer pair | first executor hit its step limit with the work uncommitted; a second executor finished it (commit `cde4c9fe`, later amended to `c3157b0`); reviewer PASS |
| Quick fix: calc() padding NaN | quick-fix executor + reviewer | reviewer-found defect; shipped as deviation 4; re-review PASS |
| Quick fix: listener registration style | quick-fix executor + reviewer | code-standardizer finding; shipped as deviation 6; re-review PASS |
| Structure reviews | doc-standardizer, code-standardizer | read-only audits of the branch diff; one doc finding (spec/code style disagreement), fixed in this close-out |
| Close-out | documenter (this dispatch) | report, CHANGELOG, catalogs, spec deviation note; no bump, no tag |

Self-implementations by the orchestrator: none.

## Choices (candidate ledger)

No decision record written to `docs/artifacts/choices/` and no row added to `docs/artifacts/choices/index.md`. Disqualification, named: the design spec already documents every product-level decision (highlight rule, centering fix, pan/click-suppression design, active-gutter styling, wrap-indent recipe, plus its "Approaches considered" rejections); the run's deviations are implementation-level corrections forced by the real `@codemirror/view` 6.43.6 API and by CodeMirror's selection-rect math, none of which is a durable cross-cutting decision.

Candidate-by-candidate disposition (all execution-level, none promoted to a decision record):

| # | Candidate | Disposition |
|---|-----------|-------------|
| 1 | Branch `fix/preview-editor-polish` cut from `main` | Disqualified: plan-declared branch and Conventional Commits type; restates the plan, constrains nothing beyond this run |
| 2 | Spec + plan committed as a separate `docs:` commit before the code commit | Disqualified: house single-logical-change rule (AGENTS.md Git & Workflow), not a new decision |
| 3 | `highlightActiveLineGutter()` instead of the plan's `activeLineGutter()` | Disqualified: implementation-level correction forced by the actual `@codemirror/view` 6.43.6 exports; recorded as deviation 1 here |
| 4 | `provide: (f) => EditorView.decorations.from(f)` on the wrapIndent StateField | Disqualified: required facet wiring, without it the fix is inert; recorded as deviation 2 |
| 5 | `argsStarts` Set for the `Args` lookup instead of the per-offset name map | Disqualified: implementation-level correction for the `Args`/`LeftParen` shared-offset collision; recorded as deviation 3 |
| 6 | `margin-left` instead of `padding-left:calc(...)` for the wrap-indent decoration | Disqualified: forced by CodeMirror's numeric `paddingLeft` parse for selection-rect math; noted in the design spec and deviation 4 |
| 7 | Integration tests added inside the two existing plan test files rather than new files | Disqualified: test placement following the plan's own file list; constrains nothing durable |
| 8 | `const el = pane()` hoisted in `initPreviewInteractions` | Disqualified: behavior-neutral style fix from the code-standardizer; recorded as deviation 6 |
| 9 | `preview-pan.test.ts` needs no jsdom pragma and no tauri mock | Disqualified: follows existing precedent in `src/__tests__/typst-preview.test.ts`; no decision content |
| 10 | Version left untouched at 0.10.0 (expected patch 0.10.1) | Disqualified: AGENTS.md Versioning declares release cutting deliberate and user-invoked; the plan itself defers the bump |
| 11 | No decision record written | The skip itself; disqualified by the named reason above |
| 12 | One-line deviation note in the design spec | Disqualified: doc hygiene from the doc-standardizer finding, not a product decision |
