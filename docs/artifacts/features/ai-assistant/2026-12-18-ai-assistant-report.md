# AI assistant - Execution Report

- **Date:** 2026-12-18
- **Branch:** `feat/ai-assistant` (cut from `main`, 12 commits, linear history)
- **Status:** **DONE - frontend 45 test files / 338 tests passed, typecheck clean, build clean, Rust untouched (51 passed per verifier); manual app smoke outstanding (user-invoked, non-blocking)**
- **Spec:** [`2026-12-18-ai-assistant-design.md`](2026-12-18-ai-assistant-design.md)
- **Plan:** [`2026-12-18-ai-assistant-plan.md`](2026-12-18-ai-assistant-plan.md)

## Summary

Klad gains an AI assistant: a chat panel docked as a third column right of the
editor (View -> AI Assistant, `Ctrl+Shift+A`), an agent loop that can list and
read project files, propose edits, and compile Typst to verify its work. Every
edit or new file is shown as a unified diff in an approval dialog before
anything is written; approved edits land through the tab system (undo-able,
saved immediately, encoding/EOL respected). Two provider protocols ship behind
one `LlmClient` interface: OpenAI-compatible `/chat/completions` and Anthropic
`/v1/messages`, both called directly from the frontend via `fetch`. Tool paths
are confined to the workspace root (or open tabs when no folder is open), and
Typst projects get a built-in Typst skill injected into the system prompt plus
the `compile_typst` verification tool. The whole feature is frontend-only:
`src/ai/` (15 files) plus edits to `settings.ts`, `uilayout.ts`, `main.ts`,
`menu.ts`, `styles.css`, and `index.html`; zero Rust changes, zero new
dependencies (`package.json` and `Cargo.toml` dependency lists untouched).

Verification: frontend 45 test files, 338 tests passed, 0 failed (baseline on
`main`: 34 files, 269 tests; net +11 files, +69 tests); `npx tsc --noEmit`
clean; `npm run build` succeeded; `cd src-tauri && cargo test` 51 passed, 0
failed (Rust untouched by this branch). All 10 plan tasks executed in order,
each with its own failing-to-passing evidence, each reviewer-passed; the two
structure-review quick-fix commits were re-reviewed PASS.

Close-out ship bump: 0.17.0 -> 0.18.0 (minor: new user-visible feature) in the
canonical source `src-tauri/tauri.conf.json` and the sync targets `package.json`
and `src-tauri/Cargo.toml`, as `chore(release): v0.18.0`. No release was cut:
`CHANGELOG.md` `## [Unreleased]` keeps the feature entries, no tag, no push, no
PR (release cutting stays deliberate and user-invoked). `src-tauri/Cargo.lock`
was deliberately left untouched by the close-out scope (three version files
only); it still records 0.17.0 for the `klad` package and self-updates on the
next `cargo` invocation.

## Branch and commits

Oldest-first, all 2026-12-18, base `main`:

| SHA | Type | Subject |
|---|---|---|
| `eb99ce0` | feat(ai) | AI provider settings with strict parsing (Task 1; also adds the plan + spec docs, em-dashes normalized to hyphens for the P1 pre-commit rule) |
| `fbd13fa` | feat(ai) | shared types, SSE parser, line diff (Task 2) |
| `703e96c` | feat(ai) | OpenAI-compatible provider adapter (Task 3) |
| `d0ddd4a` | feat(ai) | Anthropic provider adapter (Task 4) |
| `1036166` | feat(ai) | agent tools, Typst skill, system prompts (Task 5) |
| `4f41d98` | feat(ai) | AI settings dialog (Task 7, Wave 2) |
| `e860610` | feat(ai) | agent loop with review-gated tool rounds (Task 6) |
| `04361f9` | feat(ai) | edit approval dialog and tool runtime (Task 8) |
| `ad06a7d` | feat(ai) | assistant chat panel (Task 9) |
| `6cacf84` | docs(ai) | document the AI assistant (Task 10) |
| `8fafb4d` | docs(ai) | fix the AI assistant menu label in the README (doc-standardizer quick-fix) |
| `0b21966` | refactor(ai) | share the provider URL join helper (code-standardizer quick-fix) |
| (this close-out) | docs(reports) | add execution report and decision records for ai-assistant |
| (this close-out) | chore(release) | v0.18.0 (ship bump, three version files) |

