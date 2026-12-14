# Report: Recent Folders

Spec: `2026-12-14-recent-folders-design.md`
Plan: `2026-12-14-recent-folders-plan.md`
Branch: `feat/recent-folders`, cut from `main`. Date: 2026-12-14.

## Summary

The File menu gained a "Recent Folders" submenu listing the 10 most
recently opened workspace folders, most recent first. Picking an entry
switches the workspace to that folder without a file dialog, with the same
effects as `File > Open Folder...` (tree re-render, sidebar shown and its
menu item checked, Typst provider refreshed; open tabs and dirty buffers
untouched). Opening a folder via `Open Folder...` records it (dedupe,
move to front, cap 10, persist). Picking a folder that no longer exists
prunes it from the list and shows a transient 4 s status-bar note
(`Folder no longer exists: <path>`). Picking the current workspace root is
a no-op. The list persists across restarts; boot restore is unchanged and
`klad-workspace` stays canonical for it.

Four components, exactly as the spec split them:

- **Storage** - `src/recents.ts` (new): MRU list in a dedicated
  `klad-recent-folders` localStorage key, shape `{ "folders": string[] }`,
  shape-checked parse with cap-on-parse, best-effort persistence, never
  throws (the per-module discipline of `workspace.ts`/`settings.ts`).
- **Status bar** - `src/statusbar.ts` gained an `#sb-msg` slot as the
  first child of the `initStatusBar()` template (not in `index.html`,
  whose statusbar div stays empty) plus `flashStatus(message)` with a 4 s
  auto-clear and timer reset on repeat calls; `src/styles.css` styles the
  slot (ellipsis, muted opacity, flex-shrink).
- **Menu** - `src/menu.ts` gained a "Recent Folders" `Submenu` after the
  `closeFolder` item, a `recentsMenu` field on `MenuHandles`, and
  `syncRecentFolders(sub, folders, onPick)`, which rebuilds the submenu's
  items wholesale (Tauri 2.11.1 bakes actions at construction, no
  `setAction`, no hide/show, no removeAll). The app menu is still built
  and `setAsAppMenu`-ed exactly once.
- **Wiring** - `src/main.ts`: the old `openFolder` body was extracted
  into `applyWorkspaceRoot(dir)`; `openFolder` records and re-syncs;
  `switchToRecentFolder(dir)` probes existence via the existing `listDir`
  (the `list_dir` IPC), prunes + flashes on miss, and applies + records on
  hit; local `syncRecents(folders)` no-ops without `menuHandles`; the
  startup fill `await syncRecents(loadRecentFolders())` runs right after
  `setupMenu`.

Frontend-only: no Rust source change, no new Tauri command, no new
capability, no new dependency, no `index.html` change.

Version: 0.11.0 -> 0.12.0 (minor; new user-visible feature) was applied
by plan Task 5 in `de5ec97` (`chore(version): bump to 0.12.0`) across the
canonical source `src-tauri/tauri.conf.json`, the sync targets
`package.json` and `src-tauri/Cargo.toml`, and the `klad` entry in
`src-tauri/Cargo.lock`. This close-out *verified* all four agree at
0.12.0 and added no bump. The CHANGELOG entry stays under
`[Unreleased]`: no dated heading, no `0.12.0` link ref, no tag, no push.
Release cutting is deliberate and user-invoked per AGENTS.md.

## Branch and commits

| Hash | Subject |
|------|---------|
| `fab63a2` | docs: add recent folders design and implementation plan |
| `9beb462` | feat(recents): add recent-folders storage module |
| `21f5291` | feat(statusbar): add transient flashStatus message |
| `70acfd9` | feat(menu): add Recent Folders submenu with syncRecentFolders |
| `cb93a44` | feat(workspace): record and switch recent folders from the File menu |
| `5847920` | docs: document recent folders feature |
| `de5ec97` | chore(version): bump to 0.12.0 |
| `faa289b` | refactor: align recents doc comment and statusbar timer placement |
| (this commit) | docs: add recent folders execution report and decision record |

Task-by-task outcome: Tasks 1-5 each landed executor PASS + reviewer
PASS on the first attempt; no task needed a second attempt and no oracle
escalation occurred. Task 5 produced two commits per its plan Step 6
(docs, then version). The quick-fix commit `faa289b` (two accepted
code-standardizer findings) also passed reviewer review. No commit was
rewritten during close-out.

## Files changed

Diff stat vs `main` (before this close-out commit): 16 files,
+1007/-11.

Per commit (numstat, insertions/deletions as landed):

- `fab63a2` (2 files, +736): design (+137) and plan (+599) committed to
  the feature folder.
