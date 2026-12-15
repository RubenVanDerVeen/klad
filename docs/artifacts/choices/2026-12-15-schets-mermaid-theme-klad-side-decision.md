# Mermaid theme stays klad-side: own mapping, data-theme observer, no module-scope seed

- Date: 2026-12-15
- Status: active
- Source: docs/artifacts/features/schets/2026-12-15-schets-migration-design.md §5.3 + §6 rule 5, 2026-12-15-schets-migration-plan.md Task 4, 2026-12-15-schets-migration-report.md

## Choice

The mermaid theme decision stays in klad's adapter (`src/mermaid.ts`), calling schets' `applyMermaidTheme`:

- klad keeps its own `mermaidThemeFor` mapping (`"dark"` -> `"dark"`, everything else including `undefined` -> `"default"`), pinned by a ported test. schets' own mapping inverts the default (`undefined` -> `"dark"`) and is deliberately NOT re-exported.
- The `documentElement[data-theme]` MutationObserver lives at module scope in the adapter (created when `src/preview.ts` imports the module); `main.ts` sets `data-theme` at boot, which fires the observer once.
- No module-scope theme seed (`void applyMermaidTheme()` at import time): klad cannot render a diagram before `main()` sets the theme, because a file must be open first; the observer covers the boot-time set. hermes-console needs the seed because it boots dark by default.
- The observer is wrapped in `if (typeof MutationObserver !== "undefined")` so the node-environment test suites that transitively import `src/preview.ts` (`preview-pan.test.ts`, `typst-preview.test.ts`) do not crash; in the app and in jsdom the observer is still created at module scope, so the klad-side rule holds.

## Alternatives rejected

- Re-exporting schets' `mermaidThemeFor`: rejected - it inverts klad's pinned `undefined` -> `"default"` default (schets defaults dark, klad defaults light).
- Moving theme detection into schets: rejected - the host owns the theme decision; schets takes an explicit theme argument by design.
- hermes-console's module-scope theme seed: rejected as unnecessary (see Choice); kept as the documented contingency for the dark-boot smoke check.
- Reading the theme per-render instead of one observer: the observer matches the pre-migration `rich-blocks.ts` flow (one observer, document-wide re-render on theme flip).

## Revisit when

- Manual smoke ever shows light mermaid diagrams on a dark boot: add the one-line module-scope seed `void applyMermaidTheme()` to `src/mermaid.ts` (the spec §11 contingency).
- schets ships a theme-observer or theme-seed API of its own: consider adopting it and shrinking the adapter further.
