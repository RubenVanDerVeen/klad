# Report: App styling rework

Spec: `2026-12-16-styling-rework-design.md`
Plan: `2026-12-16-styling-rework-plan.md`
Branch: `feat/ui-styling-rework`, cut from `main` at `7c4dc3d`
(`chore(release): v0.15.0`). Date: 2026-12-16.

## Summary

The app got its shared control layer. `src/styles.css` (still one file) now
opens with non-color design tokens (`--radius-s/m/l`, `--shadow-1/2`,
`--dur`) and carries one `.btn` system (`.btn`, `.btn.primary`,
`.btn.danger`, `.btn.small`), one dialog field style, one ghost-button rule,
and one list-row pattern; every new UI color is a `color-mix()` over the
existing 26 theme vars, plus one TS-derived `--accent-contrast` (WCAG
relative luminance of the accent, threshold 0.55) so primary buttons stay
readable on any custom accent. All 20 static dialog buttons in `index.html`
carry the shared classes, dialogs render with backdrop, styled headers, and
a separated button row, the package manager rows and status messages are
styled (errors now visually distinct), tabs, the find/replace panel, the
zoom bar, the error close, and scrollbars consume the shared chrome, and
the sidebar tree highlights the open file's row (surviving collapse and
re-expand, and staying in sync through Save As).

Verification: frontend 33 test files, 246 passed, 1 skipped (baseline 33
files, 242 passed, 1 skipped; 4 net new tests); backend 45 passed, 0 failed
(backend untouched, smoke check); `npm run build` clean apart from the
pre-existing >500 kB chunk-size advisory from the vendored
mermaid/plotly bundles. Version bumped 0.15.0 to 0.16.0 (minor: user-visible
feature work) at this close-out across the canonical source
(`src-tauri/tauri.conf.json`) and sync targets (`package.json`,
`src-tauri/Cargo.toml`, plus `src-tauri/Cargo.lock`), in one
`chore(release): bump version to 0.16.0` commit. No release was cut: no
tag, no push, and `CHANGELOG.md` `## [Unreleased]` keeps the feature
entries (release cutting stays deliberate and user-invoked). All 6 plan
tasks executed and reviewer-passed. Structure review: doc-standardizer
findings all landed in `877c4da`; code-standardizer PASS with one quick fix
(`faac53a`) and two open recommendations (deferred, see ponytail).

## Branch and commits

| Hash | Subject |
|------|---------|
| `5c1a42a` | docs: add styling rework spec and plan (plan/spec bootstrap) |
| `326e944` | feat(ui): add design tokens and shared dialog control chrome (Task 1) |
| `7f2dc0e` | feat(ui): derive accent contrast color for primary buttons (Task 2) |
| `5700142` | feat(ui): highlight open file in sidebar tree (Task 3) |
| `05be660` | fix(ui): keep tree selection in sync after save as (Task 3 follow-up) |
| `3455cb2` | feat(ui): restyle lists, tabs, panels, and scrollbars (Task 4) |
| `c8267af` | feat(ui): style package manager rows and status messages (Task 5) |
| `530f6db` | docs: record styling rework in changelog (Task 6) |
| `faac53a` | style(ui): drop duplicated cursor declarations in ghost button rules (structure-review quick fix) |
| `877c4da` | docs: update agent context and decision registry for the styling rework (doc-standardizer findings) |
| (this close-out) | docs: add styling rework execution report |
| (this close-out) | chore(release): bump version to 0.16.0 |

All 6 tasks executed in plan order, each dispatched executor + reviewer with
a PASS. The plan's serialization held: Tasks 1-3 ran on disjoint files,
Task 4 after Task 1 (both touch `src/styles.css`), Task 5 after Task 4,
Task 6 last. One follow-up fix (`05be660`) landed between Tasks 3 and 4:
`doSaveAs` rewrites `meta.path` after a save, and the tree selection was not
re-wired, so the highlight pointed at the old path; the fix adds the fourth
wiring site and strengthens the tree test to cover the
collapse/re-expand/re-select cycle. No oracle escalations were needed (no
task failed verification or review twice).

## Files changed

Diff stat vs `main` (before this close-out): 16 files, +1609/-97.

- `5c1a42a` (2 files, +1116): the design spec (+245) and the implementation
  plan (+871). Em-dashes in both were replaced with hyphens before
  committing so the P1 pre-commit rule accepts them (the themes bootstrap
  needed a one-time hook bypass for the same rule; this run did not).
