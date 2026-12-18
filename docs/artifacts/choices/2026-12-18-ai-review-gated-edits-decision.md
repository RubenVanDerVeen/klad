# AI edits: every write passes the diff approval dialog

- Date: 2026-12-18
- Status: active
- Source: docs/artifacts/features/ai-assistant/2026-12-18-ai-assistant-design.md

## Choice

The agent's `edit_file`/`write_file` tools never write directly. `src/ai/tools.ts` validates the edit first (confined path, `old_text` occurring exactly once), then `src/ai/runtime.ts` routes it through `showEditApproval` (`src/ai/approval.ts`, `<dialog id="aiEditDialog">` with the unified diff and Approve/Reject). Only approved edits reach `applyFileEdit` in `src/main.ts`, which applies the text through the tab system (`openPath`/`setText` with the programmatic annotation, so the edit stays undo-able) and saves immediately through the existing `save_file` path (encoding/EOL respected, so `compile_typst` reflects the edit). Rejection returns an `isError` tool result ("user rejected this edit") that the loop feeds back to the model. The runtime surface stays two functions: `RuntimeDeps` = `applyEdit` + `compileProject`.

## Alternatives rejected

- Direct-apply edits with undo/autosave: rejected by the user in the brainstorm; the review gate keeps a human as the authority over every write in a note editor, and the model still gets a recoverable tool result on rejection.

## Revisit when

A "trust mode" or per-session auto-approve is requested; that is a deliberate policy layer on top of this gate, not a removal of it.
