# Schets migration: klad renders note syntax via the shared `schets` package

- **Status:** Approved (user directive + gap decisions, 2026-12-15)
- **Type:** design (`-design`)
- **Branch:** `feat/schets-migration` (cut from `main` at `v0.13.0`)
- **Version plan:** 0.13.0 → **0.14.0** (minor: new 3D plot capability)

## Binding contract and references

- **Binding API contract (approved 2026-12-09):** `~/projects/Tools/schets/docs/artifacts/features/schets/2026-12-09-schets-shared-syntax-design.md` - API names binding; klad's `src/render.ts`/`src/rich-blocks.ts` are named divergence references there.
- **Reference implementation (the pattern to copy):** `~/projects/Hobby/hermes-console/frontend/src/lib/{markdown,mermaid,plot,plot3d}.ts`
- **Deviations + watch-outs from the HC run:** `~/projects/Hobby/hermes-console/docs/artifacts/features/schets/2026-12-14-schets-migration-report.md`
- Recon (2026-12-15, this repo + schets + HC): all facts below are recon-grounded; two recon rounds, verbatim quotes on file.

## 1. Goal

Replace klad's hand-rolled note-syntax rendering with thin adapters over the published npm package `schets@^0.1` (resolves 0.1.0; the stray `0.0.0-stage` registry stub is not matched by `^0.1`). New capability: 3D plot fences (`type: "surface" | "line" | "vector"`) rendered via plotly. Also: bump marked 15→18, add the missing MIT LICENSE. This mirrors the completed hermes-console migration.

## 2. Scope

**In:**
- `src/render.ts` and `src/rich-blocks.ts` replaced by a thin adapter layer over `schets/render`, `schets/mermaid`, `schets/plot`.
- 3D plots via `plotly.js-gl3d-dist-min` (consumer-installed; schets lazy-imports it at runtime).
- marked `^15.0.12` → `^18.0.5` (design-pinned target for klad; schets peer range is `^15 || ^18`).
- MIT LICENSE, README/CHANGELOG/AGENTS.md catalog updates, version bump 0.13.0 → 0.14.0.
- Vitest config addition needed for `vi.mock` to reach schets' lazy imports.

**Out:**
- `schets/live`, `schets/wikilinks`, `schets/citations` adapters - klad has no counterpart (CodeMirror source editor, no wikilinks or citations anywhere). YAGNI. Note: chip *rendering* is baked into schets/render and is inherited anyway (§5.2).
- Any change to the schets repo (gap fixes are separate runs, see §5.1).
- Editor-side highlighting (`src/highlight.ts`), Typst/CSV preview paths, `src/images.ts`, Rust code (only the `tauri.conf.json` version field is touched).
- New Tauri commands, capabilities, dialogs, file associations: none.

## 3. Grounding (recon facts)

- Repo starts clean on `main` at `v0.13.0`; `core.hooksPath` = `.githooks` (Conventional Commits hook active). First commit 2026-07-16; author `Ruben van der Veen`.
- Baseline `npm test`: 29 files, 208 tests, 0 failed. In scope: `render.test.ts` (23 cases, `// @vitest-environment jsdom` pragma) + `rich-blocks.test.ts` (6 cases, no mocks).
- **Import graph:** `src/render.ts` and `src/rich-blocks.ts` are consumed ONLY by `src/preview.ts` and the two test files. `rich-blocks.ts` imports nothing from `render.ts` (CURVE_COLORS lives in rich-blocks.ts). Both files die wholesale.
- `resolveImages` lives in `src/images.ts` (post-sanitize DOM pass over `img[src]`, Tauri `convertFileSrc`). Untouched by this migration.
- klad's Markdown render flow (preview.ts md arm): `pane().innerHTML = renderMarkdown(text)` inside `withScrollPreserved` (choice 2026-12-12 preview-scroll-decoupling), then `resolveImages(pane(), previewBaseDir)`, then `void mountRichBlocks(pane())`.
- Theme: `src/main.ts:171` sets `document.documentElement.dataset.theme`; klad's current rich-blocks.ts owns a `data-theme` MutationObserver + `mermaidThemeFor` mapping (`"dark"` → `"dark"`, else `"default"`).
- schets 0.1.0: `npm view` confirms peers `marked ^15 || ^18`, `marked-katex-extension ^5.1.0`, `katex ^0.18.0`, `dompurify ^3.4.0`; zero runtime deps (mermaid/function-plot/plotly consumer-installed, lazy). klad's current katex 0.18.7 / dompurify 3.4.12 / marked-katex-extension 5.1.13 / mermaid 11.17.2 / function-plot 1.25.4 all satisfy the ranges and stay.
- **Parity verdicts (round 2, verbatim from schets src):** columns extension exists and emits byte-compatible `<div class="md-columns">`/`md-col` (with recursive parse inside columns); mermaid/plot hosts `<div class="mermaid|plot" data-src="…">` byte-compatible incl. `&quot;` escaping; frontmatter table `<table class="frontmatter">` identical, gated behind `features.frontmatterTable` (default off); image `{N%}` → `style="width:N%" data-size="N%"` identical; math guards and escapes byte-identical (shared grammar); DOMPurify ADD_ATTR union = klad's list minus `target` plus `data-latex`/`data-kind`/`data-id`/`data-file-src`; mount guards (`:not([data-rendered])` selector + `isConnected` check after lazy import) and `applyMermaidTheme` (initialize + invalidate + document-wide re-render, `startOnLoad:false`, `securityLevel:"strict"`) match klad semantics. schets' own suite: 337/337 green.
- **Deltas found (all resolved in §5):** (1) non-object plot JSON, (2) citation/wikilink chips always on, (3) no parse-throw fallback in schets, (4) `mermaidThemeFor(undefined)` inverts, (5) image-resolution hook placement (pre-sanitize - unusable for klad).

