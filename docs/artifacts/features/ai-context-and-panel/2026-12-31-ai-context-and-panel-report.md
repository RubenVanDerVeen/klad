# AI context awareness + assistant panel relocation - Execution Report

- **Date:** 2026-12-31
- **Branch:** `feat/ai-context-panel` (cut from `main` = `07965dd`, linear history)
- **Status:** **DONE - frontend 46 test files / 353 tests passed, `npx tsc --noEmit` clean, Rust source untouched (`cargo test` not needed: no `src-tauri` source changes on the branch); manual app smoke outstanding (user-invoked, non-blocking)**
- **Spec:** [`2026-12-31-ai-context-and-panel-design.md`](2026-12-31-ai-context-and-panel-design.md)
- **Plan:** [`2026-12-31-ai-context-and-panel-plan.md`](2026-12-31-ai-context-and-panel-plan.md)

## Summary

Two user-visible changes shipped, both from the spec's problem list:

1. **The AI assistant now reaches the active file.** With a folder (workspace root) open, the file tools resolve paths under the root *or* exactly the active tab's path, so a file the user is editing outside the project folder is no longer invisible: `read_file`/`edit_file`/`write_file` accept its absolute path, and `list_files` appends an `open (outside the project): <abs>` line so the model can discover it. The system prompt names the active file and whether it is inside or outside the project. Other open tabs outside the root, `..` escapes that do not land on the active file, and unrelated absolute paths stay rejected; the rootless case (no folder open) keeps today's all-open-tabs behavior.
2. **The assistant panel is now a bottom drawer.** The chat column that used to sit between the editor and the preview panes is a height-resizable drawer spanning their width, docked below `#panes-row` inside a new `#main-col`. Drag the handle above it to resize (default 240px, minimum 120px, the editor row keeps at least 240px), double-click to reset, View menu toggle unchanged. All four sibling-combinator visibility rules survive on the restructured DOM.

