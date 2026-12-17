# Typst preview: `.typst-doc` is the scroll container; bars are static rows above it

- Date: 2026-12-17
- Status: active
- Source: build session, no plan (build-agent flow)

## Choice

In typst mode `#preview.typst-preview` stops being the scroll container (`overflow: hidden`, `padding: 0`); `.typst-doc` becomes the scrollport (`overflow: auto; flex: 1 1 auto; min-height: 0; padding: 16px`). The zoom bar and the error bar are therefore plain in-flow flex rows pinned above the doc, no longer `position: sticky` strips, and `#preview-error`'s `margin: 0 -16px` full-bleed is scoped to `#preview:not(.typst-preview)` (md/CSV keep the padded, scrolling pane; typst bars need no bleed). TS-side, a `scrollEl()` helper (`.typst-doc` when present, else the pane) retargets every scroll interaction: `withScrollPreserved` (capture before, restore into the recreated element after), the drag-pan handlers, and `ensureEditVisible`'s visible-rect check. Fit width now measures the doc's `clientWidth` (excludes its own scrollbar, so fit is exact) with the pane as fallback, and the ResizeObserver additionally observes the current doc so fit refreshes when its scrollbar appears/disappears.

Consequence of the restructure: CSS `zoom` moved from `.typst-doc` (2026-12-12 choice) onto each `.typst-page`, the scroll container must stay unzoomed or its `clientWidth` becomes zoom-scaled and the fit math (and page centering) breaks. The 16px page gap no longer scales with zoom (constant gutter). Supersedes the 2026-12-14 zoom-bar-top-strip choice (sticky strip): `position: sticky` can pin the bar vertically but has zero horizontal range (containing block = scrollport width), so past fit width the bar travelled with the paper, the reported bug. It is the restructure that decision rejected as YAGNI; the trigger its author set ("the sticky strip fails to meet a requirement") arrived with the horizontal-scroll bug report.

## Alternatives rejected

- Keep the sticky bars and pin horizontally with JS (`transform: translateX(scrollLeft)` on pane scroll): two sources of truth, per-frame JS for a layout problem, janky against smooth scrolling.
- Move the bars inside `.typst-doc` and rely on sticky both axes: the bar's containing block is the full scroll-content width, so a spanning bar puts the buttons at content-left, out of view when scrolled right, the same bug from the other side.
- Measure fit from `pane().clientWidth` (still unzoomed) and keep zoom on the doc: ignores the doc's scrollbar width, so fit mode overflows horizontally by the scrollbar and shows a horizontal scrollbar at fit.

## Revisit when

Markdown/CSV previews need pinned chrome too (then the padding/scroll split generalizes), or the constant 16px gutter is judged wrong and gap-scaling is wanted back (zoom a wrapper inside the doc instead).
