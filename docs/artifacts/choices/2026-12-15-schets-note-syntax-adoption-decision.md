# Schets note-syntax adoption: klad renders markdown/mermaid/plot via the shared `schets` package

- Date: 2026-12-15
- Status: active
- Source: docs/artifacts/features/schets/2026-12-15-schets-migration-design.md (§4 adapter layer, §5.3 klad-side design choices, §6 hard rules), 2026-12-15-schets-migration-plan.md, 2026-12-15-schets-migration-report.md

## Choice

klad's Markdown, mermaid and plot preview rendering is owned by the public npm package `schets` (runtime dependency, `^0.1.0`, resolves 0.1.0; one grammar shared with hermes-console). The hand-rolled `src/render.ts` (212 lines) and `src/rich-blocks.ts` (186 lines) are deleted; `src/markdown.ts`, `src/mermaid.ts` and `src/plot.ts` are thin adapters totaling 49 lines (16 + 28 + 5; budget ~100). Grammar, math, extensions, the DOMPurify sanitize config, mount guards, error semantics and the 500-entry render cache live in schets. Rules locked in with the adoption:

- **One grammar, never fork.** Any klad behavior schets lacks is a gap report, not a local patch; the fix lands in the schets repo (separate run, new version, dep bump here). The 3D surface/line/vector routing stays inside `schets/plot`; klad has no `src/plot3d.ts` (its 3D capability is the `plotly.js-gl3d-dist-min` dependency plus the re-export; plotly lazy-loads as its own chunk).
- **One-shot mounts, not watch\* observers.** `src/preview.ts` calls `renderMermaidBlocks(pane())` + `renderPlotBlocks(pane())` fire-and-forget per render tick: klad re-renders the whole pane per debounce tick, so hermes-console's live-DOM watchers solve a problem klad does not have.
- **Adapter budget ~100 lines as the fork detector.** If the three modules balloon, syntax logic is leaking into the host: stop and push it into schets instead.
- **marked 15 -> 18** (`^18.0.5`, 18.4.2 installed) rode the markdown-swap commit that deleted `render.ts`, so no interim state compiled old code against marked 18; schets peers `^15 || ^18` and hermes-console runs the same 18 combination.
- **Behavior unifications shipped with the package are intended, pinned by tests where testable:** multiline `$$…$$` display math, case-insensitive fence keywords, single-sourced plot colors, schets-owned escape semantics and sanitize config, 500-entry render cache. Do not "fix" them back.

## Alternatives rejected

- Keeping the hand-rolled `src/render.ts`/`src/rich-blocks.ts` (status quo): the grammar existed in per-project copies that were already drifting between hermes-console and klad; every future syntax tweak would stay per-project.
- A file-for-file hermes-console mirror (including `src/plot3d.ts` and a `mermaidAuto` action): dead re-exports and a Svelte action klad cannot use; HC's layer is shaped by its live round-trip and Python mirror, which klad lacks.
- Patching klad-side syntax for a klad-only need: rejected by the one-grammar rule; gap-report and upstream instead.
- A standalone marked-18 dependency task: interim red risk against the old `render.ts`; folded into the swap commit.
- `schets` as a devDependency: the syntax is shipped code, not tooling.
- `watch*` observers instead of one-shot mounts: rejected (see Choice); klad has no live round-trip DOM.

## Revisit when

- schets pre-1.0 churn bites (0.x breaking releases): pin an exact version in `package.json` instead of `^0.1.0` until the syntax stabilizes.
- The three adapter modules together exceed ~100 lines: syntax logic is leaking into klad; move it into schets and shrink the adapters back.
- klad gains a live/streaming preview DOM (no full innerHTML swap): the one-shot-mount choice may flip to schets' watchers then.
- klad needs 3D-specific host wiring that schets cannot carry: revisit the no-plot3d-module split then.
- A klad-only syntax need appears: upstream it into schets first; never fork.
