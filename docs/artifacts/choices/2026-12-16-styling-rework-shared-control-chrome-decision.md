# Styling rework: one shared control layer in src/styles.css, no per-surface button CSS

- Date: 2026-12-16
- Status: active
- Source: docs/artifacts/features/styling-rework/2026-12-16-styling-rework-design.md (sections 3, 4, 5, 6), 2026-12-16-styling-rework-plan.md Tasks 1, 4, 5

## Choice

All UI chrome lives in one shared control layer in the single stylesheet
(`src/styles.css`):

- Non-color tokens in `:root`: `--radius-s`, `--radius-m`, `--radius-l`,
  `--shadow-1`, `--shadow-2`, `--dur`.
- One `.btn` system with `primary`, `danger`, and `small` modifiers, used by
  the dialogs and the list rows.
- One shared dialog field style for the dialog inputs, the selects, and the
  find/replace panel inputs.
- One ghost-button rule for the transparent icon buttons (`.tab-close`,
  `#new-tab`, the zoom-bar buttons, the error close): the shared rule carries
  the chrome only, per-surface color and typography stay local.
- One list-row pattern for the packages, theme, and tree rows.
- All new UI colors come from `color-mix()` over the existing 26 vars; no
  new hex literals.

The stylesheet stays a single file: no CSS modules, no utility classes, no
framework. New dialog buttons and fields consume the shared classes (`.btn`,
`.btn.primary`, `.btn.danger`, `.btn.small`) instead of per-surface button
CSS.

## Alternatives rejected

- Per-surface button CSS: rejected; copy-paste drift is what the shared
  `.btn` system replaces.
- A full stylesheet rewrite: rejected; the rework restyles what is there and
  keeps the existing box model where the plan's snippets simplified it.
- A utility-class system: rejected; the markup is hand-written and one class
  per property adds names without adding structure.
- A CSS framework: rejected; the app needs a handful of controls, not a
  framework.

## Carried constraint

The stylesheet stays one file, and the shared classes stay the only button
and field chrome. New surfaces extend the shared rules instead of adding a
per-surface copy.

## Revisit when

- The component count outgrows one stylesheet: split it by concern, still
  plain CSS and still no utility classes.
- A second application wants the same control layer: then the layer moves to
  a shared package, with the same class names.
