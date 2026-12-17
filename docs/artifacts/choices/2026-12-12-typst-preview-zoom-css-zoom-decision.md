# Typst preview zoom: CSS `zoom` on `.typst-doc`, fit-width default

- Date: 2026-12-12
- Status: superseded (zoom target moved from `.typst-doc` to each `.typst-page`: the doc became the scroll container and must stay unzoomed, per `2026-12-17-typst-preview-doc-scroll-container-decision.md`; fit-width default, 0 = fit, 10..500 clamp, persistence, ResizeObserver refit all unchanged)
- Source: docs/artifacts/features/typst-webui-parity/2026-12-12-typst-webui-parity-design.md (Approaches considered, Zoom mechanism), 2026-12-12-typst-webui-parity-report.md

## Choice

The Typst preview zooms by setting the CSS `zoom` property on the `.typst-doc` pages wrapper (not the editor's font-size zoom, not a transform). `settings.previewZoom` is a single global number: `0` means fit-width (the default), any other value is an explicit percent clamped to 10..500. `setPreviewZoom(0)` deliberately keeps `0` instead of clamping to 10 so the Fit button restores fit. `computeFitScale` returns the unrounded scale so fit tracks the pane width exactly; only explicit zooms round. A `ResizeObserver` on `#preview` re-fits while in fit mode (covers window resize and splitter drags). All jump and marker math is ratio-based (pt against `page_sizes`, px against the svg rect), so it is immune to the zoom mechanism.

## Alternatives rejected

- `transform: scale()` plus width compensation: same visible result with extra layout math; kept only as the documented fallback if WebKitGTK misbehaves, not shipped.
- Re-render at a scaled pixel-per-pt (the typst.ts approach): recompiles on zoom for zero crispness gain with vector SVG.
- Per-tab preview zoom: out of scope, one global persisted zoom (spec non-goal).

## Carried constraint

Zoom is persisted under the `klad-settings` key `previewZoom` via the existing `loadSettings`/`saveSettings` read-modify-write; the label shows `Fit` for 0 and `NNN%` otherwise. The marker/click math in `src/preview.ts` must stay ratio-based if the mechanism ever changes.

## Revisit when

WebKitGTK shows `zoom` artifacts (switch to `transform: scale()` with width compensation; public behavior unchanged), or per-tab zoom is requested, or page-precise zoom (fit one page) replaces fit-width.
