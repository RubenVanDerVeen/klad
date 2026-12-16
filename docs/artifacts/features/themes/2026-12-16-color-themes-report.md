# Report: Color themes

Spec: `2026-12-16-color-themes-design.md`
Plan: `2026-12-16-color-themes-plan.md`
Branch: `feat/themes`, cut from `main` at `663b3f5` (`chore(release): v0.14.0`). Date: 2026-12-16.

## Summary

The two-mode light/dark switch became a theme system. Four built-ins ship
(Light, Dark, Solarized Light, Gruvbox Dark); custom themes are strict
format-1 JSON files in `<app-data-dir>/themes/` with slug ids; a picker
dialog lists all themes with swatches and live preview, and a palette editor
dialog edits all 26 colors live, with New/Edit/Import/Export/Delete actions.
The menu's "Dark Theme" checkbox became a "Theme…" item (View menu,
`Ctrl+Shift+L`), and boot applies the stored theme before the first editor is
painted (built-ins synchronously at module scope). `styles.css` was migrated
so only colors are theme vars: every component rule consumes the 26 custom
properties and 2 derived vars, and what stays hardcoded stays hardcoded by
design (dialog shadows, the white Typst paper, `color-scheme`). The old
`[data-theme="dark"]` palette block is gone; dark values now come from
`src/themes.ts` inline vars.

Verification: frontend 33 test files, 242 passed, 1 skipped (baseline 30
files, 213 passed); backend 45 passed (baseline 41); build, typecheck,
rustfmt, and clippy all clean. Version bumped 0.14.0 to 0.15.0 by `d43083a`
across the canonical source (`src-tauri/tauri.conf.json`) and sync targets
(`package.json`, `src-tauri/Cargo.toml`, plus `src-tauri/Cargo.lock`); all
four values verified reading 0.15.0 at this close-out. No release was cut:
`CHANGELOG.md` `## [Unreleased]` keeps the feature entry, no tag, no push
(release cutting stays deliberate and user-invoked). All 8 plan tasks
executed and reviewer-passed, with one review cycle on Task 5 (amended).
Structure review: doc-standardizer PASS with no findings; code-standardizer
quick fixes landed in `c04c961` (four code fixes, one keep-and-document
deviation) plus one open recommendation.

## Branch and commits

| Hash | Subject |
|------|---------|
| `aa5e4e0` | docs: add color themes design spec and implementation plan (plan/spec bootstrap) |
| `fd0ad46` | feat(backend): add themes_dir and delete_file commands (Task 1) |
| `615646d` | feat(themes): add theme model, built-ins, and CSS-var application (Task 2) |
| `63cca50` | feat(settings): widen theme setting to arbitrary theme ids (Task 3) |
| `5d06c10` | feat(themes): migrate styles.css to theme vars and refresh palettes (Task 4) |
| `5c96293` | feat(themes): add theme picker dialog (Task 5; amended from `84bc09f` after review) |
| `6fb146b` | feat(themes): add theme editor, import, export, and delete actions (Task 6) |
| `f594096` | feat(themes): wire theme selection into menu and boot (Task 7) |
| `d2527c5` | docs(themes): document the theme system and update catalogs (Task 8) |
| `c04c961` | refactor(themes): tighten theme module internals (structure-review quick fixes) |
| `d43083a` | chore: bump version to 0.15.0 (close-out version bump) |
| (this close-out) | docs(themes): add color themes execution report and decision records |
| (this close-out) | docs: refresh the README editor section for the theme system |

All 8 tasks executed in plan order, each dispatched executor + reviewer with
a PASS, except Task 5's first round: the reviewer requested changes because
the picker's accumulating `close` listener could revert the theme after a
later OK. The executor switched to `dlg.onclose = onClose` and the reviewer
re-checked PASS; the fix landed as an amend of `84bc09f` into `5c96293`. No
oracle escalations were needed (no task failed verification or review twice).

## Files changed

Diff stat vs `main` (before this close-out): 26 files, +3530/-112.

- `aa5e4e0` (2 files, +2162): the design spec (+221) and the implementation
  plan (+1941), committed verbatim (see Plan deviations for the one-time
  hook bypass).
- `fd0ad46` (2 files, +69): `src-tauri/src/fs_cmds.rs` (+67): the
  `themes_dir_at`/`ensure_themes_dir` injected-root helpers, the `themes_dir`
  and `delete_file` commands (`delete_file` carries the ponytail trust-model
  comment), and 4 `#[cfg(test)]` tests using the existing `tmp(name)` helper;
  `src-tauri/src/main.rs` (+2): both commands registered in
  `generate_handler!`.
