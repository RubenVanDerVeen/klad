# Welcome visibility is pure CSS: #editor:has(+ #welcome:not([hidden]))

- Date: 2026-12-16
- Status: active
- Source: docs/artifacts/features/welcome-page/2026-12-16-welcome-page-design.md (Architecture), 2026-12-16-welcome-page-plan.md Task 1, 2026-12-16-welcome-page-report.md

## Choice

The welcome pane's visibility is expressed entirely in CSS. `#welcome` is a
`flex: 1` child of `#content`, an immediate sibling after `#editor`, and the
rule

```css
#editor:has(+ #welcome:not([hidden])) { display: none; }
```

hides the editor whenever the welcome page is shown (the same
`:has(+ ...)` sibling idiom as
`#preview-handle:has(+ #preview[hidden])` in `src/styles.css`).
`src/welcome.ts` only flips the `hidden` attribute on `#welcome`
(`showWelcome`/`hideWelcome`) and never touches `#editor`; exactly one of
the two panes occupies the editor area, with no overlays and no absolute
positioning.

## Alternatives rejected

- Imperatively hiding `#editor` from `showWelcome()`/`hideWelcome()`: two
  attributes to keep in sync; one missed path leaves both panes visible or
  both hidden.
- An overlay positioned over the editor: needs stacking context and
  pointer-event management for zero benefit; the spec rejects overlays.

## Revisit when

- `#welcome` stops being the immediate next sibling of `#editor` in
  `index.html`: the `:has(+ ...)` selector requires adjacency.
- The layout gains a third pane competing for the editor area: the pairwise
  sibling rule may need an explicit state class instead.