- `326e944` (2 files, +137/-28): `src/styles.css`: the six non-color tokens
  in `:root`, the replaced dialog chrome block (backdrop, `h3` headers,
  separated `.dlg-buttons`), and the `/* ---- shared controls ---- */`
  section (`.btn` + modifiers, dialog field styles, placeholder color,
  reduced-motion rule); the old `.dlg-buttons button` padding rule is
  deleted. `index.html`: `.btn` classes appended to all 20 static dialog
  buttons (ids, types, and existing attributes untouched).
- `7f2dc0e` (2 files, +25/-1): `src/themes.ts`: `accentContrast()` (WCAG
  relative luminance, `#1a1a1a` above 0.55, `#ffffff` otherwise), the
  `--accent-contrast` setProperty in `applyTheme`, and
  `--accent-contrast` added to `DERIVED_KEYS` so `clearAppliedVars()`
  clears it with the other derived vars; the flash/overlay derivations and
  all 26 `COLOR_KEYS` untouched.
  `src/__tests__/themes-apply.test.ts`: the `#ffffff` assertion in the
  existing dark-theme apply test and the new bright-accent (`#ffe066`)
  test.
- `5700142` (3 files, +57/-2): `src/tree.ts`: module-level
  `selectedPath`, `setSelectedPath()` (toggles `selected` on existing
  `.tree-row`s), and the re-apply inside `rowFor` so rebuilt rows keep the
  highlight; `src/main.ts`: wiring in `switchToTab`, `appendAndActivate`,
  and `closeTabById`; `src/__tests__/tree.test.ts`: the `setSelectedPath`
  describe block (marks the open file, clears when there is no file,
  re-applies on rebuild).
- `05be660` (2 files, +14/-2): `src/main.ts`: the fourth wiring site in
  `doSaveAs` (after `t.meta.path = path`); `src/__tests__/tree.test.ts`:
  the re-apply test now exercises the full cycle (select visible row,
  collapse removes it, re-expand rebuilds it still selected).
- `3455cb2` (1 file, +128/-45): `src/styles.css`: restyled packages block
  (`.pkg-status` + `.err` variant, `.pkg-row` with separators and hover,
  form layout), theme dialog and editor blocks (`.theme-row` selected =
  accent wash + accent border, focus-visible ring, swatches with
  `--shadow-1`), the shared ghost-button rule (the four per-surface
  background/border/border-radius declarations deleted; the old
  `.tab-close:hover` that used `var(--border)` is gone), the find/replace
  panel styles (`.cm-panel input`/`button`), the tree selection rule, and
  the slim scrollbars. Zoom-bar sticky position, `z-index` values, and
  error-bar stacking kept as they were.
- `c8267af` (1 file, +16/-10): `src/packages.ts`: row buttons get
  `pkg-pull btn small` / `pkg-remove btn small danger`; `setStatus` keeps
  its element-first signature and gained a trailing `isError` flag that
  toggles the `err` class; failure paths (load, add, pull, remove) and the
  empty-url/invalid-namespace prompts pass `true`; the pull-all summary
  passes `true` only when at least one package failed.
- `530f6db` (1 file, +12): `CHANGELOG.md`: the `[Unreleased]` Added
  (tree highlight) and Changed (app-wide visual refresh) entries.
- `faac53a` (1 file, -4): `src/styles.css`: the duplicated
  `cursor: pointer` removed from the four per-surface ghost-button rules
  (`#new-tab`, `.tab-close`, `.typst-zoom button`, `.preview-error-close`);
  the shared rule owns the cursor.
- `877c4da` (5 files, +106/-7): `AGENTS.md` (+4/-2): the Themes Key Fact
  amended to name the three derived vars, the Styling component row, and
  the `src/styles.css` bullet in the catalog list; two new decision
  records and their `index.md` rows; the theme-css-var-application
  decision amended in place (2 derived vars to 3) with its index row
  updated.
- this close-out: this report; the version bump in
  `src-tauri/tauri.conf.json`, `package.json`, `src-tauri/Cargo.toml`,
  and `src-tauri/Cargo.lock`.

