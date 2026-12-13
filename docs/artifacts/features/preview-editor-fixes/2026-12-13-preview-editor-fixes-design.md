# Preview and editor polish fixes (post v0.10.0) - Design

Date: 2026-12-13
Status: approved
Source: user feedback on v0.10.0; recon by explore subagent (file:line refs verbatim below)

## Context

Five defects/requests against the shipped v0.10.0:

1. Syntax highlighting gaps: `datetime.today().display()` leaves `today` and `display` unstyled; the `#` in `#figure` / `#box` is purple while `figure` / `box` are blue.
2. Zoomed-in Typst preview clips the left edge of the page and cannot scroll there.
3. Touchpad zoom (pinch) and panning on the render should work.
4. The line number of the cursor line should be highlighted.
5. Soft-wrapped continuation lines should inherit the logical line's indentation.

All fixes are frontend-only. No Rust, IPC, or settings-schema changes.

## Findings (recon)

- Grammar: `codemirror-lang-typst@0.6.0` hand-written parser tags `Hash: typstTags.interpolated` (purple via `--tok-interpolated`) and `"FieldAccess/Ident": tags.propertyName` unconditionally, even in call position (`node_modules/codemirror-lang-typst/dist/lezer.js:4591-4616`). `MathIdent` shares `typstTags.interpolated`, so the tag cannot simply be recolored.
- klad strips the package's own highlight styles (`src/editor.ts:21-24`), so `t.propertyName` renders default `--fg`: why `.today()`/`.display()` are invisible-styled.
- typst.app truth (`typst-syntax/src/highlight.rs`): the `#` inherits the tag of what it introduces (`#let` hash = Keyword red, `#f(...)` hash = Function blue); an ident directly before `(` gets Function regardless of a leading dot; plain field reads get default color.
- Left clip culprit: `#preview.typst-preview` is `display: flex; flex-direction: column; overflow: auto` and `.typst-doc` is `align-items: center` (`src/styles.css:413-424`). A page wider than the pane overflows symmetrically; LTR scrollable overflow only extends right, so the left half is unreachable. Classic flexbox centering + overflow bug.
- Wheel: `src/preview.ts:238-242` zooms only on `ctrlKey` wheel (pinch on touchpads arrives as ctrl+wheel, so pinch zoom should work once tested); plain two-finger scroll is native, but the centering bug blocks leftward panning. No drag-pan exists. Click-to-jump is a pane-level click listener (`src/preview.ts:363-366`).
- Editor: extensions at `src/editor.ts:80-113`; no `activeLineGutter()`, no wrap-indent extension, gutter CSS at `src/styles.css:349-360` with no `.cm-activeLineGutter` rule. `@codemirror/view` 6.43.6 is installed (`activeLineGutter` available).
- Wrap indent: no native CM6 support and no helper in deps. Canonical recipe: per-line decoration with `padding-left: N` and `text-indent: -N` (text-indent affects only the first visual row), e.g. gist `dralletje/058fe51415fe7dbac4709a65c615b52e` and CM forum thread 2881.

## Design

### 1 + 2. Highlighting: hash color and method calls (one plugin)

One ViewPlugin in `src/highlight.ts` builds mark decorations from the syntax tree. Pure-function core is unit-testable.

- Hash: for each `Hash` node, classify by the first non-trivia sibling after it. Keyword-introduced (`Let Set Show Context If Else For In While Import Include Return Break Continue Not And Or None Auto As`): mark gets `color: var(--tok-keyword)`. Everything else (function call, bare expression, content): `color: var(--tok-function)`. This matches typst.app's inherit rule for the common cases; a bare `#x` variable renders hash blue instead of default, an accepted approximation.
- Field/method access: for each `FieldAccess` node, if its `Ident` is directly followed by `(` (call position), mark the ident `color: var(--tok-function)`. Plain field reads stay default color (typst.app parity, `highlight.rs` gives them None). `.today()` and `.display()` both become Function blue; `datetime` stays plain.
- Decorations carry inline styles referencing the existing `--tok-*` vars; no new token classes, so the highlight-palette contract (choice 2026-12-12, fixed `--tok-*` names) is untouched. `typstTags.interpolated` keeps its purple for `MathIdent` only.

Approaches considered:
- Recolor `typstTags.interpolated` globally: rejected, `MathIdent` shares the tag and must stay purple.
- Blanket `{ tag: t.propertyName, color: var(--tok-function) }` rule: rejected, colors plain field reads that typst.app leaves default (close, but wrong on `.field` without call).
- Fork/patch the grammar package: rejected, pinned dep churn for two visual rules.
- Upstream contribution: noted as future work, not a blocker.

### 3. Zoomed left-edge clip

CSS only, in `src/styles.css`: drop `align-items: center` from `.typst-doc`; center pages with `margin-left: auto; margin-right: auto` on `.typst-page`. Auto margins center when the page fits and collapse to 0 when it overflows, putting the page's left edge at the wrapper's content-box left, which is scroll-reachable. Vertical gap behavior unchanged (`gap: 16px` stays on `.typst-doc`).

Approaches considered:
- `align-items: safe center`: supported inconsistently in WebKitGTK, rejected.
- Wrapper surgery (new column, error-bar choice 2026-11-09 explicitly avoided this): rejected.

### 4. Touchpad zoom and pan

