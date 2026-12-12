# Typst web-app parity: preview zoom, bidirectional jump, decoupled scroll, line numbers, syntax highlighting

- **Status:** approved (user answered design questions 2026-12-12)
- **Date:** 2026-12-12
- **Source:** user request + clarifying round (line numbers: all files; scroll decouple: all previews; edit behavior: scroll edit into view; zoom controls: Ctrl+wheel + corner controls; highlighting: typst + markdown)
- **Branch (planned):** `feat/typst-webui-parity`

## Summary

Bring Klad's Typst editing to typst.app level with six user-visible upgrades:

1. **Independent zoom** on the Typst render (Ctrl+wheel over the preview plus typst.app-style corner controls: −, %/Fit, +, fit; default fits page width; persisted).
2. **Jump from code to render**: explicit action (menu item + `Ctrl+J`) scrolls the preview to the rendered location of the cursor.
3. **Jump from render to code**: clicking rendered text places the cursor at the corresponding source location (with a brief line flash).
4. **Scroll independence**: the editor→preview proportional scroll sync is removed for *all* preview kinds; the preview's scroll position survives recompiles, and on edit-triggered recompiles the preview scrolls minimally so the edited location is visible (typst.app feel). Markdown preview decouples too but gets no edit-follow.
5. **Line numbers** on every editor tab (all file types).
6. **Syntax highlighting**: Typst code colored like typst.app, plus markdown source highlighting; light and dark themes.

## Current state (recon 2026-12-12)

- Typst compile: `src-tauri/src/typst_compile.rs`, `compile_typst(text, path, root, overrides)` builds a fresh `SingleFileWorld` per call, compiles `typst_layout::PagedDocument` (typst 0.15.1), renders one SVG string per page via `typst_svg::svg`, returns `TypstResult { pages: Vec<String>, errors: Vec<TypstError> }`. No position/span metadata crosses IPC. Warnings dropped.
- Frontend: `src/preview.ts` inserts `pane().innerHTML = pages.map(svg => '<div class="typst-page">' + svg + '</div>')` into `#preview` (the scroll container). Debounced 400 ms for typst, 150 ms markdown. Race-guarded via `renderToken`/`pickRender`.
- Scroll sync exists: proportional, `syncPreviewScroll` (`preview.ts:192-201`) wired to a capture-phase scroll listener on `#editor` (`main.ts:483-489`). Replacing `innerHTML` on every recompile collapses the scroll container, so typing currently resets preview scroll to top, the behavior this feature removes.
- Editor: `src/editor.ts`, CodeMirror 6 with history, search, keymaps, wrap compartment. **No line numbers, no language, no highlighting anywhere.** CM deps: `@codemirror/{commands,search,state,view}`.
- Editor zoom is font-size scaling (settings `zoom`, 10–500, global). No preview zoom. Ctrl+wheel handler exists on `#editor` only (`main.ts:220-228`).
- Settings: localStorage `klad-settings`, `{ wrap, zoom, fontFamily, fontSize, theme }`.
- Error bar: sticky first child of `#preview`, invalidated by `innerHTML` replacement, lazily recreated (choice 2026-11-09).
- Tests: vitest + jsdom (`src/__tests__/`: typst-preview, typst-error-bar, preview-images, debounce, editor, render, uilayout); Rust `#[cfg(test)]` in `typst_compile.rs` (10 tests).

## Goals / non-goals

**Goals**: the six features above, working in both light and dark themes, on Windows (WebView2) and Linux (WebKitGTK), with tests.

**Non-goals:**

- Markdown edit-follow or markdown↔source position mapping (no position data; markdown preview simply stays put).
- Zoom on the markdown/CSV preview.
- Surfacing typst warnings; diagnostics stay the existing error bar.
- Following `Jump::Url` results (clicks on external links in the render no-op in v1).
- Incremental compilation, typst.ts/WASM renderer, tinymist/LSP integration.
- Per-tab preview zoom (one global persisted preview zoom).
- Active-file highlight in the workspace tree (choice 2026-09-30: open-on-click only).

## Approaches considered

### Jump mechanics

