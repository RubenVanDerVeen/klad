# Typst preview zoom: compositor `transform: scale()` on a sizer/layer pair, rAF-throttled wheel, debounced persistence

- Date: 2026-12-17
- Status: active
- Source: build session, no plan (build-agent flow)

## Choice

Zoom is no longer applied with the CSS `zoom` property on each `.typst-page` (the zoom clause of the 2026-12-17 doc-scroll-container choice, which itself superseded the 2026-12-12 zoom choice). `zoom` is layout-triggering: every wheel tick forced a full relayout and re-raster of every page's SVG subtree, plus a synchronous localStorage read-modify-write per tick (`persistPreviewZoom`), plus a forced reflow in fit mode (`clientWidth` read after zoom writes): together, the reported laggy, snappy zoom.

New structure per render: `.typst-doc > .typst-pages > .typst-layer > .typst-page*`. `.typst-pages` is the sizer: its box is set to `natural × z` in px, so the scroll extent and centering are correct at every zoom level. `.typst-layer` is the transform target: `width: max-content`, `transform: scale(z)`, `transform-origin: 0 0`, `transition: transform 120ms ease-out`. Pages keep intrinsic pt-based SVG sizing, so sizer resizes never reflow the SVG; scaling is a compositor operation, no re-raster per tick. The natural size is measured once per render (`offsetWidth`/`offsetHeight`) with a pt-based fallback (`naturalSizeFromPages`) for hidden-pane and jsdom renders.

Supporting changes: Ctrl+wheel deltas accumulate and apply at most one nudge per animation frame (`scheduleFrame`, synchronous fallback where rAF is absent); `persistPreviewZoom` writes settings on a 300 ms trailing debounce (fresh load-modify-save preserved inside the write); fit width is cached at render/ResizeObserver time instead of read per tick; `applyZoom` skips the DOM write when layer and percent are unchanged, so the fit-mode ResizeObserver converges. `previewZoom` semantics are unchanged (0 = fit-width, 10-500 clamp, same settings key); the zoom bar, Fit button, `computeFitScale` math and the `.typst-doc` scroll-container role are untouched.

## Alternatives rejected

- Keep CSS `zoom` and only rAF-throttle the writes: one full SVG relayout + re-raster per frame while wheeling is exactly the reported lag; throttling spreads the cost out but keeps it.
- Animate the `zoom` property itself for smoothness: animating a layout property means relayout on every animation frame of a large SVG.
- `transform: scale()` on a single wrapper that is also sized `natural × z`: the transform scales the element's own border box, so that box renders `natural × z²` and double-inflates the doc's scroll extent, hence the two-div sizer/layer split (the pattern pdf.js uses).
- Per-page transform with explicit page width/height: more style writes per tick and per-page measurement, no gain over the single layer.

## Revisit when

Real-browser feel shows the 120 ms transition fighting fast wheel gestures (then drop the transition, keep the transform); or text stays soft after zoom settles because WebKitGTK does not re-raster transformed content at the final scale (then re-render the SVG at the settled scale); or the page gap should scale with zoom again (the 16px gap now lives on `.typst-layer` as a constant).
