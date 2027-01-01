# Plan: AI token usage display in the assistant panel

- **Spec:** `docs/artifacts/features/ai-token-usage/2027-01-01-ai-token-usage-design.md`
- **Branch:** `feat/ai-token-usage` (cut from the default branch; Conventional Commits per task)
- **Verification:** `npm test` per task; `npx tsc --noEmit` from Task 3 on (the `LlmClient` interface migrates before all implementers, so a mid-plan `tsc` run between Tasks 1 and 3 is expectedly red; vitest stays green throughout).
- **Versioning:** expected minor bump `v0.20.0` at release time (canonical `src-tauri/tauri.conf.json`); no task touches version files.
- **Frontend only:** no `src-tauri/`, `src/fileio.ts`, capabilities, or dependency changes.

## Task waves

- Wave 1: Task 1
- Wave 2: Task 2, Task 3 (disjoint files, both consume Task 1's interface)
- Wave 3: Task 4

---

### Task 1: `LlmResponse` envelope + OpenAI usage parsing

**Files:**
- Modify: `src/ai/types.ts:27-31`
- Modify: `src/ai/providers/openai.ts:1-5, 13-15, 43-55, 58-89`
- Test: `src/__tests__/ai-openai.test.ts`

**Depends:** none

**Interfaces:**
- Consumes: none.
- Produces:
  - `export interface Usage { inputTokens: number; outputTokens: number }` (in `src/ai/types.ts`)
  - `export interface LlmResponse { message: ConvoMessage; usage?: Usage }` (in `src/ai/types.ts`)
  - `LlmClient.consume(body: ReadableStream<Uint8Array>, onText: (delta: string) => void): Promise<LlmResponse>`; all later tasks code against this shape.

- [ ] **Step 1: Write the failing tests**

In `src/__tests__/ai-openai.test.ts`, first add to the existing `buildRequest` test "joins the URL, sends bearer auth, system first, tools as function schemas" (after `expect(body.stream).toBe(true);`):

```ts
    expect(body.stream_options).toEqual({ include_usage: true });
```

Then rewrite the two existing `consume` tests to the envelope shape and add usage tests (replace the whole `describe("openaiClient.consume", ...)` block):

```ts
describe("openaiClient.consume", () => {
  it("streams text deltas and finishes on [DONE]", async () => {
    const onText = vi.fn();
    const sse = 'data: {"choices":[{"delta":{"content":"Hel"}}]}\n\n' +
      'data: {"choices":[{"delta":{"content":"lo"}}]}\n\n' +
      'data: {"choices":[{"delta":{},"finish_reason":"stop"}]}\n\n' +
      "data: [DONE]\n\n";
    const res = await openaiClient(cfg).consume(streamOf(sse), onText);
    expect(onText.mock.calls).toEqual([["Hel"], ["lo"]]);
    expect(res.message).toEqual({ role: "assistant", text: "Hello" });
    const assistant = res.message as Extract<ConvoMessage, { role: "assistant" }>;
    expect(assistant.toolCalls).toBeUndefined();
    expect(res.usage).toBeUndefined();
  });

  it("returns usage from the final usage chunk (empty choices)", async () => {
    const sse = 'data: {"choices":[{"delta":{"content":"hi"}}]}\n\n' +
      'data: {"choices":[],"usage":{"prompt_tokens":120,"completion_tokens":34}}\n\n' +
      "data: [DONE]\n\n";
    const res = await openaiClient(cfg).consume(streamOf(sse), () => {});
    expect(res.message).toEqual({ role: "assistant", text: "hi" });
    expect(res.usage).toEqual({ inputTokens: 120, outputTokens: 34 });
  });

  it("omits usage when the server sends none", async () => {
    const sse = 'data: {"choices":[{"delta":{"content":"hi"}}]}\n\n' +
      "data: [DONE]\n\n";
    const res = await openaiClient(cfg).consume(streamOf(sse), () => {});
    expect(res.usage).toBeUndefined();
  });

  it("ignores malformed usage fields", async () => {
    const sse = 'data: {"choices":[],"usage":{"prompt_tokens":"many","completion_tokens":3}}\n\n' +
      "data: [DONE]\n\n";
    const res = await openaiClient(cfg).consume(streamOf(sse), () => {});
    expect(res.usage).toBeUndefined();
  });

  it("accumulates tool_call fragments by index and parses arguments", async () => {
    const sse = 'data: {"choices":[{"delta":{"tool_calls":[{"index":0,"id":"c1","function":{"name":"edit_file","arguments":"{\\"pa"}}]}}]}\n\n' +
      'data: {"choices":[{"delta":{"tool_calls":[{"index":0,"function":{"arguments":"th\\":\\"a\\"}"}}]}}]}\n\n' +
      'data: {"choices":[{"delta":{},"finish_reason":"tool_calls"}]}\n\n' +
      "data: [DONE]\n\n";
    const res = await openaiClient(cfg).consume(streamOf(sse), () => {});
    const assistant = res.message as Extract<ConvoMessage, { role: "assistant" }>;
    expect(assistant.toolCalls).toEqual([{ id: "c1", name: "edit_file", args: { path: "a" } }]);
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run src/__tests__/ai-openai.test.ts`
Expected: FAIL, since `body.stream_options` is undefined; `res.message` is undefined (consume still returns a bare message).

- [ ] **Step 3: Implement**

In `src/ai/types.ts`, add after the `LlmRequest` interface (after line 25) and change `LlmClient.consume`:

```ts
/** Token usage for one completed provider round, as reported by the provider. */
export interface Usage {
  inputTokens: number;
  outputTokens: number;
}

/** What `consume` resolves with: the assistant message plus optional reported usage. */
export interface LlmResponse {
  message: ConvoMessage;
  usage?: Usage;
}

export interface LlmClient {
  buildRequest(convo: ConvoMessage[], system: string, tools: ToolDef[]): LlmRequest;
  /** Consume the streaming response body; stream text deltas via onText; resolve with the assistant message and any reported token usage. */
  consume(body: ReadableStream<Uint8Array>, onText: (delta: string) => void): Promise<LlmResponse>;
}
```

In `src/ai/providers/openai.ts`:

1. Import line (line 4) becomes:

```ts
import type { ConvoMessage, LlmClient, LlmResponse, ToolDef, Usage } from "../types";
```

2. `OpenAiChunk` (lines 13-15) gains the usage field:

```ts
interface OpenAiChunk {
  choices?: { delta?: { content?: string; tool_calls?: OpenAiToolCallDelta[] }; finish_reason?: string | null }[];
  usage?: { prompt_tokens?: number; completion_tokens?: number };
}
```

3. In `buildRequest`'s body, add `stream_options` right after `stream: true,` (line 45):

```ts
          model: cfg.model,
          stream: true,
          stream_options: { include_usage: true },
```

4. In `consume`: declare usage state, capture it from any chunk **before** the `if (!delta) continue;` guard (the usage chunk has empty `choices`), and return the envelope. The loop head (lines 59-70) becomes:

```ts
    async consume(body, onText) {
      let text = "";
      const calls = new Map<number, { id: string; name: string; args: string }>();
      let usage: Usage | undefined;
      for await (const ev of readSse(body)) {
        if (ev.data === "[DONE]") break;
        let chunk: OpenAiChunk;
        try {
          chunk = JSON.parse(ev.data) as OpenAiChunk;
        } catch {
          continue; // ignore non-JSON keep-alives
        }
        const inTok = chunk.usage?.prompt_tokens;
        const outTok = chunk.usage?.completion_tokens;
        if (typeof inTok === "number" && Number.isFinite(inTok) && typeof outTok === "number" && Number.isFinite(outTok)) {
          usage = { inputTokens: inTok, outputTokens: outTok };
        }
        const delta = chunk.choices?.[0]?.delta;
        if (!delta) continue;
```

and the tail (lines 83-88) becomes:

```ts
      const toolCalls: ToolCall[] = [...calls.values()]
        .filter((c) => c.name)
        .map((c) => ({ id: c.id, name: c.name, args: safeParseJson(c.args) }));
      const msg: ConvoMessage = { role: "assistant", text };
      if (toolCalls.length) msg.toolCalls = toolCalls;
      const res: LlmResponse = { message: msg, usage };
      return res;
    },
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run src/__tests__/ai-openai.test.ts`
Expected: PASS (all 7 tests in the file).

Run: `npm test`
Expected: PASS, since the anthropic, agent, and panel tests still pass because their stubs and the not-yet-migrated `anthropic.ts` return a bare message, which is runtime-compatible with the unchanged `agent.ts` (vitest does not typecheck; `tsc` is expectedly red until Task 3).

- [ ] **Step 5: Commit**

```bash
git add src/ai/types.ts src/ai/providers/openai.ts src/__tests__/ai-openai.test.ts
git commit -m "feat(ai): parse OpenAI stream usage behind an LlmResponse envelope"
```

---

### Task 2: Anthropic usage parsing

**Files:**
- Modify: `src/ai/providers/anthropic.ts:4, 26-32, 89-136`
- Test: `src/__tests__/ai-anthropic.test.ts`

**Depends:** Task 1

**Interfaces:**
- Consumes: `Usage`, `LlmResponse` from `src/ai/types.ts` (Task 1).
- Produces: `anthropicClient`'s `consume` resolves `LlmResponse` with `usage` built from `message_start.usage.input_tokens` (input) and the last `message_delta.usage.output_tokens` (output, cumulative: last wins).

- [ ] **Step 1: Write the failing tests**

In `src/__tests__/ai-anthropic.test.ts`, update the existing consume test to the envelope (lines 77-81) and add three new tests inside `describe("anthropicClient.consume", ...)`:

```ts
    const res = await anthropicClient(cfg).consume(streamOf(sse), onText);
    expect(onText.mock.calls).toEqual([["He"], ["y"]]);
    const assistant = res.message as Extract<ConvoMessage, { role: "assistant" }>;
    expect(assistant.text).toBe("Hey");
    expect(assistant.toolCalls).toEqual([{ id: "t1", name: "edit_file", args: { path: "a" } }]);
    expect(res.usage).toBeUndefined();
  });

  it("reports input from message_start and output from message_delta", async () => {
    const sse =
      'event: message_start\ndata: {"type":"message_start","message":{"usage":{"input_tokens":210,"output_tokens":1}}}\n\n' +
      'event: content_block_delta\ndata: {"type":"content_block_delta","index":0,"delta":{"type":"text_delta","text":"hi"}}\n\n' +
      'event: message_delta\ndata: {"type":"message_delta","delta":{"stop_reason":"end_turn"},"usage":{"output_tokens":7}}\n\n' +
      'event: message_stop\ndata: {"type":"message_stop"}\n\n';
    const res = await anthropicClient(cfg).consume(streamOf(sse), () => {});
    expect(res.usage).toEqual({ inputTokens: 210, outputTokens: 7 });
  });

  it("keeps the last message_delta output count (cumulative, not summed)", async () => {
    const sse =
      'event: message_start\ndata: {"type":"message_start","message":{"usage":{"input_tokens":10}}}\n\n' +
      'event: message_delta\ndata: {"type":"message_delta","usage":{"output_tokens":5}}\n\n' +
      'event: message_delta\ndata: {"type":"message_delta","usage":{"output_tokens":9}}\n\n' +
      'event: message_stop\ndata: {"type":"message_stop"}\n\n';
    const res = await anthropicClient(cfg).consume(streamOf(sse), () => {});
    expect(res.usage).toEqual({ inputTokens: 10, outputTokens: 9 });
  });

  it("omits usage when no usage events arrive", async () => {
    const sse =
      'event: content_block_delta\ndata: {"type":"content_block_delta","index":0,"delta":{"type":"text_delta","text":"hi"}}\n\n' +
      'event: message_stop\ndata: {"type":"message_stop"}\n\n';
    const res = await anthropicClient(cfg).consume(streamOf(sse), () => {});
    expect(res.usage).toBeUndefined();
  });
```

(In the existing test, only the variable rename `msg` → `res.message` and the added `res.usage` assertion change.)

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run src/__tests__/ai-anthropic.test.ts`
Expected: FAIL, since the rewritten existing test fails (`res.message` is undefined before the migration, so `assistant.text` throws) and the first two new tests fail on `res.usage` being `undefined`; the third new test ("omits usage when no usage events arrive") passes vacuously since nothing reports usage yet.

- [ ] **Step 3: Implement**

In `src/ai/providers/anthropic.ts`:

1. Import line (line 4) becomes:

```ts
import type { ConvoMessage, LlmClient, LlmResponse, ToolCall } from "../types";
```

2. `AnthropicStreamEvent` (lines 26-32) gains the usage-bearing fields:

```ts
interface AnthropicStreamEvent {
  type: string;
  index?: number;
  content_block?: { type: string; id?: string; name?: string };
  delta?: { type: string; text?: string; partial_json?: string };
  message?: { usage?: { input_tokens?: number; output_tokens?: number } };
  usage?: { output_tokens?: number };
  error?: { message?: string };
}
```

3. In `consume` (line 89 onward): add usage state after `let currentBlock` (line 92), change `finish`'s return type to `LlmResponse`, and add two switch cases. The changed regions:

```ts
    async consume(body, onText) {
      let text = "";
      const blocks = new Map<number, { id: string; name: string; args: string }>();
      let currentBlock: number | null = null;
      let usageIn: number | undefined;
      let usageOut: number | undefined;

      const finish = (): LlmResponse => {
        const toolCalls: ToolCall[] = [...blocks.values()].map((b) => ({
          id: b.id,
          name: b.name,
          args: safeParseJson(b.args),
        }));
        const msg: ConvoMessage = { role: "assistant", text };
        if (toolCalls.length) msg.toolCalls = toolCalls;
        return {
          message: msg,
          usage:
            usageIn !== undefined || usageOut !== undefined
              ? { inputTokens: usageIn ?? 0, outputTokens: usageOut ?? 0 }
              : undefined,
        };
      };
```

and inside the `switch (msg.type)` (before `case "message_stop":`):

```ts
          case "message_start":
            if (typeof msg.message?.usage?.input_tokens === "number" && Number.isFinite(msg.message.usage.input_tokens)) {
              usageIn = msg.message.usage.input_tokens;
            }
            break;
          case "message_delta":
            if (typeof msg.usage?.output_tokens === "number" && Number.isFinite(msg.usage.output_tokens)) {
              usageOut = msg.usage.output_tokens;
            }
            break;
```

Both existing `return finish();` sites stay as they are; `finish` now resolves the envelope.

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run src/__tests__/ai-anthropic.test.ts`
Expected: PASS (all tests in the file).

Run: `npm test`
Expected: PASS, since agent and panel tests are unaffected at runtime (their stubs and `agent.ts` still exchange the old bare-message shape, which is runtime-compatible; `tsc` is expectedly red until Task 3).

- [ ] **Step 5: Commit**

```bash
git add src/ai/providers/anthropic.ts src/__tests__/ai-anthropic.test.ts
git commit -m "feat(ai): parse Anthropic usage events into the client response"
```

---

### Task 3: Agent loop emits `onUsage`

**Files:**
- Modify: `src/ai/agent.ts:1, 16-23, 89-91`
- Test: `src/__tests__/ai-agent.test.ts`
- Test: `src/__tests__/ai-panel.test.ts` (stub fixes only, to keep the panel suite honest once the agent destructures the envelope)

**Depends:** Task 1

**Interfaces:**
- Consumes: `LlmClient.consume` resolving `LlmResponse` (Task 1).
- Produces: `AgentEvents` gains `onUsage?(usage: Usage): void` (in `src/ai/agent.ts`), called once per completed provider round with that round's usage, only when reported. Task 4's panel implements this callback.

- [ ] **Step 1: Write the failing tests**

In `src/__tests__/ai-agent.test.ts`:

1. `fakeClient`'s `consume` (line 13) returns the envelope:

```ts
    consume: vi.fn(async (_body, onText) => {
      const msg = script[Math.min(call, script.length - 1)];
      call++;
      if (msg.role !== "tool" && msg.text) onText(msg.text);
      return { message: msg };
    }),
```

2. Add two tests inside `describe("runAgentTurn", ...)`:

```ts
  it("emits onUsage once per round when the client reports usage", async () => {
    vi.stubGlobal("fetch", vi.fn(fetchOk));
    let call = 0;
    const client: LlmClient = {
      buildRequest: () => ({ url: "http://x", headers: {}, body: {} }),
      consume: async () => {
        call++;
        const message: ConvoMessage =
          call === 1
            ? { role: "assistant", text: "", toolCalls: [{ id: "c1", name: "read_file", args: { path: "a.md" } }] }
            : { role: "assistant", text: "done" };
        return { message, usage: { inputTokens: 100 * call, outputTokens: 5 * call } };
      },
    };
    const events = { ...noEvents(), onUsage: vi.fn() };
    await runAgentTurn([], "go", baseDeps(client), events, new AbortController().signal);
    expect(events.onUsage).toHaveBeenCalledTimes(2);
    expect(events.onUsage).toHaveBeenNthCalledWith(1, { inputTokens: 100, outputTokens: 5 });
    expect(events.onUsage).toHaveBeenNthCalledWith(2, { inputTokens: 200, outputTokens: 10 });
    vi.unstubAllGlobals();
  });

  it("never calls onUsage when the client reports none", async () => {
    vi.stubGlobal("fetch", vi.fn(fetchOk));
    const events = { ...noEvents(), onUsage: vi.fn() };
    await runAgentTurn([], "hi", baseDeps(fakeClient([{ role: "assistant", text: "ok" }])), events, new AbortController().signal);
    expect(events.onUsage).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });
```

In `src/__tests__/ai-panel.test.ts` (stub fixes only, no behavior tests yet):

1. `clientReturning`'s `consume` (line 29) returns the envelope:

```ts
    consume: async (_b, onText) => {
      const m = msgs[Math.min(i++, msgs.length - 1)];
      if (m.role !== "tool" && m.text) onText(m.text);
      return { message: m };
    },
```

2. The `capturing` client's `consume` (line 117) becomes:

```ts
      consume: async () => ({ message: { role: "assistant", text: "ok" } }),
```

- [ ] **Step 2: Run tests to verify the new agent tests fail**

Run: `npx vitest run src/__tests__/ai-agent.test.ts`
Expected: FAIL, since `events.onUsage` is never called (the agent has no `onUsage` plumbing yet), so the first new test fails on `toHaveBeenCalledTimes(2)` receiving 0; the existing "runs a tool round then finishes; tool results carry toolCallId" and "stops after MAX_TOOL_ROUNDS" tests also fail (the rewritten stub returns the envelope while `agent.ts` still consumes a bare message, so the agent never sees `toolCalls` and every turn ends after one fetch).

- [ ] **Step 3: Implement**

In `src/ai/agent.ts`:

1. Import (line 1) becomes:

```ts
import type { ConvoMessage, LlmClient, ToolDef, ToolRuntime, ToolResult, Usage } from "./types";
```

2. `AgentEvents` (lines 16-23) gains the optional callback after `onAssistantDone`:

```ts
export interface AgentEvents {
  onText(delta: string): void;
  onToolCall(name: string, args: unknown): void;
  onToolResult(name: string, result: ToolResult): void;
  onAssistantDone(msg: ConvoMessage): void;
  /** Called once per completed provider round with that round's reported token usage. */
  onUsage?(usage: Usage): void;
  onError(message: string): void;
  onStopped(): void;
}
```

3. Lines 89-91 become (destructure the envelope, fire the event after the assistant is done):

```ts
      const { message: assistant, usage } = await deps.client.consume(resp.body, events.onText);
      history.push(assistant);
      events.onAssistantDone(assistant);
      if (usage) events.onUsage?.(usage);
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run src/__tests__/ai-agent.test.ts src/__tests__/ai-panel.test.ts`
Expected: PASS.

Run: `npm test && npx tsc --noEmit`
Expected: PASS both, since every `consume` implementer and caller now speaks the envelope (adapters from Tasks 1-2, the agent here, and all test stubs).

- [ ] **Step 5: Commit**

```bash
git add src/ai/agent.ts src/__tests__/ai-agent.test.ts src/__tests__/ai-panel.test.ts
git commit -m "feat(ai): emit per-round token usage from the agent loop"
```

---

### Task 4: Panel readout, markup, style, docs

**Files:**
- Modify: `src/ai/panel.ts:37-42, 50-69, 126-129`
- Modify: `index.html:38`
- Modify: `src/styles.css:1000-1003`
- Modify: `CHANGELOG.md:7-9`
- Modify: `README.md:200-219`
- Test: `src/__tests__/ai-panel.test.ts`

**Depends:** Task 2, Task 3

**Interfaces:**
- Consumes: `AgentEvents.onUsage?(usage: Usage)` (Task 3) with `Usage = { inputTokens: number; outputTokens: number }`.
- Produces: `<span id="assistant-usage">` in `#assistant-header` showing `in X · out Y` session totals (exact numbers in the `title` attribute), hidden until the first usage arrives and reset by New chat.

- [ ] **Step 1: Write the failing tests**

In `src/__tests__/ai-panel.test.ts`:

1. Import `Usage` (line 5):

```ts
import type { ConvoMessage, LlmClient, ToolRuntime, Usage } from "../ai/types";
```

2. The inline markup replica (line 9) gains the span in the header:

```ts
  <div id="assistant-header"><span id="assistant-usage" hidden></span><button id="assistantNewChat"></button><button id="assistantSettings"></button><button id="assistantClose"></button></div>
```

3. `clientReturning` gains an optional usage argument:

```ts
function clientReturning(msgs: ConvoMessage[], usage?: Usage): LlmClient {
  let i = 0;
  return {
    buildRequest: () => ({ url: "http://x", headers: {}, body: {} }),
    consume: async (_b, onText) => {
      const m = msgs[Math.min(i++, msgs.length - 1)];
      if (m.role !== "tool" && m.text) onText(m.text);
      return { message: m, usage };
    },
  };
}
```

4. Add two tests inside `describe("initAssistantPanel", ...)`:

```ts
  it("shows cumulative token usage in the header and resets it on New chat", async () => {
    initAssistantPanel(
      deps({
        makeClient: vi.fn(() => clientReturning([{ role: "assistant", text: "answer" }], { inputTokens: 1500, outputTokens: 60 })),
      }),
    );
    (document.getElementById("assistant-input") as HTMLTextAreaElement).value = "hi";
    click("assistantSend");
    await flush();
    const span = document.getElementById("assistant-usage")!;
    expect(span.hasAttribute("hidden")).toBe(false);
    expect(span.textContent).toBe("in 1.5k · out 60");
    expect(span.title).toBe("in 1500 · out 60");
    click("assistantNewChat");
    expect(span.hasAttribute("hidden")).toBe(true);
    expect(span.textContent).toBe("");
  });

  it("accumulates raw sub-1000 totals across turns within one chat", async () => {
    initAssistantPanel(
      deps({
        makeClient: vi.fn(() => clientReturning([{ role: "assistant", text: "a" }], { inputTokens: 30, outputTokens: 4 })),
      }),
    );
    const input = document.getElementById("assistant-input") as HTMLTextAreaElement;
    input.value = "one";
    click("assistantSend");
    await flush();
    input.value = "two";
    click("assistantSend");
    await flush();
    expect(document.getElementById("assistant-usage")!.textContent).toBe("in 60 · out 8");
  });
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run src/__tests__/ai-panel.test.ts`
Expected: FAIL, since the span already exists in the replica (Step 1 added it), but the panel never unhides or fills it: `span.hasAttribute("hidden")` is still `true`, `span.textContent` stays `""` (both header assertions fail), and the accumulation test fails on `textContent` being `""` instead of `"in 60 · out 8"`.

- [ ] **Step 3: Implement**

In `index.html`, add the span after the title (line 38):

```html
            <span id="assistant-title">AI assistant</span>
            <span id="assistant-usage" hidden></span>
```

In `src/styles.css`, add after the `#assistant-title` rule (after line 1003):

```css
#assistant-usage {
  color: var(--fg);
  opacity: 0.6;
  font-size: 0.9em;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
```

In `src/ai/panel.ts`:

1. Grab the element after `closeBtn` (after line 37):

```ts
  const closeBtn = document.getElementById("assistantClose") as HTMLButtonElement;
  const usageEl = document.getElementById("assistant-usage") as HTMLElement;
```

2. Add counters and render helpers after `let currentAbort` (after line 42):

```ts
  let convo: ConvoMessage[] = [];
  let running = false;
  let currentAbort: AbortController | null = null;
  let tokensIn = 0;
  let tokensOut = 0;

  const formatTokens = (n: number): string => {
    if (n < 1000) return String(n);
    if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
    return `${(n / 1_000).toFixed(1)}k`;
  };

  const renderUsage = (): void => {
    const empty = tokensIn === 0 && tokensOut === 0;
    usageEl.hidden = empty;
    usageEl.textContent = empty ? "" : `in ${formatTokens(tokensIn)} · out ${formatTokens(tokensOut)}`;
    usageEl.title = empty ? "" : `in ${tokensIn} · out ${tokensOut}`;
  };
```

3. In the `events` object (lines 50-69), add the handler after `onAssistantDone`:

```ts
    onAssistantDone: () => {
      if (assistantBubble) chat.endAssistant(assistantBubble, assistantText);
    },
    onUsage: (u) => {
      tokensIn += u.inputTokens;
      tokensOut += u.outputTokens;
      renderUsage();
    },
```

4. New chat (lines 126-129) resets the counters:

```ts
  newChat.onclick = () => {
    convo = [];
    chat.clear();
    tokensIn = 0;
    tokensOut = 0;
    renderUsage();
  };
```

In `CHANGELOG.md`, add an `[Unreleased]` section between the `---` line (line 7) and `## [0.19.1]` (line 9):

```markdown
## [Unreleased]

### Added

- The AI assistant panel header shows the chat's cumulative token usage
  ("in X · out Y", input summed over every provider round) and resets it on
  New chat. Providers that do not report usage leave the readout empty.

```

In `README.md`, add this bullet to the AI assistant section's bullet list (after the "Edits are gated" bullet):

```markdown
- **Token usage:** the panel header shows the chat's cumulative token usage
  ("in X · out Y", updated after every provider round, reset by New chat).
  Input tokens are summed over rounds: each tool round re-sends the context,
  so the total reflects what the provider bills. Endpoints that do not report
  usage leave the readout empty.
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run src/__tests__/ai-panel.test.ts`
Expected: PASS.

Run: `npm test && npx tsc --noEmit`
Expected: PASS both: full suite and full typecheck.

- [ ] **Step 5: Commit**

```bash
git add src/ai/panel.ts src/__tests__/ai-panel.test.ts index.html src/styles.css CHANGELOG.md README.md
git commit -m "feat(ai): show cumulative token usage in the assistant panel header"
```
