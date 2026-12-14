# Preview zoom top bar: design

- Date: 2026-12-14
- Status: approved (user design round 2026-12-14)
- Source: user report after v0.10.1

## Problem

Three issues in the Typst preview pane:

1. The zoom bar (`.typst-zoom`) scrolls horizontally with the paper. It is
   `position: sticky; bottom: 12px` as the last child of `#preview` (the scroll
   container). Sticky pins it vertically only; horizontally it is in flow, so
   panning a zoomed document moves it away.
2. Trackpad pinch zoom does not work on the user's Linux laptop. Research
   (wry#544, tauri#13115, WebKit bug 194201): WebKitGTK consumes trackpad
   pinch in its UI-process GestureController (since WebKitGTK 2.24) and
   delivers no events at all to page JS; it cannot be observed or cancelled
   from the frontend. On Windows/WebView2, trackpad pinch arrives as a
   synthetic ctrl+wheel event, which `onPreviewWheel` already handles.
3. Drive-by bug found in recon: `onPreviewWheel` has no preview-kind guard, so
   ctrl+wheel over a Markdown or CSV preview silently nudges and persists the
   Typst `previewZoom` setting with no visible effect.

## User decisions (2026-12-14)

- Zoom UI: a top bar, typst.app style. Slim strip pinned at the top of the
  preview pane, replacing the floating corner box. Pane-local only; no new
  app-window bars.
- Pinch on the user's laptop does nothing today, so there is no native
  WebKitGTK view-zoom to neutralize. No Rust work (the wry#544
  signal-destruction hack is pointless when the gesture is already inert).
  Frontend-only change; the top bar gives always-available zoom controls and
   ctrl+wheel still works everywhere.
- Control set unchanged: `-`, percentage label (`Fit` or `NNN%`), `+`, `Fit`
  (fit-width).

## Approaches considered

1. **Sticky top strip (chosen).** Reuse the error-bar pattern (choice
   2026-11-09): TS-built bar, prepended into `#preview`, `position: sticky;
   top: 0; left: 0`, full-bleed via `margin: 0 -16px`. Follows the standing
   preview-chrome constraint (choice 2026-12-12: TS-built, `isConnected`
   invalidated, lazily recreated, no `index.html` change). Small diff: CSS
   rewrite plus DOM order change.
2. **Restructure `#preview` into a non-scrolling column with a scroll child**
   (TS-lazily-created `#preview-scroll`). The "proper" structure and a
   persistent bar, but it retargets `pane()` scroll references, moves padding,
   and supersedes two standing choices entries. Churn without a requirement
   that option 1 fails to meet. Rejected (YAGNI).
3. **Keep the floating corner box as a true overlay.** Smallest change, but
   rejected by the user in favor of the top bar (discoverability, typst.app
   feel).

## Design

### DOM and creation

- `buildZoomBar()` / `ensureZoomBar()` stay in `src/preview.ts`, TS-built,
  `isConnected`-invalidated, lazily recreated after `pane().innerHTML`
  replacement (choice 2026-12-12 pattern, unchanged).
- The bar is now **prepended** to `#preview` (first content child, before
  `.typst-doc`) instead of appended, so its natural flow position is the top
  of the pane and sticky-top pins immediately.
- The `#preview-error` bar still prepends ahead of it when an error renders,
  so the error banner stacks above the zoom bar. Class name `.typst-zoom` and
  the button set are unchanged, so the existing guards
  (`closest(".typst-zoom")` in pointerdown and click) keep working.
- The zoom label already updates on every mutation through the existing
  `refreshZoomUI()` (`setPreviewZoom`, the render path, the bar rebuild, and
  the ResizeObserver refit all call it; existing tests cover `Fit` ->
  `110%` -> `120%` without a re-render). No label work is needed and none is
  planned.
- Position change vs choice 2026-12-12 (preview pane DOM): the bar moves from
  last child to first content child (after the error bar). That supersedes in
  part the recorded "the zoom bar is its last child" clause; every other
  clause (TS-built, `isConnected` invalidated, lazily recreated, no
  `index.html` change) is preserved. The partial supersession is recorded on
  that choices entry during execution, and a new decision entry lands at
  close-out.

### CSS (`src/styles.css`)

- `.typst-zoom` becomes a full-bleed horizontal strip:
  `position: sticky; top: 0; left: 0; z-index: 4; margin: 0 -16px;`
  plus `display: flex; gap: 2px; padding: 4px 8px;` and a solid strip
  background, border-bottom only, light and dark variants. The old
  `bottom: 12px`, `margin-left: auto`, `margin-top: auto`,
  `width: max-content`, and floating-box shadow/rounded corners are removed.
- `left: 0` pins the strip when zoomed content overflows horizontally (the
  reported bug). `top: 0` pins it vertically. `margin: 0 -16px` cancels the
  pane's `0 16px` padding, matching the error-bar full-bleed precedent.
- `z-index: 4` stays below the error bar's `5`: while an error banner is
  shown and the pane is scrolled, both stick to `top: 0` and the error banner
  wins; the zoom bar is hidden only in that transient state. Unscrolled, they
  stack in flow (error above, zoom bar below) with no overlap.
- Dark theme rules updated to the strip style.

### Wheel guard

- `onPreviewWheel` early-returns unless the current preview kind is `typ`
  (module state; `setPreviewKind` already exists, add a read if needed).
  Ctrl+wheel over Markdown/CSV previews becomes a browser no-op instead of
  mutating and persisting `previewZoom`.

### Untouched on purpose

- Zoom mechanism: CSS `zoom` on `.typst-doc`, fit-width default (`0`), clamp
  10..500, `settings.previewZoom` persistence, `computeFitScale`,
  ResizeObserver refit (choice 2026-12-12, all preserved).
- Scroll preservation (`withScrollPreserved`), drag-pan handlers,
  click-to-jump, error bar behavior (choice 2026-11-09).
- No Rust, no IPC, no new dependencies, no `index.html` change, no
  capabilities change.
- Linux trackpad pinch stays dead input (platform limit); README gains a note
  so it is documented rather than surprising.

### Testing (Vitest, jsdom per-file pragma)

Follow the `preview-zoom.test.ts` pattern (mock `@tauri-apps/api/core`,
`#preview` div, `setPreviewKind`/`setPreviewVisible`, `renderPreviewNow` +
`vi.waitFor`):

- The bar is now the first pane child (before `.typst-doc`), not the last
  (the existing `preview.lastElementChild` assertion moves).
- Ctrl+wheel in `md` kind does not change or persist the zoom: with a
  rendered Typst preview still in the pane, switch kind to `md`, dispatch
  ctrl+wheel, and assert the label stays `Fit` and `defaultPrevented` is
  false; in `typ` kind the existing wheel test already covers the nudge.
- jsdom limits honored: no PointerEvent, no ResizeObserver, no computed
  sticky layout; structure and state only, as today.

## Non-goals

- Pinch-to-zoom the render on Linux (impossible from page JS; documented).
- Rust-side gesture neutralization (user's pinch is already inert).
- Fit-page preset, 100% button, stepped typst.app zoom increments, per-tab
  zoom, menu zoom entries for the preview, editor zoom changes.
- Restructuring `#preview` or touching `index.html`.

## Versioning and commits

- Versioned: canonical source `src-tauri/tauri.conf.json` (sync
  `package.json`, `src-tauri/Cargo.toml`). Expected bump: **patch, 0.10.1 ->
  0.10.2** at release cut, consistent with the 0.10.x polish batches.
- Implementation lands as a single Conventional Commit bundling the bar and
  the wheel guard (one logical change; repo rule). Suggested:
  `feat(preview): pin zoom controls as a top bar in the typst preview` if the
  bar dominates, or `fix(preview): ...` if reviewed as pure rework; either
  defensible, pick one. Docs/catalog updates land as a separate `docs:`
  commit; release as `chore(release): v0.10.2`.

## Verification

- `npm test` (jsdom preview tests updated/added), `npx tsc --noEmit`,
  `cd src-tauri && cargo test` (must stay green, unchanged).
- Manual smoke (append to plan): zoom bar pinned while scrolling both axes on
  a zoomed doc; error banner stacks above; dark theme strip contrast; label
  updates on +/−/Fit/ctrl+wheel; ctrl+wheel over a Markdown preview changes
  nothing; pinch on Linux still inert (expected, documented in README).