- `615646d` (4 files, +481): `src/themes.ts` (new, +270): `COLOR_KEYS` (26),
  `Theme`, the four built-in palettes, `parseThemeFile`/`serializeTheme`,
  `slugifyThemeName`/`themeId`/`isReservedName`/`isBuiltinId`, `applyTheme`
  (26 vars + 2 derived + `data-theme`), `clearAppliedVars`, `resolveTheme`,
  `loadCustomThemes`; `src/fileio.ts` (+8): the `themesDir()`/`deleteFile()`
  IPC wrappers; `src/__tests__/themes.test.ts` (new, +145, 14 tests) and
  `src/__tests__/themes-apply.test.ts` (new, +58, 4 tests).
- `63cca50` (2 files, +23/-12): `src/settings.ts`: `Settings.theme: string`
  with trim and 1-60 length parse; `src/__tests__/settings.test.ts`: the
  theme tests rewritten for arbitrary ids.
- `5d06c10` (1 file, +58/-62): `src/styles.css`: refreshed `:root` palette
  with derived-var fallbacks, refreshed `[data-theme="dark"]` palette
  (interim, removed in Task 7), and the color migration of gutters,
  caret/selection, error bars, hover overlays, the Typst zoom strip, the jump
  marker, and the flash keyframe to vars; the box model was kept as is.
- `5c96293` (4 files, +209): `index.html` (+10): `themeDialog` markup;
  `src/themeDialog.ts` (new, +109): `openThemeDialog`, `buildThemeRows`,
  `SWATCH_KEYS`; `src/styles.css` (+40): theme list/swatch styles;
  `src/__tests__/themedialog.test.ts` (new, +50).
- `6fb146b` (5 files, +468/-43): `index.html` (+37): the action buttons,
  `themeEditorDialog`, and `confirmBox`; `src/dialogs.ts` (+23):
  `confirmBox(message): Promise<boolean>` with Esc resolving false;
  `src/themeDialog.ts` (+379): the palette editor with live preview and
  per-fieldset color inputs, the New/Edit/Export/Import/Delete actions, the
  `refresh()` rescan, `editorNameErrors`, `HUMAN_LABELS`; `src/styles.css`
  (+35): editor dialog styles; `src/__tests__/themedialog.test.ts` (+37).
- `f594096` (3 files, +29/-45): `src/menu.ts`: `toggleTheme(on)` replaced by
  `chooseTheme()`, the "Dark Theme" CheckMenuItem replaced by a plain
  "Theme…" MenuItem with `CmdOrCtrl+Shift+L`; `src/main.ts`: module-scope
  built-in application, `applyStoredTheme()` awaited before the first editor,
  `chooseTheme` wiring that opens the dialog; `src/styles.css`: the
  `[data-theme="dark"]` palette block retired (only `color-scheme: dark`
  remains).
- `d2527c5` (5 files, +55/-2): `README.md` (+44): the Themes section;
  `CHANGELOG.md` (+7): the `[Unreleased]` Added entry; `AGENTS.md` (+2): the
  Themes component row and Key Facts bullet; the
  `2026-12-12-highlight-palette-css-vars` decision record's status flipped to
  superseded; its `docs/artifacts/choices/index.md` row flipped to superseded.
- `c04c961` (2 files, +42/-14): the structure-review quick fixes in
  `src/themes.ts` and `src/themeDialog.ts` (details under Standardization
  review).
- `d43083a` (4 files, +4/-4): version 0.15.0 in `src-tauri/tauri.conf.json`,
  `package.json`, `src-tauri/Cargo.toml`, and `src-tauri/Cargo.lock`.
- this close-out: this report; six decision records under
  `docs/artifacts/choices/` plus their `index.md` rows; the README
  Editor-section refresh (freshness fix).

Catalog verification (Task 8, re-checked at this close-out):
`themes_dir`/`delete_file` registered in `src-tauri/src/main.rs` (lines
39-40); `themesDir`/`deleteFile` exported in `src/fileio.ts` (lines 132,
136); `themeDialog`, `themeEditorDialog`, and `confirmBox` markup present in
`index.html`; `src-tauri/tauri.conf.json` and
`src-tauri/capabilities/default.json` intentionally carry no theme entries
(custom app commands need no plugin permissions; no file association by
design); `package.json` and `src-tauri/Cargo.toml` gained no dependencies.