- `9beb462` (2 files, +140): `src/recents.ts` (+60), new
  `src/__tests__/recents.test.ts` (+80).
- `21f5291` (3 files, +63): `src/statusbar.ts` (+15: `#sb-msg` slot,
  `flashStatus`), new `src/__tests__/statusbar.test.ts` (+40),
  `src/styles.css` (+8: `#sb-msg`).
- `70acfd9` (1 file, +26/-1): `src/menu.ts` - `recentsMenu` submenu and
  `MenuHandles` field, `syncRecentFolders`.
- `cb93a44` (1 file, +32/-5): `src/main.ts` - `applyWorkspaceRoot`
  extraction, `switchToRecentFolder`, `syncRecents`, import extensions,
  startup fill.
- `5847920` (3 files, +6/-1): `README.md` (Recent Folders bullet),
  `CHANGELOG.md` (`[Unreleased]` -> `### Added` entry),
  `AGENTS.md` (Workspace row gains `src/recents.ts`).
- `de5ec97` (4 files, +4/-4): version lines only -
  `src-tauri/tauri.conf.json`, `package.json`, `src-tauri/Cargo.toml`,
  and the `klad` package entry in `src-tauri/Cargo.lock`.
- `faa289b` (2 files, +2/-2): TSDoc on `loadRecentFolders`
  (`src/recents.ts`), `flashTimer` moved into the top module-state block
  (`src/statusbar.ts`).
- this commit: this report (new), the decision record
  `docs/artifacts/choices/2026-12-14-recent-folders-mru-decision.md`
  (new), and one new row in `docs/artifacts/choices/index.md`.

No Rust source, Tauri command, capability, or dependency changes; the
only `src-tauri/` diffs are the version fields (verified line-by-line:
each of the four files shows exactly one changed line, `0.11.0` ->
`0.12.0`).

## Standardization review

- doc-standardizer: PASS on the artifact layout, AGENTS.md accuracy,
  README freshness, and Conventional Commits. Two findings, both
  REJECTED as out of scope (release cut is user-invoked per AGENTS.md;
  the plan's Task 5 explicitly forbids date-stamping):
  1. Rename `[Unreleased]` to a dated `## [0.12.0]` heading and add the
     link ref - not done; the section stays undated until the release
     cut.
  2. Reword `de5ec97` to `chore(release): v0.12.0` - not done; the
     subject stays `chore(version): bump to 0.12.0`. The
     `chore(release)` subject belongs to the user-invoked release cut.
- code-standardizer: PASS on naming, module placement, and test
  structure. Four findings:
  1. Add a Prettier + ESLint config - REJECTED, carried as a
     recommendation. The gap is repo-wide and pre-existing, and adding
     tooling means new devDependencies, out of scope for a feature
     branch (see ponytail: deferrals).
  2. Add a TSDoc to `loadRecentFolders` - FIXED in `faa289b`.
  3. Move `flashTimer` into the top module-state block in
     `src/statusbar.ts` - FIXED in `faa289b`.
  4. Add `src/__tests__/menu-recents.test.ts` with
     `vi.mock("@tauri-apps/api/menu")` - REJECTED, out of scope: the
     plan scopes menu wiring as untested by design (no `menu.ts` test
     precedent, no Tauri API mocks anywhere in the suite). Noted below
     as an optional future test.

## Documentation updates

- `README.md`: Task 5 (`5847920`) added the Recent Folders bullet;
  verified fresh at this close-out and not duplicated. The wording
  matches the shipped behavior (10 most recent, instant switch, prune +
  status-bar note); the bullet uses a hyphen where the plan's text had
  an em-dash, for the tracked pre-commit hook's markdown em-dash ban;
  wording is otherwise identical to the plan. Freshness check of the
  rest of the README against the branch diff: every path reference
  exists, the Development commands trace against the current code
  (`npm test` = `vitest run --passWithNoTests`, re-run green below), and
  the branch changed nothing else in the file. No edits needed.
- `AGENTS.md`: the component-table Workspace row now reads
  `src/workspace.ts`, `src/recents.ts`, `src/tree.ts` / "Folder root
  state, recent folders, sidebar file tree" (`5847920`); verified
  accurate. The pre-existing absence of a statusbar row in the component
  table is out of scope for this branch (`src/statusbar.ts` is not new
  to the repo). The "Last release: v0.11.0 - 2026-12-14" line is
  untouched and correct: no release cut happened on this branch.
- `CHANGELOG.md`: the `### Added` entry under `## [Unreleased]`
  (`5847920`) matches the plan's wording. The section stays undated, no
  `## [0.12.0]` heading, no link ref, per the deliberate-release policy.
- `docs/artifacts/choices/`: new decision entry
  `2026-12-14-recent-folders-mru-decision.md` plus its `index.md` row
  (this commit). Nothing superseded: no existing entry covers menus,
  recents, or history, so no status line was flipped.
- Catalog sweep per the AGENTS.md "Adding features, modules, or
  components" rule: `src-tauri/src/main.rs` untouched (no new command -
  the existence probe reuses `list_dir`), `src/fileio.ts` untouched (no
  new IPC wrapper), `src-tauri/tauri.conf.json` diff is the version line
  only (no association/bundle change), `src-tauri/capabilities/`
  untouched (no new permission), `package.json`/`src-tauri/Cargo.toml`
  diffs are version lines only (no new dependencies), `index.html`
  untouched (the statusbar DOM is TS-built). Every applicable catalog
  (README, CHANGELOG, AGENTS.md component table) was updated by Task 5
  and verified fresh at close-out. This repo keeps no skills, agents, or
  commands catalogs and has no `opencode-install.md` or
  `external-skills.md`; nothing to update.