## 4. Design

### 4.1 Adapter layer (3 modules, ~50 lines total - budget is ~100)

**`src/markdown.ts`** (new):
```ts
import { createRenderer } from "schets/render";
import { escapeHtml } from "schets/grammar";

const renderer = createRenderer({ features: { frontmatterTable: true } });

/** klad's preview survives a marked parse crash: show the raw text. */
export function renderMarkdown(text: string): string {
  try {
    return renderer.renderMarkdown(text);
  } catch {
    return `<pre>${escapeHtml(text)}</pre>`;
  }
}
```
- `features.frontmatterTable: true` - the klad-only schets feature flag (design doc §API sketch). klad's existing frontmatter + plain-`---`-hr fallback tests stay green unchanged.
- **No `resolveImageSrc` hook, no `renderDocMarkdown`:** klad keeps its post-sanitize `resolveImages` DOM pass (§6 rule 4). Recon verified DOMPurify 3.4.12 strips `asset://` srcs, so schets' pre-sanitize rewrite path is unusable on Linux.
- The parse-throw fallback is klad app-level error policy (preview must not blank), not grammar: `escapeHtml` is imported from `schets/grammar` so no escaping logic forks. klad's current fallback has no test; the ported one keeps that status.

**`src/mermaid.ts`** (new):
```ts
import { applyMermaidTheme as apply, type MermaidTheme } from "schets/mermaid";
import { renderMermaidBlocks } from "schets/mermaid";

export { renderMermaidBlocks };

/** klad themes: only "dark" is dark; light/undefined → "default". */
export function mermaidThemeFor(dataTheme: string | null | undefined): MermaidTheme {
  return dataTheme === "dark" ? "dark" : "default";
}

/** schets takes an explicit theme; klad reads it off the document. */
async function applyMermaidTheme(): Promise<void> {
  await apply(mermaidThemeFor(document.documentElement.dataset.theme));
}

new MutationObserver(() => void applyMermaidTheme()).observe(document.documentElement, {
  attributes: true,
  attributeFilter: ["data-theme"],
});
```
- klad does **not** re-export schets' `mermaidThemeFor`: schets inverts the default (`undefined` → `"dark"`); klad's mapping (`undefined` → `"default"`) is pinned by an existing test and kept (host theme decision, §6 rule 5).
- The `data-theme` observer moves from `ensureThemeObserver()` inside the dying `mountRichBlocks` to module scope (created when preview.ts imports this module; `main.ts` sets `data-theme` at boot, firing it once). No HC-style module-scope theme seed: klad cannot render a diagram before `main()` sets the theme (a file must be open). Contingency in §11 if smoke disagrees.
- HC's `mermaidAuto` Svelte action is NOT ported (no Svelte; klad calls `renderMermaidBlocks` one-shot).