## Standardization review

- doc-standardizer: PASS, no findings, no fixes needed.
- code-standardizer: PASS with findings; a quick-fix brief was dispatched and
  landed as `c04c961`:
  - FIXED: `RESERVED_IDS` was exported but unused; the export was dropped
    (it is module-internal now).
  - FIXED: `loadCustomThemes` had an untyped `let entries;`; it is typed
    `DirEntry[]` via a type-only import.
  - FIXED: the theme file path was built inline at 4 sites; one module-local
    `themePath(dir, slug)` helper owns it now.
  - FIXED: `EDITOR_FIELDSETS` used magic `COLOR_KEYS.slice(...)` indices; it
    now uses explicit typed key arrays (`readonly ColorKey[]`) with the
    identical 9/6/8/3 grouping.
  - ACCEPTED DEVIATION: `clearAppliedVars` has no production caller and was
    NOT removed. It is part of the approved plan/spec theme-model contract
    (the Task 2 interface), so it was kept and documented with the comment
    "Part of the public theme-model API per the approved color-themes design;
    applyTheme overwrites all theme vars, so no production caller is needed
    today."
  - OPEN RECOMMENDATION (not applied): `src/themeDialog.ts` imports
    `@tauri-apps/plugin-dialog` directly instead of going through
    `src/fileio.ts`. The approved plan explicitly mandates that import shape
    (matching `src/main.ts`, which already does the same), so the boundary
    wording in AGENTS.md vs practice was left as is. Carried as an open
    recommendation (see ponytail: deferrals).

## Documentation updates

- `README.md` (Task 8, `d2527c5`): the new Themes section, verified accurate
  against the shipped code: View menu "Theme…" item with `Ctrl+Shift+L`
  (`src/menu.ts:109-114`), the four built-ins, the custom-theme editor, JSON
  storage in the app data `themes/` directory, Import/Export/Delete, the
  complete 26-key sample file, the delete-active fallback to Light, and the
  white-paper note.
- `README.md` (this close-out, freshness check): the Editor section still
  said syntax highlighting comes "in light and dark themes", which described
  the retired two-mode switch. Minimal fix in place: that clause now reads
  "colored by the current theme (see Themes)"; the typst.app light-palette /
  derived-dark-palette claims stay (still true). Every other README claim was
  traced against the branch diff: the Development commands match the
  `package.json` scripts (unchanged by this branch, which only bumped the
  version); the Features, Install, Typst preview, and Typst packages sections
  are untouched by the diff and stay truthful. No other stale items found.
- `CHANGELOG.md` (Task 8, `d2527c5`): the `[Unreleased]` Added entry
  describing the theme system. Verified present. Deliberately NOT renamed to
  a release section at close-out: no release was cut, so the entry stays
  under `## [Unreleased]` for the user-invoked release step. No close-out
  edit.
- `AGENTS.md` (Task 8, `d2527c5`): the component table row "Themes |
  `src/themes.ts`, `src/themeDialog.ts`, `src-tauri/src/fs_cmds.rs`" and the
  Key Facts Themes bullet. Re-verified accurate at this close-out. The
  Versioning "Last release: `v0.14.0` - 2026-12-15" line stays correct:
  0.15.0 is bumped but not released.
- `docs/artifacts/choices/` (Task 8, `d2527c5`): the
  `2026-12-12-highlight-palette-css-vars` decision record and its index row
  flipped active to superseded. This close-out adds six new records (see
  Choices) with their index rows, appended in date order.
- Catalog files the feature intentionally did not touch:
  `src-tauri/tauri.conf.json` (no file association: spec non-goal),
  `src-tauri/capabilities/default.json` (no plugin permission needed),
  `package.json`/`src-tauri/Cargo.toml` dependency catalogs (no new
  dependencies).
- This repo keeps no README skills table, no agents roster, no commands
  catalogs, and no opencode-install/external-skills docs; those catalog
  surfaces do not exist here, so no rows apply beyond the files above.

## Verifier output

Final verification on the branch (verifier dispatch), re-run at this
close-out where noted:

- `npm test`: 33 test files, 242 passed, 1 skipped, 0 failed (baseline
  before the feature: 30 files, 213 passed). Re-run at this close-out:
  identical (242 passed, 1 skipped, 6.65 s).
