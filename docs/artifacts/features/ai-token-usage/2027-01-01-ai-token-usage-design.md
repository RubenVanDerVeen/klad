# AI token usage display in the assistant panel

- **Status:** final
- **Date:** 2027-01-01
- **Request:** "show the tokens usage of AI in the AI window"
- **Scope:** frontend only (`src/ai/`, `index.html`, `src/styles.css`, tests): no backend, no new dependencies.

## Recon findings (2027-01-01)

### Current state

- `LlmClient.consume(body, onText)` resolves a bare `ConvoMessage` (`src/ai/types.ts:30`); both adapters discard usage-bearing stream events.
- Anthropic stream: `message_start` carries `usage.input_tokens`; `message_delta` carries cumulative `usage.output_tokens`. Parsed by hand in `src/ai/providers/anthropic.ts:113-133`; only content-block, `message_stop`, and `error` events are handled today.
- OpenAI stream: final chunk carries `usage` only when the request sets `stream_options: { include_usage: true }`. The `OpenAiChunk` interface (`src/ai/providers/openai.ts:13-15`) has no `usage` field; request body (`openai.ts`) does not set `stream_options`.
- Agent loop (`src/ai/agent.ts:67-93`): up to `MAX_TOOL_ROUNDS = 12` fetch+consume rounds per turn; `events.onAssistantDone(assistant)` fires per round.
- Panel DOM (`index.html:35-51`): header (`#assistant-title` flex:1 + three `.btn.small`), `#assistant-msgs`, input row. No status slot exists. `#assistant-header` styling: `src/styles.css:993-1003`; muted-text precedent `.assistant-notice` (`styles.css:1050-1054`).
- Session state: `convo` closure variable in `panel.ts:40`; New chat resets it (`panel.ts:126-129`); no persistence.
- No token counting/estimation anywhere in `src/ai/`.
- Tests: provider tests feed raw SSE text via a `streamOf(text)` fixture; panel tests stub `LlmClient` via a `makeClient` factory.

### Carried constraints (docs/artifacts/choices/)

| Record | Constraint on this feature |
|---|---|
| `2026-12-18-ai-two-providers-one-client` | Usage is response data: widen the `LlmClient` interface return, do not widen `ConvoMessage` with optional fields. |
| `2026-12-18-ai-hand-written-sse-diff` | Usage events are parsed by hand like the rest of SSE; no streaming lib. |
| `2026-12-18-ai-zero-new-dependencies` | No tokenizer/token-counting package: display only provider-reported usage. |
| `2026-12-18-ai-frontend-fetch-no-backend` | Frontend-only change; `src-tauri/`, `src/fileio.ts`, capabilities untouched. |
| `2026-12-18-ai-conversation-memory-only` | No persistence of totals; New chat clears them. |
| `2026-12-18-ai-agent-loop-caps` | Real-usage visibility is this record's own review criterion; this feature supplies it. |

No existing choice record is superseded or contradicted by this feature.

## Decisions (user, 2027-01-01)

1. **Granularity:** header session totals only: one muted readout in `#assistant-header`, no per-message footers.
2. **Reset:** on New chat, together with the in-memory conversation (matches `ai-conversation-memory-only`).
3. **Cost:** tokens only, no cost estimate (matches `ai-zero-new-dependencies`; pricing churns).
4. **Input semantics:** sum over all provider rounds: every tool round re-sends the full context and is billed; the total is the true usage number.

## Design

Approach A: provider-reported usage parsed in the two adapters, threaded through the `LlmClient` interface, accumulated per round by the panel, shown as session totals in the panel header.

### Components and changes

All changes are edits to existing files; no new files, no new dependencies, no backend, no new Tauri commands.

**`src/ai/types.ts`**
- New `export interface Usage { inputTokens: number; outputTokens: number }`.
- `LlmClient.consume(body, onText)` resolves `{ message: ConvoMessage; usage?: Usage }` instead of a bare `ConvoMessage`. Usage is response metadata on the interface return; the `ConvoMessage` union stays protocol-clean (per `ai-two-providers-one-client`).
- `AgentEvents` gains an optional `onUsage?: (usage: Usage) => void`, called once per completed provider round with that round's usage, only when the round reported one. Fires after `onAssistantDone`.

