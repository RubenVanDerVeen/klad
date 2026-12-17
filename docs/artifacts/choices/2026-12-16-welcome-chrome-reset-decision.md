# Welcome chrome reset: title "Klad", statusbar from newDoc(), preview neutralized

- Date: 2026-12-16
- Status: active
- Source: docs/artifacts/features/welcome-page/2026-12-16-welcome-page-plan.md Task 2 step 5d (with the lean-plan gate note on the statusbar reset), 2026-12-16-welcome-page-report.md

## Choice

Entering the welcome state (`enterWelcomeState()` in `src/main.ts`)
neutralizes the per-tab chrome:

- Window title becomes plain `Klad` (`appWindow.setTitle("Klad")`).
- The statusbar is reset to `newDoc()`'s fresh-boot values: encoding `UTF-8`,
  the platform default EOL, and cursor (0, 0). Real labels, not blank
  strings: `setEncoding("")` would append a stray `<option>` to the
  `#sb-encoding` dropdown, because the statusbar appends unknown encoding
  labels as options instead of rejecting them.
- The preview pane is hidden (`setPreviewVisible(false)`) and the preview
  CheckMenuItem is unchecked (`menuHandles?.previewItem.setChecked(false)`),
  so the pane cannot linger showing the closed tab's render.
- The tab bar is repainted (`renderTabs([])` leaves only the `+` button).

## Alternatives rejected

- Blank statusbar labels (`setEncoding("")` / `setEol("")`): appends a stray
  empty `<option>` to the encoding dropdown (statusbar appends unknown
  labels); the `newDoc()` reset keeps the dropdown's option set stable.
- Leaving the preview pane and its checkmark as-is: the preview would keep
  showing the closed tab's render with nothing to drive it.
- A dedicated statusbar paint-all/reset API: three targeted calls are
  enough; no new API surface for one caller.

## Revisit when

- The statusbar gains an explicit reset or paint-all function: the
  `newDoc()` workaround can be replaced by it.
- The encoding dropdown learns a "no document" state: then blank labels
  become safe and this entry's carried workaround dissolves.
