# Report: Binary size slimming + klad-lite flavor

Spec: `2026-12-14-binary-size-design.md`
Plan: `2026-12-14-binary-size-plan.md`
Branch: `feat/app-size`, cut from `main` at `2db5992` (`chore(release): v0.10.2`). Date: 2026-12-14.

## Summary

The full release binary shrank from about 55.3 MB to about 38.8 MB (roughly
30% smaller) by turning on the standard Cargo size knobs (fat LTO, one
codegen unit, `opt-level = "s"`, `panic = "abort"`; `strip` was already on),
with no behavior change. The whole Typst stack is now a default-on cargo
feature, so `npm run tauri build -- --no-default-features` produces a
klad-lite binary of about 4.7 MB (roughly 88% smaller) without the Typst
preview: `.typ` editing, saving, file association, and syntax highlighting
keep working, and the preview pane shows a "not available in this build"
notice by reusing the existing error bar. The compile-latency budget held:
the cached release test proxy went 1.201 s → 1.635 s (1.36x), under the
plan's 1.5x threshold, so the per-crate `opt-level = 3` overrides were not
needed. Release build wall time grew (2m05s → ~3m30s full build; test
rebuild 1m13s → 4m53s), accepted per spec.

Version bumped at this close-out: 0.10.2 → 0.11.0 (minor; the lite build
flavor is a new capability, the size cut is a performance improvement), in a
single `chore(release): v0.11.0` commit touching the canonical source
`src-tauri/tauri.conf.json`, the sync targets `package.json` and
`src-tauri/Cargo.toml`, plus `package-lock.json` and `src-tauri/Cargo.lock`
(which mirror the version string, per the repo's release-commit pattern) and
the CHANGELOG release heading. No tag, no push, no PR: release cutting stays
user-invoked.

## Branch and commits

| Hash | Subject |
|------|---------|
| `9687997` | docs(app-size): add binary-size spec and implementation plan |
| `53671ac` | perf: slim the release profile (fat LTO, single codegen unit, opt-level s, panic abort) (Task 1) |
| `55d6281` | feat(preview): show an unavailable notice for the typst preview in lite builds (Task 3) |
| `0d82923` | feat(typst): gate the typst stack behind a default-on cargo feature for klad-lite builds (Task 2) |
| `38c5923` | docs: document the klad-lite flavor and the slimmer release binary (Task 4) |
| `a7f9bcd` | docs(typst): explain the dead-code allow on the lite stub commands (quick-fix) |
| `7ab9367` | chore(rust): enable the clippy lint group for the backend crate (quick-fix) |
| (this close-out) | docs(reports): add execution report for app-size |
| (this close-out) | docs: record app-size choices and annotate the superseded typst estimate |
| (this close-out) | chore(release): v0.11.0 |

All 4 plan tasks executed and reviewer-passed. Task 3 landed before Task 2
(plan-conformant: Task 3 depends on no other task and its test mocks the IPC
rejection, so the frontend notice was built and verified before the Rust
gate existed).

## Files changed

Diff stat vs `main` (before this close-out): 8 files, +771/-10.

- `9687997` (2 files, +596): the design spec (+133) and the implementation
  plan (+463) committed to git.
- `53671ac` (1 file, +4/-1): `src-tauri/Cargo.toml` `[profile.release]`:
  `lto = "thin"` → `lto = true`, plus `codegen-units = 1`,
  `opt-level = "s"`, `panic = "abort"` (`strip = true` already present).
- `55d6281` (2 files, +48/-1): `src/__tests__/typst-unavailable.test.ts`
  (new, 32 lines, mirroring the typst-error-bar test harness: mocked
  `invoke` rejecting with the marker, `vi.waitFor` on the error bar) and
  `src/preview.ts` (+17): module-level `TYPST_UNAVAILABLE_MARKER` constant
  with the cross-boundary contract comment, and `renderTypstNow` wrapping
  the `compileTypst` call in a try/catch that shows the existing error bar
  with one synthetic error on a marker rejection and rethrows everything
  else.
- `0d82923` (2 files, +100/-8): `src-tauri/Cargo.toml` gains the
  `[features]` table (`default = ["typst"]`, six `dep:` entries) and the six
  typst dependencies became `optional`. `src-tauri/src/typst_compile.rs`
  (+92): every typst-symbol import and implementation item moved under
  `#[cfg(feature = "typst")]` (typst `use` block, `SingleFileWorld`,
  `system_packages()`, `fonts()`, the impl bodies, `mod tests` as
  `#[cfg(all(test, feature = "typst"))]`); `PreviewCache` stays
  unconditional with a cfg'd `inner` field; the marker constant
  `TYPST_UNAVAILABLE` and `unavailable()` are lite-only; and the three
  commands (`compile_typst`, `typst_jump_from_click`, `typst_jump_from_cursor`)
  exist as cfg pairs: real bodies under `#[cfg(feature = "typst")]`, stub
  twins under `#[cfg(not(feature = "typst"))]` returning `Err(unavailable())`
  with signatures copied verbatim (same command, parameter, and return
  types, so Tauri's IPC arg matching is identical).
  `src-tauri/src/main.rs` verified unchanged (`git diff` empty): the module
  decl, `.manage(typst_compile::PreviewCache::default())`, and all three
  `generate_handler!` entries compile identically in both flavors.
- `38c5923` (2 files, +20): `CHANGELOG.md` `[Unreleased]` Added
  (klad-lite flavor) and Changed (slimmer release profile) entries with the
  measured numbers; `README.md` gains the klad-lite build command in
  `## Development` and the "Not available in klad-lite builds" note in
  `## Typst preview`.
- `a7f9bcd` (1 file, +3/-3): the three lite stub `#[allow(dead_code)]`
  attributes carry the same rationale comment as the full-build twins
  (code-standardizer quick-fix; comment parity, no behavior change).
- `7ab9367` (1 file, +3): `[lints.clippy] all = "warn"` in
  `src-tauri/Cargo.toml` (code-standardizer quick-fix; written as `all`
  because cargo rejects a `clippy::`-prefixed key inside `[lints.clippy]`;
  confirmed effective via `cargo clippy -v` showing `--warn=clippy::all`).
- this close-out: this report; two decision records
  (`docs/artifacts/choices/2026-12-14-release-profile-slimming-decision.md`,
  `2026-12-14-typst-cargo-feature-gate-decision.md`) plus their
  `docs/artifacts/choices/index.md` rows; the superseded-estimate annotation
  in
  `docs/artifacts/features/typst/2026-08-10-typst-single-file-preview-design.md`;
  and the `chore(release): v0.11.0` version bump across
  `src-tauri/tauri.conf.json`, `package.json`, `src-tauri/Cargo.toml`,
  `package-lock.json`, `src-tauri/Cargo.lock`, the `CHANGELOG.md` release
  heading and link ref, and the `AGENTS.md` last-release line.

No changes to `src-tauri/src/main.rs`, `src/fileio.ts`,
`src-tauri/tauri.conf.json`, `src-tauri/capabilities/default.json`,
`index.html`, or `.github/workflows/release.yml`, exactly per the spec's
catalog cross-check.

## Measurements

| Quantity | Baseline | Result |
|---|---|---|
| Full release binary, fresh rebuild | 55,864,840 bytes (~55.9 MB), rebuilt at HEAD before the profile change | 38,758,568 bytes (Task 1); 38,758,440 bytes (final verification rebuild; 128-byte build nondeterminism); cited as ~38.8 MB |
| Reference baseline (stale Sep 5 artifact) | 55,304,632 bytes (~55.3 MB), matches the reported Windows installed size | reduction quoted against this: ~30% |
| Lite release binary (`cargo build --release --no-default-features`) | n/a | 4,705,416 bytes (~4.7 MB), ~88% smaller than the full build |
| `compiles_trivial_doc`, cached second run (release) | 1.201 s | 1.635 s = 1.36x, under the 1.5x threshold: no per-crate `opt-level = 3` overrides added |
| Release build wall time | 2m05s | ~3m30s (full build); the test rebuild went 1m13s → 4m53s; accepted per spec |

Both flavors of every size were recorded from actual builds; the CHANGELOG
(38c5923) cites the same numbers. The ~55.3 MB figure is kept as the
reference baseline because it matches the reported Windows installed size
(and is the conservative claim); the fresh pre-change rebuild (~55.9 MB)
was also recorded so the before/after comparison is honest against both.

## Standardization review

- doc-standardizer: PASS, no findings (paths, `docs/artifacts/` layout,
  AGENTS.md accuracy, CHANGELOG placement, Conventional Commits,
  version-sync policy, em-dash rule, README freshness).
- code-standardizer: PASS with findings:
  - FIXED (`a7f9bcd`): the three lite stub `#[allow(dead_code)]` lines got
    the same rationale comment as the full-build twins (comment parity, no
    behavior change).
  - FIXED (`7ab9367`): `src-tauri/Cargo.toml` gained
    `[lints.clippy] all = "warn"`. Written as `all` because cargo rejects a
    `clippy::`-prefixed key inside `[lints.clippy]`; confirmed effective
    via `cargo clippy -v` showing `--warn=clippy::all`.
  - NOT FIXED, deliberately out of plan scope (the plan states "No new files
    elsewhere; no CI changes"): no `rust-toolchain.toml` pin, no
    `rustfmt.toml`, no `.prettierrc.json`, no `eslint.config.js`, no
    `package.json` devDependency or check script, no `.githooks/pre-commit`
    wiring. Carried forward as recommendations for a separate
    project-standardization change.
  - Open recommendation, deliberately not actioned: splitting the 964-line
    `src-tauri/src/typst_compile.rs` into a module. Not to be restructured
    inside this branch; recorded here and in the deferrals.

## Documentation updates

- `CHANGELOG.md`: Task 4 (`38c5923`) wrote the `[Unreleased]` entries with
  the real numbers: Added (klad-lite build flavor, ~4.7 MB vs ~38.8 MB,
  editing/highlighting keep working, notice in the preview pane) and Changed
  (slimmer release profile, ~55.3 MB → ~38.8 MB, ~30% smaller, timing
  1.201 s → 1.635 s = 1.36x under the 1.5x threshold). Verified present;
  not duplicated by this close-out. This close-out's release commit renamed
  the section to `## [0.11.0] - 2026-12-14` following the repo's practiced
  release-commit pattern (`2db5992`): the (now empty) `## [Unreleased]`
  heading stays at the top, the new version heading is inserted below it,
  and the link ref `[0.11.0]: .../releases/tag/v0.11.0` was appended at the
  bottom matching the existing link-ref style.
- `README.md`: Task 4 (`38c5923`) added the
  `npm run tauri build -- --no-default-features  # klad-lite: no Typst
  preview, much smaller` line in `## Development` and the "Not available in
  klad-lite builds" note in `## Typst preview`. Freshness check (this
  close-out, traced against the branch diff): the lite build command is
  valid Tauri CLI usage and matches the shipped feature gate; the Typst
  preview section's lite note matches the shipped notice behavior (error
  bar reuse, non-marker errors propagate); every other command in
  `## Development` (`npm install`, `npm run tauri dev`, `npm test`,
  `cd src-tauri && cargo test`, `npm run tauri build`) is unchanged and
  matches the `package.json` scripts; the "Releases: push a `v*` tag" line
  matches `.github/workflows/release.yml` (which still builds the full
  flavor only, per the spec non-goal); the Install, Features, and Typst
  preview subsections remain truthful. No stale items found; no edits
  needed in this close-out.
- `AGENTS.md`: the Versioning "Last release" line was updated to
  `v0.11.0` - 2026-12-14 in the release commit (repo release-commit
  pattern). The component table and Key Facts are unchanged, per the spec's
  catalog cross-check: `main.rs`, `fileio.ts`, `tauri.conf.json`,
  `capabilities/default.json`, and `index.html` are intentionally
  unchanged; `src-tauri/Cargo.toml` is the dependency catalog and carries
  the feature table (Task 2). This repo keeps no skills, agents, or
  commands catalogs, so no other catalog rows apply.
- `docs/artifacts/features/typst/2026-08-10-typst-single-file-preview-design.md`:
  the line-235 size estimate ("~5-15MB... acceptable for a desktop notepad")
  is annotated as superseded by the 2026-12-14 measurement (typst stack at
  roughly ~50MB of a ~55.3MB binary), pointing at
  `docs/artifacts/features/app-size/2026-12-14-binary-size-design.md`.
  Minimal annotation (one sub-bullet); the old design text is untouched.
- `docs/artifacts/choices/`: two new decision records
  (`2026-12-14-release-profile-slimming-decision.md`,
  `2026-12-14-typst-cargo-feature-gate-decision.md`) and one index row each
  (this close-out). No standing entry is superseded: the feature gate adds
  a build dimension without reversing any recorded choice (the
  embedded-compile, no-server stance is reaffirmed; the preview-cache
  choice's "cache type stays unconditional in `main.rs`" clause is upheld,
  only its field is cfg'd; the error-bar choice is reused, not changed).

## Verifier output

Final verification, all green; working tree clean before this close-out:

- `cd src-tauri && cargo test`: 29 passed, 0 failed (14 `fs_cmds` + 15
  `typst_compile`).
- `cd src-tauri && cargo test --no-default-features`: 14 passed, 0 failed
  (the typst `mod tests` is cfg'd out in the lite flavor; the marker
  contract is covered by the frontend unavailable-notice test).
- `cargo build --release`: success; `target/release/klad` =
  38,758,440 bytes.
- `cargo build --release --no-default-features`: success;
  `target/release/klad` = 4,705,416 bytes.
- `npm test`: 26 test files, 183 tests passed (the new
  `typst-unavailable.test.ts` included).
- `npm run build` (`tsc && vite build`): success.
- `cargo fmt --check`: clean. `cargo clippy --all-targets -- -D warnings`:
  clean in both flavors. `cargo check` and `cargo check
  --no-default-features`: 0 warnings.

## Plan deviations and defaults taken

None contradict the design. Noteworthy details:

1. Task order: Task 3 (frontend notice) landed before Task 2 (feature
   gate). Plan-conformant: Task 3 depends on no other task and its test
   mocks the IPC rejection, so the notice could be built and verified
   before the gate existed.
2. The lite binary measured ~4.7 MB, well under the plan's rough 8-15 MB
   expectation, and the full binary ~38.8 MB, under the expected 42-50 MB;
   the CHANGELOG cites the measured values.
3. The timing method was applied exactly as the plan specified: run
   `cargo test --release compiles_trivial_doc` twice on each side and
   compare only the cached second runs, so rebuild time never pollutes the
   latency signal. The 1.36x result meant the Task 1 Step 5 override
   branch was not taken, by design.
4. The baseline was re-measured fresh at HEAD (55,864,840 bytes) as the
   plan required; the stale Sep 5 artifact (55,304,632 bytes) is kept as
   the reference for the reduction claim because it matches the reported
   Windows installed size. Both recorded above.
5. The final verification rebuild of the full binary differed from the
   Task 1 measurement by 128 bytes (38,758,440 vs 38,758,568): build
   nondeterminism, not a code change; both recorded, cited as ~38.8 MB.

## Skills loaded

- Structure reviews (dispatched by the orchestrator): doc-standardizer,
  code-standardizer (post-plan read-only audits of the branch diff).
- Close-out: documenter (this report, decision records, index rows,
  annotation, ship bump).
- project-standardization (rubens-project-standardization): report and
  decision-record templates, ship-bump and versioning policy.
- release-description: the `chore(release): v0.11.0` commit body (five
  sections; the same text is reserved for the tag annotation and the
  Release page at the user-invoked release cut).
- No PR description written: no PR for this branch per instruction.

## ponytail: deferrals

- Per-crate `opt-level = 3` overrides for `typst-layout`/`typst-eval`:
  not added; 1.36x is under the 1.5x threshold, so the knobs would address
  a regression that was not measured.
- Formatter/linter/toolchain stack (rustfmt.toml, .prettierrc.json,
  eslint.config.js, package.json devDependencies, hook or CI wiring,
  rust-toolchain pin): deliberately not added; the plan states "No new
  files elsewhere; no CI changes". Carried as recommendations for a
  separate project-standardization change (pre-existing repo-wide gaps,
  not branch-caused).
- Splitting the 964-line `src-tauri/src/typst_compile.rs` into a module:
  open code-standardizer recommendation, deliberately not actioned (no
  restructuring inside this branch).
- Wiring the lite flavor into `.github/workflows/release.yml`: spec
  non-goal, recorded as a separate later decision.

## Unverified items / left for the user

Manual Windows smoke test before the release cut (no GUI in the agent
environment) - UNVERIFIED:

1. Full build: live-preview latency feels unchanged while typing (the
   1.36x timing proxy says it should; the plan leaves the final call to
   the user).
2. Lite build: opens, edits, and saves `.typ` files with syntax
   highlighting, and shows the unavailable notice when the preview is
   toggled.

User-invoked (deliberately not done here): the release cut itself - tag
`v0.11.0` (the release commit body holds the annotation text: recover with
`git log -1 --format=%B`, then `git tag -a v0.11.0 --cleanup=verbatim`),
push, and the GitHub Release page. No tag, no push, no PR in this
dispatch.

## Dispatch Log

| Task | Dispatch | Notes |
|------|----------|-------|
| Task 1 (profile slimming + measurement) | executor | commit `53671ac` |
| Task 3 (frontend unavailable notice) | executor | commit `55d6281`; landed before Task 2 (independent leaf) |
| Task 2 (typst cargo feature gate) | executor | commit `0d82923` |
| Task 4 (docs: lite flavor + measured sizes) | executor | commit `38c5923` |
| Quick fix: dead-code allow rationale on the lite stubs | quick-fix executor | code-standardizer finding; commit `a7f9bcd` |
| Quick fix: clippy lint group for the backend crate | quick-fix executor | code-standardizer finding; commit `7ab9367` |
| Structure reviews | doc-standardizer, code-standardizer | doc PASS (no findings); code PASS with findings (two fixed, remainder deferred as out of plan scope, one open recommendation) |
| Close-out | documenter (this dispatch) | this report, two decision records + index rows, superseded-estimate annotation, ship bump to 0.11.0; no tag, no push, no PR |

Self-implementations by the orchestrator: none.

## Choices (candidate ledger)

Two new decision records:
`docs/artifacts/choices/2026-12-14-release-profile-slimming-decision.md`
and
`docs/artifacts/choices/2026-12-14-typst-cargo-feature-gate-decision.md`
(one index row each in `docs/artifacts/choices/index.md`). Candidate-by-
candidate disposition:

| # | Candidate | Disposition |
|---|-----------|-------------|
| 1 | Release profile: fat LTO, `codegen-units = 1`, `opt-level = "s"`, `panic = "abort"`; no per-crate overrides (1.36x under the 1.5x threshold) | Recorded in the release-profile-slimming decision entry |
| 2 | Typst stack gated behind a default-on cargo feature "typst"; lite = `--no-default-features` | Recorded in the typst-cargo-feature-gate decision entry |
| 3 | Cross-boundary marker `typst-preview-unavailable` duplicated as documented constants on both sides | Recorded in the typst-cargo-feature-gate decision entry |
| 4 | Lite stubs keep real command/parameter/return signatures so IPC matching and `generate_handler!` are unchanged; `main.rs` not modified | Recorded in the typst-cargo-feature-gate decision entry |
| 5 | Frontend reuses the existing preview error bar for the notice; non-marker rejections propagate | Recorded in the typst-cargo-feature-gate decision entry |
| 6 | Lite keeps the `.typ` association and syntax highlighting (highlighting is frontend-only) | Recorded in the typst-cargo-feature-gate decision entry |
| 7 | Timing methodology: compare only the cached second run of the release test on each side | Recorded in the release-profile-slimming decision entry |
| 8 | Em-dashes stripped from the spec and plan before commit (pre-commit hook bans U+2014) | Disqualified: hook compliance, mechanical edit, no meaning change, constrains nothing |
| 9 | Close-out lint config: only `[lints.clippy] all = "warn"` added; no toolchain pin, prettier/eslint, hook or CI wiring | Disqualified as a decision: deliberate non-action on pre-existing repo-wide gaps (plan forbids new files and CI changes); adding tooling later contradicts nothing; carried as recommendations in Standardization review and ponytail deferrals |
| 10 | Lite stub `#[allow(dead_code)]` attributes carry the same rationale comment as the full twins | Disqualified: mechanical comment parity (quick-fix `a7f9bcd`), constrains nothing |
| 11 | Version bump 0.10.2 → 0.11.0 (minor), canonical + sync targets, no tag and no push | Disqualified: policy-conformant application of the standing AGENTS.md Versioning rule (feat = minor in 0.x); the bump itself is recorded in `CHANGELOG.md` `## [0.11.0]` and the release commit, not in the choices registry |
| 12 | Lite flavor NOT wired into `.github/workflows/release.yml`; full flavor stays the released artifact | Recorded in the typst-cargo-feature-gate decision entry (spec non-goal; the wiring itself is a separate later decision, named in its revisit-when) |
| 13 | The 2026-08-10 typst design doc's ~5-15MB estimate annotated as superseded | Disqualified: doc bookkeeping (the annotation itself, plus the measurement in the app-size spec, carry it); the constraining decisions it reflects are covered by the two new entries |