Close-out ship bump: 0.18.0 -> 0.19.0 (minor: two `feat` commits) in the canonical source `src-tauri/tauri.conf.json`, the sync targets `package.json` and `src-tauri/Cargo.toml`, and both lockfiles, as `chore(release): v0.19.0` with the `CHANGELOG.md` `## [Unreleased]` section renamed to `## [0.19.0] - 2026-12-31` plus its link ref. No tag, no push, no release page: the shipper cuts the release. Note the version target deviates from the plan (see Plan deviations: the canonical version was already 0.18.0 at `main`'s HEAD, so the minor bump lands on 0.19.0).

## Branch and commits

Oldest-first, all 2026-12-31, base `main` (`07965dd`):

| SHA | Type | Subject |
|---|---|---|
| `2bb821e` | docs | AI context and panel spec + plan (em dashes normalized to hyphens for the pre-commit P1 rule) |
| `7e45bda` | feat(ai) | let the file tools reach the active file outside the project (Task 1) |
| `59321a2` | feat(ui) | dock the assistant panel as a bottom drawer (Task 2) |
| `607e37e` | docs | assistant drawer and active-file AI access (Task 3: README, CHANGELOG, AGENTS.md) |
| `a344522` | refactor(ui) | rename the pane clamp helper to clampPaneSize (code-standardizer quick-fix) |
| (this close-out) | docs | report, two decision records, choices index rows, superseded status flips, AGENTS.md Last release line |
| (this close-out) | chore(release) | v0.19.0 (ship bump: three version files + both lockfiles + CHANGELOG heading rename) |

Tasks 1 and 2 touched disjoint file sets and landed as two commits in the same pass. All commits are valid Conventional Commits; the `commit-msg` hook was active throughout (`core.hooksPath .githooks`).

## Files changed (diff stats, `main..HEAD` before this close-out)

```
17 files changed, 1182 insertions(+), 138 deletions(-)
```

- AI access (Task 1): `src/ai/tools.ts` (`ToolContext.activePath`, the `resolveToolPath` exemption, exported `sameOrUnder`, `outsideMsg`, the `list_files` appended line), `src/ai/prompts.ts` (`buildSystemPrompt(typstActive, active?)`), `src/ai/agent.ts` (`AgentDeps.ctx` typed as the shared `ToolContext`), `src/ai/panel.ts` (`PanelDeps.activePath()`, per-send root + active snapshot), `src/main.ts` (the `activePath: () => activeTab()?.meta.path ?? null` dep), plus tests `src/__tests__/ai-tools.test.ts` (+6), `src/__tests__/ai-prompts.test.ts` (new, 4), `src/__tests__/ai-panel.test.ts` (+1).
- Bottom drawer (Task 2): `index.html` (`#content` > `#sidebar`, `#sidebar-handle`, `#main-col` > `#panes-row`(`#editor`, `#welcome`, `#preview-handle`, `#preview`), `#assistant-handle`, `#assistant`), `src/styles.css` (`#main-col`, `#panes-row`, `.pane-handle.row`, `body.pane-resizing-row`, `#assistant` as a height drawer, `.assistant-msg` 960px cap), `src/uilayout.ts` (`assistantHeight`, `ASSISTANT_H_MIN`/`ASSISTANT_H_MAX`, `assistantHeightBounds`, axis-aware `wire`), `src/__tests__/uilayout.test.ts` (drawer block rewritten, nested DOM fixtures).
- Structure-review quick-fix (a344522): `src/uilayout.ts` + `src/__tests__/uilayout.test.ts` (identifier-only rename).
- Docs (Task 3): `CHANGELOG.md`, `README.md`, `AGENTS.md`.
- Rust: untouched (no `src-tauri/**` source changes; version fields change only in the close-out ship bump).
- This close-out adds: this report, the two decision records plus their `index.md` rows and the two superseded status flips, the version sync, both lockfile updates, the CHANGELOG release heading, and the AGENTS.md Last release line.

Catalog verification (AGENTS.md "Adding features" checklist, re-checked at this close-out): `src-tauri/src/main.rs` and `src/fileio.ts` intentionally unchanged (no new Tauri commands; the tools reuse the existing runtime wrappers); `src-tauri/tauri.conf.json` changes only its `version`; `src-tauri/capabilities/default.json` unchanged (no new permissions); `package.json` and `src-tauri/Cargo.toml` dependency lists unchanged; `index.html` carries the restructured pane markup; `src/styles.css` reuses the existing `.pane-handle` block; `README.md`, `CHANGELOG.md`, and the AGENTS.md component table match the shipped behavior. No catalog disagrees.

## Per-task summary

| Task | Commit | Files | Outcome |
|---|---|---|---|
| T1: file tools reach the active file | `7e45bda` | `src/ai/tools.ts`, `prompts.ts`, `agent.ts`, `panel.ts`, `main.ts` + 3 test files | **PASS** |
| T2: assistant panel becomes a bottom drawer | `59321a2` | `index.html`, `src/styles.css`, `src/uilayout.ts`, `src/__tests__/uilayout.test.ts` | **PASS** |
| T3: docs + changelog | `607e37e` | `CHANGELOG.md`, `README.md`, `AGENTS.md` | **PASS** |
| code-standardizer quick-fix | `a344522` | `src/uilayout.ts`, `src/__tests__/uilayout.test.ts` | **PASS** (re-reviewed) |

Every task ran TDD (failing tests first, then implementation) with per-task verification (`npx vitest run <file>` plus the full `npm test` + `npx tsc --noEmit` gate) and a reviewer pass (spec compliance + code quality).

## Standardization review

- code-standardizer: PASS with findings.
  - FIXED (quick-fix `a344522`): `clampPaneWidth` was still named for widths while the branch made it clamp the drawer height too; renamed to `clampPaneSize` (identifier-only rename, tests updated in the same commit, re-reviewed PASS).
  - DEFERRED (open recommendation, deliberately not done): the repo configures no TypeScript or CSS formatter or linter. Pre-existing and repo-wide, not branch-caused; adding ESLint/Prettier means new dependencies, lockfile churn, and changes to the shared pre-commit hook, so it is left for a deliberate repo-wide decision (see ponytail: deferrals).
  - Everything else PASS (architecture boundaries, module organization, strict-mode typing, test structure).
- doc-standardizer: PASS with findings. Confirmed the two close-out items this report carries out: the two decision-record supersessions (records, status flips, `index.md` rows) and the version sync including the stale lockfiles (both `0.17.0` before this close-out). Everything else PASS: kebab-case paths, AGENTS.md coverage, artifacts layout (spec/plan/report in the feature folder), Conventional Commit hygiene (5/5 valid, linear history), CHANGELOG `[Unreleased]` correctness, zero em dashes in the branch diff.

## Plan deviations and defaults taken

None contradict the design. All four deviations are recorded facts, not silent drift:

1. **Version target is 0.19.0, not the plan's 0.18.0.** The plan was written against the last *tagged* release (v0.17.0), but the canonical version at `main`'s HEAD was already 0.18.0: commit `7a3bf72` was a ship bump without a release cut (no `v0.18.0` tag exists; the changelog's last release entry is still 0.17.0). The minor bump therefore lands 0.18.0 -> 0.19.0.
2. **Task 3's legacy-name grep cannot be empty.** The plan expects `grep -rnE "assistantWidth" src/ index.html` to return nothing, but the plan's own Task 2 test (`uilayout.test.ts`: "old assistantWidth values are ignored, not migrated") asserts the legacy key is ignored, so the string intentionally appears in that one test. The intentional regression test was kept; the only grep hits are its two lines.
3. **Committed spec/plan copies are punctuation-normalized.** The repo pre-commit hook (P1) rejects U+2014 (em dash) in any staged `.md` file, so the plan and spec copies committed in `2bb821e` replace em dashes with hyphens. The author's own copies in the main checkout were left untouched.
4. **The plan ran in a linked worktree** (`git worktree`) because the author's main checkout had an unrelated dirty `src-tauri/Cargo.lock`; it was left untouched.

## Documentation updates

- `README.md` (Task 3, `607e37e`): the `## AI assistant` section now describes the bottom drawer (drag the handle to change height, View menu toggle) and the new file-access rule (project files plus the currently active file, even outside the folder; all open tabs without a folder); the old confinement clause was removed from the Privacy bullet and lives in the File access bullet.
- `README.md` freshness check (this close-out): already accurate, no edits needed. Verified against the branch: the drawer claims match `index.html`/`src/uilayout.ts` (handle above the drawer, default 240, View toggle), the file-access claims match `resolveToolPath`/`buildSystemPrompt`/`list_files` in `src/ai/tools.ts`/`src/ai/prompts.ts`; the Features bullet ("reads and edits your project files; every edit is shown as a diff for approval") remains true with the wider access; the Development commands trace to the `package.json` scripts (`npm test` = `vitest run --passWithNoTests`, `npm run tauri dev` via the `tauri` script, re-ran `npm test` here: 46 files / 353 tests); the `[LICENSE](LICENSE)` link resolves; no path, command, or description the branch diff invalidated was found.
- `CHANGELOG.md` (Task 3, `607e37e`): the two `### Changed` bullets under `[Unreleased]`. At this close-out (`chore(release): v0.19.0`): `## [Unreleased]` renamed to `## [0.19.0] - 2026-12-31` and the link ref `[0.19.0]: https://github.com/RubenVanDerVeen/klad/releases/tag/v0.19.0` appended to the bottom of the link-ref list, per the v0.17.0 release precedent (`e4a8a93`). Since 0.18.0 was never cut, the 0.19.0 section legitimately carries everything since 0.17.0 (the AI assistant feature set, the preview/compile work, and this branch's two bullets).
- `AGENTS.md` (Task 3, `607e37e`): the Key Facts AI bullet (workspace root plus the active tab; bottom drawer) and the Components AI-assistant row. At this close-out (docs commit): the Versioning "Last release" line becomes `v0.19.0` - 2026-12-31.
- `docs/artifacts/choices/` (this close-out): two new decision records, `2026-12-31-ai-tool-path-active-file-decision.md` and `2026-12-31-ai-assistant-bottom-drawer-decision.md`; the superseded records `2026-12-18-ai-tool-path-confinement-decision.md` and `2026-12-18-ai-assistant-pane-layout-decision.md` flip from `Status: active` to `Status: superseded` with a superseded-by pointer; `index.md` flips those two rows and appends the two new rows in date order.
- Catalog surfaces this repo does not keep (checked, none apply): no README skills table, no agents roster, no commands catalogs, no `opencode-install.md` or `external-skills.md`; the repo-root `opencode.json` holds only a permission allow-list, no skill references.
- Version files (this close-out, `chore(release): v0.19.0`): `src-tauri/tauri.conf.json` `"version": "0.19.0"` (canonical), `package.json` `"version": "0.19.0"`, `src-tauri/Cargo.toml` `version = "0.19.0"`, plus the two lockfiles: `package-lock.json` (root `version` and `packages.""` `version`) and `src-tauri/Cargo.lock` (the `klad` package entry). Both lockfiles were still stale at 0.17.0 from the untagged 0.18.0 bump; this close-out syncs them instead of leaving them to the next toolchain run.

## Verifier output

Final state on the branch, re-run at this close-out:

- `npm test`: **46 test files, 353 tests passed, 0 failed** (exit 0; re-run here: 46/353, 6.6 s). Baseline on `main` (`07965dd`): 45 files, 339 tests; net +1 file (the new `ai-prompts.test.ts`), +14 tests.
- `npx tsc --noEmit`: clean, exit 0 (per-task runs; the pre-commit T1 gate re-runs it on every `src/**` commit).
- Targeted runs: `npx vitest run ai-tools.test.ts ai-prompts.test.ts ai-panel.test.ts` -> 32 passed; `npx vitest run uilayout.test.ts` -> 24 passed (both re-run here).
- `cd src-tauri && cargo test`: not needed; no Rust source files changed on the branch (the plan scoped verification to `npm test` for exactly this reason).
- Per-task evidence: every task had its own failing-to-passing test run before the commit; every task was reviewed by a reviewer subagent (spec compliance + code quality) with all 3 reviews PASS; the quick-fix commit `a344522` was re-reviewed PASS.
- Version values after the ship bump (re-read at this close-out): `src-tauri/tauri.conf.json` line 4 `"version": "0.19.0"`, `package.json` line 4 `"version": "0.19.0"`, `src-tauri/Cargo.toml` line 3 `version = "0.19.0"`, `package-lock.json` root and `packages.""` entries `"version": "0.19.0"`, `src-tauri/Cargo.lock` `klad` entry `version = "0.19.0"`. `grep -rn "0.18.0"` over the five version files returns no stale klad version (the only remaining `0.18.0` matches are third-party dependency pins: `katex ^0.18.0` in `package-lock.json` and three unrelated crates in `src-tauri/Cargo.lock`).
- `git status`: clean at the end of this close-out.

## Skills loaded

- Structure reviews (dispatched by the orchestrator): doc-standardizer and code-standardizer (code-standardization) as post-plan read-only audits of the branch diff.
- Per-task execution: executor and reviewer subagents for all 3 plan tasks and the quick-fix brief.
- Close-out: documenter (this report, two decision records + index rows, catalog freshness check, ship bump).
- release-description: the `chore(release): v0.19.0` commit body (written to `.release-notes.md` at the repo root, used verbatim as the commit body, scratch file deleted after the commit; the tag annotation and Release page copies are the shipper's to make with the same text).
- verification-before-completion: `npm test`, the targeted runs, `npx tsc --noEmit`, and the version re-reads were executed before this report claims them.
- No pr-description skill: no PR was requested (explicitly out of this close-out).

## ponytail: deferrals

- No TypeScript or CSS formatter or linter configured (code-standardizer recommendation): pre-existing on `main`, repo-wide, not this branch's drift; deferred to a deliberate repo-wide decision with the user (new dependencies + lockfile churn + shared pre-commit hook changes).
- Release cutting (`v0.19.0` tag, push, GitHub Release page): deliberately deferred to the shipper; this close-out only bumped the version strings and renamed the changelog section.
- No cursor-line or selection context, no auto-injected active-file content, no rooted access to non-active outside tabs: spec out-of-scope (YAGNI).
- No migration code for stale `assistantWidth` localStorage values: tolerant parse ignores them by design (recorded in the drawer decision).

## Unverified items

No GUI/browser or Tauri runtime in this environment. Validated by unit tests and inspection only:

1. The visual behavior of the drawer in the real app: rendering, the splitter drag feel, the 960px message readability, and the dblclick reset in a real window (jsdom covers the math, the wiring, and the persistence round-trip only).
2. The real runtime path for an active tab outside the workspace root: the exemption, the appended `list_files` line, and the prompt injection are unit-tested; no live run of the app with such a tab open was performed.

## Dispatch Log

| Task | Dispatch | Notes |
|------|----------|-------|
| Task 1 (file tools reach the active file) | executor + reviewer | PASS; commit `7e45bda` |
| Task 2 (assistant panel becomes a bottom drawer) | executor + reviewer | PASS; commit `59321a2` (disjoint file set from Task 1) |
| Task 3 (docs + changelog) | executor + reviewer | PASS; commit `607e37e` |
| Structure review | doc-standardizer, code-standardizer | code: 1 quick-fix + 1 open deferred recommendation; doc: close-out items confirmed (decision records, version sync); all else PASS |
| code-standardizer quick-fix | executor + reviewer | PASS; commit `a344522` (clampPaneWidth -> clampPaneSize) |
| Verifier | verifier | full gate green (test counts above) |
| Close-out | documenter (this dispatch) | this report, 2 decision records + index rows + 2 superseded flips, README freshness check, ship bump `chore(release): v0.19.0` (version files + both lockfiles + CHANGELOG rename); no release cut, no tag, no push, no PR |

No oracle escalations were needed (no task failed verification or review twice). Self-implementations by the orchestrator: none.

## Choices (candidate ledger)

Two new decision records (one index row each in `docs/artifacts/choices/index.md`, both appended 2026-12-31):

- `docs/artifacts/choices/2026-12-31-ai-tool-path-active-file-decision.md` (supersedes the 2026-12-18 root-or-open-tabs record)
- `docs/artifacts/choices/2026-12-31-ai-assistant-bottom-drawer-decision.md` (supersedes the 2026-12-18 third-column record)

Candidate-by-candidate disposition (numbered per the run's candidate list):

| # | Candidate | Disposition |
|---|-----------|-------------|
| 1 | Panel placement: bottom drawer spanning the content width (floating overlay, far-right column, bottom-of-preview rejected) | Recorded in ai-assistant-bottom-drawer |
| 2 | File access with a project open: project files plus the active tab's file only (project plus all open tabs rejected) | Recorded in ai-tool-path-active-file |
| 3 | Location awareness: the active file path only, no cursor line or selection | Recorded as a rejected alternative in ai-tool-path-active-file |
| 4 | The active-file exemption is an exact path match after the same normalization used elsewhere; `..` escapes that do not land on the active file stay rejected | Recorded in ai-tool-path-active-file (Choice) |
| 5 | `list_files` discovers the outside active file through the appended line `open (outside the project): <abs>`; the rootless listing is unchanged | Recorded in ai-tool-path-active-file (Choice) |
| 6 | Rejection messages are branch-specific: rooted means outside the project and not the active file, rootless means no open file matches | Recorded in ai-tool-path-active-file (Choice) |
| 7 | The system prompt gains an active-file rule with in-project or outside-project phrasing, omitted when no file is open, Typst skill still appended | Recorded in ai-tool-path-active-file (Choice) |
| 8 | The DOM restructure introduces `#main-col` and `#panes-row` so all four sibling-combinator adjacencies survive | Recorded in ai-assistant-bottom-drawer (Choice) |
| 9 | Layout state: `assistantHeight`, default 240, minimum 120, maximum contentHeight minus 240 for the editor row; the stale `assistantWidth` key is ignored with no migration code | Recorded in ai-assistant-bottom-drawer (Choice) |
| 10 | The drawer uses the CSS variable `--assistant-h` (default 240px) with a 120px minimum, a top border, and 960px message bubbles | Recorded in ai-assistant-bottom-drawer (Choice) |
| 11 | The splitter is axis-aware: the drag height is the content rect bottom minus clientY, double click resets to the default, and `body.pane-resizing-row` marks the vertical drag state | Recorded in ai-assistant-bottom-drawer (Choice) |
| 12 | Version: minor ship bump 0.18.0 to 0.19.0 (the plan expected 0.17.0 to 0.18.0, but 0.18.0 was already the canonical version at HEAD) | Disqualified: policy-conformant minor bump under the standing AGENTS.md Versioning rule; carried by the `chore(release): v0.19.0` commit and the version files, not the choices registry |
| 13 | Close-out: the changelog `[Unreleased]` section becomes the 0.19.0 entry with a link ref, and no git tag is created (the shipper cuts it) | Disqualified: release-cut mechanics per the versioning policy; no decision content beyond the standing "tagging is user-invoked" rule |
| 14 | Structure-review quick-fix: the pane clamp helper renamed from `clampPaneWidth` to `clampPaneSize` because the branch made it clamp heights too | Disqualified: identifier-only rename forced by the drawer reusing the helper; constrains nothing |
| 15 | Deferred recommendation: no TypeScript or CSS formatter or linter is configured in the repo | Disqualified as a choice: a pre-existing repo-wide tooling gap this branch did not cause or decide; recorded as an open recommendation in Standardization review and ponytail: deferrals |
| 16 | The plan's legacy-name grep reconciled with the plan's own legacy-key regression test by keeping the test | Disqualified: plan-vs-test inconsistency resolved by keeping the intentional test; constrains nothing |
| 17 | Em dashes replaced by hyphens in the committed plan and spec copies to satisfy the repo pre-commit hook | Disqualified: pre-commit P1 compliance, no meaning change; the author's main-checkout copies untouched |
| 18 | The plan ran in a linked worktree so the author's dirty main checkout stayed untouched | Disqualified: execution-environment detail, not a design choice |