Execution order followed the plan's waves where noted: Task 7 landed before
Task 6 (both Wave 2/3 members; they touch disjoint files, and the plan's task
list order was preserved for the remaining numbering). All 12 commits are valid
Conventional Commits; the `commit-msg` hook was active throughout.

## Files changed (diff stats, `main..HEAD` before this close-out)

```
39 files changed, 5956 insertions(+), 19 deletions(-)
```

- New frontend module `src/ai/`, 15 files: `agent.ts`, `approval.ts`, `chat.ts`,
  `diff.ts`, `panel.ts`, `prompts.ts`, `runtime.ts`, `settingsDialog.ts`,
  `sse.ts`, `tools.ts`, `types.ts`, `typstskill.ts`, plus
  `providers/openai.ts`, `providers/anthropic.ts`, `providers/shared.ts`
  (`shared.ts` created by the `0b21966` quick-fix).
- 11 new test files: `src/__tests__/ai-agent.test.ts`, `ai-anthropic.test.ts`,
  `ai-approval.test.ts`, `ai-chat.test.ts`, `ai-diff.test.ts`,
  `ai-openai.test.ts`, `ai-panel.test.ts`, `ai-runtime.test.ts`,
  `ai-settings-dialog.test.ts`, `ai-sse.test.ts`, `ai-tools.test.ts`.
- Changed: `src/settings.ts` (the `ai` settings field + strict parser),
  `src/uilayout.ts` (`--assistant-w`, `assistantBounds`, `assistantWidth`
  persistence), `src/main.ts` (panel wiring, `applyFileEdit`,
  `compileTypstProjectForAi`), `src/menu.ts` (View -> AI Assistant checkable
  item, Format -> AI Settings... item), `src/styles.css` (panel + dialog styles
  on the shared control classes), `index.html` (assistant section,
  `#aiDialog`, `#aiEditDialog`), `README.md`, `CHANGELOG.md`, `AGENTS.md`, and
  the two touched test files `settings.test.ts`, `uilayout.test.ts`.
- Rust: untouched (no `src-tauri/**` source changes on the branch; the version
  fields change only in the close-out ship bump).
- This close-out adds: this report, 12 decision records under
  `docs/artifacts/choices/` plus their `index.md` rows, and the three version
  files for the ship bump.

Catalog verification (AGENTS.md "Adding features" checklist, re-checked at this
close-out): `src-tauri/src/main.rs` and `src/fileio.ts` intentionally unchanged
(no new commands; the runtime reuses the existing `listDir`/`readFile`
wrappers); `src-tauri/tauri.conf.json` (except the version bump),
`src-tauri/capabilities/default.json`, `package.json`, and
`src-tauri/Cargo.toml` dependency lists intentionally unchanged; `index.html`
carries the `#assistant` section, `#aiDialog`, and `#aiEditDialog` markup;
`src/styles.css` consumes the shared `.btn` classes; `README.md`, `CHANGELOG.md`,
and the AGENTS.md component table carry the feature. No catalog disagrees.

## Per-task summary