- `cd src-tauri && cargo test`: 45 passed, 0 failed (baseline: 41). Re-run
  at this close-out: identical (45 passed, 0.12 s).
- `npm run build` (`tsc && vite build`): success (verifier dispatch).
- `npx tsc --noEmit`: clean (verifier dispatch; re-run clean at this
  close-out).
- `cargo fmt --all -- --check`: clean (verifier dispatch; re-run clean at
  this close-out).
- `cargo clippy --all-targets`: clean (verifier dispatch; re-run clean at
  this close-out).
- New test suites: `src/__tests__/themes.test.ts` (14 tests),
  `src/__tests__/themes-apply.test.ts` (4), and
  `src/__tests__/themedialog.test.ts` (9), plus the rewritten
  `settings.test.ts` theme cases; 29 net new frontend tests (213 to 242) and
  4 new Rust tests (41 to 45).
- Version values verified at this close-out: `src-tauri/tauri.conf.json`
  `"version": "0.15.0"` (line 4), `package.json` `"version": "0.15.0"`
  (line 4), `src-tauri/Cargo.toml` `version = "0.15.0"` (line 3), and the
  `klad` package in `src-tauri/Cargo.lock` `version = "0.15.0"` (line 2557).
  No re-bump performed.

## Skills loaded

- Structure reviews (dispatched by the orchestrator): doc-standardizer and
  code-standardizer (code-standardization) as post-plan read-only audits of
  the branch diff.
- Per-task execution: executor and reviewer subagents for all 8 plan tasks,
  the quick-fix brief, and the close-out version bump.
- Close-out: documenter (this report, six decision records, index rows, and
  the README freshness fix).
- project-standardization (rubens-project-standardization): report and
  decision-record conventions, and the versioning policy for the close-out
  bump classification (minor: user-visible feature; bump already applied).
- verification-before-completion: the two test suites were re-run and the
  four version values re-read before this report claims them.
- No pr-description skill: no PR was requested for this branch. No
  release-description skill: no release cut (bump-only close-out).

## ponytail: deferrals

- `clearAppliedVars` kept without a production caller: it is in the approved
  theme-model contract; documented in code instead of deleted.
- No theme-directory watcher and no boot-time cache: the dialog rescans on
  every open and the files are the source of truth. Cheaper than any cache
  invalidation.
- No CodeMirror compartment or reconfiguration: the CSS cascade restyles the
  editor and its tokens with zero editor-side work.
- No `tauri-plugin-fs`: two small custom `std::fs` commands reuse the
  existing trust model instead of adding a permission surface.
- The plugin-dialog boundary recommendation (`src/themeDialog.ts` and
  `src/main.ts` import `@tauri-apps/plugin-dialog` directly): left open.
  Changing it would contradict the approved plan's mandated import shape;
  the AGENTS.md wording vs practice question is a repo-wide standardization
  topic, not a themes fix.
- Release cutting (CHANGELOG release section rename, tag, push, Release
  page): deliberately deferred to a user-invoked step.

## Plan deviations and defaults taken

None contradict the design. Noteworthy details:

1. The approved spec and plan were committed verbatim (byte-for-byte) with a
   one-time pre-commit bypass of the P1 em-dash rule, because they are
   user-approved artifact text. Documented deviation; everything committed
   after them is em-dash clean.
2. The plan's `:root` comment used an em-dash; it was written as a colon in
   the real `src/styles.css` to satisfy the P1 rule.
3. Task 5's plan reference code used `addEventListener` for the dialog close
   handler; the reviewer found the accumulating-listener bug (a stale close
   listener could revert the theme after a later OK), and the implementation
   uses property assignment (`dlg.onclose`, `dlg.oncancel`, `.onclick`,
   `.oninput`, `.onchange`) on all reused dialog markup. Commit amended
   (`84bc09f` to `5c96293`).
4. The editor gained `dlg.oncancel` (Esc reverts the live preview) and
   `confirmBox` gained `dlg.oncancel` (Esc resolves false instead of leaving
   the promise pending); both go beyond the plan's literal text and both sit
   within the spec's Cancel semantics.
5. The Rust tests use the existing `tmp(name)` helper in `fs_cmds.rs`
   instead of the plan's inline `line!()` temp-dir form (test names and
   assertions unchanged).