Catalog verification (re-checked at this close-out): the 20
`class="btn ..."` buttons in `index.html` all keep their original ids and
types; `src-tauri/src/main.rs` registers no new commands (backend
untouched); `src/fileio.ts` unchanged; `src-tauri/tauri.conf.json` and
`src-tauri/capabilities/default.json` intentionally carry no new entries
(no new commands, permissions, or file associations);
`package.json`/`src-tauri/Cargo.toml` gained no dependencies; every
test-queried selector from the plan's hard-rules list still resolves
(`#packageDialog`, `#pkgStatus`, `#pkgTable`, `#pkgAddForm`, `#pkgUrl`,
`#pkgNamespace`, `#pkgPullAll`, `.pkg-pull`, `.pkg-remove`, `.theme-row`,
`.theme-swatch`, `.tree-row`, `.tree-children`, `[data-path]`, `#sb-msg`;
the 246 passing tests are the machine check).

## Standardization review

- doc-standardizer: five findings, four fixed in `877c4da` and the fifth
  was this report itself (the remaining open item, now closed):
  - FIXED: the AGENTS.md Themes Key Fact was stale about the derived vars;
    it now names all three (`--flash-bg`, `--overlay-hover`,
    `--accent-contrast`) and states derived vars are not theme keys and
    not stored in theme files.
  - FIXED: the AGENTS.md Components table had no row for the styling
    layer; added `| Styling | src/styles.css | Design tokens, shared
    button/field/list-row control classes |`.
  - FIXED: the AGENTS.md "Adding features" catalog list missed
    `src/styles.css`; added the bullet that new dialog buttons and fields
    consume the shared control classes (`.btn`, `.btn.primary`,
    `.btn.danger`, `.btn.small`) instead of one-off per-surface CSS.
  - FIXED: the `2026-12-16-theme-css-var-application` decision record said
    "2 derived vars"; amended in place to 3 (the same decision extended
    with `--accent-contrast`, not a supersession), status line notes the
    extension, and the `index.md` row was updated to match.
  - ADDED: two decision records for the run's architectural choices,
    `2026-12-16-styling-rework-accent-contrast-decision.md` and
    `2026-12-16-styling-rework-shared-control-chrome-decision.md`, each
    with an `index.md` row (see Choices).
- code-standardizer: PASS with one quick fix and two open recommendations:
  - FIXED (`faac53a`): the four per-surface ghost-button rules duplicated
    `cursor: pointer`; removed, the shared rule owns it.
  - OPEN RECOMMENDATION (not applied, deferred): `.cm-panel button`
    repeats the `.btn` base chrome (background, border, radius, cursor,
    font) instead of sharing a selector group. Left alone because
    CodeMirror panel buttons are third-party markup that cannot carry the
    `.btn` class, and the duplication is four declarations in one rule.
  - OPEN RECOMMENDATION (not applied, deferred): `.tree-row.selected`
    sits in its own section at the end of the file, far from the rest of
    the tree CSS. Left alone as a pure file-ordering nit; moving it is a
    no-behavior-change edit that can ride along with the next styles.css
    change.

## Documentation updates

- `CHANGELOG.md` (Task 6, `530f6db`): the `[Unreleased]` Added entry (open
  file highlighted in the sidebar tree) and the Changed entry (app-wide
  visual refresh). Verified present and accurate at this close-out.
  Deliberately NOT renamed to a release section: no release was cut, so
  the entries stay under `## [Unreleased]` for the user-invoked release
  step.
- `AGENTS.md` (`877c4da`): the three updates above (Themes Key Fact,
  Styling component row, styles.css catalog bullet). Re-verified accurate
  against the shipped code at this close-out: the three derived vars match
  `DERIVED_KEYS` in `src/themes.ts`, and the component row matches the
  `/* ---- shared controls ---- */` layer in `src/styles.css`. The
  Versioning "Last release: `v0.15.0` - 2026-12-16" line stays correct:
  0.16.0 is bumped but not released.
- `docs/artifacts/choices/` (`877c4da`): two new records
  (`2026-12-16-styling-rework-accent-contrast-decision.md`,
  `2026-12-16-styling-rework-shared-control-chrome-decision.md`) with
  their `index.md` rows, and the in-place amendment of
  `2026-12-16-theme-css-var-application-decision.md` (2 to 3 derived vars)
  with its `index.md` row updated. All three verified present and
  consistent with the code at this close-out; no new records were needed
  for this close-out (the version bump is not an architectural decision).
