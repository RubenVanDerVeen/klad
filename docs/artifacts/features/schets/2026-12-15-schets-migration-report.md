# Report: Schets migration

Spec: `2026-12-15-schets-migration-design.md`
Plan: `2026-12-15-schets-migration-plan.md`
Branch: `feat/schets-migration`, cut from `main` at `v0.13.0` (`976b8ed`). Date: 2026-12-15.

## Summary

klad's Markdown, mermaid and plot preview rendering is now owned by the
public npm package `schets` (0.1.0), one grammar shared with
hermes-console. The hand-rolled `src/render.ts` (212 lines) and
`src/rich-blocks.ts` (186 lines) are gone, replaced by a 49-line adapter
layer:

- `src/markdown.ts` (16 lines) - `createRenderer` from `schets/render`
  with klad's `frontmatterTable: true` flag, plus the parse-throw
  fallback (`<pre>` + `escapeHtml` from `schets/grammar`) so the preview
  never blanks.
- `src/mermaid.ts` (28 lines) - re-exports `renderMermaidBlocks`, keeps
  klad's `mermaidThemeFor` mapping (`"dark"` -> `"dark"`, else
  `"default"`) and the module-scope `data-theme` MutationObserver
  calling schets' `applyMermaidTheme`.
- `src/plot.ts` (5 lines) - re-exports `renderPlotBlocks` from
  `schets/plot`.

`src/preview.ts` swaps two import lines and the mount call: one-shot
`renderMermaidBlocks(pane())` + `renderPlotBlocks(pane())` replace
`mountRichBlocks(pane())`; `withScrollPreserved` and the
`resolveImages(pane(), previewBaseDir)` DOM pass are untouched.

New user-visible capability: 3D plot fences. ` ```plot ` payloads with
`"type": "surface" | "line" | "vector"` render via plotly (new
`plotly.js-gl3d-dist-min` 4.1.2 runtime dependency, lazy-loaded as its
own chunk; routing stays inside `schets/plot`, klad adds no
`src/plot3d.ts`). Citation and wikilink chips (`[local:…]`, `[web:…]`,
`[[…]]`) render as inert anchors from the shared grammar, with minimal
klad CSS. `marked` moved 15 -> 18 (18.4.2 installed; the bump rode the
markdown-swap commit that deleted `render.ts`). The repo gained its MIT
`LICENSE` plus a README License section.

Version 0.13.0 -> 0.14.0 (minor, new 3D capability) landed in Task 5
(`5dd603c`) across the canonical source `src-tauri/tauri.conf.json` and
the sync targets `package.json`, `src-tauri/Cargo.toml`, plus the `klad`
entry in `src-tauri/Cargo.lock`. This close-out verified all four agree
at 0.14.0 and added no bump. The CHANGELOG entry stays under
`[Unreleased]`: no dated heading, no link ref, no tag, no push. Release
cutting (tag `v0.14.0`) is deliberate and user-invoked per AGENTS.md.

The one pinned gap: schets 0.1.0 renders valid-but-non-object plot JSON
(e.g. `[1,2]`) as an empty chart where klad used to render `plot-error`.
It is pinned as a skipped test (see Follow-up below), never patched
klad-side; the object gate belongs in the schets repo.

## Branch and commits

| Hash | Subject |
|------|---------|
| `ac0a7c7` | docs(plan): add the schets migration spec and plan |
| `433fa30` | build(deps): add schets and plotly.js-gl3d-dist-min |
| `d081e14` | docs(license): add MIT license |
| `5e234f8` | feat(schets): render markdown via the schets package |
| `87a6393` | feat(schets): mount mermaid and 2D/3D plots via schets |
| `f73e1fc` | docs: catalog the schets note-syntax migration |
| `5dd603c` | chore: bump version to 0.14.0 |
| `dda0bba` | style: merge duplicate schets import and fix formatting nits |
| (this commit) | docs: add schets migration execution report and decision records |

Task-by-task outcome (every task executor PASS + reviewer PASS, first
attempt; no second attempts, no gap-stops, no oracle escalations):

| Task | Outcome |
|------|---------|
| Task 1 (deps) | `433fa30`: `schets@^0.1.0` (resolves 0.1.0) + `plotly.js-gl3d-dist-min@^4.1.2` (lockfile pins 4.1.2) added; marked stayed 15.0.12 until Task 3; baseline untouched. |
| Task 2 (LICENSE) | `d081e14`: root MIT `LICENSE` (Copyright (c) 2026 Ruben van der Veen) + README `## License`. Reviewer PASS with one nit (trailing blank line at EOF); the committed file ends at `SOFTWARE.` + a single newline, verified at close-out. |
| Task 3 (markdown swap) | `5e234f8`: `src/markdown.ts` (16 lines), `src/__tests__/markdown.test.ts` (23 ported cases verbatim + 4 new pins = 27), `src/render.ts` + `src/__tests__/render.test.ts` deleted, `src/preview.ts` import swap, `.cite`/`.wl` chip CSS, marked `^15.0.12` -> `^18.0.5`. All 23 ported cases passed with zero expected-output changes. |
| Task 4 (rich-block swap) | `87a6393`: `src/mermaid.ts` (29 lines as landed), `src/plot.ts` (5), `src/__tests__/mermaid.test.ts` (3 cases), `src/__tests__/plot.test.ts` (4 cases + 1 skipped pinned gap), `src/rich-blocks.ts` + its test deleted, preview.ts mount calls swapped, `vite.config.ts` gained `test.server.deps.inline: ["schets"]`, plot chrome CSS. |
| Task 5 (catalogs + version) | `f73e1fc` (README bullet, CHANGELOG `[Unreleased]`, AGENTS.md Preview line + `| Note syntax |` component row) + `5dd603c` (version 0.14.0), two commits per plan Step 6. Reviewer PASS with one nit (blank line before `## [0.13.0]`), fixed in `dda0bba`. |
| Post-review quick-fix | `dda0bba`: merged the duplicate `"schets/mermaid"` import in `src/mermaid.ts` (29 -> 28 lines), added the missing EOF newline in `vite.config.ts`, inserted the missing blank line before `## [0.13.0]` in `CHANGELOG.md`. Reviewer PASS. |

