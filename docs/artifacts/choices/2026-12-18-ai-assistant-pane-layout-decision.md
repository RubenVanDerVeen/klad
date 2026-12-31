# AI assistant pane: third column right of the editor, own splitter, View toggle

- Date: 2026-12-18
- Status: superseded (the panel became a resizable bottom drawer below the editor and preview panes, per `2026-12-31-ai-assistant-bottom-drawer-decision.md`; the View-toggle and checkmark-sync clauses carry over unchanged)
- Source: docs/artifacts/features/ai-assistant/2026-12-18-ai-assistant-design.md

## Choice

The chat panel is a third pane in `#content` with its own `#assistant-handle` splitter (`src/uilayout.ts`: `--assistant-w`, the pure `assistantBounds` helper, min 220 / max 600 / default 320, persisted as `assistantWidth` inside the existing `klad-ui` localStorage entry). Visibility is owned by the panel's `setVisible` and toggled from a checkable View-menu item "AI Assistant" with `Ctrl+Shift+A` (verified free against menu accelerators, the `window` keydown reroutes, and the CodeMirror keymap). The panel's Close button delegates to `onClosePanel` so `main.ts` can sync the menu checkmark.

DOM order constraint: `#assistant-handle`/`#assistant` sit between `#welcome` and `#preview-handle` (not directly after `#editor`) because the welcome-page visibility rule `#editor:has(+ #welcome:not([hidden]))` requires `#welcome` to stay `#editor`'s immediate next sibling. Moving the assistant markup directly after `#editor` breaks the welcome CSS.

## Alternatives rejected

- A floating window or overlay: abandons the docked-pane model every other Klad pane uses.
- Sharing the preview pane's splitter: the assistant and preview are independent panes with independent visibility; one splitter cannot own both widths.

## Revisit when

The layout gains a fourth pane or the welcome visibility rule is rewritten; then re-check the sibling-order constraint recorded above.