- `README.md`: left untouched, deliberately. The freshness check traced
  every claim against the branch diff: the README never described the old
  dialog look (no dialog-styling sentences exist), the "all 26 theme
  colors" claim in the Themes section stays true (the 26-key format is
  unchanged), the Development commands still match the `package.json`
  scripts, and every path reference resolves. The plan's Task 6 rule was
  "update only sentences that now describe the old look; if the README
  does not describe dialog styling, leave it untouched", which is the case
  here.
- Catalog files the feature intentionally did not touch:
  `src-tauri/tauri.conf.json` (no file association changes; only the
  close-out version bump), `src-tauri/capabilities/default.json` (no new
  permissions), `src-tauri/src/main.rs` (no new commands),
  `src/fileio.ts` (no new IPC wrappers), `package.json` /
  `src-tauri/Cargo.toml` dependency catalogs (no new dependencies).
- This repo keeps no README skills table, no agents roster, no commands
  catalogs, and no opencode-install/external-skills docs; those catalog
  surfaces do not exist here, so no rows apply beyond the files above.

## Verifier output

Final verification on the branch (verifier dispatch, re-run after every
task), re-run at this close-out where noted:

- `npm test`: 33 test files, 246 passed, 1 skipped, 0 failed (baseline
  before the feature: 33 files, 242 passed, 1 skipped; 4 net new tests:
  one bright-accent contrast test, three `setSelectedPath` tree tests).
  Re-run at this close-out: identical (246 passed, 1 skipped, 4.85 s). The
  single skip is the pre-existing `it.skip` in
  `src/__tests__/plot.test.ts` (the schets object-gate gap, pinned by the
  `2026-12-15-schets-plot-object-gate-gap` decision), unrelated to this
  work.
- `npm run build` (`tsc && vite build`): clean, no TS errors; only the
  pre-existing >500 kB chunk-size advisory from the vendored
  mermaid/plotly bundles (unchanged by this branch).
- `npx tsc --noEmit`: re-run clean at this close-out.
- `cd src-tauri && cargo test`: 45 passed, 0 failed (backend untouched,
  smoke check). Re-run at this close-out: identical (45 passed, 0.05 s).
- Version values at this close-out (after the bump commit):
  `src-tauri/tauri.conf.json` `"version": "0.16.0"`, `package.json`
  `"version": "0.16.0"`, `src-tauri/Cargo.toml`
  `version = "0.16.0"`, and the `klad` package in `src-tauri/Cargo.lock`
  `version = "0.16.0"`.

## Skills loaded

- Structure reviews (dispatched by the orchestrator): doc-standardizer and
  code-standardizer (code-standardization) as post-plan read-only audits
  of the branch diff.
- Per-task execution: executor and reviewer subagents for all 6 plan
  tasks, the Task 3 follow-up fix, and the structure-review quick fix.
- Close-out: documenter (this report and the version bump).
- project-standardization (rubens-project-standardization): report
  conventions and the versioning policy for the close-out bump
  classification (minor: user-visible feature work; `feat(ui)` commits).
- verification-before-completion: `npm test`, `cargo test`, and
  `npx tsc --noEmit` were re-run and the version values re-read before
  this report claims them.
- No pr-description skill: no PR was requested for this branch. No
  release-description skill: no release cut (bump-only close-out).

## ponytail: deferrals

- `.cm-panel button` keeps its own copy of the `.btn` base chrome instead
  of joining the `.btn` selector group: CodeMirror panel buttons cannot
  carry the class, and the cost is four declarations in one rule. Open
  code-standardizer recommendation.
- `.tree-row.selected` stays in its own end-of-file section instead of
  moving next to the tree CSS: pure ordering, no behavior. Open
  code-standardizer recommendation; rides along with the next
  `styles.css` change.
- No spacing scale: component rules keep explicit paddings (spec YAGNI).
- Visual QA is the user's manual pass: jsdom cannot assert computed
  styles, so the tests pin the class/id contracts, not the look.
- Release cutting (CHANGELOG release section rename, tag, push, Release
  page): deliberately deferred to a user-invoked step.

## Plan deviations and defaults taken

None contradict the design. Noteworthy details:

1. The spec and plan were committed with em-dashes replaced by hyphens
   (no hook bypass needed), unlike the themes bootstrap which committed
   its artifacts verbatim with a one-time bypass. Committed content is
   otherwise verbatim.
