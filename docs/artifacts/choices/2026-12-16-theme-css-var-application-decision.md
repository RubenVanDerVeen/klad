# Theme application: TS registry, 26 inline CSS custom properties, 3 derived vars

- Date: 2026-12-16
- Status: active (extended 2026-12-16 with the third derived var; supersedes the value-location half of `2026-12-12-highlight-palette-css-vars-decision.md`; the 8 `--tok-*` names remain its carried constraint)
- Source: docs/artifacts/features/themes/2026-12-16-color-themes-design.md (Architecture, Color keys, Built-in palettes), 2026-12-16-color-themes-plan.md Tasks 2 and 4, 2026-12-16-color-themes-report.md

## Choice

All themes, built-in and custom, are plain data objects in `src/themes.ts`
(`Theme` = name, appearance, 26 colors). One function, `applyTheme(theme)`,
applies a theme: it writes every color as an inline CSS custom property on
`document.documentElement` (inline beats the `:root` fallback), computes three
derived vars, and sets `data-theme` to the theme's appearance (which drives
`color-scheme`, scrollbars, and the mermaid observer):

- The 26 keys are the theme contract: base 9, editor 6, syntax 8 (`tok-*`),
  errors 3. Every theme color in the app is one of them.
- Derived, never stored in theme files: `--flash-bg` = `tok-keyword` at 18%
  alpha, `--overlay-hover` = `fg` at 10% alpha, `--accent-contrast` = the
  accent's WCAG relative luminance picks `#1a1a1a` above 0.55 and
  `#ffffff` below it (all computed in `applyTheme`).
- Palette values (light, dark, and every later theme) live in TypeScript
  theme data, not in `styles.css`. `styles.css` keeps only the light palette
  in `:root` as the pre-JS first-paint fallback, `color-scheme` rules keyed
  on `[data-theme]`, and component rules that consume vars; the
  `[data-theme="dark"]` palette block is deleted (dark values come from TS).
- The styles.css migration converted colors only. The existing box model was
  kept where the plan's snippets simplified it (`background-color` wording,
  the gutter `border-right`, the `#preview-error` `border-bottom`).

CodeMirror needs no compartment or reconfiguration: the vars cascade into
its DOM, so `src/highlight.ts` is unchanged.

## Alternatives rejected

- A CodeMirror compartment or EditorView reconfiguration per theme:
  rejected; the CSS cascade already restyles the editor and tokens, and
  reconfiguration would duplicate that work on every switch.
- Palette values kept in `styles.css` `:root`/`[data-theme="dark"]` blocks
  (the 2026-12-12 arrangement): superseded; custom themes are data, so
  runtime-applied inline vars are the single application path.
- OS `prefers-color-scheme` detection: rejected (non-goal); the theme stays a
  persisted user setting and `data-theme` is always set from the theme's own
  appearance.
- Theme marketplace, online sync, per-file or per-syntax themes, per-theme
  editor font/size: rejected non-goals; font stays a separate setting.

## Carried constraint

The 8 `--tok-*` names (`--tok-keyword`, `--tok-string`, `--tok-number`,
`--tok-function`, `--tok-interpolated`, `--tok-escape`, `--tok-comment`,
`--tok-mono`) are the fixed contract between `src/highlight.ts` and the theme
system: a new token class needs `src/highlight.ts` and `COLOR_KEYS` changed
together. The light token palette still follows typst.app; the dark palette
is derived from it because typst.app's dark colors are not public.

## Revisit when

- A 27th color key is needed: extend `COLOR_KEYS`, the validation, and every
  built-in in one change, and decide whether the theme file format version
  bumps.
- A theme needs an accent text color outside the two luminance picks: then
  `--accent-contrast` stops being derived and becomes a stored theme key.
- typst.app publishes a dark palette: realign `DARK_THEME` token values.
- A theme must restyle CodeMirror structure (not just colors): then a
  compartment becomes necessary; until then the cascade holds.
