# Typst zoom bar: sticky top strip in #preview, no wrapper column, no Rust gesture work

- Date: 2026-12-14
- Status: superseded (sticky strip cannot pin horizontally; `.typst-doc` became the scroll container and the bars are static rows above it, per `2026-12-17-typst-preview-doc-scroll-container-decision.md`)
- Source: docs/artifacts/features/preview-zoom-bar/2026-12-14-preview-zoom-bar-design.md (Approaches considered), 2026-12-14-preview-zoom-bar-report.md

## Choice

The Typst zoom bar is a slim full-bleed strip pinned to the top of the preview pane (typst.app style), prepended into `#preview` as the first content child after the error bar and held there with `position: sticky; top: 0; left: 0; z-index: 4; margin: 0 -16px` canceling the pane's `0 16px` padding (error-bar precedent, choice 2026-11-09). `z-index: 4` keeps it below the error bar's `5`, so a shown error banner wins the sticky overlap while unscrolled the two stack in flow with no overlap. `onPreviewWheel` is guarded to the `typ` preview kind, so ctrl+wheel over a Markdown or CSV preview is a no-op instead of mutating the persisted `previewZoom`. Linux trackpad pinch stays dead input: WebKitGTK consumes the gesture in its UI-process GestureController and delivers no events to page JS (wry#544, tauri#13115, WebKit bug 194201), so there is no view-zoom to neutralize and no Rust work; the limitation is documented in the README. Supersedes in part the 2026-12-12 preview-pane-DOM choice (the zoom bar moves from last child to first content child); every other clause (TS-built, `isConnected` invalidated, lazily recreated, no `index.html` change) is unchanged.

## Alternatives rejected

- Restructure `#preview` into a non-scrolling column with a `#preview-scroll` child: the "proper" structure with a persistent bar, but it retargets `pane()` scroll references, moves padding, and supersedes two standing choices entries; churn without a requirement the sticky strip fails to meet (YAGNI).
- Keep the floating corner box as a true overlay: smallest change, but rejected by the user in favor of the top bar (discoverability, typst.app feel).
- Rust-side gesture neutralization for Linux trackpad pinch: pointless when the gesture is already inert on WebKitGTK; the wry#544 signal-destruction hack has nothing to neutralize.

## Carried constraint

The zoom mechanism and control set are unchanged (CSS `zoom` on `.typst-doc`, fit-width default 0, clamp 10..500, persisted `previewZoom`, ResizeObserver refit, per the 2026-12-12 css-zoom choice; buttons `-`, `Fit` or `NNN%` label, `+`, `Fit`). Frontend-only change: no Rust, no IPC, no new dependencies, no `index.html` change, no capabilities change.

## Revisit when

`index.html` gains a real preview column (then the sticky-in-scroll-container trick and the prepend order are superseded), the Markdown preview gains its own chrome (then the kind guard and the class scoping should generalize), or WebKitGTK starts forwarding trackpad pinch to page JS (then real pinch zoom becomes possible and the README note retires).