| Task | Commit | Files | Outcome |
|---|---|---|---|
| T1: AI provider settings | `eb99ce0` | `src/settings.ts`, `src/__tests__/settings.test.ts` (+ spec/plan docs) | **PASS** |
| T2: shared types, SSE parser, line diff | `fbd13fa` | `src/ai/types.ts`, `sse.ts`, `diff.ts` + 2 test files | **PASS** |
| T3: OpenAI-compatible adapter | `703e96c` | `src/ai/providers/openai.ts` + test | **PASS** |
| T4: Anthropic adapter | `d0ddd4a` | `src/ai/providers/anthropic.ts` + test | **PASS** |
| T5: tools, Typst skill, prompts | `1036166` | `src/ai/tools.ts`, `typstskill.ts`, `prompts.ts` + test | **PASS** |
| T6: agent loop | `e860610` | `src/ai/agent.ts` + test | **PASS** |
| T7: AI settings dialog | `4f41d98` | `src/ai/settingsDialog.ts`, `index.html`, `menu.ts`, `main.ts`, `styles.css` + test | **PASS** |
| T8: approval dialog + tool runtime | `04361f9` | `src/ai/approval.ts`, `runtime.ts`, `index.html`, `main.ts`, `styles.css` + 2 test files | **PASS** |
| T9: assistant chat panel | `ad06a7d` | `src/ai/chat.ts`, `panel.ts`, `uilayout.ts`, `index.html`, `menu.ts`, `main.ts`, `styles.css` + 3 test files | **PASS** |
| T10: docs | `6cacf84` | `README.md`, `CHANGELOG.md`, `AGENTS.md` | **PASS** |
| doc-standardizer quick-fix | `8fafb4d` | `README.md` | **PASS** (re-reviewed) |
| code-standardizer quick-fix | `0b21966` | `src/ai/providers/{anthropic,openai,shared}.ts` | **PASS** (re-reviewed) |

Every task ran TDD (failing test first, then implementation) with per-task
verification (`npx vitest run <file>` plus the full `npm test` + `npx tsc
--noEmit` gate) and a reviewer subagent pass (spec compliance + code quality).

## Standardization review

- doc-standardizer: PASS with findings.
  - FIXED (quick-fix `8fafb4d`): the README said "(View -> AI assistant)"
    while the menu item text is "AI Assistant" (capital A); the label now
    matches the menu verbatim.
  - DEFERRED (open recommendation, out of scope): `.agents/todolist.md` is
    git-tracked with no `.gitignore` rule. Pre-existing on `main`, not this
    branch's drift; recorded here and left for a repo-wide housekeeping pass
    (see ponytail: deferrals).
  - Everything else PASS: kebab-case paths, AGENTS.md coverage, artifacts
    layout (spec/plan/report in the feature folder), Conventional Commit
    hygiene (12/12 valid, linear history), CHANGELOG `[Unreleased]`
    correctness, zero em-dashes in the diff, version sources in sync at 0.17.0
    before the bump.
- code-standardizer: PASS with findings.
  - FIXED (quick-fix `0b21966`): `joinUrl` was duplicated in both provider
    adapters; hoisted to `src/ai/providers/shared.ts`, both adapters import it.
  - DEFERRED and explicitly REJECTED (two quick-fix briefs that add repo-wide
    tooling): (a) prettier + eslint flat config with import/order and
    no-floating-promises; (b) a dependency-cruiser architecture rule. Reasoning:
    the approved plan's convention is "no new dependencies" (a linting
    toolchain is exactly the kind of dependency stack the plan rules out), the
    repo deliberately ships no linter, and the AGENTS.md layer table already
    documents the only-allowed-call-direction rule that dependency-cruiser
    would restate. Recorded as a standing recommendation for a future
    deliberate decision, not as this branch's drift.
  - Everything else PASS (architecture boundaries, module organization,
    strict-mode typing, test structure).

## Documentation updates

- `README.md` (Task 10, `6cacf84`): the Features bullet and the new
  `## AI assistant` section; the dev-workflow section renamed
  `## AI assistance` -> `## AI development workflow` to avoid the name clash.
  The menu-label quick-fix landed in `8fafb4d`.
- `README.md` freshness check (this close-out): already accurate, no edits
  needed. Verified against the shipped code: the View menu item text
  "AI Assistant" and the Format menu item "AI Settings..." match `src/menu.ts`
  (`menu.ts:114`, `menu.ts:149`); the panel-header Settings button matches
  `src/ai/panel.ts`; the gated-edit claim (approval dialog, undo-able tab
  application, immediate save) matches `applyFileEdit` in `src/main.ts:567-590`;
  the Typst-skill activation claim matches `detectTypst` in
  `src/ai/tools.ts:89-94`; the path-confinement and localStorage-key claims
  match `resolveToolPath` and `Settings.ai`; the Development commands match the
  `package.json` scripts (`npm run tauri dev` resolves via the `tauri` script);
  every other README section is untouched by the branch diff and stays truthful.