2. Tree selection is wired in `src/main.ts` (four sites:
   `switchToTab`, `appendAndActivate`, `closeTabById`, `doSaveAs`), not
   `src/tabs.ts`: `tabs.ts` is a pure data module with no DOM access, and
   the plan explicitly allowed the wiring to land wherever tab activation
   actually happens.
3. `setStatus` in `src/packages.ts` kept its element-first signature
   (`setStatus(status, message)`) and gained a trailing `isError` flag,
   instead of the plan's `setStatus(message, isError)` with a
   module-level status element. Same behavior, smaller diff, no exported
   interface change.
4. The pull-all summary renders as an error only when at least one
   package failed (mixed success/failure renders as info).
5. Primary buttons declare `border-color: var(--accent)` only on the rest
   rule; the hover and active rules deliberately declare no border-color
   (the fill darkens, the border follows the fill it already has).
6. The per-surface ghost-button hover backgrounds were deleted so the
   shared hover rule owns them; this removed the old `.tab-close:hover`
   that used `var(--border)` as a background (the inconsistency the spec
   called out).
7. The tree-selection highlight landed with a follow-up fix
   (`05be660`) rather than in the Task 3 commit: the initial wiring missed
   that `doSaveAs` rewrites `meta.path`, leaving the highlight on the old
   path after a Save As.

## Unverified items / left for the user

No GUI/Tauri runtime in the agent environment. jsdom cannot assert
computed styles, so the visual result is validated by inspection and the
class/id contract tests only. The user's manual pass should cover:

1. Every dialog (save prompt, error box, confirm, font, theme picker,
   theme editor, packages) renders with the new chrome: dimmed backdrop,
   styled header, separated button row; primary/danger/plain buttons look
   and behave right, including focus-visible rings and the armed state of
   the packages Remove button.
2. A custom theme with a bright accent (e.g. `#ffe066`) shows dark text
   on primary buttons; the built-in themes show white.
3. The open file's row is highlighted in the sidebar tree, survives
   collapsing and re-expanding its folder, and follows Save As and tab
   open/close/switch.
4. Package manager rows hover and separate; status messages show errors
   in the error color and successes muted.
5. Tabs, the find/replace panel (Ctrl+F), the zoom bar, the error close,
   and the scrollbars (light and dark themes, WebView2 and WebKitGTK) use
   the shared chrome.
6. `prefers-reduced-motion: reduce` disables the button transitions.

User-invoked (deliberately not done here): the release cut itself. Rename
`## [Unreleased]` to a release section in `CHANGELOG.md` with the link
ref, tag `v0.16.0`, push, and fill the GitHub Release page. No tag, no
push, and no PR in this dispatch.

## Dispatch Log

| Task | Dispatch | Notes |
|------|----------|-------|
| Plan/spec bootstrap | orchestrator | commit `5c1a42a`; em-dashes replaced with hyphens for the P1 rule |
| Task 1 (design tokens, button system, dialog chrome, dialog form fields) | executor + reviewer | PASS; commit `326e944` |
| Task 2 (`--accent-contrast` derived var) | executor + reviewer | PASS; commit `7f2dc0e` |
| Task 3 (sidebar tree selection highlight) | executor + reviewer | PASS; commit `5700142` |
| Task 3 follow-up (tree selection after Save As) | executor | fix; commit `05be660` (fourth wiring site; test strengthened to the collapse/re-expand cycle) |
| Task 4 (restyle lists, tabs, panels, scrollbars) | executor + reviewer | PASS; commit `3455cb2` |
| Task 5 (package manager rows and status messages) | executor + reviewer | PASS; commit `c8267af` |
| Task 6 (changelog, README check, full verification) | executor + reviewer | PASS; commit `530f6db`; README verified not stale, left untouched |
| Structure review | doc-standardizer, code-standardizer | doc: 5 findings (4 fixed in `877c4da`, the report was the open item); code: PASS, 1 quick fix + 2 open recommendations |
| Quick fix (ghost-button cursor duplication) | executor | commit `faac53a`; code-standardizer re-checked |
| Close-out | documenter (this dispatch) | this report; version bump 0.15.0 to 0.16.0; no release cut, no tag, no push, no PR |

No oracle escalations were needed (no task failed verification or review
twice). Self-implementations by the orchestrator: none.

## Choices (candidate ledger)

Two new decision records landed in `877c4da` (one `index.md` row each),
plus one in-place amendment of
`2026-12-16-theme-css-var-application-decision.md` (2 to 3 derived vars):