**`src/ai/providers/openai.ts`**
- Request body gains `stream_options: { include_usage: true }` next to `stream: true`.
- `OpenAiChunk` gains `usage?: { prompt_tokens?: number; completion_tokens?: number }`.
- `consume` keeps the last seen `usage` object (OpenAI sends one final usage chunk with empty `choices` right before `[DONE]`); returns it as `usage: { inputTokens: prompt_tokens, outputTokens: completion_tokens }` when both parse as finite numbers, else omits `usage`.

**`src/ai/providers/anthropic.ts`**
- `message_start`: read `usage.input_tokens` → `inputTokens`.
- `message_delta`: read `usage.output_tokens` → overwrite `outputTokens` (cumulative within a message; last event wins, never summed within a round).
- `finish()` returns the `{ message, usage }` envelope: `usage` present when at least one of the two numbers was seen (unseen piece reported as 0); absent entirely when neither was.

**`src/ai/agent.ts`**
- Destructure the envelope from `consume`; after `events.onAssistantDone(assistant)`, call `events.onUsage?.(usage)` when usage was reported. One call per round.

**`src/ai/panel.ts`**
- `let tokensIn = 0; let tokensOut = 0;` plus an `onUsage` handler in the `runAgentTurn` events object that accumulates and re-renders the header span.
- Compact formatting: `< 1000` raw; `≥ 1000` one decimal + unit (`1.2k`, `12.4k`, `1.2M`); label `in X · out Y`; `title` attribute carries the exact numbers (`in 1234 · out 567`). Helper stays local to `panel.ts`.
- New chat: reset both counters and hide the span.

**`index.html`**
- `<span id="assistant-usage" hidden></span>` in `#assistant-header`, after `#assistant-title` (title keeps `flex: 1`, so buttons stay right-aligned).

**`src/styles.css`**
- `#assistant-usage` in the AI panel section: muted small text mirroring `.assistant-notice` (`color: var(--fg); opacity: 0.6; font-size: 0.9em`), plus `font-variant-numeric: tabular-nums; white-space: nowrap` so ticking numbers don't jitter. Not a control: no `.btn` classes.

**Docs:** `CHANGELOG.md` `[Unreleased]` → Added entry; `README.md` AI-assistant section gains a sentence about the readout. No AGENTS.md component-table change (no new module/command/dependency; all catalogs unaffected).

### Data flow

provider SSE stream → adapter captures usage events → `consume` resolves `{ message, usage? }` → agent fires `onUsage` per round → panel accumulates session totals → header span re-renders. Reset on New chat.

### Error handling

- Usage is optional end to end: a provider or OpenAI-compatible server that reports nothing leaves the span hidden and changes no behavior.
- Only finite `typeof n === "number"` values are accepted; malformed fields are ignored as absent.
- Anthropic `message_delta` output is cumulative: overwrite, never sum, within a round; sums happen only across rounds in the panel.

### Testing

- `ai-openai.test.ts`: body includes `stream_options: { include_usage: true }`; `consume` over a stream with a final usage chunk returns the usage; a stream without one returns `usage: undefined`.
- `ai-anthropic.test.ts`: `message_start` input + `message_delta` output parsed; two `message_delta` events → last one wins.
- `ai-agent.test.ts`: stub client returning usage → `onUsage` called once per round; stub without usage → never called.
- `ai-panel.test.ts`: inline markup replica gains `#assistant-usage`; usage events update the span text; New chat resets and hides it.
- Existing tests that call `consume` or assert its return shape get updated for the envelope.
- Verification: `npm test` (frontend-only change; `src-tauri/` untouched), plus the repo's typecheck/build script if `package.json` defines one.

### Versioning

Feature work: expected bump minor (`v0.20.0`) against canonical `src-tauri/tauri.conf.json` at release time, per AGENTS.md Versioning.

### Out of scope

- Per-message usage footers (deferred; plumbing now supports adding them later).
- Cost estimates, token estimation for providers that report nothing (dependency), persistence of totals, context-window pressure metering.

### Risks

- Some OpenAI-compatible servers may not implement `stream_options`/usage chunks; usage is optional end-to-end and the readout simply stays empty there. A server that outright rejects unknown `stream_options` would break chat; treated as acceptable (standard OpenAI field since 2024), noted here.
- Anthropic `message_delta.usage.output_tokens` is cumulative within a message: last event wins (overwrite, don't sum within a round).