- `CHANGELOG.md` (Task 10, `6cacf84`): the `[Unreleased]` Added entries for the
  assistant, the providers, and the Typst skill. Verified present. Deliberately
  NOT renamed to a release section at close-out: no release was cut, so the
  entries stay under `## [Unreleased]` for the user-invoked release step.
- `AGENTS.md` (Task 10, `6cacf84`): the Components table row
  "AI assistant | `src/ai/` | Chat panel, agent loop, LLM provider adapters,
  file tools (approval-gated), Typst skill" and the Key Facts bullet
  (frontend-only, path confinement, edit gating). Re-verified accurate at this
  close-out. The Versioning "Last release: `v0.17.0` - 2026-12-17" line stays
  correct: 0.18.0 is bumped but not released.
- `docs/artifacts/choices/` (this close-out): 12 new decision records (see
  Choices) plus their `index.md` rows, appended in date order. No existing
  record was superseded: no prior AI/LLM-related decision records exist
  (checked by grep over all records).
- Catalog surfaces this repo does not keep (checked, none apply): no README
  skills table, no agents roster, no commands catalogs, no
  opencode-install/external-skills docs; the repo-root `opencode.json` holds
  only a permission allow-list, no skill references.
- Version files (this close-out, `chore(release): v0.18.0`):
  `src-tauri/tauri.conf.json` `"version": "0.18.0"`, `package.json`
  `"version": "0.18.0"`, `src-tauri/Cargo.toml` `version = "0.18.0"`.

## Verifier output

Final state on the branch (verifier dispatch), re-run at this close-out where
noted:

- `npm test`: 45 test files, 338 tests passed, 0 failed. Re-run at this
  close-out: identical (45 files, 338 passed, 6.25 s). Baseline on `main`
  (worktree run): 34 files, 269 passed; net +11 files, +69 tests.
- `npx tsc --noEmit`: clean, exit 0. Re-run at this close-out: clean.
- `cd src-tauri && cargo test`: 51 passed, 0 failed (verifier dispatch; Rust
  untouched by this feature and by this close-out, so no re-run was needed).
- `npm run build` (`tsc && vite build`): succeeded (verifier dispatch).
- Per-task evidence: every task had its own failing-to-passing test run before
  the commit; every task was reviewed by a reviewer subagent (spec compliance +
  code quality) with all 10 reviews PASS; the two quick-fix commits
  (`8fafb4d`, `0b21966`) were re-reviewed PASS.
- Version values after the ship bump (re-read at this close-out):
  `src-tauri/tauri.conf.json` line 4 `"version": "0.18.0"`, `package.json`
  line 4 `"version": "0.18.0"`, `src-tauri/Cargo.toml` line 3
  `version = "0.18.0"`. `src-tauri/Cargo.lock` still says 0.17.0 (deliberately
  untouched; updates on the next cargo run).

## Skills loaded

- Structure reviews (dispatched by the orchestrator): doc-standardizer and
  code-standardizer (code-standardization) as post-plan read-only audits of
  the branch diff.
- Per-task execution: executor and reviewer subagents for all 10 plan tasks and
  the two quick-fix briefs.
- Close-out: documenter (this report, 12 decision records, index rows, catalog
  freshness check, ship bump).
- project-standardization (rubens-project-standardization): report and
  decision-record conventions (references/artifacts.md) and the versioning
  policy for the bump classification (references/versioning.md: `feat` on a 0.x
  project -> minor-equivalent bump).
- verification-before-completion: `npm test`, `npx tsc --noEmit`, the baseline
  run, and the version re-reads were executed before this report claims them.
- No pr-description skill: no PR was requested (explicitly out of this
  close-out). No release-description skill: no release cut (bump-only
  close-out, `[Unreleased]` stays open).

## ponytail: deferrals

