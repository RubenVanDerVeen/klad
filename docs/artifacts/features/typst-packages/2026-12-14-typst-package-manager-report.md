# Typst local package manager: execution report

- Date: 2026-12-14
- Branch: `feat/typst-packages` (cut from `main` at `8493817`, ten commits)
- Status: **DONE** (all automated verification green on both sides; the optional GUI smoke was not run in this headless environment, see Unverified items)
- Spec: [2026-12-14-typst-package-manager-design.md](2026-12-14-typst-package-manager-design.md)
- Plan: [2026-12-14-typst-package-manager-plan.md](2026-12-14-typst-package-manager-plan.md)

## Summary

Klad gains a local Typst package manager. Five new Tauri commands in
`src-tauri/src/pkg_cmds.rs` (`list_packages`, `add_package`, `pull_package`,
`pull_all_packages`, `remove_package`) operate on the same Typst data dir that
`typst-kit`'s `FsPackages::system_data()` resolves for compilation, so anything
installed is picked up by the next preview compile with no compiler changes and
no cache invalidation. `add_package` shells out to the `git` binary, clones into
a unique temp dir, derives the install path from the repository's `typst.toml`
(`[package]` name/version, hand-parsed, no new `toml` dependency), and moves the
clone under `<data>/<namespace>/<name>/<version>`; the origin URL is read back
from `.git/config`, so listing works even without git on PATH. The frontend adds
typed IPC wrappers in `src/fileio.ts` and a native DOM dialog (`src/packages.ts`
+ markup in `index.html` + styles) opened from File → Typst packages…, with the
status line as the error surface, client-side namespace validation, a two-step
remove confirm, and a Typst preview recompile after every mutating action. All
five commands are feature-gated with lite-build stubs returning the
`typst-preview-unavailable` marker (shared with `typst_compile.rs`). Zero new
dependencies (no `toml`, no `git2`, no plugins), no capability or
file-association changes.

## Branch and commits

| SHA | Type | Scope | Subject |
|---|---|---|---|
| `407d5eb` | docs | typst | add Typst package manager design and plan (bootstrap; U+2014 em-dashes stripped from plan/spec for the tracked pre-commit hook) |
| `1af1480` | feat | typst | add local package manager backend commands (Task 1) |
| `c17fb51` | feat | typst | add package manager IPC wrappers (Task 2) |
| `02d7565` | feat | typst | add Typst packages dialog (Task 3) |
| `3113ce4` | docs | typst | document the Typst package manager (Task 4) |
| `1619d0a` | chore | repo | apply structure-review quick fixes |
| `46ac182` | docs | choices | record typst package manager scope decision (close-out docs commit) |
| `0d44ef8` | docs | reports | add execution report for typst-package-manager (close-out docs commit) |
| `810f2ba` | docs | readme | surface the Typst package manager in the feature summary (close-out docs commit) |
| (this commit) | docs | reports | docs(reports): list close-out commits in typst-package-manager report (report-count correction, close-out docs commit) |

Branch base: `main` (`8493817`). Linear history, one commit per plan task. Task
3 and Task 4 were amended in place after reviewer findings (no fix-up commits).
The close-out docs commits (this report, one decision record, README refresh)
land after `1619d0a`.

## Files changed (diff stats, `main..feat/typst-packages` at close-out)

```
 .githooks/pre-commit                               |   41 +-
 AGENTS.md                                          |   13 +
 CHANGELOG.md                                       |    6 +
 README.md                                          |   15 +
 ...-14-typst-package-manager-git-shell-decision.md |   20 +
 docs/artifacts/choices/index.md                    |    1 +
 .../2026-12-14-typst-package-manager-design.md     |  174 +++
 .../2026-12-14-typst-package-manager-plan.md       |  1624 +++
 index.html                                         |   17 +
 src-tauri/src/main.rs                              |    8 +-
 src-tauri/src/pkg_cmds.rs                          |  877 +++++++++++
 src/__tests__/packages.test.ts                     |  243 +++
 src/fileio.ts                                      |   44 +
 src/main.ts                                        |    7 +
 src/menu.ts                                        |   2 +
 src/packages.ts                                    |  205 +++
 src/preview.ts                                     |    2 +-
 src/styles.css                                     |   50 +
 18 files changed, 3343 insertions(+), 6 deletions(-)
```

(`src/__tests__/packages.test.ts` grew past the plan's draft via the two
stale-status regression tests from the Task 3 review cycle; final count 243
lines.)