No test expectation was re-baselined outside the single sanctioned
gap-skip; no klad-side grammar was forked; no commit was rewritten during
close-out.

## Files changed

Diff stat vs `main` (before this close-out commit): 23 files,
+1251/-458.

Per commit (numstat, insertions/deletions as landed):

- `ac0a7c7` (2 files, +900): spec (+233) and plan (+667) committed to
  the feature folder.
- `433fa30` (2 files, +27/-1): `package.json` (+3/-1, two new deps),
  `package-lock.json` (+24/-1).
- `d081e14` (2 files, +26): `LICENSE` (+21), `README.md` (+5, License
  section).
- `5e234f8` (7 files, +64/-219): `src/__tests__/render.test.ts` renamed
  to `markdown.test.ts` (+30/-1: import swap + 4 new pins),
  `src/render.ts` deleted (-212), `src/markdown.ts` (+16),
  `src/preview.ts` (+1/-1), `src/styles.css` (+12, chip CSS),
  `package.json` + `package-lock.json` (marked 18).
- `87a6393` (9 files, +210/-229): `src/__tests__/mermaid.test.ts` (+47),
  `src/__tests__/plot.test.ts` (+60), `src/rich-blocks.test.ts` deleted
  (-41), `src/mermaid.ts` (+29), `src/plot.ts` (+5), `src/preview.ts`
  (+4/-2), `src/rich-blocks.ts` deleted (-186), `src/styles.css` (+58,
  plot chrome), `vite.config.ts` (+7).
- `f73e1fc` (3 files, +19/-3): `AGENTS.md` (+2/-1), `CHANGELOG.md`
  (+16), `README.md` (+1/-2).
- `5dd603c` (4 files, +4/-4): version lines only in
  `src-tauri/tauri.conf.json`, `package.json`, `src-tauri/Cargo.toml`,
  and the `klad` entry in `src-tauri/Cargo.lock`.
- `dda0bba` (3 files, +3/-3): `src/mermaid.ts` import merge (29 -> 28
  lines), `vite.config.ts` EOF newline, `CHANGELOG.md` blank line.

Net source delta: two renderer modules and two test files deleted, three
thin adapters (49 lines total) and two test files added. No Rust source
change; the only `src-tauri/` diffs are the version fields.

