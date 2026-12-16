# Typst preview paper stays white in every theme

- Date: 2026-12-16
- Status: active
- Source: docs/artifacts/features/themes/2026-12-16-color-themes-design.md (Non-goals, Color keys: hardcoded-color migration map), 2026-12-16-color-themes-plan.md Task 4, 2026-12-16-color-themes-report.md

## Choice

`.typst-page` keeps a hardcoded `background: #fff` (with the comment "paper
stays white: Typst SVG text is baked black") in every theme, light and dark.
The reason: the Typst preview is compiled SVG per page and the compiler bakes
black text into the SVG, so a dark paper would make the text unreadable. The
only paper-adjacent theming is the stronger dark-mode shadow
(`[data-theme="dark"] .typst-page` box-shadow), which is not a color
semantic. The README documents this as a user-facing design note.

## Alternatives rejected

- Theming the paper via a `--paper-bg` var: rejected; without also
  re-coloring the SVG text it actively harms readability.
- Post-processing the SVG to re-color text fills: rejected; out of scope and
  fragile against compiler output changes.

## Revisit when

- Typst SVG output gains a text-color knob (or klad post-processes fills):
  then add `--paper-bg` to the theme contract and drop the hardcode.