- `.agents/todolist.md` is git-tracked with no `.gitignore` rule
  (doc-standardizer recommendation): pre-existing on `main`, out of this
  feature's scope; deferred to a repo-wide housekeeping decision.
- prettier/eslint and dependency-cruiser (code-standardizer quick-fix briefs):
  rejected, not deferred indefinitely; the plan's "no new dependencies"
  convention and the repo's deliberate linter-free state win. Revisit only as
  a deliberate repo-wide decision with the user.
- No conversation persistence, no user-editable skills, no token/cost
  accounting, no inline ghost-text completion: spec out-of-scope (YAGNI).
- No OS keychain, no backend HTTP client: see the decision records
  (frontend-fetch-no-backend, api-key-localstorage).
- Release cutting (CHANGELOG release-section rename, tag, push, GitHub
  Release page): deliberately deferred to the user-invoked step; the close-out
  only bumped the version strings.

## Plan deviations and defaults taken

None contradict the design. All defaults were forced by repo reality:

1. Task 1: `parseProviderSettings(raw, defBaseUrl)` falls back to the default
   base URL (`clampStr(...) || defBaseUrl`) so `parseAiSettings(undefined)`
   deep-equals `DEFAULT_SETTINGS.ai`; both `parseSettings` early returns
   rebuild a fresh `ai` object, because the shallow spread
   `{ ...DEFAULT_SETTINGS }` would share one nested `ai` object across loads.
2. Tasks 3/4/6: `ConvoMessage` is a discriminated union, so direct
   `.toolCalls` / `.text` access is TS2339 under strict mode; the adapter
   tests and the agent loop narrow with
   `Extract<ConvoMessage, { role: "assistant" }>` / `role === "assistant"`
   instead of widening the shared type.
3. Task 4: the plan's test SSE literal had invalid JSON in one
   `input_json_delta` fragment; the test fixture was corrected (production
   code byte-identical to the plan).
4. Task 5: the plan's `resolveToolPath` suffix match had a redundant `"/"`
   that made the plan's own test unmatchable; one character dropped.
   Production file otherwise byte-identical to the plan.
5. Task 7: no `@testing-library/jest-dom` in the repo, so `toHaveValue` became
   `.value` + `toBe`; jsdom 25 ships no `<dialog>` methods, so tests stub
   `showModal`/`close` (the repo pattern from `src/__tests__/packages.test.ts`).
6. Task 8: `applyFileEdit` resolves a `RuntimeTab` via
   `runtime.find((t) => t.meta.path === edit.path)` (the `findTabByPath`
   TabState has no `.view`); `compileTypstProjectForAi` selects the active tab
   when it is a Typst tab, else the first open Typst tab; `RuntimeDeps` is
   `applyEdit` + `compileProject` only.
7. Task 9: the panel markup was placed after `#welcome` (not directly after
   `#editor`) because `#editor:has(+ #welcome:not([hidden]))` needs `#welcome`
   to stay the immediate next sibling of `#editor`; two extra CSS rules were
   added (hide the handle when the pane is hidden; style `#assistant-input`,
   since the shared `dialog input` selector does not reach a textarea outside
   a dialog); `onClosePanel` mirrors the preview pane's close path
   (`assistantPanel.setVisible(false); menuHandles?.assistantItem.setChecked(false);`).
8. Task 10: the README feature bullet uses a hyphen instead of the plan's
   em-dash (repo pre-commit P1 rule); the plan and spec markdown were likewise
   normalized when first committed (`eb99ce0`).

## Unverified items / left for the user

No GUI/Tauri runtime in this environment. Validated by unit tests and
inspection only:

1. The Tauri app itself: native View-menu checkmark flip, `Ctrl+Shift+A`
   accelerator reachability in WebView2, real pane rendering and splitter
   dragging (the drag path has no unit test; only the `assistantBounds` math
   is covered), and the real save round-trip of an applied edit.
2. Live provider streaming: all provider tests use synthetic SSE fixtures; no
   live OpenAI/Anthropic API round-trip was ever exercised.
3. `src-tauri/Cargo.lock` records `klad` 0.17.0 until the next `cargo`
   invocation updates it (close-out scope was the three declared version
   files).