## Standardization review

- doc-standardizer (read-only pass over the branch diff): PASS on
  artifact layout, AGENTS.md accuracy, README freshness, and Conventional
  Commits hygiene. Three findings:
  1. CHANGELOG/version "ghost-release" state (version fields at 0.14.0
     while the CHANGELOG's latest dated heading is `[0.13.0]`) - NOT
     fixed by design. The plan and the user defer the release cut
     (rename `[Unreleased]` -> `[0.14.0]`, tag `v0.14.0`) to ship time.
     Recorded below as an open follow-up, not a done item.
  2. `### Known issues` is not a canonical Keep a Changelog 1.1.0
     section type - NOT taken. The heading text is the plan's and the
     spec's verbatim wording (spec §9 asks for a "Known gap" entry);
     recorded as a deliberate deviation.
  3. Decision records missing under `docs/artifacts/choices/` - FIXED by
     this close-out: seven new entries plus seven `index.md` rows (see
     Choices below).
- code-standardizer: PASS on architecture layering, kebab-case paths,
  Conventional Commits, and version sync. Three findings:
  1. Duplicate import from `"schets/mermaid"` in `src/mermaid.ts` -
     FIXED in `dda0bba`.
  2. Missing trailing newline in `vite.config.ts` - FIXED in `dda0bba`.
  3. No TS formatter/linter toolchain anywhere in the repo - DEFERRED,
     not fixed: adding prettier/eslint/typescript-eslint plus hook wiring
     is a repo-wide policy change outside this migration's scope and
     needs owner approval. Carried below under ponytail: deferrals.
- Both audits also confirmed: architecture layering intact (UI modules
  still go through `src/fileio.ts` for IPC; adapters import schets, not
  the backend), the 49-line adapter budget met (spec budget ~100), the
  artifacts layout correct, README free of stale claims (no
  `render.ts`/`rich-blocks`/marked-15 leftovers), and version sync
  across all declared sources.

## Documentation updates

- `README.md`: Task 5 (`f73e1fc`) updated the Markdown-preview feature
  bullet (3D surface/line/vector via plotly, citation/wikilink chips,
  frontmatter table, the shared schets package) and Task 2 (`d081e14`)
  added the License section. Freshness check at this close-out against
  the branch diff: every claim in the bullet traces to the shipped code
  (3D types `surface`/`line`/`vector` routed inside `schets/plot`;
  chips render inert with no click resolution; sanitize config is
  schets-owned; marked 18.4.2 installed; `LICENSE` exists at repo root),
  the Development commands still work as written (`npm test`, `cd
  src-tauri && cargo test`, `npm run build` all re-run green below), and
  no stale path or behavior statement was found. No edits needed.
- `AGENTS.md`: Task 5 updated the Key Facts Preview bullet (schets
  adapters, `marked` + `dompurify` as peers) and added the
  `| Note syntax |` component row. Verified accurate at close-out; the
  component-table row wording follows the plan (spec §9 wording is
  semantically identical). The "Last release: v0.13.0 - 2026-12-14" line
  is untouched and correct: no release cut happened on this branch.
- `CHANGELOG.md`: `[Unreleased]` carries the plan's Added/Changed/Known
  issues text (`f73e1fc`, blank-line nit fixed in `dda0bba`). The
  section stays undated with no link ref, per the deliberate-release
  policy; the `### Known issues` heading is a deliberate deviation from
  canonical KaC section types (see Standardization review).
- `STANDARDS.md`: the repository-layout tree still listed `render` among
  the illustrative `src/*.ts` modules; `src/render.ts` no longer exists.
  Fixed in this close-out: the list now names `markdown, mermaid, plot`
  (the note-syntax adapters) instead. No other STANDARDS.md claim
  changed by the branch.
- `docs/artifacts/choices/`: seven new decision entries for this run
  (see Choices below) plus seven rows in `index.md`. Nothing superseded:
  the spec's carried-constraints check found no pre-existing note-syntax
  entry to flip, and none of the run's decisions contradict an active
  entry.
- Catalog sweep per the AGENTS.md "Adding features, modules, or
  components" rule: `src-tauri/src/main.rs` untouched (no new Tauri
  command), `src/fileio.ts` untouched (no new IPC wrapper),
  `src-tauri/tauri.conf.json` diff is the version line only (no
  association/bundle change), `src-tauri/capabilities/` untouched (no
  new permission), `index.html` untouched (no new dialog markup),
  `package.json`/`src-tauri/Cargo.toml` carry the new frontend deps only
  (no Cargo dependency). Every applicable catalog (README, CHANGELOG,
  AGENTS.md component table) was updated by Task 5 and verified fresh at
  close-out. This repo keeps no skills, agents, or commands catalogs and
  has no `opencode-install.md` or `external-skills.md`; nothing to
  update.
