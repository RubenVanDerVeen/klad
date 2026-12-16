# Reused dialogs: property-assigned handlers, Esc behaves like Cancel

- Date: 2026-12-16
- Status: active
- Source: docs/artifacts/features/themes/2026-12-16-color-themes-plan.md Tasks 5 and 6 (the Task 5 review cycle that amended `84bc09f` into `5c96293`), 2026-12-16-color-themes-report.md

## Choice

Dialog markup is static in `index.html` and reused across opens, so all
dialog and button handlers are property assignments, not
`addEventListener`:

- `dlg.onclose`, `dlg.oncancel`, `btn.onclick`, `input.oninput`,
  `select.onchange` in `src/themeDialog.ts` and `src/dialogs.ts`.
- Property assignment replaces the previous handler on every open, so
  listeners cannot accumulate across dialog opens. The Task 5 review caught
  exactly that bug in the plan's `addEventListener("close", ...)`
  reference code: an accumulating close listener could revert the theme
  after a later OK.
- Esc semantics are explicit per dialog: `oncancel` calls
  `preventDefault()` and behaves like Cancel, so the palette editor's Esc
  reverts the live preview, and `confirmBox`'s Esc resolves `false` instead
  of leaving the promise pending. The picker's `onclose` is the safety net
  that reverts the preview when the dialog closes without a button.
- Theme-list rows keep `addEventListener` (click/keydown/dblclick): the row
  elements are recreated on every render (`replaceChildren`), so
  accumulation is impossible there.

## Alternatives rejected

- The plan's `addEventListener` close handler: rejected by review
  (accumulation bug); amended before merge.
- `removeEventListener` bookkeeping on every open: rejected; property
  assignment makes it unnecessary.
- Letting Esc leave `confirmBox` unresolved: rejected; a pending promise on
  every Esc would wedge the delete flow.

## Revisit when

- A dialog's markup becomes dynamic or single-use: then event listeners are
  fine; the rule targets reused static markup.
