# Accent contrast: the text color on accent fills is the derived var --accent-contrast

- Date: 2026-12-16
- Status: active
- Source: docs/artifacts/features/styling-rework/2026-12-16-styling-rework-design.md (section 2), 2026-12-16-styling-rework-plan.md Task 2

## Choice

The text color on accent-filled primary buttons (`.btn.primary`) is the
runtime-derived var `--accent-contrast`, computed in `src/themes.ts` by
`applyTheme` from the theme accent's WCAG relative luminance: luminance above
0.55 picks `#1a1a1a`, everything else picks `#ffffff`. It is applied inline
next to the 26 color keys, following the existing `--flash-bg` and
`--overlay-hover` pattern.

- `--accent-contrast` is never stored in theme files and is not a 27th color
  key: the 26-key theme format is unchanged and the theme file format
  version does not bump.
- A custom theme with a light accent therefore gets dark text on the accent
  fill, and a dark accent keeps white text.
- The var is the only place that decides the text color on an accent fill.

## Alternatives rejected

- CSS-only approaches (fixed white text, fixed dark text,
  `color-contrast()`): rejected; the text color has to follow the accent, and
  CSS cannot read the accent's luminance.
- A per-theme stored key for the accent text color: rejected; it would grow
  the theme format for a value the accent already determines.

## Carried constraint

Never hardcode a text color on an accent fill; an accent-filled surface uses
`var(--accent-contrast)`.

## Revisit when

- A theme needs an accent text color outside the two luminance picks: then
  `--accent-contrast` stops being derived and becomes a stored theme key.