- No PR description written and no PR: the ship PR is user-driven later
  in this run's contract, so nothing was produced for it.

## Verifier output

All gates re-run on the final tree at this close-out; numbers quoted
from the actual runs:

- `npm test`: **Test Files 30 passed (30); Tests 213 passed | 1 skipped
  (214), 0 failed** (duration 5.07s). The single skip is the pinned
  schets 0.1.0 gap:
  `schets 0.1.0 gap: non-object plot JSON must render plot-error
  (un-skip after schets adds the object gate and klad bumps the dep)`
  in `src/__tests__/plot.test.ts`. Baseline at branch start was 29 files
  / 208 tests / 0 failed; the delta is exactly the corpus mapping the
  plan specified (208 - 23 render + 27 markdown = 212 after Task 3;
  212 - 6 rich-blocks + 3 mermaid + 4 plot = 213 passing + 1 skipped in
  30 files after Task 4).
- `npm run build`: clean, **built in 15.62s**. plotly lands as a lazy
  chunk, `dist/assets/plotly-gl3d.min-*.js` at **1,767.35 kB (gzip
  566.85 kB)**, with the accepted post-minification >500 kB chunk-size
  warning; the main bundle is unaffected and the chunk only loads when a
  3D fence first renders.
- `cd src-tauri && cargo test`: **test result: ok. 41 passed; 0 failed;
  0 ignored** (no Rust code changed; only the conf version is
  Rust-side).
