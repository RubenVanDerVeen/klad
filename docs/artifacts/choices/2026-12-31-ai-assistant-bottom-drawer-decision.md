# AI assistant panel: bottom drawer below the editor and preview panes

- Date: 2026-12-31
- Status: active
- Source: docs/artifacts/features/ai-context-and-panel/2026-12-31-ai-context-and-panel-design.md (supersedes 2026-12-18-ai-assistant-pane-layout-decision.md)

## Choice

The chat panel is a bottom drawer spanning the width of the editor and preview panes instead of a third column squeezed between them. `#content` keeps `#sidebar` + `#sidebar-handle` full-height at the left; the rest nests into a new `#main-col` (flex column) holding `#panes-row` (`#editor`, `#welcome`, `#preview-handle`, `#preview`) above `#assistant-handle` + `#assistant`, so all four sibling-combinator visibility rules keep working (`#editor:has(+ #welcome:not([hidden]))`, `#preview-handle:has(+ #preview[hidden])`, `#assistant-handle:has(+ #assistant[hidden])`, `#sidebar[hidden] + #sidebar-handle`).

The drawer's height is `var(--assistant-h, 240px)` on `#content` with `min-height: 120px`, a top border, and `.assistant-msg` capped at `max-width: 960px` so chat lines stay readable in a wide drawer. `UiLayout.assistantHeight` (default 240, `ASSISTANT_H_MIN = 120`, `ASSISTANT_H_MAX = 4096`, `assistantHeightBounds(contentHeight)` leaving 240px for the editor row) replaces `assistantWidth`; stale `assistantWidth` values in the `klad-ui` localStorage payload are ignored by the tolerant shape-check with no migration code. The splitter is axis-aware: the drag height is the content rect bottom minus `clientY` (clamped via `clampPaneSize`), double-click resets to 240, and `body.pane-resizing-row` marks the vertical drag state (`body.pane-resizing` stays the column drag). Visibility is unchanged: the `hidden` attribute, the View-menu check item, and the panel Close button. Editor and preview keep their full width; the drawer only takes vertical space.

Supersedes 2026-12-18-ai-assistant-pane-layout-decision.md: that record's revisit trigger (the layout restructure / rewritten visibility rules) fires here. The View toggle (`Ctrl+Shift+A`, checkmark sync via `onClosePanel`) carries over unchanged.

## Alternatives rejected

- Floating window or overlay: abandons the docked-pane model every other Klad pane uses; would need drag and z-index plumbing the repo has no precedent for (carried rejection from the superseded record).
- Far-right column (right of the preview): still steals editor width and still separates source from render.
- Bottom of the preview pane: the chat would vanish whenever the preview pane is hidden, and the 380px default preview width is cramped for chat.
- Migrating old `assistantWidth` values into heights: no meaningful mapping from a column width to a drawer height; the tolerant parser already ignores unknown keys.

## Revisit when

The layout gains a fifth pane, the drawer needs a collapsed or maximized state, or a pane moves again; then re-check the axis-aware splitter and the sibling-order invariants recorded above.