- **A (chosen): official `typst-ide` crate + cached last compile.** Add `typst-ide = "0.15.1"` (same version family as pinned typst). It implements both directions on the compiled document: `jump_from_click(world, doc, PagedPosition) -> Option<Jump>` and `jump_from_cursor(doc, source, cursor) -> Vec<PagedPosition>`, handling glyphs, shapes, images, transforms, and clips. `compile_typst` stores its last `(world, document)` in a Tauri-managed cache with a generation counter; two new stateless-ish commands consult it. Correctness comes from the official crate; IPC payload stays small.
- **B: stateless rect map.** Return per-page text rects with byte ranges in `TypstResult`; frontend hit-tests. Rejected: reimplements typst-ide (transforms/clips) approximately and bloats every compile response even when the preview is hidden.
- **C: tinymist/typst.ts preview protocol.** Rejected: WASM renderer or WebSocket server dependency; massively out of scope for an embedded-compile app.

### Zoom mechanism

- **A (chosen): CSS `zoom` on the pages wrapper.** typst-svg output is vector, so scaling stays crisp; `zoom` affects layout so scrollbars and hit-testing math stay natural (all coordinate math in this design is ratio-based and immune to the mechanism). Supported by both WebView2 and WebKitGTK. If WebKitGTK misbehaves, the fallback is `transform: scale()` + width compensation, same public behavior.
- **B: re-render at scaled pixel-per-pt** (typst.ts approach). Rejected: recompiles on zoom for zero crispness gain with vector SVG.
- **C: transform: scale with layout compensation.** Rejected: extra math for the same visible result.

### Highlighting