- Version agreement (verified, unchanged by this close-out):
  `src-tauri/tauri.conf.json` (canonical), `package.json`, and
  `src-tauri/Cargo.toml` all read **0.14.0**; the `klad` package entry
  in `src-tauri/Cargo.lock` reads 0.14.0; `grep "0.13.0"` over the three
  version files returns no hits. No bump was performed at close-out
  (Task 5's `5dd603c` already landed it); no tag, no push.
- Dependency resolution: `schets@0.1.0`, `plotly.js-gl3d-dist-min@4.1.2`,
  `marked@18.4.2` (with `marked-katex-extension@5.1.13` deduping onto
  18.4.2); no peer warnings.

## Skills loaded

- Plan execution: executor + reviewer subagents per task (Tasks 1-5) and
  for the `dda0bba` quick-fix.
- Structure phase: doc-standardizer, code-standardizer (read-only audits
  of the branch diff).
- Close-out: documenter (this report, decision entries, index rows).
- project-standardization (rubens-project-standardization) references
  for the report and decision-record templates
  (`references/artifacts.md`).
- No pr-description skill: no PR in this run (the ship PR is
  user-driven later); no release-description skill: no release cut.

## ponytail: deferrals

- TS formatter/linter toolchain (prettier/eslint/typescript-eslint + hook
  wiring): deliberately not added. The gap predates this branch, is
  repo-wide, and adding tooling means new devDependencies plus a policy
  decision; carried forward as the code-standardizer's open
  recommendation for a separate project-standardization change.
- Nothing else deferred: no new IPC surface, no new dialogs, no Rust
  work, no capabilities change; the mermaid theme-seed contingency was
  not needed pending the user's smoke pass (see Unverified items).

## Plan deviations and defaults taken

None contradict the design. All were behavior-neutral or
plan-conformant details:

1. The plan and spec text was normalized from em-dash (U+2014) to hyphen
   before the bootstrap commit (`ac0a7c7`): the tracked pre-commit hook
   bans em-dashes in staged markdown and every previously committed
   plan/spec is em-dash free. Meaning unchanged.
2. `src/mermaid.ts` wraps the module-scope `data-theme` MutationObserver
   in `if (typeof MutationObserver !== "undefined")`: the
   node-environment suites `src/__tests__/preview-pan.test.ts` and
   `src/__tests__/typst-preview.test.ts` import `../preview` and would
   crash on an unguarded observer. In the app (and jsdom) the observer
   is still created at module scope, so spec §6 rule 5 holds. Reviewer
   judged it a nit, not a blocker; a code comment records the reason.
3. `package-lock.json` pins `plotly.js-gl3d-dist-min` at 4.1.2 while the
   `package.json` range stays `^4.1.2`; the plan allowed a newer 4.x.
4. The AGENTS.md component-table row wording follows the plan; spec §9
   wording is semantically identical.
5. No mock needed realignment: all plan mocks matched schets 0.1.0's
   actual API (verified against
   `node_modules/schets/dist/{mermaid,plot,plot3d}.js` and schets' own
   tests).
6. The adapter modules total 49 lines (16 + 28 + 5; 50 at Task-4
   landing, one line removed by the `dda0bba` import merge); no syntax
   logic leaked into klad.
7. Task 2's trailing-blank-line nit: the committed `LICENSE` ends at
   `SOFTWARE.` + one newline (verified at close-out; no later commit
   touched the file).

## Unverified items / left for the user

Manual smoke (user, `npm run tauri dev`) - runtime behavior in the
packaged app was not exercised in this headless environment:

1. Multiline math note (`$$…$$` across lines now renders display math;
   intended unification, pinned by tests but worth eyeballing).
2. YAML frontmatter rendered as a table; a plain `---` horizontal rule
   still renders as an hr (not a frontmatter delimiter).
3. A 2D function-plot fence and a 3D surface/line/vector fence (first
   3D render pulls the lazy plotly chunk).
4. Mermaid dark/light flip via theme switch, plus a dark boot (diagrams
   must not render light). Contingency if they do: add HC's module-scope
   seed `void applyMermaidTheme();` to `src/mermaid.ts` (spec §11,
   one line, adapter-internal).
5. `[local:x]` / `[[x]]` chips render as inert mono chips.
6. A relative image in a note resolves against the open file.

Pinned gap follow-up (separate run, schets repo):

- The plot JSON object gate (spec §5.1): schets must error on
  valid-but-non-object plot-fence JSON. After it ships, bump `schets`
  here, un-skip the pinned test in `src/__tests__/plot.test.ts`, and
  drop the `### Known issues` entry from the CHANGELOG.

Ship-time release steps (user-driven; deliberately not done here):

1. Open/merge the ship PR for `feat/schets-migration`.
2. Rename `## [Unreleased]` to `## [0.14.0] - <date>` in `CHANGELOG.md`
   and add the link ref at the bottom; commit as
   `chore(release): v0.14.0`.
3. Tag `v0.14.0` and push it (tag push triggers `release.yml`'s draft
   GitHub release). This also resolves the doc-standardizer's
   "ghost-release" observation: version fields at 0.14.0 with the
   CHANGELOG's latest dated heading still `[0.13.0]` is the expected
   pre-release state on this branch.

## Dispatch Log

| Task | Dispatch | Notes |
|------|----------|-------|
| Task 1 (deps) | executor + reviewer | commit `433fa30`; PASS + PASS, first attempt |
| Task 2 (MIT LICENSE) | executor + reviewer | commit `d081e14`; PASS + PASS, one formatting nit |
| Task 3 (markdown swap) | executor + reviewer | commit `5e234f8`; PASS + PASS, first attempt; all 23 ported cases green verbatim |
| Task 4 (rich-block swap) | executor + reviewer | commit `87a6393`; PASS + PASS, first attempt; gap pinned as a skip |
| Task 5 (catalogs + version) | executor + reviewer | commits `f73e1fc` + `5dd603c` (two logical changes per plan Step 6); PASS + PASS, one nit |
| Structure phase | doc-standardizer, code-standardizer | read-only audits of the branch diff; 3 doc findings (2 by design, 1 fixed here), 3 code findings (2 fixed in `dda0bba`, 1 deferred) |
| Quick fixes (import merge, EOF newline, CHANGELOG blank line) | executor + reviewer | commit `dda0bba`; reviewer PASS |
| Close-out | documenter (this dispatch) | report, 7 decision entries, 7 index rows, STANDARDS.md module-list fix; no bump, no tag, no push |

Self-implementations by the orchestrator: none. Second attempts: none.
Oracle escalations: none. Gap-stops fired: none.

## Choices (candidate ledger)

Seven new decision records under `docs/artifacts/choices/`, one row
each in `index.md`. Candidates 1-13 from the run material, disposition
per candidate:

| # | Candidate | Disposition |
|---|-----------|-------------|
| 1 | Plot non-object JSON gap: pin as a skipped test + upstream schets follow-up (user decision 2026-12-15, spec §5.1) | RECORDED - `2026-12-15-schets-plot-object-gate-gap-decision.md` |
| 2 | Citation/wikilink chips: accept inherited rendering + minimal klad CSS, anchors inert (user decision 2026-12-15, spec §5.2) | RECORDED - `2026-12-15-schets-chips-inherited-inert-decision.md` |
| 3 | One-shot mounts instead of watch* observers (spec §5.3) | RECORDED - inside `2026-12-15-schets-note-syntax-adoption-decision.md` (Choice bullet + rejected alternative + revisit condition) |
| 4 | No `src/plot3d.ts`; 3D surface/line/vector routing stays inside schets/plot (spec §5.3) | RECORDED - inside `2026-12-15-schets-note-syntax-adoption-decision.md` |
| 5 | marked 15 -> 18 bump rides the markdown-swap commit (spec §5.3) | Not a standalone entry: commit-sequencing detail; once landed it constrains nothing. Noted inside the adoption entry's Choice (the swap commit deleted `render.ts`, so no interim state compiled old code against marked 18). |
| 6 | Parse-throw fallback kept in the adapter, using schets' escapeHtml (spec §5.3) | RECORDED - `2026-12-15-schets-parse-throw-fallback-decision.md` (untested by design; the only durable record of why it is host-side) |
| 7 | No module-scope mermaid theme seed; the data-theme observer covers the boot-time theme set (spec §5.3, §11 contingency) | RECORDED - `2026-12-15-schets-mermaid-theme-klad-side-decision.md` (shares the entry with candidate 9; both facets of the same klad-side theme decision) |
| 8 | klad keeps its own post-sanitize resolveImages DOM pass; schets' resolveImageSrc hook unused (spec §6 rule 4) | RECORDED - `2026-12-15-schets-resolveimages-klad-side-decision.md` |
| 9 | klad keeps its own mermaidThemeFor mapping (dark -> dark, else default); schets' inverted default not re-exported (spec §6 rule 5) | RECORDED - same entry as candidate 7 |
| 10 | `target` stays out of the sanitize allowlist, pinned by a test (spec §6 rule 2) | RECORDED - `2026-12-15-schets-target-out-of-sanitize-decision.md` |
| 11 | Adapter budget kept at ~50 lines (spec §6 rule 6) | Not a standalone entry: the budget restates the one-grammar rule as a size detector. Recorded inside the adoption entry's Choice (49 lines, budget ~100) and its Revisit-when (balloon past ~100 = syntax leaking, push into schets). |
| 12 | MutationObserver guard in `src/mermaid.ts` (deviation 2 above) | Disqualified: mechanical test-environment deviation, constrains nothing durable; the reason and upgrade path live in the code comment and this report's deviations section. |
| 13 | Em-dash normalization of the plan/spec (deviation 1 above) | Disqualified: mechanical hook-compliance edit, meaning unchanged; belongs to this report's deviations section, not the registry. |

Spec-level rejected approaches (watch* observers, HC file-for-file
mirror incl. `plot3d.ts` + `mermaidAuto`, `renderDocMarkdown` +
`resolveImageSrc` hook, standalone marked-18 dep task, dropping the
parse-throw fallback) are enumerated in the adoption entry's
Alternatives rejected section. Supersessions: none - no existing
`docs/artifacts/choices/` entry covers note syntax, so no status line
was flipped; the adjacent active choices (preview-scroll-decoupling,
typst-preview-pane-dom, error-bar) constrain `preview.ts` edits and
were respected, not superseded.
