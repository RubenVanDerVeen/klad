# Report: Welcome Page

Spec: `2026-12-16-welcome-page-design.md`
Plan: `2026-12-16-welcome-page-plan.md`
Branch: `feat/welcome-page`, cut from `main` at `9b2f49d`. Date: 2026-12-16.

## Summary

Klad now shows a welcome page whenever no note is open: on a fresh start
with no saved session, after closing the last tab, and when a restored
session fails to open every file. Zero tabs became a legal editor state
guarded by the TypeScript compiler instead of an auto-created untitled tab.

Components, exactly as the spec split them:

- **Module** - `src/welcome.ts` (new, 60 lines): `initWelcome(hooks)` wires
  the static markup's buttons, `showWelcome()` unhides `#welcome` and
  re-renders the recent-folders list, `hideWelcome()` re-hides it. The
  module never touches `#editor`; visibility is pure CSS.
- **Markup** - `index.html`: static `#welcome > .welcome-card` block
  (greeting, three quick-action buttons using the shared `.btn` /
  `.btn.primary` classes, recents container) inserted after `#editor`.
- **Styles** - `src/styles.css`: welcome block after the `#preview[hidden]`
  rule; `#editor:has(+ #welcome:not([hidden])) { display: none; }` hides the
  editor when the welcome page is shown (the established `:has(+ ...)`
  sibling idiom). Colors come from existing theme CSS vars; no one-off
  button CSS, the recent rows are a per-surface class like `.tree-row`.
- **Wiring** - `src/main.ts`: `activeTab()` is total
  (`RuntimeTab | undefined`, was a throw), every call site guards
  `undefined`; `enterWelcomeState()` (welcome shown, preview hidden and
  unchecked, statusbar reset from `newDoc()`, title "Klad", session cleared,
  tab bar repainted) replaces both auto-create branches in `closeTabById`
  and `restoreSessionOrNew`; `appendAndActivate` calls `hideWelcome()`
  first; the welcome hooks reuse `doNew`/`doOpen`/`openFolder`/
  `switchToRecentFolder`.
- **Session** - `src/session.ts`: `clearSession()` removes the
  `klad-session` key (best-effort), so quitting with zero tabs relaunches
  into the welcome state.

Frontend-only: no Rust source change, no new Tauri command, no new IPC
wrapper, no new capability, no new dependency.

Post-plan structure-review fixes: a guard so a restored session in which
every file failed to open lands on the welcome state (`da7e087`), one
shared `basename()` helper in `src/document.ts` replacing `src/tree.ts`'s
private copy (`2d66b2c`), a changelog wording fix (`23af198`), and the
package-lock.json version sync (`0349025`).

Version: 0.16.1 -> 0.17.0 (minor; new user-visible feature) was applied by
plan Task 3 in `c64e366` (`chore(version): bump to 0.17.0`) across the
canonical source `src-tauri/tauri.conf.json`, the sync targets `package.json`
and `src-tauri/Cargo.toml`, and the `klad` entry in `src-tauri/Cargo.lock`;
`0349025` synced the two version lines in `package-lock.json`. This
close-out *verified* all five files agree at 0.17.0 and added no bump. The
CHANGELOG entry stays under `[Unreleased]`: no dated heading, no link ref,
no tag, no push. Release cutting is deliberate and user-invoked per
AGENTS.md Versioning; the AGENTS.md "Last release" line stays `v0.16.0`
(the last actual release).

## Branch and commits

| Hash | Subject |
|------|---------|
| `bad578d` | docs: add welcome page design spec and implementation plan |
| `21a6783` | feat: add welcome page module for the empty state |
| `e759a11` | feat: show welcome page when no tabs are open |
| `a2805a0` | docs: describe the welcome empty state |
| `c64e366` | chore(version): bump to 0.17.0 |
| `da7e087` | fix(welcome): land on the welcome state when a restored session opens no tabs |
| `2d66b2c` | refactor(paths): share one basename helper |
| `23af198` | fix(changelog): list all three welcome quick actions |
| `0349025` | chore(version): sync package-lock.json to 0.17.0 |
| (this commit) | docs(welcome): add welcome page execution report and decision records |

