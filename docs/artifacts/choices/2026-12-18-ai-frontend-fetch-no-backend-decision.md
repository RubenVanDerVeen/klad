# AI assistant HTTP layer: frontend fetch, zero backend changes

- Date: 2026-12-18
- Status: active
- Source: docs/artifacts/features/ai-assistant/2026-12-18-ai-assistant-design.md (plan: 2026-12-18-ai-assistant-plan.md)

## Choice

The assistant calls the LLM endpoint directly from the webview with plain `fetch` (streaming via `ReadableStream`, parsed by `src/ai/sse.ts`). The whole feature is frontend-only: `src-tauri/src/main.rs`, `src/fileio.ts`, `src-tauri/capabilities/default.json`, and `src-tauri/tauri.conf.json` are untouched (the app CSP is already `null`, so the webview may call any configured endpoint).

## Alternatives rejected

- HTTP in the Rust backend with `reqwest` + Tauri events for streaming: adds `reqwest`/`tokio` dependencies, a Rust SSE parser, and event plumbing; the API key lives in localStorage either way and CSP is disabled, so the webview/Rust boundary buys no security here.
- A vendored client SDK per provider: new dependencies plus their own stream abstractions; two thin adapters over shared types are smaller (see the zero-new-dependencies record).

## Revisit when

A provider needs something the webview cannot hold (proxied auth, OS keychain) or the CSP is tightened away from `null`; then the request moves behind a Tauri command and this record is superseded.
