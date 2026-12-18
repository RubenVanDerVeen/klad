# AI providers: two protocols behind one LlmClient interface

- Date: 2026-12-18
- Status: active
- Source: docs/artifacts/features/ai-assistant/2026-12-18-ai-assistant-design.md

## Choice

One small `LlmClient` interface in `src/ai/types.ts` (`buildRequest` + `consume`) with two adapters: OpenAI-compatible `/chat/completions` (`src/ai/providers/openai.ts`) and Anthropic `/v1/messages` (`src/ai/providers/anthropic.ts`, pinned `anthropic-version`, `anthropic-dangerous-direct-browser-access: true` for browser CORS). `src/ai/panel.ts` picks the adapter from `settings.ai.provider`. Both share the generic SSE parser, the conversation model, and the `joinUrl` helper (`src/ai/providers/shared.ts`). `ConvoMessage` is a discriminated union; the adapters and the agent loop narrow assistant fields with `role === "assistant"` / `Extract<ConvoMessage, { role: "assistant" }>` instead of widening the shared type with optional fields on every role.

## Alternatives rejected

- OpenAI-compatible only: the user requested both protocols; the cost is two thin adapters behind one interface and a shared SSE parser.
- One generic "OpenAI-shaped" adapter with an Anthropic translation shim: the wire shapes differ enough (top-level `system`, `tool_use`/`tool_result` content blocks, `input_json_delta` fragments) that a shim would be a third protocol.

## Revisit when

A third protocol (e.g. Google Gemini) is requested: add a third adapter behind the same interface, or an adapter needs request features the two-method `LlmClient` cannot express (then widen the interface, not the message union).