Task-by-task outcome: Task 1 landed as `21a6783`, Task 2 as `e759a11`,
Task 3 as `a2805a0` + `c64e366` (docs commit, then version commit, per the
plan's two logical changes). Commits 6-9 are post-plan structure-review
fixes, not plan tasks. No commit was rewritten during close-out.

## Files changed

Diff stat vs `main` (before this close-out commit): 19 files,
+1401/-28.

Per commit (numstat, insertions/deletions as landed):

- `bad578d` (2 files, +1046): design (+172) and plan (+874) committed to
  the feature folder.
- `21a6783` (4 files, +240): new `src/welcome.ts` (+59), new
  `src/__tests__/welcome.test.ts` (+106), `index.html` (+13, the `#welcome`
  block), `src/styles.css` (+62, welcome layout).
- `e759a11` (3 files, +88/-20): `src/main.ts` (+65/-19: total `activeTab()`,
  `enterWelcomeState()`, `hideWelcome()` in `appendAndActivate`, both
  auto-create branches replaced, the guard sweep, `initWelcome` wiring),
  `src/session.ts` (+10, `clearSession`), `src/__tests__/session.test.ts`
  (+13/-1: jsdom pragma, two `clearSession` tests).
- `a2805a0` (3 files, +8): `CHANGELOG.md` (`[Unreleased]` -> `### Added`
  entry), `README.md` (welcome bullet), `AGENTS.md` (Components table
  "Welcome page" row).
- `c64e366` (4 files, +4/-4): version lines only - `package.json`,
  `src-tauri/tauri.conf.json`, `src-tauri/Cargo.toml`, and the `klad`
  package entry in `src-tauri/Cargo.lock`.
- `da7e087` (1 file, +5): `src/main.ts` - the restored-session-opens-no-tabs
  guard at the end of `restoreSessionOrNew`.
- `2d66b2c` (3 files, +9/-3): `src/document.ts` (+5, exported `basename`),
  `src/tree.ts` (+2/-2, private copy removed, import added),
  `src/welcome.ts` (+2/-1, import swap).
- `23af198` (1 file, +1/-1): `CHANGELOG.md` - "New Note, Open File, Open
  Folder" (the Task 3 landing had dropped "File" in a line-wrap slip).
- `0349025` (1 file, +2/-2): `package-lock.json` - the two version lines
  only, synced via `npm install --package-lock-only`, no dependency churn.
- this commit: this report (new), six decision records under
  `docs/artifacts/choices/` (new), and six new rows in
  `docs/artifacts/choices/index.md`.

No Rust source, Tauri command registration, capability, or dependency
changes; the only `src-tauri/` diffs are version fields (verified: each of
`tauri.conf.json`, `Cargo.toml`, `Cargo.lock` shows exactly one changed
version line, and `main.rs` and `capabilities/default.json` show zero
diff).

## Standardization review

Post-plan structure review (read-only audit of the branch diff), with
fixes landed as commits 6-9:

- Restored session that opens no tabs left a zero-tab state without the
  welcome page (`restoreSessionOrNew` fell through to the activate-index
  path) - FIXED in `da7e087` with the `coll.tabs.length === 0` guard.
- Three copies of the basename expression (`src/tree.ts` private,
  `src/welcome.ts` as planned, plus `fileName` in `src/document.ts` doing
  the same split) - FIXED in `2d66b2c`: one exported `basename()` in
  `src/document.ts`, `src/tree.ts`'s copy removed.
- The changelog quick-actions list was missing "Open File" - FIXED in
  `23af198`.
- doc-standardizer findings: the spec and plan artifacts as drafted
  contained em dashes (U+2014), banned in staged markdown by the tracked
  pre-commit hook (P1); they were replaced with hyphens before the
  bootstrap commit `bad578d`. PASS on artifact layout, AGENTS.md accuracy,
  and README freshness at close-out.
- code-standardizer finding, REMAINS as a recommendation: no TypeScript
  lint/format toolchain in the repo. Pre-existing (already tracked in
  `.agents/todolist.md` since the v0.4.0 release findings), repo-wide, and
  adopting prettier here would rewrite 52 existing files; out of scope for
  this branch, deferred (see ponytail: deferrals).
- Reviewers re-ran the full verification suite on the final tree; the
  numbers match the close-out re-runs below. A reviewer also independently
  reconstructed the pre-sweep typecheck state and confirmed all 25
  diagnostics (see Verifier output).

## Documentation updates

- `README.md`: Task 3 (`a2805a0`) added the welcome bullet to the Features
  list. Freshness check of the whole README against the branch diff at this
  close-out: every path reference exists (`LICENSE`, the
  [skills repo](https://github.com/RubenVanDerVeen/skills) links are
  external), the Development commands trace against the current code
  (`npm test` = `vitest run --passWithNoTests`, re-run green below;
  `npm run tauri dev`/`build` via the `"tauri": "tauri"` script;
  `cd src-tauri && cargo test`, re-run green below), the feature bullets
  match the shipped behavior, and the branch changed nothing else in the
  file. No edits needed.
- `AGENTS.md`: the Components table gained the "Welcome page |
  `src/welcome.ts` | Empty-state welcome screen shown when no tabs are
  open" row (`a2805a0`); verified accurate. The "Last release: `v0.16.0` -
  2026-12-16" line is untouched and correct: no release cut happened on
  this branch.
- `CHANGELOG.md`: the `### Added` entry under `## [Unreleased]`
  (`a2805a0`, wording corrected in `23af198`) matches the plan's wording.
  The section stays undated: no `## [0.17.0]` heading, no link ref, per the
  deliberate-release policy.
- `docs/artifacts/choices/`: six new decision records plus their `index.md`
  rows (this commit):
  `2026-12-16-welcome-zero-tab-state-decision.md`,
  `2026-12-16-welcome-css-visibility-decision.md`,
  `2026-12-16-welcome-recents-list-decision.md`,
  `2026-12-16-welcome-session-clear-decision.md`,
  `2026-12-16-welcome-chrome-reset-decision.md`, and
  `2026-12-16-shared-basename-helper-decision.md`. Nothing superseded: no
  existing entry covers tabs, session persistence, or the empty state; the
  recent-folders and shared-control-chrome entries are cited by the new
  records, not contradicted, so no status line was flipped.
- Catalog sweep per the AGENTS.md "Adding features, modules, or components"
  rule:
  - `src-tauri/src/main.rs`: no new Tauri command was added; the welcome
    page is frontend-only and reuses existing commands. No change needed
    (verified: zero diff on the branch).
  - `src/fileio.ts`: no new IPC wrapper. No change needed (zero diff).
  - `src-tauri/tauri.conf.json`: version line only; no file-association or
    bundle change.
  - `src-tauri/capabilities/default.json`: no new permissions. No change
    needed (zero diff).
  - `package.json` / `src-tauri/Cargo.toml`: version lines only; no
    dependency changes (`package-lock.json` shows two changed version
    lines, nothing else).
  - `index.html`: the `#welcome` markup landed in Task 1.
  - `src/styles.css`: welcome layout landed in Task 1; the action buttons
    use the shared `.btn` / `.btn.primary` classes, no one-off button CSS.
  - `README.md`, `CHANGELOG.md`, AGENTS.md Components table: updated by
    Task 3 and verified fresh at close-out.
  This repo keeps no skills, agents, or commands catalogs and has no
  `opencode-install.md` or `external-skills.md`; nothing to update.
- No PR description written and no PR: single-author repo, close-out
  commits land on the feature branch, nothing pushed.

## Verifier output

All green. The three commands were re-run on the final tree at this
close-out (in addition to the reviewer runs):

- `npx tsc --noEmit`: exit 0, no output.
- `npm test`: 34 test files passed, 257 passed | 1 skipped (258 total),
  exit 0. Includes the 9 new welcome tests, the 8 tree tests, and the 2 new
  `clearSession` tests (`session.test.ts` now runs 12 tests).
- `cd src-tauri && cargo test`: 45 passed, 0 failed, 0 ignored (Rust code
  untouched; only the `[package].version` field and the lock entry
  changed).
- Version agreement (verified at this close-out, unchanged):
  `src-tauri/tauri.conf.json`, `package.json`, `src-tauri/Cargo.toml`, the
  `klad` entry in `src-tauri/Cargo.lock`, and both version lines in
  `package-lock.json` all read `0.17.0`.

Pre-sweep diagnostics (Task 2 step 6): the plan predicted "14 errors"; the
actual count after making `activeTab()` total was 25 diagnostics, all
activeTab()-derived: 11x TS2532 ("Object is possibly 'undefined'") on
direct `activeTab().view` chains and 14x TS18048 ("'t' is possibly
'undefined'") on `const t = activeTab()` bindings. The plan counted
call-site lines; `tsc` reports one diagnostic per usage of the possibly
undefined value. A reviewer independently reconstructed the pre-sweep state
and confirmed all 25; every diagnostic disappeared after the guard sweep.

## Plan deviations and defaults taken

None contradict the design. All were behavior-neutral or plan-conformant:

1. The plan was written against version 0.16.0, but the branch point tree
   was at 0.16.1; the plan's target 0.17.0 was kept (0.16.1 -> 0.17.0 is
   still a minor bump, and the plan's exact-spot instructions matched the
   real version lines).
2. The plan's "exactly 14 tsc errors" expectation (Task 2 step 6) was read
   as 14 activeTab() call-site lines; the real pre-sweep diagnostic count
   was 25, all from the same root cause (see Verifier output). The gate
   "every error is an activeTab() call site" held.
3. The statusbar reset on entering the welcome state uses `newDoc()`'s
   encoding/EOL values rather than blank labels, because the statusbar
   appends unknown encoding labels as a stray `<option>` in the dropdown.
   This was folded into the plan by the lean-plan gate review; the run
   confirms it landed as written.
4. The spec and plan as drafted contained em-dash characters; the tracked
   pre-commit hook bans them in markdown. They were replaced with hyphens
   before the artifacts were committed (`bad578d`), no wording changes.
5. `package-lock.json` was not rewritten by Task 3's `cargo test` (it only
   touches the Rust lockfile); the npm lockfile was synced separately in
   `0349025` via `npm install --package-lock-only`, two version lines only.

## Skills loaded

- Plan execution: executor dispatches for Tasks 1-3 (module, wiring, docs).
- Structure phase: doc-standardizer and code-standardizer (read-only
  post-plan audits of the branch diff; findings above).
- Reviewers re-ran the verification suite on the final tree.
- Close-out: documenter (this report, six decision records, six index
  rows); project-standardization (rubens-project-standardization)
  references for the report and decision-record templates.
- No PR description written: no PR for this branch per instruction.

## ponytail: deferrals

- None introduced by the implementers: no new IPC surface, no new
  dependencies, no new dialogs, no Rust work; the welcome page reuses
  `loadRecentFolders`, `switchToRecentFolder`, the shared `.btn` classes,
  and the static-markup pattern.
- TypeScript lint/format toolchain (prettier + eslint): deliberately not
  added. Pre-existing repo-wide gap, already tracked in
  `.agents/todolist.md` (code-standardizer finding from the v0.4.0
  release); adopting it on this branch would rewrite 52 existing files.
  Carried forward as a recommendation for a separate
  project-standardization change.
- Nothing else deferred.

## Unverified items / left for the user

Runtime behavior in the packaged Tauri app was not exercised: this repo has
no Tauri GUI harness, and `src/main.ts` wiring is gated by the typecheck
plus the smoke list (the established pattern; main.ts is not unit-tested).
Needs a manual `npm run tauri dev` pass with the plan's smoke list:

1. Fresh profile (no `klad-session`) -> welcome page, tab bar shows only
   `+`, title "Klad".
2. Close the only tab -> welcome (no untitled auto-create).
3. Open Folder from welcome -> sidebar tree appears beside the welcome
   page.
4. Click a file in the tree -> tab opens, welcome disappears.
5. New Note / Open File -> tab opens, welcome disappears.
6. Ctrl+W / Ctrl+F / Ctrl+G / Ctrl+J / Ctrl+S on welcome -> no-ops, no
   console errors.
7. View > Preview checked on welcome -> reverts, pane stays hidden.
8. Quit after closing all tabs -> relaunch shows welcome.
9. Cycle themes -> welcome re-colors.
10. Recent folder row on a deleted folder -> statusbar flash, row pruned.

Residual risk until that pass runs: the zero-tab guard sweep and the
restored-empty-session guard (`da7e087`) are verified only by the compiler
and the session/welcome unit tests; the menu-neutralization behavior
(preview checkmark revert, statusbar reset) is smoke-list-only.

The release cut itself (user-invoked, deliberately not done here): rename
`[Unreleased]` to `## [0.17.0] - <date>`, add the link ref, commit as
`chore(release): v0.17.0`, tag `v0.17.0`, publish the GitHub release. No
tag, no push in this dispatch.

## Dispatch Log

| Task | Dispatch | Notes |
|------|----------|-------|
| Task 1 (welcome module, markup, styles, tests) | executor | commit `21a6783` |
| Task 2 (zero-tab state in main.ts, wiring + compiler-driven guard sweep) | executor | commit `e759a11` |
| Task 3 (docs, catalogs, version bump) | executor | commits `a2805a0` + `c64e366` (docs, then version) |
| Structure phase | doc-standardizer, code-standardizer | read-only audits of the branch diff; em-dash fix applied pre-commit; restore guard, basename dedup, changelog wording fixed as commits 6-8; lint toolchain finding deferred |
| Lockfile sync | executor | commit `0349025` (`npm install --package-lock-only`) |
| Verification | reviewers | full suite re-run on the final tree; pre-sweep state independently reconstructed (25/25 diagnostics confirmed) |
| Close-out | documenter (this dispatch) | report, six decision records, six index rows; no bump, no release cut, no tag, no push |

Second attempts: none. Oracle escalations: none. Self-implementations by
the orchestrator: none.

## Choices (candidate ledger)

Six new decision records (one index row each in
`docs/artifacts/choices/index.md`). Candidate-by-candidate disposition
(numbered per the run's choice list):

| # | Candidate | Disposition |
|---|-----------|-------------|
| 1 | Zero-tab is a legal state guarded by the compiler: `activeTab()` made total and every call site guarded, instead of an overlay over an auto-created untitled tab | Recorded in welcome-zero-tab-state |
| 2 | Welcome visibility is pure CSS (`#editor:has(+ #welcome:not([hidden]))`); `welcome.ts` never touches `#editor` | Recorded in welcome-css-visibility |
| 3 | Recent-folders list renders from `loadRecentFolders()` on every show, with a muted "No recent folders" empty-state line rather than a hidden section | Recorded in welcome-recents-list |
| 4 | A recent-folder row click reuses the existing `switchToRecentFolder` flow (lazy validation, prune + flashStatus) rather than adding a new validation path | Recorded in welcome-recents-list |
| 5 | Entering the welcome state clears the saved session key (`clearSession` in `src/session.ts`), so relaunch lands on the welcome page | Recorded in welcome-session-clear |
| 6 | The window title becomes plain "Klad" and the statusbar is reset to `newDoc()`'s fresh-boot encoding/EOL/cursor values | Recorded in welcome-chrome-reset |
| 7 | The preview pane is hidden and the preview menu item unchecked on entering the welcome state | Recorded in welcome-chrome-reset |
| 8 | A restored session in which every file failed to open lands on the welcome state (guard added after structure review) | Recorded in welcome-zero-tab-state |
| 9 | A shared `basename()` helper lives in `src/document.ts` using tree.ts's exact prior expression; tree.ts's private copy was removed | Recorded in shared-basename-helper |
| 10 | Version bump is a minor 0.16.x -> 0.17.0 on the canonical source with syncs; the dated changelog heading, tag, and GitHub release stay with the user-invoked release cut | Disqualified: policy-conformant minor bump under the standing AGENTS.md Versioning rule; carried by commits `c64e366`/`0349025`, the five version files, and `CHANGELOG.md` `[Unreleased]`, not by the choices registry |
| 11 | `package-lock.json` was synced to 0.17.0 (`npm install --package-lock-only`, two version lines only, no dependency churn) | Disqualified: mechanical lockfile sync, constrains nothing |
| 12 | Em dashes were removed from the spec and plan artifacts to satisfy the repo pre-commit P1 rule | Disqualified: hook compliance, no meaning change; documented under Plan deviations |
| 13 | No TypeScript lint/format toolchain was added: the code-standardizer's finding is pre-existing and adopting prettier would rewrite 52 existing files | Disqualified: non-adoption of a pre-existing recommendation already tracked in `.agents/todolist.md`; a deferral, not a decision (see ponytail: deferrals) |
| 14 | The plan's "14 tsc errors" figure was interpreted as 14 activeTab() call-site lines; the actual pre-sweep diagnostic count was 25, all activeTab()-derived | Disqualified: plan-metric reconciliation, constrains nothing |

Spec-level rejected approaches (overlay over an auto-created untitled tab;
welcome on fresh start only; recent files list; dynamically disabled menu
items) are enumerated in welcome-zero-tab-state and welcome-recents-list.
Supersessions: none - no existing `docs/artifacts/choices/` entry covers
tabs, session persistence, or the empty state, so no status line was
flipped. No candidate was silently skipped; every skip above is a named
disqualification.