- **A (chosen): `codemirror-lang-typst` (lezer entry, no WASM) + `@codemirror/lang-markdown`.** v0.6.0 tracks typst 0.15 syntax, exports `typst_lezer()` from the `/lezer` subpath (WASM-free). Markdown via `@codemirror/lang-markdown` (plain; cross-highlighting fenced typst blocks inside markdown wasn't asked for). One `HighlightStyle` backed by CSS variables → light/dark handled by existing `[data-theme]` CSS.
- **B: hand-written Lezer grammar.** Rejected: maintained package exists.
- **C: typst LSP (tinymist) for tokens.** Rejected: server lifecycle in Tauri, overkill.

### Scroll decouple + edit-follow

Remove `syncPreviewScroll` and its listener entirely; preserve `#preview` scroll across `innerHTML` replacement (capture/restore clamped); after an edit-triggered typst render, use `typst_jump_from_cursor` to ensure the cursor's rendered location is visible (`scrollIntoView({block: "nearest"})` only when outside the visible rect). Alternatives rejected: keeping any proportional sync (anti-requirement) and pure-static preview (user chose typst.app edit-follow).

## Design

### Backend (Rust, `src-tauri`)

**Dependencies** (`Cargo.toml`): add `typst-ide = "0.15.1"`.

**`typst_compile.rs`:**

- `TypstResult` gains two serialized fields: `gen: u64` (generation of the cached compile) and `page_sizes: Vec<PageSize>` where `PageSize { width: f64, height: f64 }` in typst pt units (taken from `page.frame.width()/height()` while rendering).
- New managed state (registered via `app.manage()` in `main.rs`):
  ```rust
  struct PreviewCache {
      gen: u64,                       // monotonic, starts 0/1
      world: SingleFileWorld,         // the world the doc was compiled from (includes dirty overrides)
      doc: PagedDocument,             // the last successful compile
  }
  ```
  Held as `Mutex<Option<PreviewCache>>` (or a small struct with an `Option` inside). `compile_typst` gains a `State<...>` parameter; on success it bumps the generation, renders the SVGs, and moves `(world, document)` into the cache. Compile API args are unchanged.
- Two new commands (core logic factored into plain testable functions; commands are thin wrappers):
  ```rust
  #[tauri::command(async)]
  fn typst_jump_from_click(state, gen: u64, page: usize, x: f64, y: f64)
      -> Result<Option<JumpTarget>, String>
  // JumpTarget { file: Option<String>, byte: usize }
  // file: None => main entry (the active tab); Some(relpath) => imported file

  #[tauri::command(async)]
  fn typst_jump_from_cursor(state, gen: u64, byte: usize)
      -> Result<Vec<PagePoint>, String>
  // PagePoint { page: usize /*1-based*/, x: f64, y: f64 /*pt*/ }
  ```
  - `typst_jump_from_click` builds `PagedPosition { page: NonZeroUsize, point: Point(x, y) }` and calls `typst_ide::jump_from_click(&world, &doc, &pos)`. `Jump::File(id, byte)`: if `id == world.main()` → `file: None`; else resolve the vpath (same mechanism `format_diag` already uses for error files) → `Some(vpath)`. `Jump::Url` / `Jump::Position` → `None` (v1 ignores links).
  - `typst_jump_from_cursor` calls `typst_ide::jump_from_cursor(&doc, &source, cursor)` with the entry file's `Source` from the world; returns the positions.
  - Generation mismatch (frontend's `gen` ≠ cached `gen`) → `Ok(None)` / `Ok(vec![])`: stale clicks no-op instead of jumping wrong.
  - Exact `typst-ide` signatures must be verified against docs.rs for 0.15.1 at implementation time (arg/reference shapes may differ slightly from this spec).
- `main.rs`: register both commands in `generate_handler` + `manage` the cache. No capability/ACL changes (custom-command precedent, choice 2026-09-30).

Byte offsets are UTF-8 offsets in the exact `text` string sent to `compile_typst`, the same bytes the frontend computes (see `textpos.ts`).

### Frontend

**`src/fileio.ts`**, extend `TypstResult` TS mirror with `gen: number` and `pageSizes: {width: number, height: number}[]`; add `typstJumpFromClick(gen, page, x, y)` and `typstJumpFromCursor(gen, byte)` wrappers; types `JumpTarget`, `PagePoint`.

**`src/textpos.ts` (new)**, `posToUtf8(text: string, cmOffset: number): number` and `utf8ToPos(text: string, byte: number): number`. JS strings are UTF-16, typst sources are UTF-8 bytes; both directions handle surrogate pairs. Used before invoking jump commands and after receiving jump targets.

**`src/editor.ts`**

- Add `lineNumbers()` to the extension set (all tabs, all file types).
- Add a `langCompartment` (mirroring the existing `wrapCompartment`) + `setLanguage(view, kind)`: `kind === "typ"` → the Lezer typst language from `codemirror-lang-typst/lezer` (stripped to the bare language where the package allows, its default support bundle ships folding/indent/lint and its own HighlightStyle; our CSS-var style wins as the later extension regardless); `kind === "md"` → `markdown()`; else `[]` (plain). `kind` reuses the preview kind values (`"md" | "typ" | "csv"`, null → plain). Language is set at tab creation from the doc kind and reconfigured where `applyPreviewMode` recomputes kind today.
- Export `flashLine(view, line)`: a line decoration (`StateField` + `StateEffect`) that adds a `.cm-flash-line` class for ~800 ms so jumps are visible.

**`src/highlight.ts` (new)**, one `HighlightStyle.define` for typst + markdown tags, with every color expressed as a CSS variable (`var(--tok-keyword)` etc.). Mapping (typst tokens from `codemirror-lang-typst`'s highlight tags; markdown tokens from `@codemirror/lang-markdown`):

| Token | CSS var | Light (typst.app, authoritative) | Dark (derived; typst.app dark is closed-source) |
|---|---|---|---|
| keyword / heading mark | `--tok-keyword` | `#d73948` | `#ef7079` |
| string / math-delim | `--tok-string` | `#198810` | `#57c785` |
| number | `--tok-number` | `#b60157` | `#e695c1` |
| function / link-text | `--tok-function` | `#4b69c6` | `#85a3f5` |
| interpolated / list-marker | `--tok-interpolated` | `#8b41b1` | `#b98ae0` |
| escape / label / ref / math-op | `--tok-escape` | `#1d6c76` | `#58c5d1` |
| comment | `--tok-comment` | `#74747c` | `#8f8f99` |
| monospace / raw | `--tok-mono` | `#6b6b6f` | `#9a9aa0` |

Headings, strong, emphasis are styled typst.app-style with weight/underline (bold headings, bold strong, italic emph), no color. Markdown headings/strong/emphasis follow the same rule. `syntaxHighlighting(highlightStyle)` rides in the `langCompartment`'s extension bundle. If the typst language package's support bundle cannot be stripped, it ships as-is: any grammar-level parse lint is editor behavior (compile diagnostics still live in the error bar), and the extra transitive deps get noted in the catalog check.

**`src/settings.ts`**, add `previewZoom: number` (default `0` meaning "fit width"; else percent clamped 10–500). Update `parseSettings` shape check.

**`src/preview.ts`**, the bulk of the pane work:

- **Scroll decouple:** delete `syncPreviewScroll`; its wiring in `main.ts` (capture-phase scroll listener, ~483-489) is removed. Regression: no preview scroll on editor scroll, for all kinds.
- **Scroll preservation:** `applyTypstResult` captures `#preview` `scrollTop/scrollLeft` before `innerHTML` replacement and restores after (browsers clamp natively), the preview stops resetting to top on every recompile. The markdown render path gets the same capture/restore (markdown re-renders are 150 ms-debounced on typing; without it they reset scroll to top, the same annoyance this removes for typst). The error bar's `isConnected` invalidation pattern is untouched.
- **Render bookkeeping:** module state `lastRender: { gen, pageSizes }` after each successful apply.
- **Pages wrapper:** pages render as `<div class="typst-doc"><div class="typst-page">svg…</div>…</div>` (error bar stays a direct child of `#preview`, sibling of `.typst-doc`, per the 2026-11-09 decision, no index.html surgery anywhere in this feature).
- **Zoom:** module state + `settings.previewZoom`. `0` = fit: `scale = (paneClientWidth − padding) / maxPageWidthPx`, page px width = `pt * 96/72` from `pageSizes`. Applied as CSS `zoom` on `.typst-doc`. Ctrl+wheel over `#preview` (capture, `passive: false`, `preventDefault`) adjusts ±10 from the *effective* zoom (fit locks to explicit on first adjustment), clamped 10–500, persisted via `saveSettings`. A `ResizeObserver` on `#preview` recomputes fit (covers window resize and splitter drags; no separate window listener). Corner controls: `[−] [Fit|123%] [+] [Fit]`, built in TS like the error bar (sticky bottom-right, `float: right`), invalidated/recreated on `innerHTML` replacement with the same `isConnected` pattern; state lives in module variables, not the DOM. Clicks on the controls or the error bar never trigger jump.
- **Render→code jump:** click listener on `#preview`: locate the `.typst-page` index (DOM order = page order), `svgEl.getBoundingClientRect()`, `x_pt = (clientX − rect.left)/rect.width * pageSizes[i].width` (ratio math is zoom-mechanism-agnostic), `page = i + 1`. Invoke `typstJumpFromClick(lastRender.gen, …)`. On `JumpTarget`:
  - `file: null` → target view is the active tab.
  - `file: relpath` → if a tab with that path is open, switch to it; else open the file through the existing open-tab flow (read via `read_file`, resolve under workspace root); if unresolvable (e.g. inside a package), silent no-op.
  - Then `utf8ToPos` on the target tab's text, `dispatch({ selection, scrollIntoView })`, `flashLine(view, line)`. Offsets may drift if the buffer changed mid-flight, accepted (typst.app tolerates the same).
- **Code→render jump:** new export `jumpToPreview()` wired to a "Jump to Preview" menu item (`Ctrl+J`, placed near the existing navigation/zoom items in `menu.ts`; also added to the WebView2-swallowed-keydown fallback list in `main.ts`). If preview visible and kind is typst: `posToUtf8` on the active cursor → `typstJumpFromCursor` → first `PagePoint` → `flashPreviewMarker(pageIdx, x, y, "center")`.
- **Edit-follow:** the doc-change-initiated render path (the one `onDocChanged` feeds) captures the cursor's UTF-8 offset when the compile starts; after a successful apply (gen still current), invoke `typst_jump_from_cursor` and **ensure visible**: place the marker and scroll only if the marker's rect is outside the pane's visible rect (`scrollIntoView({ block: "nearest" })`). User-scrolled position is otherwise untouched. Markdown/CSV renders: no follow (non-goal).
- **Marker util:** `flashPreviewMarker(pageIdx, xPt, yPt, mode)`, absolutely positioned `div.typst-jump-marker` at the converted px offset inside the page element, `scrollIntoView` per mode, fade out ~600 ms. pt→px: `(x_pt / pageWidth_pt) * pageRect.width`.

**`src/main.ts`**, remove scroll-sync listener; wire `initPreviewInteractions()` (wheel/controls/click) once; wire menu action + `Ctrl+J` fallback; pass language kind into editor creation / reconfigure on kind change.

**`src/styles.css`**, token CSS vars in `:root` + `[data-theme="dark"]` (table above); gutter styling (light/dark); `.typst-doc`/`.typst-page` (white page background, subtle border/shadow, centered horizontally when narrower than the pane, vertical stacking with gap); `.typst-zoom` controls; `.typst-jump-marker` (outline box + fade animation); `.cm-flash-line` (background pulse).

**`index.html`**, unchanged.

### Catalog updates (AGENTS.md gate)

- `src-tauri/src/main.rs`: register the two new commands + `manage(PreviewCache…)`.
- `src/fileio.ts`: IPC wrappers.
- `package.json`: `codemirror-lang-typst`, `@codemirror/lang-markdown`, `@codemirror/language` (direct).
- `src-tauri/Cargo.toml`: `typst-ide`.
- `src-tauri/capabilities/default.json`: no change (custom-command precedent).
- `README.md`, `CHANGELOG.md` ([Unreleased] → Added), component table (new `src/highlight.ts`, `src/textpos.ts` rows; preview/editor rows updated).

### Data flow

```
click on preview ──▶ (page, x_pt, y_pt) ──▶ typst_jump_from_click(gen) ──▶ JumpTarget{file,byte}
                                                                        ──▶ switch/open tab, utf8ToPos, cursor + flashLine

Ctrl+J / menu    ──▶ posToUtf8(cursor) ───▶ typst_jump_from_cursor(gen) ──▶ PagePoint[] ──▶ marker + scrollIntoView(center)

typing           ──▶ debounce 400ms ──▶ compile_typst ──▶ {pages, gen, pageSizes} ──▶ apply (scroll preserved)
                                                   └──▶ typst_jump_from_cursor ──▶ ensure-visible(nearest)
```

### Error handling

- Stale `gen`, empty cache, error results, hidden preview, unresolvable imported file, `Jump::Url`: all silent no-ops (`console.warn` at most).
- Scroll restore clamps when the new document is shorter.
- Jump command Rust errors surface as rejected invokes → caught, logged, no-op.

### Testing

- **Rust (`typst_compile.rs` tests, calling the factored impl fns):** click near a known word's glyphs returns a byte offset inside that word's range (tolerant assertion); `jump_from_cursor` at a known offset returns a position on page 1 with y > 0; multi-page doc (explicit `#pagebreak()`) cursor after the break returns page 2; stale `gen` → `None`/empty; main-file click → `file: None`; import click → `file: Some(relpath)`.
- **Vitest:** `textpos` round-trips incl. CJK/emoji; settings parse with `previewZoom` (0 default, clamp, persist); zoom model (fit computation with mocked rects, ±10 steps, clamp, fit↔explicit transitions); decouple regression (editor scroll event does not move `#preview`); scroll preserved across `applyTypstResult`; click coordinate conversion (mocked `getBoundingClientRect`); jump flows with mocked `invoke` (click → cursor + flash; `Ctrl+J` → marker + `scrollIntoView`; stale gen no-op; imported-file target switches/opens tab); language selection per extension; `TypstResult` shape update in `typst-preview.test.ts`.
- **Manual:** `npm test`, `cd src-tauri && cargo test`, then `npm run tauri dev`, zoom via wheel and buttons, click-jump, `Ctrl+J`, type-and-follow, dark theme, markdown tab unchanged apart from line numbers + highlighting.

## Carried constraints (choices log)

- 2026-09-30 workspace-arch-custom-commands: custom unrestricted commands, no capability/scope changes, new commands follow.
- 2026-09-30 typst-active-tab-entry: active `.typ` tab is the compile entry, jump `file: null` means active tab; imports resolve against workspace root.
- 2026-09-30 typst-dirty-buffer-overlay: the cached world already contains dirty-tab overrides, so jump offsets into imported files are valid against tab buffer text.
- 2026-11-09 typst-error-bar: sticky first child of `#preview`, `innerHTML`-invalidated, lazily recreated, preserved; the zoom bar reuses the same pattern; no index.html wrapper surgery.
- 2026-09-30 workspace-tree-scope: no tree highlight on jump target (open-on-click tree unchanged).

## Open items resolved by this spec

- Zoom persistence shape: single `settings.previewZoom` number, `0` = fit-width.
- Jump trigger UX: click (render→code), `Ctrl+J` + menu (code→render), automatic ensure-visible (edit).
- Dark token palette: derived (typst.app dark is closed-source); values in the table above are the source of truth for implementation.