- No PR description written and no PR: single-author repo, close-out
  commits land on the feature branch, nothing pushed.

## Verifier output

All green at plan close-out; the two cheap frontend commands were
re-run green on the current tree at this close-out before committing:

- `npx vitest run`: 28 test files, 198 tests passed, exit 0 - includes
  the 11 new recents tests and 4 new statusbar tests. Re-run at close-out:
  28 files / 198 tests, same result.
- `npm test` (script `vitest run --passWithNoTests`): 28 test files,
  198 tests passed.
- `npx tsc --noEmit`: exit 0, no output. Re-run at close-out: clean.
- `cd src-tauri && cargo test`: 29 passed, 0 failed, exit 0 (Rust code
  untouched; only the `[package].version` field and the lock entry
  changed).
- Version agreement (verified at this close-out, unchanged):
  `src-tauri/tauri.conf.json`, `package.json`, and
  `src-tauri/Cargo.toml` all read `0.12.0`; the `klad` package entry in
  `src-tauri/Cargo.lock` reads `0.12.0`; `grep -rn "0\.11\.0"` over the
  three version files returns no hits.

## Plan deviations and defaults taken

None contradict the design. All were behavior-neutral or
plan-conformant details the plan or the repo's hooks left open:

1. The spec and plan as written contained em-dash characters (U+2014);
   the tracked pre-commit hook bans them in markdown. They were
   mechanically replaced with a hyphen before the bootstrap commit
   (`fab63a2`), no wording changes.
2. The plan's README bullet for Task 5 contained an em-dash; the shipped
   README bullet uses a hyphen instead (hook compliance). Wording
   otherwise identical to the plan.
3. Task 4's startup fill `await syncRecents(loadRecentFolders());` was
   placed inside the existing menu-setup `try` block, immediately after
   `menuHandles = await setupMenu(...)` - the literal reading of the
   plan, and it avoids an unhandled top-level rejection if the fill
   fails.
4. The `./recents` import in `src/main.ts` was placed after the
   `./preview` import block to keep the diff minimal (that file's import
   order is already non-alphabetical).
5. `flashStatus` fires and forgets the async pick
   (`void switchToRecentFolder(dir)`), matching the existing
   `onOpenFolder: () => void openFolder()` style.

## Skills loaded

- Structure reviews: doc-standardizer, code-standardizer (post-plan
  read-only audits of the branch diff).
- Quick fixes: one executor + one reviewer for the two accepted
  code-standardizer findings (`faa289b`).
- Close-out: documenter (this report, decision entry, index row).
- project-standardization (rubens-project-standardization) references
  for the report and decision-record templates.
- No PR description written: no PR for this branch per instruction.

## ponytail: deferrals

- Formatter/linter stack (Prettier + ESLint): deliberately not added.
  The gap predates this branch and adding tooling means new
  devDependencies; carried forward as a recommendation for a separate
  project-standardization change.
- Menu-wiring test (`src/__tests__/menu-recents.test.ts` with
  `vi.mock("@tauri-apps/api/menu")`): deliberately not added; the plan
  scopes menu wiring as untested by design and the repo has no Tauri
  API mock precedent. Optional future test, listed under Unverified.
- Nothing else deferred: no new IPC surface, no new dependencies, no
  new dialogs, no Rust work; the existence probe reuses `list_dir`.

## Unverified items / left for the user