Scope discipline confirmed: `src-tauri/tauri.conf.json`,
`src-tauri/capabilities/default.json`, `package.json`, `src-tauri/Cargo.toml`,
and `src-tauri/Cargo.lock` are untouched, exactly the spec's "unchanged" catalog
column (no new dependencies, permissions, or file associations).

## Per-task status

| Task | Commit | Dispatcher chain | Outcome |
|---|---|---|---|
| T1: backend package commands (`pkg_cmds.rs`, `main.rs`) | `1af1480` | executor + reviewer | **PASS** |
| T2: IPC wrappers (`fileio.ts`) | `c17fb51` | executor + reviewer | **PASS** |
| T3: packages dialog + tests | `02d7565` | executor + reviewer (1 finding: stale status survived a dialog close/reopen; executor fixed it and added 2 regression tests, amended; re-check) | **PASS** |
| T4: docs and catalogs | `3113ce4` | executor + reviewer (2 findings: "accepted" status inconsistent with the 19 "active" index rows, and a README sentence understating the recompile behavior; executor fixed both, amended; re-check) | **PASS** |
| Structure-review quick fixes | `1619d0a` | doc-standardizer + code-standardizer + executor + reviewer re-check | **PASS** |

## Deviations from the plan (executor defaults, all reviewer-approved)

The plan's inline code did not compile or self-agree as written; each fix was
minimal:

1. `DirEntry` iteration: the plan's `.ok().into_iter().flatten()` yields
   `Result<DirEntry>`; an extra `.flatten()` was needed.
2. `Manifest` struct gained `#[derive(Debug)]` because the plan's tests unwrap
   the parsed manifest.
3. Test git runner: the plan's closure captured a mutable `Vec` (`FnMut`),
   incompatible with the `&RunGitFn` (`dyn Fn`) seam; the test now shares an
   `Rc<RefCell<Vec<_>>>`.
4. Test fixtures: two plan fixtures nested `typst.toml` three levels deep,
   contradicting the root-manifest rule; they were moved to the repository root.
5. clippy: `map_or(true, ..)` replaced with `is_none_or(..)`.
6. Lite-build stubs share `TYPST_UNAVAILABLE` from `typst_compile.rs` (one
   marker per side, per the feature-gate decision).
