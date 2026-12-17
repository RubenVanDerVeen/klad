# Typst preview apply: byte-diff page patching, skip on identical output, 250 ms debounce

- Date: 2026-12-17
- Status: active
- Source: build session, no plan (build-agent flow)

## Choice

`applyTypstResult` no longer wipes the whole preview on every compile. `lastRender` carries the applied SVG strings, and three paths follow: byte-identical output does no DOM write at all (only the generation counter moves); same page count with diffs patches `innerHTML` on just the differing `.typst-page` elements (unchanged pages keep node identity, so they are never re-parsed, re-laid-out, or repainted, and the scroll position is naturally preserved); a page-count change or an error-to-success transition falls back to the full rebuild. `measureNaturalSize()` re-runs only when a `page_sizes` entry changed. The patch path deliberately skips a synchronous `clientWidth` read; the `.typst-doc` ResizeObserver covers scrollbar toggles a frame later.

Byte comparison is sound because typst-svg output is deterministic (unseeded `SipHasher13` ids, `FxBuildHasher` ordering, outline glyphs); the only nondeterminism is `datetime.today()`, which changes across midnight, where a diff-triggered rebuild is the correct outcome anyway. The edit-to-compile debounce drops from 400 ms to 250 ms: the 400 ms floor was justified by compile weight, which the source session and patching removed. The compile IPC contract, race guard, and error banner behavior are unchanged.

## Alternatives rejected

- Keyed DOM morphing (vdom-style reconciliation): far more machinery than a string comparison over a small page array.
- Always rebuild and trust the browser: there is no HTML-parse cache; every compile paid full parse + layout + paint for every page.
- Keep the 400 ms debounce: its premise (heavy compile) is gone; 250 ms still coalesces typing bursts.
- Call `refreshFitWidth()` on the patch path: forces a synchronous layout per keystroke; the ResizeObserver already reacts to fit-relevant width changes.

## Revisit when

Single-page documents grow so large that one changed page means re-parsing the whole document anyway (string compare stays cheap, the patch just approaches a rebuild, which is acceptable); or fit-width mode visibly lags one frame on scrollbar toggles and the synchronous read is wanted back.