User-invoked (deliberately not done here): the release cut itself. Rename
`## [Unreleased]` to a release section in `CHANGELOG.md` with the link ref,
tag `v0.18.0`, push, and fill the GitHub Release page. No tag, no push, and
no PR in this close-out.

## Dispatch Log

| Task | Dispatch | Notes |
|------|----------|-------|
| Task 1 (AI provider settings + spec/plan docs) | executor + reviewer | PASS; commit `eb99ce0` |
| Task 2 (shared types, SSE parser, line diff) | executor + reviewer | PASS; commit `fbd13fa` |
| Task 3 (OpenAI-compatible adapter) | executor + reviewer | PASS; commit `703e96c` |
| Task 4 (Anthropic adapter) | executor + reviewer | PASS; commit `d0ddd4a` |
| Task 5 (agent tools, Typst skill, prompts) | executor + reviewer | PASS; commit `1036166` |
| Task 7 (AI settings dialog) | executor + reviewer | PASS; commit `4f41d98` (Wave 2; landed before Task 6, disjoint files) |
| Task 6 (agent loop) | executor + reviewer | PASS; commit `e860610` |
| Task 8 (approval dialog + tool runtime) | executor + reviewer | PASS; commit `04361f9` |
| Task 9 (assistant chat panel) | executor + reviewer | PASS; commit `ad06a7d` |
| Task 10 (docs) | executor + reviewer | PASS; commit `6cacf84` |
| Structure review | doc-standardizer, code-standardizer | doc: 1 quick-fix + 1 deferred recommendation; code: 1 quick-fix + 2 rejected tooling briefs; all else PASS |
| doc-standardizer quick-fix | executor + reviewer | PASS; commit `8fafb4d` |
| code-standardizer quick-fix | executor + reviewer | PASS; commit `0b21966` |
| Verifier | verifier | full gate green (test counts above) |
| Close-out | documenter (this dispatch) | this report, 12 decision records + index rows, catalog freshness check, ship bump `chore(release): v0.18.0`; no release cut, no tag, no push, no PR |

No oracle escalations were needed (no task failed verification or review
twice). Self-implementations by the orchestrator: none.

## Choices (candidate ledger)

Twelve new decision records (one index row each in
`docs/artifacts/choices/index.md`):

- `docs/artifacts/choices/2026-12-18-ai-frontend-fetch-no-backend-decision.md`
- `docs/artifacts/choices/2026-12-18-ai-two-providers-one-client-decision.md`
- `docs/artifacts/choices/2026-12-18-ai-review-gated-edits-decision.md`
- `docs/artifacts/choices/2026-12-18-ai-api-key-localstorage-decision.md`
- `docs/artifacts/choices/2026-12-18-ai-tool-path-confinement-decision.md`
- `docs/artifacts/choices/2026-12-18-ai-hand-written-sse-diff-decision.md`
- `docs/artifacts/choices/2026-12-18-ai-typst-skill-injection-decision.md`
- `docs/artifacts/choices/2026-12-18-ai-agent-loop-caps-decision.md`
- `docs/artifacts/choices/2026-12-18-ai-conversation-memory-only-decision.md`
- `docs/artifacts/choices/2026-12-18-ai-assistant-pane-layout-decision.md`
- `docs/artifacts/choices/2026-12-18-ai-settings-in-settings-object-decision.md`
- `docs/artifacts/choices/2026-12-18-ai-zero-new-dependencies-decision.md`

