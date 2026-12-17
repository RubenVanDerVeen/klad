# Previews keep their own scroll; no editor-to-preview sync

- Date: 2026-12-12
- Status: active
- Source: docs/artifacts/features/typst-webui-parity/2026-12-12-typst-webui-parity-design.md (Summary item 4, Scroll decouple + edit-follow), 2026-12-12-typst-webui-parity-report.md

## Choice

`syncPreviewScroll` and its capture-phase editor scroll listener are deleted: scrolling the editor never moves the preview, for any preview kind (typst, markdown, CSV), and scrolling the preview never moves the editor. Every render path that replaces `#preview` innerHTML (typst apply, markdown re-render, CSV re-render) captures and restores `scrollTop`/`scrollLeft` through one shared `withScrollPreserved` helper, so typing no longer resets the preview to the top. Typst gets edit-follow: after an edit-origin render, the cursor's rendered location is marked and scrolled into view only when it lies outside the pane's visible rect. Markdown and CSV get no edit-follow (no position data). The CSV branch also gained scroll preservation even though the plan named markdown only; it is the same annoyance with the same three-line fix.

## Alternatives rejected

- Keeping any proportional editor-to-preview scroll sync: explicit anti-requirement (the sync was the annoyance being removed).
- Pure-static preview with no edit-follow: rejected by the user in the design round (typst.app feel wanted).
- Markdown edit-follow or source mapping: no position data exists; spec non-goal.

## Carried constraint

The error bar's sticky first-child behavior and `isConnected` invalidation (choice 2026-11-09) are untouched; scroll restore relies on the browser clamping out-of-range values when the new document is shorter. (2026-12-17: the sticky clause no longer holds in typst mode, where the error bar is a static row above `.typst-doc` as the scroll container; `isConnected` invalidation and scroll-restore clamping are unchanged, see `2026-12-17-typst-preview-doc-scroll-container-decision.md`.)

## Revisit when

A markdown source-position mapping exists (then markdown can gain edit-follow), or jump markers need pane-rect-aware placement changes.