- Runtime behavior in the packaged Tauri app was not exercised in this
  headless environment. Needs a manual `npm run tauri dev` pass:
  1. The Recent Folders submenu renders natively after Close Folder,
     with the disabled "No recent folders" placeholder when empty.
  2. Opening a folder records it; the submenu updates without a menu
     rebuild (live mutation via remove/append).
  3. Picking a recent folder switches the sidebar tree and workspace
     root; open tabs and dirty buffers are untouched.
  4. Picking a missing folder prunes the entry and shows the 4 s
     status-bar note in `#sb-msg`.
  5. Restart: the submenu is filled from the persisted list, while boot
     restore still uses `klad-workspace` and does not record.
- `src/menu.ts` wiring has no automated test (by design; see above).
- The release cut itself (user-invoked, deliberately not done here):
  rename `[Unreleased]` to `## [0.12.0] - <date>`, add the link ref,
  commit as `chore(release): v0.12.0`, and tag `v0.12.0`. No tag, no
  push in this dispatch.

## Dispatch Log

| Task | Dispatch | Notes |
|------|----------|-------|
| Task 1 (storage module) | executor + reviewer | commit `9beb462`; PASS + PASS, first attempt |
| Task 2 (transient status message) | executor + reviewer | commit `21f5291`; PASS + PASS, first attempt |
| Task 3 (Recent Folders submenu) | executor + reviewer | commit `70acfd9`; PASS + PASS, first attempt |
| Task 4 (recording, switching, startup fill) | executor + reviewer | commit `cb93a44`; PASS + PASS, first attempt |
| Task 5 (docs + version bump) | executor + reviewer | commits `5847920` + `de5ec97` (two logical changes per plan Step 6); PASS + PASS, first attempt |
| Structure phase | doc-standardizer, code-standardizer | read-only audits of the branch diff; doc findings both rejected as out of scope, code findings 2 fixed / 2 rejected as out of scope |
| Quick fixes (TSDoc, flashTimer placement) | executor + reviewer | commit `faa289b`; reviewer PASS |
| Close-out | documenter (this dispatch) | report, decision entry, index row; no bump, no tag, no push |

Self-implementations by the orchestrator: none. Second attempts: none.
Oracle escalations: none.

## Choices (candidate ledger)

One new decision record:
`docs/artifacts/choices/2026-12-14-recent-folders-mru-decision.md`
(one row added to `docs/artifacts/choices/index.md`). It captures the
durable design decisions and cites the spec. Candidate-by-candidate
disposition:

| # | Candidate | Disposition |
|---|-----------|-------------|
| 1 | Separate `klad-recent-folders` localStorage key, shape `{ "folders": string[] }`, instead of extending `klad-workspace` | Recorded in the new decision entry (core storage choice; the `klad-workspace` extension alternative is rejected there) |
| 2 | Live submenu mutation: `syncRecentFolders` rebuilds items via `Submenu.items()`/`remove()`/`append()`, no second `setAsAppMenu` | Recorded in the new decision entry (menu-mutation choice; whole-menu rebuild and fixed-placeholder alternatives rejected there) |
| 3 | Prune-on-click with no eager validation (no fs watcher, no startup sweep) | Recorded in the new decision entry; cites `2026-09-30-workspace-tree-scope-decision.md` |
| 4 | Missing-folder feedback is a transient 4 s status-bar note (`#sb-msg` + `flashStatus`), not a modal dialog | Recorded in the new decision entry; modal alternative rejected there |
| 5 | Existence probe reuses the existing `list_dir` IPC through `listDir` - no new Tauri command, no tauri-plugin-fs, no capability change | Recorded in the new decision entry; cites `2026-09-30-workspace-arch-custom-commands-decision.md` |
| 6 | MRU semantics: cap 10, exact-match dedupe, move-to-front, verbatim absolute paths (no canonicalization) | Recorded in the new decision entry |
| 7 | Boot semantics unchanged: `klad-workspace` canonical for restore, boot restore does not record, closing a folder does not remove it from recents | Recorded in the new decision entry |
| 8 | Version bump to 0.12.0 in the plan's final task only, changelog entry left under `[Unreleased]` (no tag; release cutting deliberate) | Recorded in the new decision entry as the delivery note; the standing versioning policy itself lives in AGENTS.md and is cited there, not duplicated |

Spec-level rejected approaches (whole-menu rebuild, fixed placeholder
items, `klad-workspace` extension, modal feedback, eager validation,
manual list-management UI, new command / fs plugin, and the recent
files / canonicalization / i18n non-goals) are enumerated in the entry's
Alternatives rejected section. Supersessions: none - no existing
`docs/artifacts/choices/` entry covers menus, recents, or history, so
no status line was flipped. No candidate was skipped; there is no
disqualified entry to name.
