# AI assistant: zero new dependencies

- Date: 2026-12-18
- Status: active
- Source: docs/artifacts/features/ai-assistant/2026-12-18-ai-assistant-design.md

## Choice

The feature ships with `package.json` and `src-tauri/Cargo.toml` unchanged: no provider SDK, no `diff`/jsdiff, no reqwest/Tokio, no keychain crate. The SSE parser, line diff, agent loop, dialogs, and settings are hand-written in the existing stack (cf. 2026-09-30-workspace-arch-custom-commands and the repo's linter-free convention).

## Alternatives rejected

- `openai` + `@anthropic-ai/sdk` npm packages: their stream abstractions, auth flows, and version churn serve two REST endpoints' worth of need.
- `jsdiff` and reqwest-based streaming: each adds a dependency where ~100 guarded lines suffice (see the hand-written SSE/diff record).

## Revisit when

A hand-rolled piece demonstrably lags a library on correctness (SSE edge cases, diff quality); then swap that one piece, not the approach, and supersede this record.