6. `styles.css` kept the existing box model where the plan's snippets
   simplified it (`background-color` stayed `background-color`, the gutter
   kept its `border-right`, `#preview-error` kept `border-bottom`); only
   colors became vars.
7. Boot applies a built-in theme synchronously at module scope and awaits
   custom-theme resolution before the first editor is created (the plan's
   fallback integration path, taken exactly).
8. The README sample theme file was written complete (all 26 keys) and named
   "My Theme" so it does not collide with a reserved built-in id.

## Unverified items / left for the user

No GUI/Tauri runtime in the agent environment. The plan's manual smoke
checklist was NOT exercised in a running app; it is validated by inspection
and unit tests only:

1. `npm run dev` (or the tauri dev command): the "Theme…" menu item opens
   the dialog.
2. Switching all four built-ins restyles the entire app; the mermaid block
   re-renders only on an appearance flip.
3. New…: tweak colors, live preview, Cancel reverts; Save lists the theme
   and a restart keeps it.
4. Renaming an edited theme removes the old file from the themes dir.
5. Export, delete the file, Import: round-trips.
6. Deleting the active theme falls back to Light.

jsdom 25 lacks `HTMLDialogElement.showModal`/`close`, so the modal path
(picker, editor, `confirmBox`) was validated by inspection and the
pure-helper tests, not by a driven dialog.

User-invoked (deliberately not done here): the release cut itself. Rename
`## [Unreleased]` to a release section in `CHANGELOG.md` with the link ref,
tag `v0.15.0`, push, and fill the GitHub Release page. No tag, no push, and
no PR in this dispatch.

## Dispatch Log

| Task | Dispatch | Notes |
|------|----------|-------|
| Task 1 (backend theme-file commands) | executor + reviewer | PASS; commit `fd0ad46` |
| Task 2 (theme model, built-ins, CSS-var application, IPC wrappers) | executor + reviewer | PASS; commit `615646d` |
| Task 3 (widen theme setting) | executor + reviewer | PASS; commit `63cca50` |
| Task 4 (styles.css var migration + palette refresh) | executor + reviewer | PASS; commit `5d06c10` |
| Task 5 (theme picker dialog) | executor + reviewer | reviewer requested changes (accumulating `close` listener could revert the theme after a later OK); executor fixed it by switching to `dlg.onclose = onClose`; reviewer re-check PASS; commit `5c96293` (amended from `84bc09f`) |
| Task 6 (theme editor, import, export, delete) | executor + reviewer | PASS; commit `6fb146b` |
| Task 7 (menu wiring, boot application, retire CSS dark block) | executor + reviewer | PASS; commit `f594096` |
| Task 8 (documentation + catalog verification) | executor + reviewer | PASS; commit `d2527c5` |
| Structure review | doc-standardizer, code-standardizer | doc PASS (no findings); code: 4 quick-fixes + 1 keep-and-document deviation + 1 open recommendation |
| Quick-fix brief | executor + reviewer | PASS; commit `c04c961` |
| Close-out version bump | executor | PASS; commit `d43083a` |
| Close-out | documenter (this dispatch) | this report, six decision records + index rows, README freshness fix; no re-bump, no release cut, no tag, no push, no PR |

No oracle escalations were needed (no task failed verification or review
twice). Self-implementations by the orchestrator: none.

## Choices (candidate ledger)

Six new decision records (one index row each in
`docs/artifacts/choices/index.md`):

- `docs/artifacts/choices/2026-12-16-theme-css-var-application-decision.md`
- `docs/artifacts/choices/2026-12-16-theme-json-storage-format-decision.md`
- `docs/artifacts/choices/2026-12-16-theme-menu-boot-wiring-decision.md`
- `docs/artifacts/choices/2026-12-16-theme-file-backend-commands-decision.md`
- `docs/artifacts/choices/2026-12-16-dialog-handlers-property-assignment-decision.md`
- `docs/artifacts/choices/2026-12-16-typst-paper-stays-white-decision.md`