- `docs/artifacts/choices/2026-12-16-styling-rework-accent-contrast-decision.md`
- `docs/artifacts/choices/2026-12-16-styling-rework-shared-control-chrome-decision.md`

Candidate-by-candidate disposition (the run's numbered choice list, then
the spec's rejected approaches):

| # | Candidate | Disposition |
|---|-----------|-------------|
| 1 | Feature branch `feat/ui-styling-rework` cut from `main` (clean tree apart from the untracked spec and plan, so no worktree) | Disqualified: branch mechanics, no standing constraint; recorded in Branch and commits |
| 2 | Em-dashes in the spec and plan replaced with hyphens for the P1 markdown rule | Disqualified: hook compliance, no meaning change |
| 3 | Non-color tokens (`--radius-s/m/l`, `--shadow-1/2`, `--dur`) live in the `styles.css` `:root` block, not a separate tokens file | Recorded in styling-rework-shared-control-chrome |
| 4 | Every new UI color is a `color-mix()` over the existing 26 vars; no new hex literals | Recorded in styling-rework-shared-control-chrome |
| 5 | `--accent-contrast` is computed in TypeScript (WCAG relative luminance, threshold 0.55) rather than CSS-only tricks | Recorded in styling-rework-accent-contrast |
| 6 | `--accent-contrast` is a derived runtime var (cleared by `clearAppliedVars`), never a 27th theme key, never stored in a theme file | Recorded in styling-rework-accent-contrast and the amended theme-css-var-application |
| 7 | Tree selection state lives in `tree.ts` and is re-applied in the row builder, so it survives a collapse and re-expand | Disqualified: module-internal state placement; the re-apply behavior is pinned by the tree tests |
| 8 | Tree selection wired at four call sites (`switchToTab`, `appendAndActivate`, `closeTabById`, `doSaveAs`) | Disqualified: call-site enumeration; `05be660` documents the fourth site |
| 9 | Primary buttons keep `border-color: var(--accent)` at rest; hover and active rules declare no border-color | Disqualified: cascade detail of the `.btn.primary` chrome recorded in styling-rework-shared-control-chrome |
| 10 | The shared ghost-button rule carries only background, border, border-radius, and cursor; per-surface color and typography stay local | Recorded in styling-rework-shared-control-chrome |
| 11 | Per-surface hover backgrounds deleted so the shared hover rule owns the ghost-button hover (removing the old `.tab-close` hover that used `var(--border)`) | Recorded in styling-rework-shared-control-chrome (one hover rule for all ghost buttons) |
| 12 | Tree-selection wiring landed in `src/main.ts` because `src/tabs.ts` is a pure data module with no DOM access | Disqualified: module placement; documented in Plan deviations |
| 13 | The package-manager status setter kept its element-first signature and gained a trailing `isError` flag instead of the plan's exact signature | Disqualified: mechanical signature adaptation; documented in Plan deviations |
| 14 | The pull-all summary is an error only when at least one package failed | Disqualified: status-line semantics detail, module-internal |
| 15 | `README.md` left untouched because it never described the old dialog look; the 26-theme-color claim stays true | Disqualified: doc freshness finding, no constraint; recorded in Documentation updates |
| 16 | Version bumped to 0.16.0 (minor) across the canonical source and both sync targets, without a tag and without cutting a release | Disqualified: policy-conformant minor bump under the standing AGENTS.md Versioning rule; carried by the bump commit, the version files, and `CHANGELOG.md` `[Unreleased]`, not by the choices registry |
| 17 | Two new decision records plus one in-place amendment of the theme-css-var-application record, with AGENTS.md key facts, component table, and catalog updated | Disqualified: this is the choices-registry process itself, landed as `877c4da` |
| 18 | Duplicate cursor declarations removed from the four per-surface ghost-button rules | Disqualified: mechanical quick fix (`faac53a`), constrains nothing |
| 19 | Token layer + shared component styles in the existing stylesheet (spec's chosen approach) | Recorded in styling-rework-shared-control-chrome |
| 20 | In-place rule edits without tokens (spec: copy-paste drift and magic numbers) | Recorded in styling-rework-shared-control-chrome (alternatives rejected) |
| 21 | Full stylesheet rewrite with multi-file CSS or a utility class system (spec: over-engineered for a 684-line single-file stylesheet in a vanilla-DOM app that must not adopt frameworks) | Recorded in styling-rework-shared-control-chrome (alternatives rejected) |