**`src/plot.ts`** (new):
```ts
// 2D function-plot payloads and 3D surface/line/vector payloads (plotly) are
// routed inside schets/plot; klad only installs plotly so the lazy import
// resolves.
export { renderPlotBlocks } from "schets/plot";
```
- **No `src/plot3d.ts` module.** schets/plot's `renderPlotBlocks` peeks the fence JSON and routes `type: surface|line|vector` to the plotly mounts internally (unknown `type` → `plot-error`). HC's `plot3d.ts` exists only for its `pdf_render.py` naming parity, which klad lacks. 3D capability = the plotly dependency + this routing.
- No `CURVE_COLORS` re-export (no klad consumer once rich-blocks.ts dies; single-sourced in schets/grammar).

### 4.2 `src/preview.ts` (md arm only)

Imports: `./render` → `./markdown`, `./rich-blocks` → `./mermaid` + `./plot`. The md arm becomes:

```ts
hideErrorBar();
withScrollPreserved(() => {
  pane().innerHTML = renderMarkdown(text);
});
resolveImages(pane(), previewBaseDir);
void renderMermaidBlocks(pane()); // fire-and-forget; schets guards detached nodes
void renderPlotBlocks(pane());    // + routes 3D payloads to plotly
```

`withScrollPreserved` (choice 2026-12-12), `resolveImages` pass, debounce gates, race guards, and everything else in preview.ts are untouched. One-shot mounts (not `watch*` observers): klad re-renders the whole pane, exactly the current `mountRichBlocks` flow; observers solve a live-DOM problem klad doesn't have.

### 4.3 CSS (`src/styles.css`)

- **Chips (with the markdown swap):** minimal styling for `a.cite` / `a.cite-{local,session,web}` / `a.wl` - inert anchors (no `href`), compact mono chip look. Port/adapt from HC's stylesheet (grep `.cite` / `.wl` under `~/projects/Hobby/hermes-console/frontend/src/`), adapted to klad's CSS conventions.
- **Plot chrome (with the rich-blocks swap):** rules for `.plot-wrap`, `.plot-legend`, `.plot-chip`, `.plot-chip-dot`, `.plot-chip-label`, `.plot-legend-toggle`, `.plot-reset` - port/adapt from HC's stylesheet (grep `plot-legend`).
- Existing `.md-columns`, `.mermaid svg`, `.plot-error`, `.mermaid-error` rules stay.

### 4.4 Vitest config (`vite.config.ts`)

Add (keep the per-file `// @vitest-environment jsdom` pragmas; no global environment change):

```ts
test: {
  server: {
    // schets ships as a node_modules package; inlining it lets vitest's
    // mocker reach the lazy function-plot/mermaid/plotly imports it makes.
    deps: { inline: ["schets"] },
  },
},
```

HC-proven (its migration report, Deviation 2 / Choice 10); klad's vitest v3 supports `test.server.deps.inline`. Required because the new mount tests `vi.mock("mermaid" | "function-plot" | "plotly.js-gl3d-dist-min")`.

### 4.5 Test corpus mapping

| Current | New | Notes |
|---|---|---|
| `render.test.ts` (23) | `markdown.test.ts` | All 23 port verbatim against `../markdown` - recon round 2 verified byte-compat, **zero expected-output changes**. Delete the old file in the same task. |
| `rich-blocks.test.ts` (6) | `mermaid.test.ts` + `plot.test.ts` | See below. Delete old file + `rich-blocks.ts` in the same task. |

New/adjusted cases beyond the port:

- **markdown.test.ts additions:** frontmatter flag off (raw `createRenderer()` from `schets/render` renders no `class="frontmatter"` - pins the opt-in flag klad depends on); `target`-stripped link (raw `<a target="_blank" href="https://…">` input → `target` gone, `href` kept; and rendered output contains no `target=`); citation chip `[local:x]` → `class="cite cite-local"` + `data-kind` + `data-id`; wikilink chip `[[Note]]` → `class="wl"` + `data-wl-target`.
- **mermaid.test.ts:** ported `mermaidThemeFor` mapping (`"dark"`→`"dark"`, `"light"`→`"default"`, `undefined`→`"default"` - pins the wrapper, not schets' inverted default); mermaid mount with `vi.mock("mermaid", …)` (HC pattern): renders + stamps `data-rendered`, second call is a no-op (idempotent).
- **plot.test.ts:** invalid JSON (trailing comma) → `plot-error` + visible source (ported, green - schets errors identically); unknown `type` → `plot-error`; 2D mount with `vi.mock("function-plot", …)` (host stamped, plot DOM built); **3D mount** with `vi.mock("plotly.js-gl3d-dist-min", …)`: `{"type":"surface", …}` fence → plotly mount called + host stamped (new capability pin).
- **Gap-pinned case (user decision 2026-12-15):** `it.skip("schets 0.1.0 gap: non-object plot JSON renders an empty chart, klad expects plot-error - un-skip after schets adds the object gate and klad bumps the dep")` carrying a pointer to §5.1. Nothing else in the corpus is re-baselined.

## 5. Decisions

### 5.1 Plot non-object JSON gap - **pin gap, proceed** (user, 2026-12-15)

schets 0.1.0 renders valid-but-non-object plot JSON (`"x"`, `[1,2]`, `5`) as an empty chart; klad renders `plot-error` + source. The fix (object-only gate) belongs in the schets repo - a separate run, new version, dep bump here, then the skipped test is un-skipped. Never patched klad-side. Recorded in CHANGELOG under [Unreleased] as a known delta.

### 5.2 Citation/wikilink chips - **accept + style** (user, 2026-12-15)

schets/render bakes the extensions in (no disable flag); klad inherits `[local:…]`/`[web:…]`/`[session:…]` → `a.cite` and `[[…]]` → `a.wl` chips as part of the shared grammar. klad adds minimal CSS, pins with tests, documents in README/CHANGELOG. Anchors are inert (no href, no click resolution - the wikilinks/citations *adapters* stay skipped).

### 5.3 klad-side design choices

- **One-shot mounts over `watch*` observers** - matches the current `mountRichBlocks` flow; klad has no live round-trip DOM.
- **No plot3d adapter module** - routing is internal to schets/plot; HC's module exists for Python-mirror parity klad lacks.
- **marked bump rides the markdown-swap commit** - old `render.ts` never compiles against marked 18; every task stays green.
- **Parse-throw fallback kept in the adapter** - host error policy using schets' `escapeHtml` (no local fork).
- **Theme seed omitted** - klad cannot render a diagram before `main()` sets `data-theme`; the observer covers the boot set. Contingency: §11.

## 6. Hard rules (binding for every task)

1. **One grammar, never fork.** Any klad behavior schets lacks → STOP that task, record the gap in the report; the fix lands in the schets repo (separate run, new version, dep bump here). Never re-implement syntax locally, never add grammar variants, never patch klad-side.
2. **`target` is deliberately NOT in schets' DOMPurify ADD_ATTR union.** klad's SANITIZE_ATTRS carried it; post-migration it is stripped. marked emits no `target`; recon confirms nothing in klad sets `target`/`rel`/`window.open` anywhere. Pin with a test; never re-add.
3. **Behavior unifications are intended, not regressions:** multiline `$$…$$` inline math, case-insensitive fence keywords, single-source CURVE_COLORS, schets-owned escape semantics + sanitize config, the 500-entry render cache. Pin with tests; don't "fix" them back.
4. **Keep klad's image flow:** the post-innerHTML `resolveImages(root, baseDir)` DOM pass with Tauri `convertFileSrc` stays. No dual-path with schets' `resolveImageSrc` hook.
5. **Mermaid theme detection stays klad-side:** the `documentElement[data-theme]` MutationObserver + klad's theme mapping live in `src/mermaid.ts`, calling schets `applyMermaidTheme`.
6. **Adapter budget ~100 lines.** If the three modules balloon past it, syntax logic is leaking into the host - stop and push it into schets instead (gap report).
7. **No push/merge/tag without user instruction.** Commits land locally on `feat/schets-migration` (AGENTS.md carve-out: approved spec + plan present). Ship = user-merged PR + tag `v0.14.0` (tag push triggers `release.yml` draft release).

## 7. Dependencies (`package.json`)

| Change | Package | Version |
|---|---|---|
| add | `schets` | `^0.1.0` (resolves 0.1.0) |
| add | `plotly.js-gl3d-dist-min` | `^4.1.2` (HC pin) |
| bump (with the markdown swap) | `marked` | `^15.0.12` → `^18.0.5` (design-pinned) |
| keep | `marked-katex-extension` `^5.1.13`, `katex` `^0.18.7`, `dompurify` `^3.4.12`, `mermaid` `^11.17.2`, `function-plot` `^1.25.4` | satisfy schets peers unchanged |

No Cargo.toml dependencies, no tauri.conf.json associations, no capabilities, no index.html changes (catalog rule satisfied).

## 8. LICENSE

Add MIT (`LICENSE`): `Copyright (c) 2026 Ruben van der Veen` (first commit 2026-07-16, sole author; matches schets). Copy schets' LICENSE text, swap the copyright line. README gains a License section.

## 9. Catalogs + version

- **README.md:** Markdown-preview feature bullet - add 3D plots (` ```plot ` with `type: surface|line|vector`, plotly), citation/wikilink chips, note the shared `schets` syntax package; add License (MIT) section.
- **CHANGELOG.md `[Unreleased]`:** Added - 3D plot fences; citation/wikilink chip rendering; MIT license. Changed - note-syntax rendering via the shared schets package (one grammar with hermes-console); marked 15→18; sanitize attrs now the schets union (`target` dropped, dead); plot/mermaid error + theme semantics unified with schets. Known gap - non-object plot JSON renders an empty chart until the schets object gate lands (§5.1).
- **AGENTS.md:** Key Facts preview line (Markdown via marked+dompurify → via the `schets` package); component table row: `| Note syntax | src/markdown.ts, src/mermaid.ts, src/plot.ts | Thin adapters over the schets package (render/mermaid/plot; 2D+3D plots) |`.
- **Version:** `src-tauri/tauri.conf.json` (canonical) + `package.json` + `src-tauri/Cargo.toml` → `0.14.0`.

## 10. Verification

- `npm test` - full suite green; parity corpus ported with zero re-baselined expectations except the single gap-skipped case; new pins: frontmatter flag on/off, `target`-stripped links, chip rendering, 2D/3D mounts (mocked), theme mapping.
- `npm run build` (tsc strict + vite build; plotly lands as a lazy chunk).
- `cd src-tauri && cargo test` (only the conf version is touched on the Rust side; still run as the gate).
- Manual smoke (user, `npm run tauri dev`): multiline math note · frontmatter table · plain `---` hr · 2D + 3D plot fence · mermaid dark/light flip · `[local:x]` / `[[x]]` chips · relative image in a note.

## 11. Risks & contingencies

- **marked 18 vs old code:** the bump rides the swap commit that deletes `render.ts`; no interim state compiles old code against marked 18.
- **plotly bundle:** ~3 MB lazy chunk, loaded only when a 3D fence first renders; vite build size warnings are acceptable, main bundle unaffected.
- **vi.mock escaping schets' lazy imports:** mitigated by the `test.server.deps.inline: ["schets"]` block (HC-proven). If a mock still escapes, escalate as a blocker rather than working around it.
- **Dark-boot mermaid theme:** if smoke shows light diagrams on dark boot, add HC's module-scope seed `void applyMermaidTheme()` to `src/mermaid.ts` (one line, adapter-internal).
- **Guard nuances:** any parity mismatch the ported corpus trips that is NOT on the §5 list is a gap → stop and report (rule 1), never a local patch.

## 12. Alternatives considered

- **watch* observers vs one-shot mounts:** observers rejected - they serve HC's streaming/live DOM; klad re-renders the whole pane per debounce tick.
- **File-for-file HC mirror (incl. plot3d.ts, mermaidAuto):** rejected - dead re-exports and a Svelte action klad can't use; HC's layer is shaped by its live round-trip and Python mirror.
- **`renderDocMarkdown` + `resolveImageSrc` hook:** rejected - pre-sanitize rewrite strips `asset://` (verified); klad's DOM pass stays.
- **Standalone marked-18 dep task:** rejected - interim red risk against `render.ts`; folded into the swap.
- **Dropping the parse-throw fallback:** rejected - preview must not blank on a parse crash; kept via schets' `escapeHtml`.

## Carried constraints (choices log)

`docs/artifacts/choices/` has no markdown/syntax entries - nothing to carry or supersede on this surface. Adjacent active choices constrain preview.ts edits only and are respected: 2026-12-12 preview-scroll-decoupling (`withScrollPreserved` on every innerHTML render path), 2026-12-12 typst-preview-pane-dom (TS-built, `isConnected`-invalidated chrome - no new pane chrome in this migration), 2026-11-09 error-bar (first child, invalidated by innerHTML - untouched).