Candidate-by-candidate disposition (numbered per the run's decision list, then
the spec's rejected approaches, then the execution defaults):

| # | Candidate | Disposition |
|---|-----------|-------------|
| 1 | Frontend-only AI assistant: plain `fetch` from the webview, zero Rust/Tauri-command changes | Recorded in ai-frontend-fetch-no-backend |
| 2 | Two provider protocols behind one `LlmClient` interface | Recorded in ai-two-providers-one-client |
| 3 | Review-gated edits: every write passes the diff approval dialog; direct-apply/autosave rejected | Recorded in ai-review-gated-edits |
| 4 | API key stored plaintext in localStorage, consistent with every other Klad setting | Recorded in ai-api-key-localstorage |
| 5 | Path confinement: tool paths confined to the workspace root, or open tab paths without a root | Recorded in ai-tool-path-confinement |
| 6 | Hand-written SSE parser and line diff (prefix/suffix trim + LCS, 1500-line guard); no jsdiff, no reqwest/Tokio streaming | Recorded in ai-hand-written-sse-diff |
| 7 | Built-in Typst skill injected only for Typst contexts, plus the `compile_typst` tool | Recorded in ai-typst-skill-injection |
| 8 | Agent-loop caps: 12 tool rounds, 50-message sent window trimmed to start on a user message | Recorded in ai-agent-loop-caps |
| 9 | Conversation in memory only; New chat clears it; no persistence | Recorded in ai-conversation-memory-only |
| 10 | Third pane docked right of the editor, own splitter (`--assistant-w`, 220..600), View toggle `Ctrl+Shift+A` | Recorded in ai-assistant-pane-layout |
| 11 | AI settings dialog persisting both provider configs in the existing settings object | Recorded in ai-settings-in-settings-object |
| 12 | Zero new dependencies: `package.json` and `Cargo.toml` unchanged | Recorded in ai-zero-new-dependencies |
| 13 | Version ship-bump 0.17.0 -> 0.18.0 at close-out; release cutting stays deliberate | Disqualified: policy-conformant minor bump under the standing AGENTS.md Versioning rule; carried by the `chore(release): v0.18.0` commit and the three version files, not the choices registry |
| 14 | HTTP in the Rust backend with reqwest + Tauri events for streaming (spec-rejected) | Recorded as a rejected alternative in ai-frontend-fetch-no-backend |
| 15 | Direct-apply edits with undo/autosave (spec-rejected) | Recorded as a rejected alternative in ai-review-gated-edits |
| 16 | OpenAI-compatible provider only (spec-rejected) | Recorded as a rejected alternative in ai-two-providers-one-client |
| 17 | An npm `diff`/jsdiff dependency (spec-rejected) | Recorded as a rejected alternative in ai-hand-written-sse-diff |
| 18 | Task 1 default: `parseProviderSettings` base-URL fallback and fresh `ai` objects on both early returns | Disqualified: mechanical settings-parse detail forced by the shallow spread; the fresh-per-load invariant is recorded in ai-settings-in-settings-object |
| 19 | Tasks 3/4/6 default: `ConvoMessage` narrowed with `Extract<...>`/role checks instead of widening the shared type | Disqualified: strict-mode necessity, constrains nothing beyond the union design recorded in ai-two-providers-one-client |
| 20 | Task 4 default: SSE test fixture corrected (invalid JSON in one `input_json_delta` fragment) | Disqualified: test-fixture fix; production code byte-identical to the plan |
| 21 | Task 5 default: one character dropped from `resolveToolPath`'s suffix match | Disqualified: plan typo fix; the confinement policy itself is recorded in ai-tool-path-confinement |
| 22 | Task 7 default: `toHaveValue` -> `.value` + `toBe`; `showModal`/`close` stubbed in tests | Disqualified: test-environment reality (no jest-dom in the repo; jsdom 25 lacks dialog methods; existing repo pattern) |
| 23 | Task 8 default: `RuntimeTab` lookup via `runtime.find`, AI compile-target selection, `RuntimeDeps` = `applyEdit` + `compileProject` | RuntimeDeps shape recorded in ai-review-gated-edits; the rest disqualified as mechanical wiring forced by the RuntimeTab/TabState split |
| 24 | Task 9 default: panel markup placed after `#welcome`; two extra CSS rules; `onClosePanel` syncs the menu checkmark | DOM-order constraint recorded in ai-assistant-pane-layout; the CSS additions and checkmark sync disqualified as mechanical |
| 25 | Task 10 default: README bullet and plan/spec markdown use hyphens instead of em-dashes | Disqualified: pre-commit P1 hook compliance, no meaning change |
