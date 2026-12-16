# Highlight palette: CSS variables, typst.app light, derived dark

- Date: 2026-12-12
- Status: superseded (palette values move to `src/themes.ts` per `docs/artifacts/features/themes/2026-12-16-color-themes-design.md`; the 8 `--tok-*` names remain the fixed contract with `src/highlight.ts`)
- Source: docs/artifacts/features/typst-webui-parity/2026-12-12-typst-webui-parity-design.md (Highlighting table, source of truth for values), 2026-12-12-typst-webui-parity-report.md

## Choice

One `HighlightStyle` in `src/highlight.ts` expresses every color as a CSS variable (`var(--tok-keyword)` through `var(--tok-mono)`); the values live in `src/styles.css` under `:root` and `[data-theme="dark"]`. The light palette is copied from typst.app (authoritative); the dark palette is derived from it because typst.app's dark colors are closed-source. Headings and strong are weight 600, emphasis italic, no color (typst.app style). Theme switching therefore needs no editor reconfiguration: the CSS cascade restyles tokens.

## Alternatives rejected

- Two HighlightStyles swapped per theme: requires dispatching a reconfiguration on every theme toggle and duplicating the mapping.
- Hex values baked into the HighlightStyle: same reconfiguration problem, and the palette could not be tuned from CSS.
- Shipping only the light palette: dark theme is a shipped feature (0.3.0).

## Carried constraint

The variable names (`--tok-keyword`, `--tok-string`, `--tok-number`, `--tok-function`, `--tok-interpolated`, `--tok-escape`, `--tok-comment`, `--tok-mono`) are the fixed contract between `src/highlight.ts` and `src/styles.css`; a new token class needs both sides in one change.

## Revisit when

typst.app publishes its dark palette (then realign the dark values), or the token set grows past the eight variables (then restructure the palette table).