7. Dialog status handling: `reload()` no longer clears the status line
   (otherwise it wiped the action's own message; the plan's own tests
   contradicted the plan's code); `hooks.onPackagesChanged()` fires before the
   table refresh; the test mock forwards only passed args so
   `toHaveBeenCalledWith("list_packages")` matches. The follow-up reviewer
   finding (stale status on reopen) was fixed by resetting the status on open
   plus two regression tests.
8. Choices vocabulary: the decision record and its index row use "active"
   (house convention, 19 sibling rows), not the plan draft's "accepted".

## Standardization review

- **doc-standardizer: PASS** with one recommendation: the feature folder
  `docs/artifacts/features/typst-packages/` now holds both the 2026-09-26
  "Typst Package Support" artifacts (preview package resolution) and this run's
  "typst local package manager" design/plan/report. Kept as one folder per
  feature area, as the plan intends; recorded here as a deferred recommendation
  (see Unverified items).
- **code-standardizer: quick-fixes applied in `1619d0a`:**

| # | Finding | Disposition |
|---|---|---|
| QF-1 | `pkg_cmds.rs` was the only unformatted Rust file | **Fixed**: `cargo fmt` applied |
| QF-2 | Tauri commands and lite stubs had no rustdoc | **Fixed**: `///` docs matching `typst_compile.rs` |
| QF-3 | Best-effort temp-dir cleanup unmarked | **Fixed**: `// ponytail:` comment at `pkg_cmds.rs:347` |
| QF-4 | No scoped code checks in the pre-commit hook | **Fixed**: R1 (`cargo fmt --check` when `src-tauri` Rust sources are staged) + T1 (`npx tsc --noEmit` when `src/**/*.ts` are staged); existing P1..P7 doc checks untouched |
| QF-5 | `AGENTS.md` had no Architecture section | **Fixed**: `src/` → `src/fileio.ts` → `src-tauri/src/` layering added |

  A stale self-description in `.githooks/pre-commit`'s header comment was
  corrected in the same amend (the hook now runs whole-tree checks).

- **code-standardizer items deferred with reasons:**

| Item | Reason for deferral |
|---|---|
| ESLint/Prettier setup | Needs a repo-wide formatting baseline plus new devDependencies and lockfile churn; a repo-wide decision outside this plan |
| `rust-toolchain.toml` | CI pins `dtolnay/rust-toolchain@stable`; a pinned file would diverge local from CI |
| `pkg_cmds.rs` at 877 lines over the ~400-line ceiling | Recommendation only; `typst_compile.rs` is 964 lines; extract the git helpers into `pkg_git.rs` only if the file grows further |

## Documentation updates

| Catalog / doc | Change | Commit |
|---|---|---|
| `src-tauri/src/main.rs` | `mod pkg_cmds;` + registration of the five commands | `1af1480` |
| `src/fileio.ts` | Five typed IPC wrappers + `PackageInfo` / `PullResult` | `c17fb51` |
| `index.html` | `packageDialog` markup | `02d7565` |
| `src/packages.ts` (new) | Dialog controller module | `02d7565` |
| `src/styles.css` | Dialog styles | `02d7565` |
| `src/menu.ts`, `src/main.ts` | File-menu item + action wiring | `02d7565` |
| `src/preview.ts` | `TYPST_UNAVAILABLE_MARKER` exported for the dialog | `02d7565` |
| `README.md` | "## Typst packages" feature section | `3113ce4` |
| `CHANGELOG.md` | `[Unreleased]` → `### Added` entry | `3113ce4` |
| `AGENTS.md` | Components-table row for the package manager; Architecture section | `3113ce4`, `1619d0a` |
| `docs/artifacts/choices/` | git-shell decision + index row; scope decision + index row | `3113ce4`; this close-out |
| This report | **Created** | this close-out |

Deliberately unchanged (verified): `src-tauri/tauri.conf.json`,
`src-tauri/capabilities/default.json`, `package.json`, `src-tauri/Cargo.toml`
(no new dependencies, permissions, or file associations, per the spec).

**README freshness check (this close-out):** every path and command reference in
`README.md` traced against the branch and still true (install, dev, test, build
commands unchanged and working; the "## Typst packages" section matches the
shipped behavior). Two small freshness fixes applied: the Features bullet list
now names the package manager, and the "### Packages" subsection of the Typst
preview docs cross-links the manager section. `AGENTS.md` and `CHANGELOG.md`
re-read against the diff: accurate, no edits needed.

**Versioning: no bump (deliberate).** Per the plan's versioning note and
AGENTS.md, release cutting is deliberate; `src-tauri/tauri.conf.json`,
`package.json`, and `src-tauri/Cargo.toml` stay at 0.12.0 and `[Unreleased]`
keeps its entry. The branch's `feat` commits classify minor, so the expected
bump for this feature is **0.12.0 → 0.13.0**, applied at the next deliberate
release cut. No release-notes file was written and no tag was created.

## Verifier output (final, orchestrator-run)

| Check | Command | Result |
|---|---|---|
| Backend tests | `cd src-tauri && cargo test` | **41 passed, 0 failed** (includes `pkg_cmds::tests::real_git_add_and_pull_round_trip`, which ran its logic because git is on PATH) |
| Lite build | `cd src-tauri && cargo check --no-default-features` | clean (stub commands compile) |
| Frontend tests | `npm test` | **29 files, 208 tests passed** |
| Frontend build | `npm run build` (`tsc && vite build`) | built ok, no type errors |
| Lint | `cd src-tauri && cargo clippy --all-targets -- -D warnings` | clean |
| Format | `cd src-tauri && cargo fmt --all -- --check` | clean |
| History | `git log --oneline main..feat/typst-packages` | the 10 commits above |

## Skills loaded

executing-plans (orchestration), project-standardization (artifact layout,
catalog rules, versioning policy), code-standardization (post-plan code
structure audit), ponytail (deferral markers), verification-before-completion
(verifier gate before any success claim). `pr-description` and
`release-description` intentionally not loaded: this run produces no PR body and
cuts no release.

## `ponytail:` deferrals

New markers introduced by this branch (run `/ponytail-debt` to harvest):

1. `src-tauri/src/pkg_cmds.rs:347` - best-effort temp-dir cleanup after a failed
   add; a failure only leaves a stray temp dir, nothing worse.
2. `.githooks/pre-commit:5,113` - the P1..P7 doc checks are grep-only over
   staged content and the R1/T1 code checks validate the whole tree for the
   staged area; the path-list word-split ceiling and the cargo/node-on-PATH
   assumption are documented in the hook header.

## Unverified items

- **Optional GUI smoke (plan Task 3 Step 8):** `npm run tauri dev` + File →
  Typst packages… was not run (headless environment, no display). The plan marks
  it optional; the jsdom dialog suite (208 frontend tests) covers the dialog
  wiring, and the real-git Rust round-trip ran its logic.
- **Deferred standardization recommendations:** ESLint/Prettier setup,
  `rust-toolchain.toml`, and the `pkg_cmds.rs` module split (see Standardization
  review for reasons); each belongs to a separate repo-wide pass.
- **doc-standardizer folder recommendation:** the shared
  `typst-packages` folder holding the 2026-09-26 and 2026-12-14 runs; kept as
  one folder per feature area per the plan, revisit only if a third run makes
  the folder hard to navigate.

## Dispatch Log

- Task 1: dispatched executor + reviewer (reviewer PASS).
- Task 2: dispatched executor + reviewer (PASS).
- Task 3: dispatched executor + reviewer (reviewer found 1 issue: stale status
  survived a dialog close/reopen; executor fixed it and amended the commit;
  reviewer re-check PASS).
- Task 4: dispatched executor + reviewer (reviewer found 2 issues: the
  "accepted" status inconsistent with the 19 "active" rows, and a README
  sentence that understated the recompile behavior; executor fixed both and
  amended; reviewer re-check PASS).
- Structure review: doc-standardizer + code-standardizer dispatched, then one
  executor for the quick-fix batch + reviewer re-check PASS (`1619d0a`).
- Plan/spec em-dash fix: dispatched executor (quick-fix brief, folded into
  `407d5eb`).
- Documenter: this report, one decision record, and the README freshness pass.

## Choices

Candidate ledger for the run material (orchestrator's list, the spec's rejected
approaches, executor default-notes); default is to record, and every skip carries
a named disqualification:

| # | Candidate | Disposition |
|---|---|---|
| 1 | Shell out to the `git` binary (vs `git2`, vs `tauri-plugin-shell`) | **Already recorded** as `2026-12-14-typst-package-manager-git-shell-decision.md` (created in `3113ce4`); no duplicate written |
| 2 | Install path derived from the repo's `typst.toml`, hand-parsed, no new `toml` dependency | Already covered by the git-shell entry's Decision text |
| 3 | Packages live in `FsPackages::system_data()`, one source of truth with compilation | Already covered by the git-shell entry's Decision text |
| 4 | Action set fixed at list / add / pull / pull all / remove; no version pinning, no universe browsing | **Recorded** as `2026-12-14-typst-package-manager-scope-decision.md` (new, this close-out, with its index row) |
| 5 | Native DOM dialog from File → Typst packages…, added once at menu setup | Not recorded: applies standing conventions (AGENTS.md native-DOM rule, 2026-12-14-recent-folders-mru-decision); no new fork |
| 6 | Namespace defaults to `local`, validated client-side against `[a-z0-9_-]+` | Not recorded: implementation detail documented in spec and README; constrains nothing |
| 7 | Remove is a two-step confirm with a 3 s reset | Not recorded: UI detail; constrains nothing |
| 8 | All five commands feature-gated with lite stubs returning the unavailable marker | Not recorded: application of `2026-12-14-typst-cargo-feature-gate-decision.md` |
| 9 | Wire DTOs use snake_case fields verbatim | Not recorded: application of `2026-12-12-typst-wire-page-sizes-decision.md` |
| 10 | Package manager rows in AGENTS.md catalogs; git shell-out in the choices registry | Not recorded: catalog bookkeeping, constrains nothing |
| 11 | No version bump during execution; expected minor 0.12.0 → 0.13.0 at the release cut | Not recorded: standing AGENTS.md Versioning policy, restated in the plan header and in this report |
| 12 | One commit per plan task; Task 3/4 amended after reviewer findings | Not recorded: plan-convention workflow, constrains nothing |

Executor-default candidates (Deviation 1-8 above), each disqualified as routine
implementation trivia (compile fixes, test-seam corrections, house vocabulary):
no new forks, nothing a future agent could wrongly undo. The one default with
durable shape (lite stubs sharing the marker, Deviation 6) is the existing
feature-gate decision applied, covered by entry 8.

Registry state after this close-out: 20 rows in
`docs/artifacts/choices/index.md`; this run added the git-shell entry (Task 4)
and the scope entry (this close-out). No supersessions: no prior decision was
contradicted.