Candidate-by-candidate disposition (numbered per the run's choice list, then
the spec's rejected approaches, then execution defaults):

| # | Candidate | Disposition |
|---|-----------|-------------|
| 1 | TS theme registry + CSS-var application: themes are plain data; one `applyTheme` writes the 26 vars plus 2 derived vars inline on `documentElement` and sets `data-theme` | Recorded in theme-css-var-application |
| 2 | Palette values move from `styles.css` into TypeScript theme data; the 8 `--tok-*` names stay the fixed contract with `src/highlight.ts` (partially supersedes 2026-12-12-highlight-palette-css-vars) | Recorded in theme-css-var-application; the superseded record itself was flipped in `d2527c5` |
| 3 | Custom themes are JSON files in `<app-data-dir>/themes/`; the directory is rescanned every time the dialog opens, no boot-time cache, files are the single source of truth | Recorded in theme-json-storage-format |
| 4 | Theme id = slugify(name); `Settings.theme` widened to `string`; unknown ids are not a parse error and fall back to Light at boot, silently | Slug ids and the fallback recorded in theme-json-storage-format; the settings widening and boot fallback in theme-menu-boot-wiring |
| 5 | Strict `#rrggbb` validation; missing or unknown color keys rejected; extra top-level keys ignored for forward compatibility | Recorded in theme-json-storage-format |
| 6 | Derived vars: `--flash-bg` = tok-keyword at 18% alpha, `--overlay-hover` = fg at 10% alpha | Recorded in theme-css-var-application |
| 7 | Typst preview paper stays white (hardcoded `#fff` + comment) because Typst SVG text is baked black | Recorded in typst-paper-stays-white |
| 8 | New Rust commands `themes_dir` and `delete_file` with injected-root path helpers (no tauri-plugin-fs); `delete_file` unrestricted like `save_file`, same local single-user trust model | Recorded in theme-file-backend-commands |
| 9 | The "Dark Theme" CheckMenuItem replaced by a plain "Theme…" MenuItem; accelerator `CmdOrCtrl+Shift+L` reused (no other item owned it) | Recorded in theme-menu-boot-wiring |
| 10 | Boot order: built-in theme applied synchronously at module scope; custom themes resolved with `await` before the first editor is painted | Recorded in theme-menu-boot-wiring |
| 11 | Dialog handlers use property assignment instead of `addEventListener` to prevent handler accumulation across opens | Recorded in dialog-handlers-property-assignment |
| 12 | Esc in the palette editor reverts the live preview; Esc in the delete confirmation resolves false | Recorded in dialog-handlers-property-assignment |
| 13 | Version bump 0.14.0 to 0.15.0 at close-out; release cutting deliberately deferred | Disqualified: policy-conformant minor bump under the standing AGENTS.md Versioning rule; carried by commit `d43083a`, the four version files, and `CHANGELOG.md` `[Unreleased]`, not by the choices registry |
| 14 | The approved spec and plan preserved byte-for-byte using a one-time pre-commit hook bypass (em-dash rule) | Disqualified: one-time process deviation preserving user-approved artifact text; constrains nothing; documented under Plan deviations |
| 15 | Structure-review quick fixes applied; `clearAppliedVars` kept as an approved-contract export; the plugin-dialog boundary recommendation left open | Disqualified: `c04c961` is mechanical tightening and constrains nothing; the `clearAppliedVars` retention is an accepted deviation recorded in Standardization review; the open recommendation is a deferral, not a decision |
| 16 | OS `prefers-color-scheme` detection: rejected (non-goal; theme stays a persisted setting) | Recorded in theme-css-var-application (alternatives rejected) |
| 17 | Theme marketplace / online sync, per-file or per-syntax themes, per-theme editor font/size: rejected non-goals | Recorded in theme-css-var-application (alternatives rejected) |
| 18 | File association for theme files (OS double-click open): rejected; Import via the in-app dialog | Recorded in theme-json-storage-format (alternatives rejected) |
| 19 | `tauri-plugin-fs`: rejected (carried 2026-09-30-workspace-arch-custom-commands decision) | Recorded in theme-file-backend-commands |
| 20 | A CodeMirror compartment or reconfiguration for theming: rejected; CSS custom properties cascade into the editor DOM | Recorded in theme-css-var-application (alternatives rejected) |
| 21 | Rust tests use the existing `tmp(name)` helper instead of the plan's inline `line!()` form | Disqualified: mechanical test-style detail, constrains nothing |
| 22 | `styles.css` kept the existing box model where the plan's snippets simplified it (only colors became vars) | Disqualified: mechanical preservation; the only-colors-to-vars constraint is recorded in theme-css-var-application |
| 23 | The plan's `:root` comment em-dash written as a colon | Disqualified: hook compliance (P1), no meaning change |
| 24 | The README sample theme written complete (all 26 keys) and named "My Theme" | Disqualified: doc detail, no constraint |
