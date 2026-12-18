# AI conversation: in-memory only, no persistence

- Date: 2026-12-18
- Status: active
- Source: docs/artifacts/features/ai-assistant/2026-12-18-ai-assistant-design.md

## Choice

The conversation lives in a closure inside `src/ai/panel.ts`; the panel header's "New" button clears it (`convo = []` plus a chat clear). Nothing is written to localStorage or disk. Hiding or reopening the panel keeps the thread; restarting Klad loses it.

## Alternatives rejected

- Session persistence of conversations: explicit out-of-scope (YAGNI) in the spec; the chat is ephemeral assistance, not a document.

## Revisit when

Users ask to keep or export assistant threads; the state is already centralized behind `panel.ts`, so persistence would drop in at that boundary.