- Keep the ctrl+wheel handler (touchpad pinch = ctrl+wheel; this is the zoom path). Extend it to honor `e.deltaX` ignored, `deltaY` sign only, as today.
- Add mouse drag-pan: pointerdown on the preview pane with `pointerType` mouse/pen starts a pan candidate; pointermove with button held scrolls `#preview` by `-dx/-dy` and sets cursor `grabbing`; on pointerup, if total movement exceeded a 4px threshold, the follow-up click (click-to-jump) is suppressed once. Cursor is `grab` over the page area by default, with `user-select: none` so drag-panning does not fight text selection of the rendered SVG text. Touch input keeps native scrolling.
- Two-finger scroll pans natively; with fix 3 both directions are reachable.

Approaches considered:
- Custom pinch tracking from pointer events (two-pointer distance): rejected, ctrl+wheel already covers touchpad pinch; extra state machine for no user-visible gain.
- Drag-pan without click suppression: rejected, breaks click-to-jump after any drag.

### 5. Active line number highlight

Add `activeLineGutter()` (from `@codemirror/view`) right after `lineNumbers()` in `src/editor.ts`. Style with two literal-hex rules in `src/styles.css` next to the existing gutter block (which is itself literal hex for both themes), so the dark variant works through the existing `[data-theme="dark"]` cascade without teaching CodeMirror about the theme toggle. Visible emphasis: distinct background tint plus foreground step-up from the muted gutter gray.

Approaches considered:
- updateListener manually toggling gutter classes: rejected, reimplementation of a stock extension.
- Putting the active rule in an `EditorView.theme` inside editor.ts: rejected, `&dark` never matches unless a `darkTheme` facet is dispatched on every theme toggle, and the existing gutter block in styles.css already uses literal hexes per theme; the stylesheet placement is the shorter diff for identical visuals.

### 6. Wrapped-line indent

New `src/wrapindent.ts`: a StateField producing `Decoration.line` for every non-blank line with leading whitespace, rebuilt on doc changes. Style per line via inline line-decoration attributes: `margin-left:{n}ch; text-indent: -{n}ch` (shipped deviation from the drafted `padding-left: calc(6px + {n}ch)`: CodeMirror parses the computed `paddingLeft` numerically for its selection-rect math, and a calc() value parses to NaN; visible geometry is identical). `n` = expanded column count (spaces count 1, tabs count `state.tabSize`), capped at 40 columns. The `ch` unit is exact in the monospace editor font, so no pixel measurement or charWidth plumbing is needed (the gist's measurement hack exists only for non-mono or px approaches). `text-indent` pulls only the first visual row back over the padding; wrapped rows start at the indent column. Bundled with `EditorView.lineWrapping` inside `wrapCompartment`, so the existing wrap setting toggles both together; with wrap off a line has one visual row and the decoration is a no-op.

Approaches considered:
- Pixel measurement via `view.defaultCharacterWidth` plus an updateListener feedback loop (the gist verbatim): rejected, `ch` makes the measurement machinery unnecessary in a monospace editor.
- Wrap-boundary widget decorations: impossible in CM6, widgets render inline, not at visual-row starts.

## Interfaces

- `src/highlight.ts` exports `typstHighlightDecorations: Extension` (ViewPlugin, mark decorations).
- `src/wrapindent.ts` (new) exports `wrapIndentExtension: Extension`.
- `src/editor.ts` registers `typstHighlightDecorations`, `wrapIndentExtension`, and `activeLineGutter()`; active-gutter colors live in `src/styles.css`; nothing else in the editor surface changes.
- `src/preview.ts` gains internal pointer-pan state and a click-suppression flag consumed by the existing `onPreviewClick`; no exported signature changes.
- `src/styles.css`: `.typst-doc` / `.typst-page` centering rules, `grab`/`grabbing` cursor rules.
- No Rust, no Tauri command, no wire type, no settings key changes. `TypstResult` and jump math untouched.

## Carried constraints (from choices index)

- Highlight palette: fixed `--tok-*` variable names are the highlight.ts/styles.css contract; no new token class introduced (reuse of keyword/function vars only).
- Preview pane DOM: error bar stays first child, zoom bar last child of `#preview`; `.typst-doc` nesting and `typst-preview` class scoping unchanged; `:not([hidden])` guard preserved.
- Zoom: CSS `zoom` on `.typst-doc`, fit-width default, ratio-based jump math stay as decided.
- Scroll decoupling: no editor-to-preview sync returns; `withScrollPreserved` untouched.
- Editor languages: bare typst Lezer grammar, plain `markdown()`, `DocKind` vocabulary unchanged.

## Test plan

- vitest unit tests: hash sibling classification (keyword-follow vs other), call-position detection for `FieldAccess` (`.today()` styled, `.field` not, `datetime` not), wrap-indent column computation (spaces, tabs with tabSize, cap, blank-line skip), drag threshold predicate.
- Existing suites stay green: `npm test`, `tsc --noEmit`.
- Manual smoke (no GUI in agent env): zoom in beyond fit-width, scroll/drag fully left; pinch-zoom on touchpad; two-finger pan; click-to-jump still fires on plain click and not after a drag; active line number visible in both themes; wrapped indented paragraph aligns continuation rows; `#let` hash red, `#figure` hash blue, `.today().display()` blue.
