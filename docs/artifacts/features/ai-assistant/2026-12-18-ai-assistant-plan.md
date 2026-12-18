# AI assistant - implementation plan

- **Spec:** `docs/artifacts/features/ai-assistant/2026-12-18-ai-assistant-design.md`
- **Date:** 2026-12-18
- **Branch:** `feat/ai-assistant` (cut from `main`; all tasks commit on it)
- **Conventions:** TDD per task, one Conventional Commit per task, shared `.btn` control classes, property-assigned dialog handlers, no new dependencies, **zero Rust changes**.
- **Verification commands:** `npx vitest run <file>` during tasks; full gate per task: `npm test && npx tsc --noEmit` (Rust untouched; `cd src-tauri && cargo test` stays green trivially).
- **Task 1's commit also adds this plan and the spec doc** (first commit on the branch).

---

### Task 1: AI provider settings

**Files:**
- Modify: `src/settings.ts`
- Test: `src/__tests__/settings.test.ts` (existing file - match its environment header)

**Depends:** none

**Interfaces:**
- Consumes: existing `Settings`, `parseSettings`, `saveSettings`, `loadSettings`.
- Produces:
  - `export interface AiProviderSettings { baseUrl: string; apiKey: string; model: string }`
  - `export interface AiSettings { provider: "openai" | "anthropic"; openai: AiProviderSettings; anthropic: AiProviderSettings }`
  - `Settings.ai: AiSettings` (consumed by Tasks 3, 4, 7, 9)

- [ ] **Step 1: Write the failing tests**

Append to `src/__tests__/settings.test.ts` (match the file's existing import style for `parseSettings`/`loadSettings`):

```ts
describe("ai settings", () => {
  it("defaults when ai is absent (legacy settings)", () => {
    const s = parseSettings(JSON.stringify({ wrap: true, zoom: 1, theme: "x" }));
    expect(s.ai.provider).toBe("openai");
    expect(s.ai.openai.baseUrl).toBe("https://api.openai.com/v1");
    expect(s.ai.openai.apiKey).toBe("");
    expect(s.ai.openai.model).toBe("");
    expect(s.ai.anthropic.baseUrl).toBe("https://api.anthropic.com");
  });

  it("keeps a valid anthropic config and trims fields", () => {
    const s = parseSettings(JSON.stringify({
      ai: { provider: "anthropic", anthropic: { baseUrl: " http://localhost:1234/v1 ", apiKey: " k ", model: " claude-x " } },
    }));
    expect(s.ai.provider).toBe("anthropic");
    expect(s.ai.anthropic.baseUrl).toBe("http://localhost:1234/v1");
    expect(s.ai.anthropic.apiKey).toBe("k");
    expect(s.ai.openai.baseUrl).toBe("https://api.openai.com/v1"); // untouched default
  });

  it("falls back to openai for an unknown provider value", () => {
    const s = parseSettings(JSON.stringify({ ai: { provider: "gpt4all" } }));
    expect(s.ai.provider).toBe("openai");
  });

  it("clamps overlong strings", () => {
    const s = parseSettings(JSON.stringify({
      ai: { provider: "openai", openai: { baseUrl: "x".repeat(300), apiKey: "k".repeat(500), model: "m".repeat(200) } },
    }));
    expect(s.ai.openai.baseUrl.length).toBe(200);
    expect(s.ai.openai.apiKey.length).toBe(400);
    expect(s.ai.openai.model.length).toBe(100);
  });

  it("non-object ai falls back to defaults", () => {
    const s = parseSettings(JSON.stringify({ ai: "yes" }));
    expect(s.ai.provider).toBe("openai");
  });
});
```

- [ ] **Step 2: Run to verify failure**

Run: `npx vitest run src/__tests__/settings.test.ts`
Expected: FAIL - `s.ai` is `undefined` (property missing on parsed settings).

- [ ] **Step 3: Implement in `src/settings.ts`**

After the existing `Settings` interface (around `src/settings.ts:1-8`) add the new types, and add `ai: AiSettings;` to `Settings`:

```ts
export interface AiProviderSettings {
  baseUrl: string;
  apiKey: string;
  model: string;
}

export interface AiSettings {
  provider: "openai" | "anthropic";
  openai: AiProviderSettings;
  anthropic: AiProviderSettings;
}
```

Add the parser helpers near `parseSettings` (`src/settings.ts:36-56`):

```ts
function clampStr(v: unknown, max: number): string {
  return typeof v === "string" ? v.trim().slice(0, max) : "";
}

function parseProviderSettings(raw: unknown, defBaseUrl: string): AiProviderSettings {
  const o = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  return { baseUrl: clampStr(o.baseUrl, 200) || defBaseUrl, apiKey: clampStr(o.apiKey, 400), model: clampStr(o.model, 100) };
}

export function parseAiSettings(raw: unknown): AiSettings {
  const o = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const provider = o.provider === "anthropic" ? "anthropic" : "openai";
  return {
    provider,
    openai: parseProviderSettings(o.openai, "https://api.openai.com/v1"),
    anthropic: parseProviderSettings(o.anthropic, "https://api.anthropic.com"),
  };
}
```

(`parseProviderSettings` falls back to the default base URL when the stored value is absent or empty, so `parseAiSettings(undefined)` deep-equals `DEFAULT_SETTINGS.ai` - the early-return spread in Step 3 and the existing `toEqual(DEFAULT_SETTINGS)` test both hold.)

Inside `parseSettings`, where the settings object is assembled, add:

```ts
ai: parseAiSettings(raw.ai),
```

`DEFAULT_SETTINGS` is a const object literal (`settings.ts:10-17`) and both early returns spread it shallowly (`{ ...DEFAULT_SETTINGS }` at `settings.ts:40` and `:44`) - a nested `ai` object there would be **shared across loads**. So: add the field to the `DEFAULT_SETTINGS` literal for type completeness:

```ts
ai: {
  provider: "openai",
  openai: { baseUrl: "https://api.openai.com/v1", apiKey: "", model: "" },
  anthropic: { baseUrl: "https://api.anthropic.com", apiKey: "", model: "" },
},
```

and change both early returns to override it with a fresh per-load object:

```ts
return { ...DEFAULT_SETTINGS, ai: parseAiSettings(undefined) };
```

(The normal parse path already builds a fresh `ai` via `parseAiSettings(raw.ai)`.)

- [ ] **Step 4: Run to verify pass**

Run: `npx vitest run src/__tests__/settings.test.ts`
Expected: PASS (all ai tests green; existing settings tests unchanged).

- [ ] **Step 5: Commit (includes spec + plan docs - first commit on the branch)**

```bash
git add src/settings.ts src/__tests__/settings.test.ts docs/artifacts/features/ai-assistant/
git commit -m "feat(ai): AI provider settings with strict parsing"
```

---

### Task 2: Shared types, SSE parser, line diff

**Files:**
- Create: `src/ai/types.ts`
- Create: `src/ai/sse.ts`
- Create: `src/ai/diff.ts`
- Test: `src/__tests__/ai-sse.test.ts`, `src/__tests__/ai-diff.test.ts`

**Depends:** none

**Interfaces:**
- Consumes: nothing from earlier tasks.
- Produces (used by Tasks 3–9):
  - `types.ts`: `ToolCall`, `ConvoMessage`, `ToolDef`, `SseEvent`, `LlmRequest`, `LlmClient`, `ToolRuntime`, `ToolResult`, `safeParseJson(s: string): unknown`
  - `sse.ts`: `readSse(body: ReadableStream<Uint8Array>): AsyncGenerator<SseEvent>`
  - `diff.ts`: `DiffLine { kind: "add" | "del" | "ctx"; text: string }`, `lineDiff(oldText: string, newText: string): DiffLine[]`, `toUnifiedHunks(lines: DiffLine[], context?: number): DiffLine[][]`

- [ ] **Step 1: Write the failing tests**

`src/__tests__/ai-sse.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { readSse } from "../ai/sse";

function streamOf(text: string): ReadableStream<Uint8Array> {
  const enc = new TextEncoder();
  return new ReadableStream({ start(c) { c.enqueue(enc.encode(text)); c.close(); } });
}

async function collect(text: string) {
  const out: { event: string; data: string }[] = [];
  for await (const ev of readSse(streamOf(text))) out.push(ev);
  return out;
}

describe("readSse", () => {
  it("splits events on blank lines and parses event/data", async () => {
    const evs = await collect('event: message_start\ndata: {"a":1}\n\nevent: x\ndata: {"b":2}\n\n');
    expect(evs).toEqual([
      { event: "message_start", data: '{"a":1}' },
      { event: "x", data: '{"b":2}' },
    ]);
  });

  it("joins multi-line data with newlines", async () => {
    const evs = await collect("data: line1\ndata: line2\n\n");
    expect(evs).toEqual([{ event: "", data: "line1\nline2" }]);
  });

  it("ignores comments and keep-alives, tolerates data-only events", async () => {
    const evs = await collect(": ping\n\ndata: [DONE]\n\n");
    expect(evs).toEqual([{ event: "", data: "[DONE]" }]);
  });

  it("handles chunked delivery across read boundaries and a trailing event without blank line", async () => {
    // deliver in two chunks to exercise buffering
    const evs = await collect("data: one\n\ndata: two");
    expect(evs).toEqual([{ event: "", data: "one" }, { event: "", data: "two" }]);
  });
});
```

`src/__tests__/ai-diff.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { lineDiff, toUnifiedHunks } from "../ai/diff";

describe("lineDiff", () => {
  it("identical text is all context", () => {
    const d = lineDiff("a\nb\nc", "a\nb\nc");
    expect(d.every((l) => l.kind === "ctx")).toBe(true);
  });

  it("single-line replacement yields del then add with context around", () => {
    const d = lineDiff("one\ntwo\nthree", "one\nTWO\nthree");
    expect(d).toEqual([
      { kind: "ctx", text: "one" },
      { kind: "del", text: "two" },
      { kind: "add", text: "TWO" },
      { kind: "ctx", text: "three" },
    ]);
  });

  it("pure insertion keeps context and only add lines", () => {
    const d = lineDiff("a\nz", "a\nb\nc\nz");
    const kinds = d.map((l) => l.kind).join(",");
    expect(kinds).toBe("ctx,add,add,ctx");
  });

  it("empty old text is all adds (new file)", () => {
    const d = lineDiff("", "x\ny");
    expect(d).toEqual([{ kind: "add", text: "x" }, { kind: "add", text: "y" }]);
  });

  it("falls back to whole-block del/add when the middle exceeds the guard", () => {
    const big = Array.from({ length: 1600 }, (_, i) => `l${i}`);
    const d = lineDiff(big.join("\n"), "different");
    expect(d.filter((l) => l.kind === "del").length).toBe(1600);
    expect(d.filter((l) => l.kind === "add").length).toBe(1);
  });
});

describe("toUnifiedHunks", () => {
  it("groups changes within 2*context+1 lines into one hunk", () => {
    const lines = [
      { kind: "ctx" as const, text: "1" }, { kind: "del" as const, text: "2" },
      { kind: "add" as const, text: "2'" }, { kind: "ctx" as const, text: "3" },
      { kind: "ctx" as const, text: "4" }, { kind: "add" as const, text: "6" },
    ];
    expect(toUnifiedHunks(lines, 1)).toHaveLength(1);
  });

  it("splits distant changes into separate hunks", () => {
    const lines = [
      { kind: "del" as const, text: "a" },
      ...Array.from({ length: 10 }, (_, i) => ({ kind: "ctx" as const, text: `c${i}` })),
      { kind: "add" as const, text: "z" },
    ];
    expect(toUnifiedHunks(lines, 1)).toHaveLength(2);
  });
});
```

- [ ] **Step 2: Run to verify failure**

Run: `npx vitest run src/__tests__/ai-sse.test.ts src/__tests__/ai-diff.test.ts`
Expected: FAIL - `Cannot find module '../ai/sse'` / `'../ai/diff'`.

- [ ] **Step 3: Implement `src/ai/types.ts`**

```ts
/** A tool invocation requested by the model. `args` is the parsed JSON value (or the raw string when unparsable). */
export type ToolCall = { id: string; name: string; args: unknown };

export type ConvoMessage =
  | { role: "user"; text: string }
  | { role: "assistant"; text: string; toolCalls?: ToolCall[] }
  | { role: "tool"; toolCallId: string; name: string; content: string; isError?: boolean };

export interface ToolDef {
  name: string;
  description: string;
  /** JSON Schema object for the tool arguments. */
  parameters: object;
}

export interface SseEvent {
  event: string;
  data: string;
}

export interface LlmRequest {
  url: string;
  headers: Record<string, string>;
  body: unknown;
}

export interface LlmClient {
  buildRequest(convo: ConvoMessage[], system: string, tools: ToolDef[]): LlmRequest;
  /** Consume the streaming response body; stream text deltas via onText; resolve with the assistant message. */
  consume(body: ReadableStream<Uint8Array>, onText: (delta: string) => void): Promise<ConvoMessage>;
}

export interface ToolRuntime {
  listDir(path: string): Promise<{ name: string; path: string; isDir: boolean }[]>;
  readFile(path: string): Promise<{ text: string; encoding: string; eol: string }>;
  requestEdit(edit: { path: string; oldText: string; newText: string; isNewFile: boolean }): Promise<{ approved: boolean; error?: string }>;
  compileTypstProject(): Promise<{ errors: { message: string; line?: number | null; file?: string | null }[]; pages: number }>;
}

export interface ToolResult {
  content: string;
  isError?: boolean;
}

export function safeParseJson(s: string): unknown {
  try {
    return JSON.parse(s);
  } catch {
    return s;
  }
}
```

- [ ] **Step 4: Implement `src/ai/sse.ts`**

```ts
import type { SseEvent } from "./types";

/**
 * Parse a text/event-stream body. Splits events on blank lines, parses `event:`
 * and `data:` lines, ignores comments (`:`) and keep-alive events. JSON parsing
 * is left to the caller. Assumes `\n` line endings (both providers use them).
 */
export async function* readSse(body: ReadableStream<Uint8Array>): AsyncGenerator<SseEvent> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let idx: number;
      while ((idx = buffer.indexOf("\n\n")) !== -1) {
        const raw = buffer.slice(0, idx);
        buffer = buffer.slice(idx + 2);
        const ev = parseEvent(raw);
        if (ev) yield ev;
      }
    }
    buffer += decoder.decode();
    const tail = parseEvent(buffer);
    if (tail) yield tail;
  } finally {
    reader.releaseLock();
  }
}

function parseEvent(raw: string): SseEvent | null {
  let event = "";
  const data: string[] = [];
  for (const line of raw.split("\n")) {
    const l = line.endsWith("\r") ? line.slice(0, -1) : line;
    if (l.startsWith(":")) continue;
    if (l.startsWith("event:")) event = l.slice(6).trim();
    else if (l.startsWith("data:")) data.push(l.slice(5).replace(/^ /, ""));
  }
  if (data.length === 0) return null;
  return { event, data: data.join("\n") };
}
```

- [ ] **Step 5: Implement `src/ai/diff.ts`**

```ts
export interface DiffLine {
  kind: "add" | "del" | "ctx";
  text: string;
}

const GUARD = 1500; // middle block beyond this falls back to whole-block replace

/** Line diff via common prefix/suffix trim + LCS on the middle. */
export function lineDiff(oldText: string, newText: string): DiffLine[] {
  const a = oldText.length ? oldText.split("\n") : [];
  const b = newText.length ? newText.split("\n") : [];
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start++;
  let endA = a.length;
  let endB = b.length;
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) {
    endA--;
    endB--;
  }
  const out: DiffLine[] = [];
  for (let i = 0; i < start; i++) out.push({ kind: "ctx", text: a[i] });
  const midA = a.slice(start, endA);
  const midB = b.slice(start, endB);
  if (midA.length > GUARD || midB.length > GUARD) {
    for (const l of midA) out.push({ kind: "del", text: l });
    for (const l of midB) out.push({ kind: "add", text: l });
  } else {
    diffMid(midA, midB, out);
  }
  for (let i = endA; i < a.length; i++) out.push({ kind: "ctx", text: a[i] });
  return out;
}

function diffMid(a: string[], b: string[], out: DiffLine[]): void {
  const n = a.length;
  const m = b.length;
  const w = m + 1;
  const dp = new Uint32Array((n + 1) * (m + 1));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      dp[i * w + j] = a[i] === b[j]
        ? dp[(i + 1) * w + j + 1] + 1
        : Math.max(dp[(i + 1) * w + j], dp[i * w + j + 1]);
    }
  }
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) {
      out.push({ kind: "ctx", text: a[i] });
      i++;
      j++;
    } else if (dp[(i + 1) * w + j] >= dp[i * w + j + 1]) {
      out.push({ kind: "del", text: a[i] });
      i++;
    } else {
      out.push({ kind: "add", text: b[j] });
      j++;
    }
  }
  while (i < n) {
    out.push({ kind: "del", text: a[i] });
    i++;
  }
  while (j < m) {
    out.push({ kind: "add", text: b[j] });
    j++;
  }
}

/** Group diff lines into hunks: changes within 2*context+1 lines share a hunk, each padded with context. */
export function toUnifiedHunks(lines: DiffLine[], context = 3): DiffLine[][] {
  const changes: number[] = [];
  lines.forEach((l, i) => {
    if (l.kind !== "ctx") changes.push(i);
  });
  const hunks: DiffLine[][] = [];
  let i = 0;
  while (i < changes.length) {
    let j = i;
    while (j + 1 < changes.length && changes[j + 1] - changes[j] <= 2 * context + 1) j++;
    const from = Math.max(0, changes[i] - context);
    const to = Math.min(lines.length, changes[j] + context + 1);
    hunks.push(lines.slice(from, to));
    i = j + 1;
  }
  return hunks;
}
```

- [ ] **Step 6: Run to verify pass + typecheck**

Run: `npx vitest run src/__tests__/ai-sse.test.ts src/__tests__/ai-diff.test.ts && npx tsc --noEmit`
Expected: PASS, no type errors.

- [ ] **Step 7: Commit**

```bash
git add src/ai/types.ts src/ai/sse.ts src/ai/diff.ts src/__tests__/ai-sse.test.ts src/__tests__/ai-diff.test.ts
git commit -m "feat(ai): shared types, SSE parser, line diff"
```

---

### Task 3: OpenAI-compatible provider adapter

**Files:**
- Create: `src/ai/providers/openai.ts`
- Test: `src/__tests__/ai-openai.test.ts`

**Depends:** Task 1, Task 2

**Interfaces:**
- Consumes: `ConvoMessage`, `LlmClient`, `LlmRequest`, `ToolDef`, `ToolCall`, `SseEvent`, `safeParseJson` from `../types`; `readSse` from `../sse`; `AiProviderSettings` from `../../settings`.
- Produces: `openaiClient(cfg: AiProviderSettings): LlmClient` (used by Task 9 panel wiring).

- [ ] **Step 1: Write the failing tests**

`src/__tests__/ai-openai.test.ts`:

```ts
import { describe, expect, it, vi } from "vitest";
import { openaiClient } from "../ai/providers/openai";
import type { ConvoMessage, ToolDef } from "../ai/types";

const cfg = { baseUrl: "https://openrouter.ai/api/v1/", apiKey: "sk-x", model: "m-1" };
const tools: ToolDef[] = [
  { name: "read_file", description: "Read a file", parameters: { type: "object", properties: { path: { type: "string" } }, required: ["path"] } },
];

function streamOf(text: string): ReadableStream<Uint8Array> {
  const enc = new TextEncoder();
  return new ReadableStream({ start(c) { c.enqueue(enc.encode(text)); c.close(); } });
}

describe("openaiClient.buildRequest", () => {
  it("joins the URL, sends bearer auth, system first, tools as function schemas", () => {
    const req = openaiClient(cfg).buildRequest([], "SYS", tools);
    expect(req.url).toBe("https://openrouter.ai/api/v1/chat/completions");
    expect(req.headers["Authorization"]).toBe("Bearer sk-x");
    const body = req.body as Record<string, any>;
    expect(body.model).toBe("m-1");
    expect(body.stream).toBe(true);
    expect(body.messages[0]).toEqual({ role: "system", content: "SYS" });
    expect(body.tools[0]).toEqual({
      type: "function",
      function: { name: "read_file", description: "Read a file", parameters: tools[0].parameters },
    });
  });

  it("serializes assistant tool calls and tool results", () => {
    const convo: ConvoMessage[] = [
      { role: "user", text: "hi" },
      { role: "assistant", text: "", toolCalls: [{ id: "c1", name: "read_file", args: { path: "a.typ" } }] },
      { role: "tool", toolCallId: "c1", name: "read_file", content: "contents", isError: true },
    ];
    const body = openaiClient(cfg).buildRequest(convo, "SYS", tools).body as Record<string, any>;
    expect(body.messages[1].tool_calls).toEqual([
      { id: "c1", type: "function", function: { name: "read_file", arguments: '{"path":"a.typ"}' } },
    ]);
    expect(body.messages[2]).toEqual({ role: "tool", tool_call_id: "c1", content: "contents" });
  });
});

describe("openaiClient.consume", () => {
  it("streams text deltas and finishes on [DONE]", async () => {
    const onText = vi.fn();
    const sse = 'data: {"choices":[{"delta":{"content":"Hel"}}]}\n\n' +
      'data: {"choices":[{"delta":{"content":"lo"}}]}\n\n' +
      'data: {"choices":[{"delta":{},"finish_reason":"stop"}]}\n\n' +
      "data: [DONE]\n\n";
    const msg = await openaiClient(cfg).consume(streamOf(sse), onText);
    expect(onText.mock.calls).toEqual([["Hel"], ["lo"]]);
    expect(msg).toEqual({ role: "assistant", text: "Hello" });
    expect(msg.toolCalls).toBeUndefined();
  });

  it("accumulates tool_call fragments by index and parses arguments", async () => {
    const sse = 'data: {"choices":[{"delta":{"tool_calls":[{"index":0,"id":"c1","function":{"name":"edit_file","arguments":"{\\"pa"}}]}}]}\n\n' +
      'data: {"choices":[{"delta":{"tool_calls":[{"index":0,"function":{"arguments":"th\\":\\"a\\"}"}}]}}]}\n\n' +
      'data: {"choices":[{"delta":{},"finish_reason":"tool_calls"}]}\n\n' +
      "data: [DONE]\n\n";
    const msg = await openaiClient(cfg).consume(streamOf(sse), () => {});
    expect(msg.toolCalls).toEqual([{ id: "c1", name: "edit_file", args: { path: "a" } }]);
  });
});
```

- [ ] **Step 2: Run to verify failure**

Run: `npx vitest run src/__tests__/ai-openai.test.ts`
Expected: FAIL - `Cannot find module '../ai/providers/openai'`.

- [ ] **Step 3: Implement `src/ai/providers/openai.ts`**

```ts
import type { AiProviderSettings } from "../../settings";
import { readSse } from "../sse";
import { safeParseJson } from "../types";
import type { ConvoMessage, LlmClient, ToolCall, ToolDef } from "../types";

interface OpenAiToolCallDelta {
  index: number;
  id?: string;
  function?: { name?: string; arguments?: string };
}

interface OpenAiChunk {
  choices?: { delta?: { content?: string; tool_calls?: OpenAiToolCallDelta[] }; finish_reason?: string | null }[];
}

function joinUrl(base: string, path: string): string {
  return base.replace(/\/+$/, "") + path;
}

function toOpenAiMessage(m: ConvoMessage): Record<string, unknown> {
  switch (m.role) {
    case "user":
      return { role: "user", content: m.text };
    case "assistant": {
      const out: Record<string, unknown> = { role: "assistant", content: m.text };
      if (m.toolCalls?.length) {
        out.tool_calls = m.toolCalls.map((c) => ({
          id: c.id,
          type: "function",
          function: { name: c.name, arguments: JSON.stringify(c.args) },
        }));
      }
      return out;
    }
    case "tool":
      return { role: "tool", tool_call_id: m.toolCallId, content: m.content };
  }
}

export function openaiClient(cfg: AiProviderSettings): LlmClient {
  return {
    buildRequest(convo, system, tools) {
      return {
        url: joinUrl(cfg.baseUrl, "/chat/completions"),
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${cfg.apiKey}` },
        body: {
          model: cfg.model,
          stream: true,
          messages: [{ role: "system", content: system }, ...convo.map(toOpenAiMessage)],
          ...(tools.length
            ? {
                tools: tools.map((t: ToolDef) => ({
                  type: "function",
                  function: { name: t.name, description: t.description, parameters: t.parameters },
                })),
              }
            : {}),
        },
      };
    },
    async consume(body, onText) {
      let text = "";
      const calls = new Map<number, { id: string; name: string; args: string }>();
      for await (const ev of readSse(body)) {
        if (ev.data === "[DONE]") break;
        let chunk: OpenAiChunk;
        try {
          chunk = JSON.parse(ev.data) as OpenAiChunk;
        } catch {
          continue; // ignore non-JSON keep-alives
        }
        const delta = chunk.choices?.[0]?.delta;
        if (!delta) continue;
        if (typeof delta.content === "string" && delta.content) {
          text += delta.content;
          onText(delta.content);
        }
        for (const tc of delta.tool_calls ?? []) {
          const slot = calls.get(tc.index) ?? { id: "", name: "", args: "" };
          if (tc.id) slot.id = tc.id;
          if (tc.function?.name) slot.name = tc.function.name;
          if (tc.function?.arguments) slot.args += tc.function.arguments;
          calls.set(tc.index, slot);
        }
      }
      const toolCalls: ToolCall[] = [...calls.values()]
        .filter((c) => c.name)
        .map((c) => ({ id: c.id, name: c.name, args: safeParseJson(c.args) }));
      const msg: ConvoMessage = { role: "assistant", text };
      if (toolCalls.length) msg.toolCalls = toolCalls;
      return msg;
    },
  };
}
```

- [ ] **Step 4: Run to verify pass + typecheck**

Run: `npx vitest run src/__tests__/ai-openai.test.ts && npx tsc --noEmit`
Expected: PASS, no type errors.

- [ ] **Step 5: Commit**

```bash
git add src/ai/providers/openai.ts src/__tests__/ai-openai.test.ts
git commit -m "feat(ai): OpenAI-compatible provider adapter"
```

---

### Task 4: Anthropic provider adapter

**Files:**
- Create: `src/ai/providers/anthropic.ts`
- Test: `src/__tests__/ai-anthropic.test.ts`

**Depends:** Task 1, Task 2

**Interfaces:**
- Consumes: same as Task 3.
- Produces: `anthropicClient(cfg: AiProviderSettings): LlmClient` (used by Task 9 panel wiring).

- [ ] **Step 1: Write the failing tests**

`src/__tests__/ai-anthropic.test.ts`:

```ts
import { describe, expect, it, vi } from "vitest";
import { anthropicClient } from "../ai/providers/anthropic";
import type { ConvoMessage, ToolDef } from "../ai/types";

const cfg = { baseUrl: "https://api.anthropic.com", apiKey: "ak", model: "claude-x" };
const tools: ToolDef[] = [
  { name: "read_file", description: "Read a file", parameters: { type: "object", properties: { path: { type: "string" } } } },
];

function streamOf(text: string): ReadableStream<Uint8Array> {
  const enc = new TextEncoder();
  return new ReadableStream({ start(c) { c.enqueue(enc.encode(text)); c.close(); } });
}

describe("anthropicClient.buildRequest", () => {
  it("sends CORS header, pinned version, api key header, system field, input_schema tools, max_tokens", () => {
    const req = anthropicClient(cfg).buildRequest([], "SYS", tools);
    expect(req.url).toBe("https://api.anthropic.com/v1/messages");
    expect(req.headers).toMatchObject({
      "x-api-key": "ak",
      "anthropic-version": "2026-10-21",
      "anthropic-dangerous-direct-browser-access": "true",
    });
    const body = req.body as Record<string, any>;
    expect(body.model).toBe("claude-x");
    expect(body.max_tokens).toBe(8192);
    expect(body.stream).toBe(true);
    expect(body.system).toBe("SYS");
    expect(body.messages).toEqual([]);
    expect(body.tools[0]).toEqual({ name: "read_file", description: "Read a file", input_schema: tools[0].parameters });
    expect(body.temperature).toBeUndefined();
  });

  it("converts tool calls to tool_use blocks and merges consecutive tool results into one user message", () => {
    const convo: ConvoMessage[] = [
      { role: "user", text: "hi" },
      { role: "assistant", text: "editing", toolCalls: [{ id: "t1", name: "edit_file", args: { path: "a" } }, { id: "t2", name: "read_file", args: { path: "b" } }] },
      { role: "tool", toolCallId: "t1", name: "edit_file", content: "applied" },
      { role: "tool", toolCallId: "t2", name: "read_file", content: "boom", isError: true },
      { role: "assistant", text: "done" },
      { role: "user", text: "thanks" },
    ];
    const body = anthropicClient(cfg).buildRequest(convo, "SYS", tools).body as Record<string, any>;
    expect(body.messages).toEqual([
      { role: "user", content: [{ type: "text", text: "hi" }] },
      {
        role: "assistant",
        content: [
          { type: "text", text: "editing" },
          { type: "tool_use", id: "t1", name: "edit_file", input: { path: "a" } },
          { type: "tool_use", id: "t2", name: "read_file", input: { path: "b" } },
        ],
      },
      {
        role: "user",
        content: [
          { type: "tool_result", tool_use_id: "t1", content: "applied" },
          { type: "tool_result", tool_use_id: "t2", content: "boom", is_error: true },
        ],
      },
      { role: "assistant", content: [{ type: "text", text: "done" }] },
      { role: "user", content: [{ type: "text", text: "thanks" }] },
    ]);
  });
});

describe("anthropicClient.consume", () => {
  it("streams text and accumulates tool_use input_json_delta fragments", async () => {
    const onText = vi.fn();
    const sse = 'event: content_block_start\ndata: {"type":"content_block_start","index":0,"content_block":{"type":"text"}}\n\n' +
      'event: content_block_delta\ndata: {"type":"content_block_delta","index":0,"delta":{"type":"text_delta","text":"He"}}\n\n' +
      'event: content_block_start\ndata: {"type":"content_block_start","index":1,"content_block":{"type":"tool_use","id":"t1","name":"edit_file"}}\n\n' +
      'event: content_block_delta\ndata: {"type":"content_block_delta","index":1,"delta":{"type":"input_json_delta","partial_json":"{\\"path\\":""}}\n\n' +
      'event: content_block_delta\ndata: {"type":"content_block_delta","index":1,"delta":{"type":"input_json_delta","partial_json":"\\"a\\"}"}}\n\n' +
      'event: content_block_delta\ndata: {"type":"content_block_delta","index":0,"delta":{"type":"text_delta","text":"y"}}\n\n' +
      'event: message_stop\ndata: {"type":"message_stop"}\n\n';
    const msg = await anthropicClient(cfg).consume(streamOf(sse), onText);
    expect(onText.mock.calls).toEqual([["He"], ["y"]]);
    expect(msg.text).toBe("Hey");
    expect(msg.toolCalls).toEqual([{ id: "t1", name: "edit_file", args: { path: "a" } }]);
  });
});
```

- [ ] **Step 2: Run to verify failure**

Run: `npx vitest run src/__tests__/ai-anthropic.test.ts`
Expected: FAIL - `Cannot find module '../ai/providers/anthropic'`.

- [ ] **Step 3: Implement `src/ai/providers/anthropic.ts`**

```ts
import type { AiProviderSettings } from "../../settings";
import { readSse } from "../sse";
import { safeParseJson } from "../types";
import type { ConvoMessage, LlmClient, ToolCall } from "../types";

const ANTHROPIC_VERSION = "2026-10-21";
const ANTHROPIC_MAX_TOKENS = 8192;

interface AnthropicContent {
  type: "text" | "tool_use" | "tool_result";
  text?: string;
  id?: string;
  name?: string;
  input?: unknown;
  tool_use_id?: string;
  content?: string;
  is_error?: boolean;
}

interface AnthropicMessage {
  role: "user" | "assistant";
  content: AnthropicContent[];
}

interface AnthropicStreamEvent {
  type: string;
  index?: number;
  content_block?: { type: string; id?: string; name?: string };
  delta?: { type: string; text?: string; partial_json?: string };
  error?: { message?: string };
}

function joinUrl(base: string, path: string): string {
  return base.replace(/\/+$/, "") + path;
}

function toAnthropicMessages(convo: ConvoMessage[]): AnthropicMessage[] {
  const out: AnthropicMessage[] = [];
  for (const m of convo) {
    if (m.role === "user") {
      out.push({ role: "user", content: [{ type: "text", text: m.text }] });
    } else if (m.role === "assistant") {
      const content: AnthropicContent[] = [];
      if (m.text) content.push({ type: "text", text: m.text });
      for (const c of m.toolCalls ?? []) {
        content.push({ type: "tool_use", id: c.id, name: c.name, input: c.args ?? {} });
      }
      out.push({ role: "assistant", content: content.length ? content : [{ type: "text", text: "" }] });
    } else {
      // tool results: merge into the previous user message when possible (Anthropic
      // requires tool_result blocks in a user message immediately after tool_use)
      const block: AnthropicContent = {
        type: "tool_result",
        tool_use_id: m.toolCallId,
        content: m.content,
        ...(m.isError ? { is_error: true } : {}),
      };
      const last = out[out.length - 1];
      if (last && last.role === "user" && last.content[0]?.type === "tool_result") {
        last.content.push(block);
      } else {
        out.push({ role: "user", content: [block] });
      }
    }
  }
  return out;
}

export function anthropicClient(cfg: AiProviderSettings): LlmClient {
  return {
    buildRequest(convo, system, tools) {
      return {
        url: joinUrl(cfg.baseUrl, "/v1/messages"),
        headers: {
          "Content-Type": "application/json",
          "x-api-key": cfg.apiKey,
          "anthropic-version": ANTHROPIC_VERSION,
          "anthropic-dangerous-direct-browser-access": "true",
        },
        body: {
          model: cfg.model,
          max_tokens: ANTHROPIC_MAX_TOKENS,
          stream: true,
          system,
          messages: toAnthropicMessages(convo),
          ...(tools.length
            ? { tools: tools.map((t) => ({ name: t.name, description: t.description, input_schema: t.parameters })) }
            : {}),
        },
      };
    },
    async consume(body, onText) {
      let text = "";
      const blocks = new Map<number, { id: string; name: string; args: string }>();
      let currentBlock: number | null = null;

      const finish = (): ConvoMessage => {
        const toolCalls: ToolCall[] = [...blocks.values()].map((b) => ({
          id: b.id,
          name: b.name,
          args: safeParseJson(b.args),
        }));
        const msg: ConvoMessage = { role: "assistant", text };
        if (toolCalls.length) msg.toolCalls = toolCalls;
        return msg;
      };

      for await (const ev of readSse(body)) {
        if (!ev.data) continue;
        let msg: AnthropicStreamEvent;
        try {
          msg = JSON.parse(ev.data) as AnthropicStreamEvent;
        } catch {
          continue;
        }
        switch (msg.type) {
          case "content_block_start":
            if (msg.content_block?.type === "tool_use" && msg.index !== undefined) {
              currentBlock = msg.index;
              blocks.set(msg.index, { id: msg.content_block.id ?? "", name: msg.content_block.name ?? "", args: "" });
            }
            break;
          case "content_block_delta":
            if (msg.delta?.type === "text_delta" && msg.delta.text) {
              text += msg.delta.text;
              onText(msg.delta.text);
            } else if (msg.delta?.type === "input_json_delta" && currentBlock !== null && msg.delta.partial_json) {
              const b = blocks.get(currentBlock);
              if (b) b.args += msg.delta.partial_json;
            }
            break;
          case "message_stop":
            return finish();
          case "error":
            throw new Error(msg.error?.message ?? "anthropic stream error");
        }
      }
      return finish();
    },
  };
}
```

Note: the `text` block index (0) and the tool_use block index (1) may interleave; `currentBlock` tracks the block receiving `input_json_delta` fragments - Anthropic sends deltas for the block named in the same event's `index`, which for `input_json_delta` is always the open tool_use block, so tracking the last `content_block_start` of type `tool_use` is correct.

- [ ] **Step 4: Run to verify pass + typecheck**

Run: `npx vitest run src/__tests__/ai-anthropic.test.ts && npx tsc --noEmit`
Expected: PASS, no type errors.

- [ ] **Step 5: Commit**

```bash
git add src/ai/providers/anthropic.ts src/__tests__/ai-anthropic.test.ts
git commit -m "feat(ai): Anthropic provider adapter"
```

---

### Task 5: Agent tools, Typst skill, system prompts

**Files:**
- Create: `src/ai/typstskill.ts`
- Create: `src/ai/prompts.ts`
- Create: `src/ai/tools.ts`
- Test: `src/__tests__/ai-tools.test.ts`

**Depends:** Task 2

**Interfaces:**
- Consumes: `ToolDef`, `ToolRuntime`, `ToolResult`, `ConvoMessage` from `../types`.
- Produces (used by Tasks 6, 9):
  - `toolDefs(typstActive: boolean): ToolDef[]`
  - `executeTool(name: string, args: unknown, runtime: ToolRuntime, ctx: { root: string | null; openPaths: string[] }, typstActive: boolean): Promise<ToolResult>`
  - `resolveToolPath(input: string, root: string | null, openPaths: string[]): string | null`
  - `listProjectFiles(root: string, listDir: (p: string) => Promise<{ name: string; path: string; isDir: boolean }[]>): Promise<{ paths: string[]; truncated: boolean }>`
  - `detectTypst(openPaths: string[], root: string | null, listDir: (p: string) => Promise<{ name: string; path: string; isDir: boolean }[]>): Promise<boolean>`
  - `buildSystemPrompt(typstActive: boolean): string`, `TYPST_SKILL`

- [ ] **Step 1: Write the failing tests**

`src/__tests__/ai-tools.test.ts`:

```ts
import { describe, expect, it, vi } from "vitest";
import { detectTypst, executeTool, listProjectFiles, resolveToolPath, toolDefs } from "../ai/tools";
import type { ToolRuntime } from "../ai/types";

function fakeRuntime(overrides: Partial<ToolRuntime> = {}): ToolRuntime {
  return {
    listDir: vi.fn(async () => [] as { name: string; path: string; isDir: boolean }[]),
    readFile: vi.fn(async () => ({ text: "", encoding: "UTF-8", eol: "LF" })),
    requestEdit: vi.fn(async () => ({ approved: true })),
    compileTypstProject: vi.fn(async () => ({ errors: [], pages: 1 })),
    ...overrides,
  } as ToolRuntime;
}

describe("resolveToolPath", () => {
  it("resolves relative paths under the root", () => {
    expect(resolveToolPath("sub/a.typ", "/proj", [])).toBe("/proj/sub/a.typ");
  });
  it("accepts absolute paths under the root", () => {
    expect(resolveToolPath("/proj/b.md", "/proj", [])).toBe("/proj/b.md");
  });
  it("rejects .. escapes and outside absolute paths", () => {
    expect(resolveToolPath("../x", "/proj", [])).toBeNull();
    expect(resolveToolPath("/etc/passwd", "/proj", [])).toBeNull();
  });
  it("normalizes mixed separators (Windows-style input)", () => {
    expect(resolveToolPath("sub\\a.typ", "/proj", [])).toBe("/proj/sub/a.typ");
  });
  it("without a root only open tab paths are allowed", () => {
    expect(resolveToolPath("/home/u/notes.md", null, ["/home/u/notes.md", "/home/u/other.md"])).toBe("/home/u/notes.md");
    expect(resolveToolPath("notes.md", null, ["/home/u/notes.md"])).toBe("/home/u/notes.md");
    expect(resolveToolPath("/home/u/secret.md", null, ["/home/u/notes.md"])).toBeNull();
  });
});

describe("listProjectFiles", () => {
  it("walks recursively, skips dot-entries/node_modules/target, sorts, truncates at 400", async () => {
    const tree: Record<string, { name: string; path: string; isDir: boolean }[]> = {
      "/proj": [
        { name: "main.typ", path: "/proj/main.typ", isDir: false },
        { name: ".git", path: "/proj/.git", isDir: true },
        { name: "node_modules", path: "/proj/node_modules", isDir: true },
        { name: "chapters", path: "/proj/chapters", isDir: true },
      ],
      "/proj/chapters": [
        { name: "one.typ", path: "/proj/chapters/one.typ", isDir: false },
        { name: "target", path: "/proj/chapters/target", isDir: true },
      ],
    };
    const { paths, truncated } = await listProjectFiles("/proj", async (p) => tree[p] ?? []);
    expect(paths).toEqual(["/proj/chapters/one.typ", "/proj/main.typ"]);
    expect(truncated).toBe(false);
  });
});

describe("detectTypst", () => {
  it("open .typ tab is enough", async () => {
    expect(await detectTypst(["/x/a.typ"], null, async () => [])).toBe(true);
    expect(await detectTypst(["/x/a.md"], null, async () => [])).toBe(false);
  });
  it("walks the root when no typst tab is open", async () => {
    const listDir = async (p: string) =>
      p === "/w" ? [{ name: "doc.typ", path: "/w/doc.typ", isDir: false }] : [];
    expect(await detectTypst([], "/w", listDir)).toBe(true);
  });
});

describe("toolDefs", () => {
  it("adds compile_typst only when typst is active", () => {
    expect(toolDefs(false).map((t) => t.name)).toEqual(["list_files", "read_file", "edit_file", "write_file"]);
    expect(toolDefs(true).map((t) => t.name)).toContain("compile_typst");
  });
});

describe("executeTool", () => {
  it("list_files without root lists open paths", async () => {
    const r = await executeTool("list_files", {}, fakeRuntime(), { root: null, openPaths: ["/a.md", "/b.typ"] }, false);
    expect(r.content).toBe("/a.md\n/b.typ");
    expect(r.isError).toBeFalsy();
  });

  it("read_file enforces confinement and the size cap", async () => {
    const rt = fakeRuntime({ readFile: vi.fn(async () => ({ text: "x".repeat(120_001), encoding: "UTF-8", eol: "LF" })) });
    const r = await executeTool("read_file", { path: "big.txt" }, rt, { root: "/w", openPaths: [] }, false);
    expect(r.isError).toBe(true);
    expect(r.content).toContain("120");
  });

  it("edit_file rejects not-found and non-unique old_text without calling requestEdit", async () => {
    const rt = fakeRuntime({ readFile: vi.fn(async () => ({ text: "a\nb\na\n", encoding: "UTF-8", eol: "LF" })) });
    const missing = await executeTool("edit_file", { path: "x", old_text: "zz", new_text: "y" }, rt, { root: "/w", openPaths: [] }, false);
    expect(missing.isError).toBe(true);
    expect(missing.content).toContain("not found");
    const dup = await executeTool("edit_file", { path: "x", old_text: "a", new_text: "y" }, rt, { root: "/w", openPaths: [] }, false);
    expect(dup.isError).toBe(true);
    expect(dup.content).toContain("not unique");
    expect(rt.requestEdit).not.toHaveBeenCalled();
  });

  it("edit_file applies via requestEdit and reports rejection as an error result", async () => {
    const rt = fakeRuntime({ readFile: vi.fn(async () => ({ text: "a\nb\n", encoding: "UTF-8", eol: "LF" })) });
    const ok = await executeTool("edit_file", { path: "x", old_text: "b", new_text: "B" }, rt, { root: "/w", openPaths: [] }, false);
    expect(ok).toEqual({ content: "edit applied and saved" });
    const rejectRt = fakeRuntime({
      readFile: vi.fn(async () => ({ text: "a\nb\n", encoding: "UTF-8", eol: "LF" })),
      requestEdit: vi.fn(async () => ({ approved: false })),
    });
    const rej = await executeTool("edit_file", { path: "x", old_text: "b", new_text: "B" }, rejectRt, { root: "/w", openPaths: [] }, false);
    expect(rej.isError).toBe(true);
    expect(rej.content).toContain("rejected");
  });

  it("write_file marks new files and passes full old content for rewrites", async () => {
    const rt = fakeRuntime({ readFile: vi.fn(async () => { throw new Error("no such file"); }) });
    await executeTool("write_file", { path: "new.md", content: "hi" }, rt, { root: "/w", openPaths: [] }, false);
    expect(rt.requestEdit).toHaveBeenCalledWith({ path: "/w/new.md", oldText: "", newText: "hi", isNewFile: true });
  });

  it("compile_typst returns formatted errors, and is refused when not typst-active", async () => {
    const rt = fakeRuntime({
      compileTypstProject: vi.fn(async () => ({ errors: [{ message: "unknown variable: x", line: 3, file: "main.typ" }], pages: 0 })),
    });
    const bad = await executeTool("compile_typst", {}, rt, { root: "/w", openPaths: [] }, true);
    expect(bad.isError).toBe(true);
    expect(bad.content).toContain("main.typ:3: unknown variable: x");
    const off = await executeTool("compile_typst", {}, rt, { root: "/w", openPaths: [] }, false);
    expect(off.isError).toBe(true);
  });

  it("unknown tools and non-object args are errors", async () => {
    expect((await executeTool("nope", {}, fakeRuntime(), { root: null, openPaths: [] }, false)).isError).toBe(true);
    expect((await executeTool("read_file", "x", fakeRuntime(), { root: null, openPaths: [] }, false)).isError).toBe(true);
  });
});
```

- [ ] **Step 2: Run to verify failure**

Run: `npx vitest run src/__tests__/ai-tools.test.ts`
Expected: FAIL - `Cannot find module '../ai/tools'`.

- [ ] **Step 3: Implement `src/ai/typstskill.ts`**

```ts
/** Built-in Typst skill injected into the system prompt for Typst projects (Typst 0.15, Klad specifics). */
export const TYPST_SKILL = `# Typst project context (Typst 0.15)

This project is edited in Klad, which compiles Typst with the workspace folder as the project root.

## Language essentials

- Three modes: markup (default), math ($...$), and code (#...). Comments: //, /* ... */.
- Structure: = Heading, == Subheading; *bold*, _italic_; bullet list - item, numbered + item or 1. item; term list / term: body.
- Labels and references: = Section <sec> ... then @sec (or #ref(sec)).
- Code: #let x = 5; #let f(x) = x * 2; call with #f(3). Blocks with #{ ... } or #(...).
- #set changes defaults for the rest of the document (e.g. #set text(size: 11pt), #set page(margin: 2cm)).
- #show restyles elements (e.g. #show heading: it => it.body; #show link: it => underline(it.body)). Show rules only affect content after them - put them near the top.
- Spacing: #v(1fr), #h(1cm); page break #pagebreak(); alignment #align(center)[...].
- Tables: #table(columns: 2, [a], [b]) for content tables; #grid for pure layout.
- Images: #image("img.png", width: 60%).
- Packages: #import "@preview/cetz:0.3.4" for registry packages (Klad has a package manager); local files: #import "utils.typ": helper.

## Math mode

$x^2$, $y_1$, fractions $a/b$, roots $sqrt(x)$, $sum_(i=0)^n i$. Math is spacing-sensitive: spaces affect layout.

## Common pitfalls

- #set page(margin: ...) accepts a length, or (x: .., y: ..); not a bare string.
- Variables defined with #let are visible only after their definition point in document order.
- Do not invent Typst functions; when unsure of an exact signature, keep the edit minimal and compile.
- String escapes: \\" and \\\\ inside strings; unicode escapes \\u{1F600}.

## Klad specifics

- The workspace folder is the compile root: #import paths resolve relative to it.
- Unsaved editor buffers are included in compiles, but prefer making edits and then compiling.
- Call the compile_typst tool after every Typst edit to verify. Errors report 1-based line numbers and file names; fix them before finishing.`;
```

- [ ] **Step 4: Implement `src/ai/prompts.ts`**

```ts
import { TYPST_SKILL } from "./typstskill";

export function buildSystemPrompt(typstActive: boolean): string {
  const base = `You are the AI assistant inside Klad, a local text editor. You help the user with the files in their project.

Rules:
- File paths are relative to the project root (the open folder). When no folder is open, only files that are open in editor tabs are accessible.
- Call list_files and read_file to ground yourself in the actual files before proposing edits.
- Make focused edits: one edit_file call per change, with just enough surrounding context in old_text to be unique.
- The user reviews every edit before it is applied; a rejection means they want a different approach, not a retry of the same edit.
- When the project is a Typst project, verify your work by calling compile_typst after edits.
- Finish by summarizing what you changed in a short message.`;
  return typstActive ? base + "\n\n" + TYPST_SKILL : base;
}
```

- [ ] **Step 5: Implement `src/ai/tools.ts`**

```ts
import type { ToolDef, ToolResult, ToolRuntime } from "./types";

export interface ToolContext {
  root: string | null;
  openPaths: string[];
}

type DirEntry = { name: string; path: string; isDir: boolean };
type ListDir = (p: string) => Promise<DirEntry[]>;

const MAX_LIST = 400;
const MAX_DEPTH = 8;
const MAX_READ_BYTES = 120_000;
const SKIP_DIRS = new Set(["node_modules", "target", ".git"]);

// ---------- path confinement ----------

function normalizePath(p: string): string {
  const withSep = p.replace(/\\/g, "/");
  const abs = withSep.startsWith("/") ? withSep : "/" + withSep;
  const out: string[] = [];
  for (const part of abs.split("/")) {
    if (!part || part === ".") continue;
    if (part === "..") {
      if (out.length) out.pop();
      continue;
    }
    out.push(part);
  }
  return "/" + out.join("/");
}

function sameOrUnder(path: string, root: string): boolean {
  const p = normalizePath(path);
  const r = normalizePath(root);
  const fold = /^[A-Za-z]:/.test(r); // windows drive-letter root: case-insensitive compare
  const a = fold ? p.toLowerCase() : p;
  const b = fold ? r.toLowerCase() : r;
  return a === b || a.startsWith(b + "/");
}

export function resolveToolPath(input: string, root: string | null, openPaths: string[]): string | null {
  if (typeof input !== "string" || !input.trim()) return null;
  const p = input.trim();
  if (root) {
    const abs = p.startsWith("/") || /^[A-Za-z]:[\\/]/.test(p) ? p : root.replace(/\/+$/, "") + "/" + p;
    return sameOrUnder(abs, root) ? normalizePath(abs) : null;
  }
  const hit = openPaths.find((op) => op === p || normalizePath(op).endsWith("/" + normalizePath(p)));
  return hit ?? null;
}

// ---------- file listing ----------

export async function listProjectFiles(root: string, listDir: ListDir): Promise<{ paths: string[]; truncated: boolean }> {
  const rootNorm = normalizePath(root);
  const depth = (dir: string): number =>
    normalizePath(dir).slice(rootNorm.length).split("/").filter(Boolean).length;
  const out: string[] = [];
  const queue: string[] = [root];
  let truncated = false;
  while (queue.length) {
    const dir = queue.shift()!;
    if (depth(dir) > MAX_DEPTH) continue;
    let entries: DirEntry[];
    try {
      entries = await listDir(dir);
    } catch {
      continue; // unreadable directory: skip, do not fail the walk
    }
    for (const e of entries) {
      if (e.name.startsWith(".")) continue;
      if (out.length >= MAX_LIST) {
        truncated = true;
        break;
      }
      if (e.isDir) {
        if (!SKIP_DIRS.has(e.name)) queue.push(e.path);
      } else {
        out.push(e.path);
      }
    }
    if (truncated) break;
  }
  out.sort();
  return { paths: out, truncated };
}

export async function detectTypst(openPaths: string[], root: string | null, listDir: ListDir): Promise<boolean> {
  if (openPaths.some((p) => /\.(typ|typst)$/i.test(p))) return true;
  if (!root) return false;
  const { paths } = await listProjectFiles(root, listDir);
  return paths.some((p) => /\.(typ|typst)$/i.test(p));
}

// ---------- tool definitions ----------

export function toolDefs(typstActive: boolean): ToolDef[] {
  const defs: ToolDef[] = [
    {
      name: "list_files",
      description:
        "List the files of the project, one path per line, absolute under the project root. Skips dot-directories, node_modules, target. Max 400 entries.",
      parameters: { type: "object", properties: {}, additionalProperties: false },
    },
    {
      name: "read_file",
      description:
        "Read a file's full text. path is relative to the project root (or an open file's path when no folder is open). Files larger than 120 KB are rejected - use edit_file with unique snippets instead.",
      parameters: {
        type: "object",
        properties: { path: { type: "string", description: "File path" } },
        required: ["path"],
        additionalProperties: false,
      },
    },
    {
      name: "edit_file",
      description:
        "Replace exactly one occurrence of old_text with new_text. old_text must appear exactly once in the file - include surrounding lines when needed. The user reviews each edit before it is applied.",
      parameters: {
        type: "object",
        properties: {
          path: { type: "string", description: "File path" },
          old_text: { type: "string", description: "Exact existing text to replace" },
          new_text: { type: "string", description: "Replacement text" },
        },
        required: ["path", "old_text", "new_text"],
        additionalProperties: false,
      },
    },
    {
      name: "write_file",
      description:
        "Write the full new content of a file (create or overwrite). The user reviews a diff before it is applied.",
      parameters: {
        type: "object",
        properties: {
          path: { type: "string", description: "File path" },
          content: { type: "string", description: "Complete new file content" },
        },
        required: ["path", "content"],
        additionalProperties: false,
      },
    },
  ];
  if (typstActive) {
    defs.push({
      name: "compile_typst",
      description:
        "Compile the Typst project and report errors with 1-based line numbers. Call this after every Typst edit to verify the document still compiles.",
      parameters: { type: "object", properties: {}, additionalProperties: false },
    });
  }
  return defs;
}

// ---------- execution ----------

function err(content: string): ToolResult {
  return { content, isError: true };
}

export async function executeTool(
  name: string,
  args: unknown,
  runtime: ToolRuntime,
  ctx: ToolContext,
  typstActive: boolean,
): Promise<ToolResult> {
  if (typeof args !== "object" || args === null || Array.isArray(args)) {
    return err("tool arguments must be a JSON object");
  }
  const a = args as Record<string, unknown>;
  switch (name) {
    case "list_files": {
      if (!ctx.root) return { content: ctx.openPaths.join("\n") };
      const { paths, truncated } = await listProjectFiles(ctx.root, runtime.listDir);
      return { content: paths.join("\n") + (truncated ? "\n...truncated at 400 entries" : "") };
    }
    case "read_file": {
      const abs = resolveToolPath(String(a.path ?? ""), ctx.root, ctx.openPaths);
      if (!abs) return err("path is outside the project or no open file matches");
      try {
        const doc = await runtime.readFile(abs);
        if (doc.text.length > MAX_READ_BYTES) {
          return err(`file is too large to read in one call (${doc.text.length} bytes > ${MAX_READ_BYTES} cap); use edit_file with unique snippets instead`);
        }
        return { content: doc.text };
      } catch (e) {
        return err(`read failed: ${e instanceof Error ? e.message : String(e)}`);
      }
    }
    case "edit_file": {
      const abs = resolveToolPath(String(a.path ?? ""), ctx.root, ctx.openPaths);
      if (!abs) return err("path is outside the project or no open file matches");
      const oldText = String(a.old_text ?? "");
      const newText = String(a.new_text ?? "");
      if (!oldText) return err("old_text must not be empty");
      let text: string;
      try {
        text = (await runtime.readFile(abs)).text;
      } catch (e) {
        return err(`read failed: ${e instanceof Error ? e.message : String(e)}`);
      }
      const first = text.indexOf(oldText);
      if (first === -1) return err("old_text not found in the file; re-read the file and copy the exact text");
      if (text.indexOf(oldText, first + 1) !== -1) {
        return err("old_text is not unique in the file; include more surrounding lines");
      }
      const r = await runtime.requestEdit({ path: abs, oldText, newText, isNewFile: false });
      return r.approved ? { content: "edit applied and saved" } : err("user rejected this edit" + (r.error ? `: ${r.error}` : ""));
    }
    case "write_file": {
      const abs = resolveToolPath(String(a.path ?? ""), ctx.root, ctx.openPaths);
      if (!abs) return err("path is outside the project or no open file matches");
      const content = String(a.content ?? "");
      let existing = "";
      let isNewFile = true;
      try {
        existing = (await runtime.readFile(abs)).text;
        isNewFile = false;
      } catch {
        isNewFile = true; // treat read failure as a new file
      }
      const r = await runtime.requestEdit({ path: abs, oldText: existing, newText: content, isNewFile });
      return r.approved ? { content: isNewFile ? "file created" : "file written" } : err("user rejected this write" + (r.error ? `: ${r.error}` : ""));
    }
    case "compile_typst": {
      if (!typstActive) return err("compile_typst is not available (not a Typst project)");
      try {
        const r = await runtime.compileTypstProject();
        if (r.errors.length) {
          return err(r.errors.map((e) => `${e.file ?? ""}${e.line ? ":" + e.line : ""}: ${e.message}`.replace(/^:/, "")).join("\n"));
        }
        return { content: `compiled successfully (${r.pages} page${r.pages === 1 ? "" : "s"})` };
      } catch (e) {
        return err(`compile failed: ${e instanceof Error ? e.message : String(e)}`);
      }
    }
    default:
      return err(`unknown tool: ${name}`);
  }
}
```

- [ ] **Step 6: Run to verify pass + typecheck**

Run: `npx vitest run src/__tests__/ai-tools.test.ts && npx tsc --noEmit`
Expected: PASS, no type errors.

- [ ] **Step 7: Commit**

```bash
git add src/ai/typstskill.ts src/ai/prompts.ts src/ai/tools.ts src/__tests__/ai-tools.test.ts
git commit -m "feat(ai): agent tools, Typst skill, system prompts"
```

---

### Task 6: Agent loop

**Files:**
- Create: `src/ai/agent.ts`
- Test: `src/__tests__/ai-agent.test.ts`

**Depends:** Task 2, Task 5

**Interfaces:**
- Consumes: `ConvoMessage`, `LlmClient`, `ToolRuntime`, `ToolDef` from `../types`; `executeTool` from `./tools`.
- Produces (used by Task 9):
  - `runAgentTurn(convo: ConvoMessage[], userText: string, deps: AgentDeps, events: AgentEvents, signal: AbortSignal): Promise<ConvoMessage[]>`
  - `AgentDeps { client: LlmClient; runtime: ToolRuntime; ctx: { root: string | null; openPaths: string[] }; typstActive: boolean; system: string; tools: ToolDef[] }`
  - `AgentEvents { onText(delta: string): void; onToolCall(name: string, args: unknown): void; onToolResult(name: string, result: ToolResult): void; onAssistantDone(msg: ConvoMessage): void; onError(message: string): void; onStopped(): void }`
  - `MAX_TOOL_ROUNDS = 12`, `MAX_MESSAGES_SENT = 50`

- [ ] **Step 1: Write the failing tests**

`src/__tests__/ai-agent.test.ts`:

```ts
import { describe, expect, it, vi } from "vitest";
import { MAX_TOOL_ROUNDS, runAgentTurn } from "../ai/agent";
import type { ConvoMessage, LlmClient, ToolRuntime } from "../ai/types";

function fakeClient(script: ConvoMessage[]): LlmClient {
  let call = 0;
  return {
    buildRequest: vi.fn(() => ({ url: "http://x", headers: {}, body: {} })),
    consume: vi.fn(async (_body, onText) => {
      const msg = script[Math.min(call, script.length - 1)];
      call++;
      if (msg.text) onText(msg.text);
      return msg;
    }),
  };
}

function fetchOk(): Promise<Response> {
  return Promise.resolve({ ok: true, body: new ReadableStream({ start(c) { c.close(); } }) } as unknown as Response);
}

function baseDeps(client: LlmClient, runtime: Partial<ToolRuntime> = {}) {
  return {
    client,
    runtime: {
      listDir: vi.fn(async () => []),
      readFile: vi.fn(async () => ({ text: "FILE", encoding: "UTF-8", eol: "LF" })),
      requestEdit: vi.fn(),
      compileTypstProject: vi.fn(),
      ...runtime,
    } as unknown as ToolRuntime,
    ctx: { root: "/w", openPaths: [] },
    typstActive: false,
    system: "SYS",
    tools: [],
  };
}

const noEvents = () => ({
  onText: vi.fn(), onToolCall: vi.fn(), onToolResult: vi.fn(),
  onAssistantDone: vi.fn(), onError: vi.fn(), onStopped: vi.fn(),
});

describe("runAgentTurn", () => {
  it("runs a tool round then finishes; tool results carry toolCallId", async () => {
    vi.stubGlobal("fetch", vi.fn(fetchOk));
    const script: ConvoMessage[] = [
      { role: "assistant", text: "", toolCalls: [{ id: "c1", name: "read_file", args: { path: "a.md" } }] },
      { role: "assistant", text: "all done" },
    ];
    const events = noEvents();
    const out = await runAgentTurn([], "read a.md", baseDeps(fakeClient(script)), events, new AbortController().signal);
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(out).toEqual([
      { role: "user", text: "read a.md" },
      { role: "assistant", text: "", toolCalls: [{ id: "c1", name: "read_file", args: { path: "a.md" } }] },
      { role: "tool", toolCallId: "c1", name: "read_file", content: "FILE" },
      { role: "assistant", text: "all done" },
    ]);
    expect(events.onText).toHaveBeenCalledWith("all done");
    vi.unstubAllGlobals();
  });

  it("halts on HTTP errors with a readable message", async () => {
    vi.stubGlobal("fetch", vi.fn(() => Promise.resolve({ ok: false, status: 401, text: async () => '{"error":"bad key"}' } as unknown as Response)));
    const events = noEvents();
    const out = await runAgentTurn([], "hi", baseDeps(fakeClient([])), events, new AbortController().signal);
    expect(out).toEqual([{ role: "user", text: "hi" }]);
    expect(events.onError).toHaveBeenCalledWith(expect.stringContaining("401"));
    vi.unstubAllGlobals();
  });

  it("treats AbortError as a stop, not an error", async () => {
    vi.stubGlobal("fetch", vi.fn(() => Promise.reject(new DOMException("aborted", "AbortError"))));
    const events = noEvents();
    await runAgentTurn([], "hi", baseDeps(fakeClient([])), events, new AbortController().signal);
    expect(events.onStopped).toHaveBeenCalled();
    expect(events.onError).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it("stops after MAX_TOOL_ROUNDS rounds", async () => {
    vi.stubGlobal("fetch", vi.fn(fetchOk));
    const loop: ConvoMessage[] = [{ role: "assistant", text: "", toolCalls: [{ id: "c", name: "read_file", args: {} }] }];
    const events = noEvents();
    await runAgentTurn([], "go", baseDeps(fakeClient(loop)), events, new AbortController().signal);
    expect(fetch).toHaveBeenCalledTimes(MAX_TOOL_ROUNDS);
    expect(events.onError).toHaveBeenCalledWith(expect.stringContaining("tool rounds"));
    vi.unstubAllGlobals();
  });

  it("caps the conversation sent to the provider at MAX_MESSAGES_SENT, never starting on a tool result", async () => {
    vi.stubGlobal("fetch", vi.fn(fetchOk));
    const client = fakeClient([{ role: "assistant", text: "ok" }]);
    const deps = baseDeps(client);
    const history: ConvoMessage[] = [];
    for (let i = 0; i < 30; i++) {
      history.push({ role: "user", text: `u${i}` }, { role: "assistant", text: `a${i}` });
    }
    history.push(
      { role: "assistant", text: "", toolCalls: [{ id: "z", name: "read_file", args: {} }] },
      { role: "tool", toolCallId: "z", name: "read_file", content: "x" },
    );
    await runAgentTurn(history, "final", deps, noEvents(), new AbortController().signal);
    const sent = (client.buildRequest as ReturnType<typeof vi.fn>).mock.calls[0][0] as ConvoMessage[];
    expect(sent.length).toBeLessThanOrEqual(50);
    expect(sent[0].role).toBe("user");
    vi.unstubAllGlobals();
  });
});
```

- [ ] **Step 2: Run to verify failure**

Run: `npx vitest run src/__tests__/ai-agent.test.ts`
Expected: FAIL - `Cannot find module '../ai/agent'`.

- [ ] **Step 3: Implement `src/ai/agent.ts`**

```ts
import type { ConvoMessage, LlmClient, ToolDef, ToolRuntime, ToolResult } from "./types";
import { executeTool } from "./tools";

export const MAX_TOOL_ROUNDS = 12;
export const MAX_MESSAGES_SENT = 50;

export interface AgentDeps {
  client: LlmClient;
  runtime: ToolRuntime;
  ctx: { root: string | null; openPaths: string[] };
  typstActive: boolean;
  system: string;
  tools: ToolDef[];
}

export interface AgentEvents {
  onText(delta: string): void;
  onToolCall(name: string, args: unknown): void;
  onToolResult(name: string, result: ToolResult): void;
  onAssistantDone(msg: ConvoMessage): void;
  onError(message: string): void;
  onStopped(): void;
}

function isAbortError(e: unknown): boolean {
  return e instanceof DOMException && e.name === "AbortError";
}

function httpErrorMessage(status: number, body: string): string {
  const detail = body.slice(0, 300).replace(/\s+/g, " ").trim();
  return `request failed (HTTP ${status})${detail ? `: ${detail}` : ""}`;
}

function networkErrorMessage(e: unknown): string {
  const why = e instanceof Error ? e.message : String(e);
  return `request failed (${why}). Note: api.openai.com blocks direct calls from desktop apps - ` +
    `use an endpoint that allows browser requests (OpenRouter, Ollama with OLLAMA_ORIGINS, LM Studio with CORS enabled), or the Anthropic provider.`;
}

/** History window sent to the provider: last MAX_MESSAGES_SENT, trimmed to a protocol-safe start. */
function sentWindow(history: ConvoMessage[]): ConvoMessage[] {
  let sent = history.slice(-MAX_MESSAGES_SENT);
  // never start mid tool exchange (Anthropic requires tool_result after tool_use;
  // Anthropic also requires the first message to be a user turn)
  while (sent.length && sent[0].role !== "user") sent = sent.slice(1);
  return sent;
}

export async function runAgentTurn(
  convo: ConvoMessage[],
  userText: string,
  deps: AgentDeps,
  events: AgentEvents,
  signal: AbortSignal,
): Promise<ConvoMessage[]> {
  const history: ConvoMessage[] = [...convo, { role: "user", text: userText }];
  try {
    for (let round = 0; ; round++) {
      if (signal.aborted) {
        events.onStopped();
        return history;
      }
      if (round >= MAX_TOOL_ROUNDS) {
        events.onError(`stopped after ${MAX_TOOL_ROUNDS} tool rounds without a final answer`);
        return history;
      }
      const req = deps.client.buildRequest(sentWindow(history), deps.system, deps.tools);
      let resp: Response;
      try {
        resp = await fetch(req.url, {
          method: "POST",
          headers: req.headers,
          body: JSON.stringify(req.body),
          signal,
        });
      } catch (e) {
        if (isAbortError(e)) {
          events.onStopped();
          return history;
        }
        events.onError(networkErrorMessage(e));
        return history;
      }
      if (!resp.ok || !resp.body) {
        const detail = await resp.text().catch(() => "");
        events.onError(httpErrorMessage(resp.status, detail));
        return history;
      }
      const assistant = await deps.client.consume(resp.body, events.onText);
      history.push(assistant);
      events.onAssistantDone(assistant);
      if (!assistant.toolCalls?.length) return history;
      for (const call of assistant.toolCalls) {
        if (signal.aborted) {
          events.onStopped();
          return history;
        }
        events.onToolCall(call.name, call.args);
        const result = await executeTool(call.name, call.args, deps.runtime, deps.ctx, deps.typstActive);
        events.onToolResult(call.name, result);
        history.push({ role: "tool", toolCallId: call.id, name: call.name, content: result.content, isError: result.isError });
      }
    }
  } catch (e) {
    if (isAbortError(e)) {
      events.onStopped();
      return history;
    }
    events.onError(e instanceof Error ? e.message : String(e));
    return history;
  }
}
```

- [ ] **Step 4: Run to verify pass + typecheck**

Run: `npx vitest run src/__tests__/ai-agent.test.ts && npx tsc --noEmit`
Expected: PASS, no type errors.

- [ ] **Step 5: Commit**

```bash
git add src/ai/agent.ts src/__tests__/ai-agent.test.ts
git commit -m "feat(ai): agent loop with review-gated tool rounds"
```

---

### Task 7: AI settings dialog

**Files:**
- Modify: `index.html` (new `<dialog id="aiDialog">`, after `#fontDialog` at `index.html:49-71`)
- Modify: `src/styles.css` (dialog styles, near the other dialog styles)
- Create: `src/ai/settingsDialog.ts`
- Modify: `src/main.ts` (menu item; anchor near the `openFontDialog()` wiring at `main.ts:216-232`)
- Test: `src/__tests__/ai-settings-dialog.test.ts`

**Depends:** Task 1

**Interfaces:**
- Consumes: `Settings`, `saveSettings` from `../settings`.
- Produces: `openAiSettingsDialog(settings: Settings): void` (used by Task 9 panel Settings button and the menu).

- [ ] **Step 1: Add the dialog markup to `index.html`**

After the `#fontDialog` block:

```html
<dialog id="aiDialog">
  <h3>AI settings</h3>
  <label>Provider
    <select id="aiProviderSel">
      <option value="openai">OpenAI-compatible (OpenRouter, Ollama, LM Studio, ...)</option>
      <option value="anthropic">Anthropic</option>
    </select>
  </label>
  <div id="aiOpenaiFields">
    <label>Base URL <input type="text" id="aiOpenaiBaseUrl" /></label>
    <label>Model <input type="text" id="aiOpenaiModel" /></label>
    <label>API key <input type="password" id="aiOpenaiKey" /></label>
  </div>
  <div id="aiAnthropicFields" hidden>
    <label>Base URL <input type="text" id="aiAnthropicBaseUrl" /></label>
    <label>Model <input type="text" id="aiAnthropicModel" /></label>
    <label>API key <input type="password" id="aiAnthropicKey" /></label>
  </div>
  <p class="ai-dialog-hint">
    Note: api.openai.com blocks direct calls from desktop apps. For the OpenAI-compatible
    protocol use an endpoint that allows browser requests (OpenRouter, Ollama with
    OLLAMA_ORIGINS set, LM Studio with CORS enabled). Anthropic works directly.
  </p>
  <div class="dlg-buttons">
    <button class="btn" id="aiDialogCancel">Cancel</button>
    <span class="dlg-spacer"></span>
    <button class="btn primary" id="aiDialogSave">Save</button>
  </div>
</dialog>
```

- [ ] **Step 2: Write the failing tests**

`src/__tests__/ai-settings-dialog.test.ts`:

```ts
// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { openAiSettingsDialog } from "../ai/settingsDialog";
import { parseSettings, type Settings } from "../settings";

const markup = `
<dialog id="aiDialog">
  <select id="aiProviderSel"><option value="openai"></option><option value="anthropic"></option></select>
  <div id="aiOpenaiFields"><input id="aiOpenaiBaseUrl" /><input id="aiOpenaiModel" /><input id="aiOpenaiKey" /></div>
  <div id="aiAnthropicFields" hidden><input id="aiAnthropicBaseUrl" /><input id="aiAnthropicModel" /><input id="aiAnthropicKey" /></div>
  <button id="aiDialogCancel"></button><button id="aiDialogSave" class="btn primary"></button>
</dialog>`;

function el(id: string): HTMLElement {
  return document.getElementById(id)!;
}

function click(id: string): void {
  (el(id) as HTMLElement & { onclick: ((e: MouseEvent) => void) | null }).onclick?.(new MouseEvent("click"));
}

describe("openAiSettingsDialog", () => {
  beforeEach(() => {
    document.body.innerHTML = markup;
    const dlg = document.getElementById("aiDialog") as HTMLDialogElement & { showModal: () => void };
    dlg.showModal = vi.fn();
    localStorage.clear();
  });

  function settings(): Settings {
    return parseSettings("{}");
  }

  it("populates fields from settings and shows the active provider's group", () => {
    const s = settings();
    s.ai.provider = "anthropic";
    s.ai.anthropic = { baseUrl: "http://l:1234", apiKey: "k", model: "m" };
    openAiSettingsDialog(s);
    expect(el("aiProviderSel")).toHaveValue("anthropic");
    expect((el("aiAnthropicBaseUrl") as HTMLInputElement).value).toBe("http://l:1234");
    expect(el("aiAnthropicFields").hidden).toBe(false);
    expect(el("aiOpenaiFields").hidden).toBe(true);
  });

  it("saving writes both provider configs and persists", () => {
    const s = settings();
    openAiSettingsDialog(s);
    (el("aiProviderSel") as HTMLSelectElement).value = "anthropic";
    (el("aiAnthropicBaseUrl") as HTMLInputElement).value = " http://x ";
    (el("aiAnthropicModel") as HTMLInputElement).value = "claude";
    (el("aiAnthropicKey") as HTMLInputElement).value = "secret";
    click("aiDialogSave");
    expect(s.ai.provider).toBe("anthropic");
    expect(s.ai.anthropic).toEqual({ baseUrl: "http://x", apiKey: "secret", model: "claude" });
    expect(s.ai.openai.baseUrl).toBe("https://api.openai.com/v1"); // untouched
    expect(localStorage.getItem("klad-settings")).toContain("anthropic");
  });

  it("cancel leaves settings untouched", () => {
    const s = settings();
    openAiSettingsDialog(s);
    (el("aiOpenaiModel") as HTMLInputElement).value = "changed";
    click("aiDialogCancel");
    expect(s.ai.openai.model).toBe("");
  });

  it("switching provider toggles field groups", () => {
    const s = settings();
    openAiSettingsDialog(s);
    (el("aiProviderSel") as HTMLSelectElement).value = "anthropic";
    (el("aiProviderSel") as HTMLSelectElement).onchange?.(new Event("change"));
    expect(el("aiAnthropicFields").hidden).toBe(false);
    expect(el("aiOpenaiFields").hidden).toBe(true);
  });
});
```

- [ ] **Step 3: Run to verify failure**

Run: `npx vitest run src/__tests__/ai-settings-dialog.test.ts`
Expected: FAIL - `Cannot find module '../ai/settingsDialog'`.

- [ ] **Step 4: Implement `src/ai/settingsDialog.ts`**

```ts
import { saveSettings, type Settings } from "../settings";

/** Open the AI settings dialog. Edits are applied to the live `settings` object on Save and persisted. */
export function openAiSettingsDialog(settings: Settings): void {
  const dlg = document.getElementById("aiDialog") as HTMLDialogElement;
  const provider = document.getElementById("aiProviderSel") as HTMLSelectElement;
  const openaiFields = document.getElementById("aiOpenaiFields") as HTMLElement;
  const anthropicFields = document.getElementById("aiAnthropicFields") as HTMLElement;
  const oiBase = document.getElementById("aiOpenaiBaseUrl") as HTMLInputElement;
  const oiModel = document.getElementById("aiOpenaiModel") as HTMLInputElement;
  const oiKey = document.getElementById("aiOpenaiKey") as HTMLInputElement;
  const anBase = document.getElementById("aiAnthropicBaseUrl") as HTMLInputElement;
  const anModel = document.getElementById("aiAnthropicModel") as HTMLInputElement;
  const anKey = document.getElementById("aiAnthropicKey") as HTMLInputElement;
  const save = document.getElementById("aiDialogSave") as HTMLButtonElement;
  const cancel = document.getElementById("aiDialogCancel") as HTMLButtonElement;

  const showFields = () => {
    const isAnthropic = provider.value === "anthropic";
    openaiFields.hidden = isAnthropic;
    anthropicFields.hidden = !isAnthropic;
  };

  provider.value = settings.ai.provider;
  oiBase.value = settings.ai.openai.baseUrl;
  oiModel.value = settings.ai.openai.model;
  oiKey.value = settings.ai.openai.apiKey;
  anBase.value = settings.ai.anthropic.baseUrl;
  anModel.value = settings.ai.anthropic.model;
  anKey.value = settings.ai.anthropic.apiKey;
  provider.onchange = showFields;
  showFields();

  save.onclick = () => {
    settings.ai.provider = provider.value === "anthropic" ? "anthropic" : "openai";
    settings.ai.openai = { baseUrl: oiBase.value.trim(), apiKey: oiKey.value.trim(), model: oiModel.value.trim() };
    settings.ai.anthropic = { baseUrl: anBase.value.trim(), apiKey: anKey.value.trim(), model: anModel.value.trim() };
    saveSettings(settings);
    dlg.close();
  };
  cancel.onclick = () => dlg.close();
  dlg.showModal();
}
```

- [ ] **Step 5: Add CSS to `src/styles.css`**

Near the other dialog styles (after the shared controls block at `styles.css:796-861`):

```css
/* ---- AI settings dialog ---- */
#aiDialog label {
  display: block;
  margin: 8px 0;
}
#aiDialog input,
#aiDialog select {
  display: block;
  margin-top: 2px;
  width: 100%;
  box-sizing: border-box;
}
#aiDialog .ai-dialog-hint {
  color: var(--fg);
  opacity: 0.7;
  font-size: 0.85em;
  margin: 10px 0 0;
  max-width: 34em;
}
```

(The input/select base styling comes from the existing `dialog input[type="text"], dialog input[type="number"], dialog select` rules at `styles.css:863-869`; password inputs get added to that selector list if they are not styled yet.)

- [ ] **Step 6: Wire the menu item (`src/menu.ts` + `src/main.ts`)**

Menus are native Tauri menus built in `src/menu.ts` (`setupMenu(actions: MenuActions, initialWrap: boolean)`); the Format submenu holds the Font… item (`menu.ts:132-137`), and `main.ts` passes an actions object to `setupMenu` around `main.ts:563-617` (`chooseFont: () => openFontDialog()` at `main.ts:594`).

In `src/menu.ts`:
1. Add to the `MenuActions` interface (`menu.ts:9-34`):

```ts
chooseAiSettings: () => void;
```

2. Add the item to the Format submenu after the font item (`menu.ts:132-137`):

```ts
await MenuItem.new({ id: "aiSettings", text: "AI Settings…", action: actions.chooseAiSettings }),
```

In `src/main.ts`:
1. Import: `import { openAiSettingsDialog } from "./ai/settingsDialog";`
2. In the `setupMenu` actions object (next to `chooseFont` at `main.ts:594`):

```ts
chooseAiSettings: () => openAiSettingsDialog(settings),
```

- [ ] **Step 7: Run to verify pass + typecheck**

Run: `npx vitest run src/__tests__/ai-settings-dialog.test.ts && npx tsc --noEmit && npm test`
Expected: PASS (full suite green - no regressions).

- [ ] **Step 8: Commit**

```bash
git add index.html src/styles.css src/ai/settingsDialog.ts src/main.ts src/__tests__/ai-settings-dialog.test.ts
git commit -m "feat(ai): AI settings dialog"
```

---

### Task 8: Edit approval dialog and tool runtime

**Files:**
- Modify: `index.html` (new `<dialog id="aiEditDialog">`, after `#aiDialog`)
- Modify: `src/styles.css` (diff view styles)
- Create: `src/ai/approval.ts`
- Create: `src/ai/runtime.ts`
- Modify: `src/main.ts` (apply-edit + compile wiring, runtime construction)
- Test: `src/__tests__/ai-approval.test.ts`, `src/__tests__/ai-runtime.test.ts`

**Depends:** Task 2, Task 7

**Interfaces:**
- Consumes: `lineDiff`, `toUnifiedHunks`, `DiffLine` from `./diff`; `ToolRuntime` from `./types`; `listDir`, `readFile` from `../fileio`; main.ts internals (`createTab`, `appendAndActivate`, `doSave`, `openPath`, `getText`, `setText`, `switchToTab`, `currentTypstProject` or its equivalent at `main.ts:80-95`, `compileTypst` wrapper).
- Produces:
  - `showEditApproval(edit: { path: string; oldText: string; newText: string; isNewFile: boolean }): Promise<boolean>` (renders the diff; resolves on Approve/Reject/cancel)
  - `createToolRuntime(deps: RuntimeDeps): ToolRuntime` with
    `RuntimeDeps { applyEdit(edit: { path: string; oldText: string; newText: string; isNewFile: boolean }): Promise<boolean>; compileProject(): Promise<{ errors: { message: string; line?: number | null; file?: string | null }[]; pages: number }> }`
  - locals `applyFileEdit(edit): Promise<boolean>` and `compileTypstProjectForAi(): Promise<...>` in `main.ts`, plus the `toolRuntime` instance (consumed by Task 9's wiring inside the same file)

- [ ] **Step 1: Add the dialog markup to `index.html`**

After `#aiDialog`:

```html
<dialog id="aiEditDialog">
  <h3 id="aiEditTitle">Apply edit?</h3>
  <div id="aiEditPath" class="ai-edit-path"></div>
  <div id="aiEditDiff"></div>
  <div class="dlg-buttons">
    <button class="btn danger" id="aiEditReject">Reject</button>
    <span class="dlg-spacer"></span>
    <button class="btn primary" id="aiEditApprove">Approve</button>
  </div>
</dialog>
```

- [ ] **Step 2: Write the failing tests**

`src/__tests__/ai-approval.test.ts`:

```ts
// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { showEditApproval } from "../ai/approval";

const markup = `
<dialog id="aiEditDialog">
  <h3 id="aiEditTitle"></h3><div id="aiEditPath"></div><div id="aiEditDiff"></div>
  <button id="aiEditReject" class="btn danger"></button><button id="aiEditApprove" class="btn primary"></button>
</dialog>`;

function click(id: string): void {
  (document.getElementById(id) as HTMLElement & { onclick: ((e: MouseEvent) => void) | null }).onclick?.(
    new MouseEvent("click"),
  );
}

describe("showEditApproval", () => {
  beforeEach(() => {
    document.body.innerHTML = markup;
    const dlg = document.getElementById("aiEditDialog") as HTMLDialogElement & { showModal: () => void; oncancel: (() => void) | null };
    dlg.showModal = vi.fn();
  });

  it("renders a unified diff with +/- prefixes and resolves true on Approve", async () => {
    const p = showEditApproval({ path: "/w/a.md", oldText: "one\ntwo\nthree", newText: "one\nTWO\nthree", isNewFile: false });
    await new Promise((r) => setTimeout(r, 0));
    expect(document.getElementById("aiEditPath")!.textContent).toBe("/w/a.md");
    const diffText = document.getElementById("aiEditDiff")!.textContent ?? "";
    expect(diffText).toContain("-two");
    expect(diffText).toContain("+TWO");
    expect(diffText).toContain("one");
    click("aiEditApprove");
    await expect(p).resolves.toBe(true);
  });

  it("resolves false on Reject and on dialog cancel", async () => {
    const p1 = showEditApproval({ path: "/w/a.md", oldText: "x", newText: "y", isNewFile: false });
    await new Promise((r) => setTimeout(r, 0));
    click("aiEditReject");
    await expect(p1).resolves.toBe(false);
    const dlg = document.getElementById("aiEditDialog") as HTMLDialogElement & { oncancel: (() => void) | null };
    const p2 = showEditApproval({ path: "/w/a.md", oldText: "x", newText: "y", isNewFile: false });
    await new Promise((r) => setTimeout(r, 0));
    dlg.oncancel?.(new Event("cancel"));
    await expect(p2).resolves.toBe(false);
  });

  it("new files render all-add lines and a create title", async () => {
    showEditApproval({ path: "/w/new.md", oldText: "", newText: "hello", isNewFile: true });
    await new Promise((r) => setTimeout(r, 0));
    expect(document.getElementById("aiEditTitle")!.textContent).toBe("Create file?");
    expect(document.getElementById("aiEditDiff")!.textContent).toContain("+hello");
  });
});
```

`src/__tests__/ai-runtime.test.ts`:

```ts
// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { createToolRuntime } from "../ai/runtime";

vi.mock("../ai/approval", () => ({ showEditApproval: vi.fn(async () => true) }));

const deps = {
  applyEdit: vi.fn(async () => true),
  compileProject: vi.fn(async () => ({ errors: [], pages: 2 })),
};

describe("createToolRuntime", () => {
  it("requestEdit resolves approved with applyEdit result, rejects without applying", async () => {
    const rt = createToolRuntime(deps);
    const ok = await rt.requestEdit({ path: "/w/a.md", oldText: "x", newText: "y", isNewFile: false });
    expect(ok).toEqual({ approved: true });
    expect(deps.applyEdit).toHaveBeenCalledWith({ path: "/w/a.md", oldText: "x", newText: "y", isNewFile: false });
  });

  it("requestEdit surfaces applyEdit exceptions as errors", async () => {
    const rt = createToolRuntime({ ...deps, applyEdit: vi.fn(async () => { throw new Error("boom"); }) });
    const r = await rt.requestEdit({ path: "/w/a.md", oldText: "x", newText: "y", isNewFile: false });
    expect(r.approved).toBe(false);
    expect(r.error).toContain("boom");
  });

  it("delegates compilation", async () => {
    const rt = createToolRuntime(deps);
    await expect(rt.compileTypstProject()).resolves.toEqual({ errors: [], pages: 2 });
  });
});
```

- [ ] **Step 3: Run to verify failure**

Run: `npx vitest run src/__tests__/ai-approval.test.ts src/__tests__/ai-runtime.test.ts`
Expected: FAIL - `Cannot find module '../ai/approval'` / `'../ai/runtime'`.

- [ ] **Step 4: Implement `src/ai/approval.ts`**

```ts
import { lineDiff, toUnifiedHunks } from "./diff";

export interface EditRequest {
  path: string;
  oldText: string;
  newText: string;
  isNewFile: boolean;
}

/** Show the edit-approval dialog. Resolves true when the user approves. */
export function showEditApproval(edit: EditRequest): Promise<boolean> {
  return new Promise((resolve) => {
    const dlg = document.getElementById("aiEditDialog") as HTMLDialogElement;
    const title = document.getElementById("aiEditTitle") as HTMLElement;
    const path = document.getElementById("aiEditPath") as HTMLElement;
    const diff = document.getElementById("aiEditDiff") as HTMLElement;
    const approve = document.getElementById("aiEditApprove") as HTMLButtonElement;
    const reject = document.getElementById("aiEditReject") as HTMLButtonElement;

    title.textContent = edit.isNewFile ? "Create file?" : "Apply edit?";
    path.textContent = edit.path;
    diff.replaceChildren(...renderDiff(edit.oldText, edit.newText));

    let decided = false;
    const done = (v: boolean) => {
      if (!decided) {
        decided = true;
        resolve(v);
      }
    };
    approve.onclick = () => {
      done(true);
      dlg.close();
    };
    reject.onclick = () => {
      done(false);
      dlg.close();
    };
    dlg.oncancel = () => done(false);
    dlg.showModal();
  });
}

function renderDiff(oldText: string, newText: string): Node[] {
  const hunks = toUnifiedHunks(lineDiff(oldText, newText), 3);
  const out: Node[] = [];
  for (const hunk of hunks) {
    const pre = document.createElement("pre");
    for (const l of hunk) {
      const div = document.createElement("div");
      div.className = "diff-" + l.kind;
      div.textContent = (l.kind === "add" ? "+" : l.kind === "del" ? "-" : " ") + l.text;
      pre.appendChild(div);
    }
    out.push(pre);
  }
  if (out.length === 0) {
    const pre = document.createElement("pre");
    pre.textContent = "(no changes)";
    out.push(pre);
  }
  return out;
}
```

- [ ] **Step 5: Implement `src/ai/runtime.ts`**

```ts
import { listDir, readFile } from "../fileio";
import { showEditApproval } from "./approval";
import type { ToolRuntime } from "./types";

export interface RuntimeDeps {
  applyEdit(edit: { path: string; oldText: string; newText: string; isNewFile: boolean }): Promise<boolean>;
  compileProject(): Promise<{ errors: { message: string; line?: number | null; file?: string | null }[]; pages: number }>;
}

/** ToolRuntime wired to the editor: approval dialog gates every write; main.ts does the tab work. */
export function createToolRuntime(deps: RuntimeDeps): ToolRuntime {
  return {
    listDir,
    readFile,
    async requestEdit(edit) {
      const approved = await showEditApproval(edit);
      if (!approved) return { approved: false };
      try {
        const applied = await deps.applyEdit(edit);
        return applied ? { approved: true } : { approved: false, error: "failed to apply the edit (file changed on disk?)" };
      } catch (e) {
        return { approved: false, error: e instanceof Error ? e.message : String(e) };
      }
    },
    compileTypstProject: deps.compileProject,
  };
}
```

- [ ] **Step 6: Add CSS to `src/styles.css`**

Near the AI settings dialog styles:

```css
/* ---- AI edit approval dialog ---- */
#aiEditDialog {
  max-width: 60em;
}
#aiEditDialog .ai-edit-path {
  font-family: ui-monospace, monospace;
  font-size: 0.9em;
  opacity: 0.8;
  margin-bottom: 8px;
  word-break: break-all;
}
#aiEditDiff pre {
  margin: 0 0 8px;
  padding: 6px 8px;
  background: var(--panel-bg);
  border: 1px solid var(--border);
  border-radius: var(--radius-m);
  overflow: auto;
  max-height: 40vh;
  font-family: ui-monospace, monospace;
  font-size: 0.85em;
  line-height: 1.35;
  white-space: pre;
}
#aiEditDiff .diff-add {
  background: rgba(70, 160, 90, 0.18);
}
#aiEditDiff .diff-del {
  background: rgba(200, 70, 60, 0.18);
}
#aiEditDiff .diff-ctx {
  opacity: 0.75;
}
```

(Translucent tints stay legible on both light and dark themes without new theme tokens.)

- [ ] **Step 7: Wire `src/main.ts`**

Add near the other top-level functions (after `doSave` around `main.ts:523-539`):

```ts
async function applyFileEdit(edit: { path: string; oldText: string; newText: string; isNewFile: boolean }): Promise<boolean> {
  if (edit.isNewFile) {
    const rt = runtime.find((t) => t.meta.path === edit.path);
    if (rt) {
      switchToTab(rt.id);
      setText(rt.view, edit.newText); // programmatic annotation keeps this undo-able
    } else {
      // createTab applies initialText via setText (main.ts:234-273)
      appendAndActivate(createTab(edit.newText, { path: edit.path, encoding: "UTF-8", eol: "LF", dirty: true }));
    }
    await doSave(); // saves the active tab; encoding/EOL come from the tab meta
    return true;
  }
  const tab = await openPath(edit.path); // opens or focuses the tab (main.ts:495-516)
  if (!tab) return false;
  const cur = getText(tab.view);
  const i = cur.indexOf(edit.oldText);
  if (i === -1) return false; // file drifted since validation
  const next = cur.slice(0, i) + edit.newText + cur.slice(i + edit.oldText.length);
  setText(tab.view, next); // programmatic annotation keeps this undo-able
  await doSave(); // save immediately so compile_typst reflects the edit
  return true;
}
```

(`doSave()` takes no argument and saves the **active** tab - `openPath`, `appendAndActivate`, and `switchToTab` all activate the tab first. `switchToTab` is already used in `main.ts`.)

Add the compile wrapper (mirrors `currentTypstProject()` at `main.ts:80-95`, but targets the first open Typst tab when the active tab is not one):

```ts
async function compileTypstProjectForAi(): Promise<{ errors: { message: string; line?: number | null; file?: string | null }[]; pages: number }> {
  const typTabs = runtime.filter((t) => t.meta.path !== null && /\.(typ|typst)$/i.test(t.meta.path));
  const active = runtime.find((t) => t.id === coll.activeId);
  const target = active && typTabs.some((t) => t.id === active.id) ? active : typTabs[0];
  if (!target || target.meta.path === null) {
    return { errors: [{ message: "no Typst file is open" }], pages: 0 };
  }
  const path = target.meta.path;
  const root = workspaceRoot;
  const entries: OverrideEntry[] = runtime.map((t) => ({
    path: t.meta.path,
    dirty: t.meta.dirty,
    text: getText(t.view),
  }));
  const overrides = root ? collectOverrides(entries, root, path) : {};
  try {
    const res = await compileTypst(getText(target.view), path, root, overrides);
    return { errors: res.errors, pages: res.pages.length };
  } catch (e) {
    return { errors: [{ message: e instanceof Error ? e.message : String(e) }], pages: 0 };
  }
}
```

(`OverrideEntry` and `collectOverrides` are already imported at `main.ts:39`; `compileTypst` takes `(text, path, root, overrides)` per `src/fileio.ts:49-63`. `collectOverrides(entries, root, excludePath)` skips clean tabs and the target's own entry - the same dirty-buffer shadowing `currentTypstProject()` uses.)

Construct the runtime near the other init calls:

```ts
const toolRuntime = createToolRuntime({
  applyEdit: applyFileEdit,
  compileProject: compileTypstProjectForAi,
});
```

with `import { createToolRuntime } from "./ai/runtime";`. Declare `toolRuntime`, `applyFileEdit`, and `compileTypstProjectForAi` as module-level locals **before** the `setupMenu` call and the assistant panel init (Task 9 wires both into the same file; no exports needed).

- [ ] **Step 8: Run to verify pass + typecheck**

Run: `npx vitest run src/__tests__/ai-approval.test.ts src/__tests__/ai-runtime.test.ts && npx tsc --noEmit && npm test`
Expected: PASS (full suite green).

- [ ] **Step 9: Commit**

```bash
git add index.html src/styles.css src/ai/approval.ts src/ai/runtime.ts src/main.ts src/__tests__/ai-approval.test.ts src/__tests__/ai-runtime.test.ts
git commit -m "feat(ai): edit approval dialog and tool runtime"
```

---

### Task 9: Assistant chat panel

**Files:**
- Modify: `index.html` (panel markup between `#editor` and `#preview-handle` at `index.html:9-33`)
- Modify: `src/styles.css` (panel styles)
- Modify: `src/uilayout.ts` (third pane: `--assistant-w`, splitter, visibility, persistence)
- Create: `src/ai/chat.ts`
- Create: `src/ai/panel.ts`
- Modify: `src/main.ts` (panel init, View menu toggle, shortcut)
- Test: `src/__tests__/ai-chat.test.ts`, `src/__tests__/ai-panel.test.ts` (extend `src/__tests__/uilayout.test.ts` if it exists)

**Depends:** Task 1, Task 2, Task 3, Task 4, Task 5, Task 6, Task 7, Task 8

**Interfaces:**
- Consumes: `openaiClient` (Task 3), `anthropicClient` (Task 4), `toolDefs`, `detectTypst`, `buildSystemPrompt` (Task 5), `runAgentTurn`, `AgentDeps`, `AgentEvents` (Task 6), `openAiSettingsDialog` (Task 7), `toolRuntime` (Task 8), `Settings` (Task 1), the markdown adapter in `src/markdown.ts`.
- Produces:
  - `createChatUi(container: HTMLElement, renderMd: (t: string) => string): ChatUi` with
    `ChatUi { appendUser(text: string): void; beginAssistant(): HTMLElement; appendAssistantText(el: HTMLElement, full: string): void; endAssistant(el: HTMLElement, full: string): void; addToolRow(name: string, detail: string, isError?: boolean): void; addError(message: string): void; addNotice(message: string): void; clear(): void }`
  - `initAssistantPanel(deps: PanelDeps): { setVisible(on: boolean): void }` with
    `PanelDeps { settings: Settings; runtime: ToolRuntime; workspaceRoot(): string | null; openPaths(): string[]; makeClient?(provider: "openai" | "anthropic", cfg: AiProviderSettings): LlmClient; onOpenSettings(): void; onClosePanel(): void }`
    (`runtime.listDir` serves the `detectTypst` scan - no separate `listDir` dep)
  - `defaultMakeClient` stays internal to `panel.ts` (the default for the optional `makeClient`; tests inject fakes)

- [ ] **Step 1: Add the panel markup to `index.html`**

Between `<div id="editor"></div>` and `<div class="pane-handle" id="preview-handle">`:

```html
<div class="pane-handle" id="assistant-handle"></div>
<section id="assistant" hidden>
  <div id="assistant-header">
    <span id="assistant-title">AI assistant</span>
    <button class="btn small" id="assistantNewChat" title="New chat">New</button>
    <button class="btn small" id="assistantSettings" title="AI settings">Settings</button>
    <button class="btn small" id="assistantClose" title="Close panel">Close</button>
  </div>
  <div id="assistant-msgs"></div>
  <div id="assistant-input-row">
    <textarea id="assistant-input" rows="3" placeholder="Ask, or describe an edit…"></textarea>
    <div id="assistant-actions">
      <button class="btn small primary" id="assistantSend">Send</button>
      <button class="btn small" id="assistantStop" hidden>Stop</button>
    </div>
  </div>
</section>
```

- [ ] **Step 2: Write the failing tests**

`src/__tests__/ai-chat.test.ts`:

```ts
// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { createChatUi } from "../ai/chat";

function setup() {
  const container = document.createElement("div");
  const renderMd = (t: string) => "<p>" + t.replace(/\*(.+?)\*/g, "<em>$1</em>") + "</p>";
  const ui = createChatUi(container, renderMd);
  return { container, ui };
}

describe("createChatUi", () => {
  it("renders user messages as plain text and assistant messages as markdown", () => {
    const { container, ui } = setup();
    ui.appendUser("hello <b>");
    const el = ui.beginAssistant();
    ui.appendAssistantText(el, "draft");
    ui.endAssistant(el, "final *text*");
    const msgs = container.querySelectorAll(".assistant-msg");
    expect(msgs).toHaveLength(2);
    expect(msgs[0].classList.contains("user")).toBe(true);
    expect(msgs[0].textContent).toBe("hello <b>"); // plain text, not HTML
    expect(msgs[1].innerHTML).toContain("<p>final <em>text</em></p>"); // markdown rendered
  });

  it("tool rows and error bubbles", () => {
    const { container, ui } = setup();
    ui.addToolRow("read_file", "ok", false);
    ui.addToolRow("edit_file", "user rejected this edit", true);
    ui.addError("request failed");
    expect(container.querySelectorAll(".assistant-tool").length).toBe(2);
    expect(container.querySelector(".assistant-tool.is-error")?.textContent).toContain("edit_file");
    expect(container.querySelector(".assistant-error")?.textContent).toContain("request failed");
  });

  it("clear empties the message list", () => {
    const { container, ui } = setup();
    ui.appendUser("x");
    ui.clear();
    expect(container.children.length).toBe(0);
  });
});
```

`src/__tests__/ai-panel.test.ts`:

```ts
// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { initAssistantPanel } from "../ai/panel";
import { parseSettings, type Settings } from "../settings";
import type { ConvoMessage, LlmClient, ToolRuntime } from "../ai/types";

const markup = `
<section id="assistant" hidden>
  <div id="assistant-header"><button id="assistantNewChat"></button><button id="assistantSettings"></button><button id="assistantClose"></button></div>
  <div id="assistant-msgs"></div>
  <div id="assistant-input-row"><textarea id="assistant-input"></textarea>
    <button id="assistantSend"></button><button id="assistantStop" hidden></button></div>
</section>`;

function settings(): Settings {
  const s = parseSettings("{}");
  s.ai.provider = "openai";
  s.ai.openai = { baseUrl: "http://x", apiKey: "k", model: "m" };
  return s;
}

function clientReturning(msgs: ConvoMessage[]): LlmClient {
  let i = 0;
  return {
    buildRequest: () => ({ url: "http://x", headers: {}, body: {} }),
    consume: async (_b, onText) => {
      const m = msgs[Math.min(i++, msgs.length - 1)];
      if (m.text) onText(m.text);
      return m;
    },
  };
}

function deps(overrides: Partial<Parameters<typeof initAssistantPanel>[0]> = {}) {
  const s = settings();
  const base = {
    settings: s,
    runtime: {
      listDir: vi.fn(async () => [] as { name: string; path: string; isDir: boolean }[]),
    } as ToolRuntime,
    workspaceRoot: () => "/w" as string | null,
    openPaths: () => [] as string[],
    makeClient: vi.fn(() => clientReturning([{ role: "assistant", text: "answer" }])),
    onOpenSettings: vi.fn(),
    onClosePanel: vi.fn(),
    ...overrides,
  };
  return base;
}

function click(id: string): void {
  (document.getElementById(id) as HTMLElement & { onclick: ((e: MouseEvent) => void) | null }).onclick?.(
    new MouseEvent("click"),
  );
}

async function flush(): Promise<void> {
  for (let i = 0; i < 10; i++) await new Promise((r) => setTimeout(r, 0));
}

describe("initAssistantPanel", () => {
  beforeEach(() => {
    document.body.innerHTML = markup;
    vi.stubGlobal("fetch", vi.fn(async () => ({
      ok: true,
      body: new ReadableStream({ start(c) { c.close(); } }),
    } as unknown as Response)));
  });

  it("missing key or model short-circuits with an error bubble and never calls the API", async () => {
    const d = deps();
    d.settings.ai.openai = { baseUrl: "http://x", apiKey: "", model: "" };
    initAssistantPanel(d);
    (document.getElementById("assistant-input") as HTMLTextAreaElement).value = "hi";
    click("assistantSend");
    await flush();
    expect(fetch).not.toHaveBeenCalled();
    expect(document.getElementById("assistant-msgs")!.textContent).toContain("Configure AI settings");
  });

  it("send runs a turn, streams the answer, and resets busy state", async () => {
    initAssistantPanel(deps());
    (document.getElementById("assistant-input") as HTMLTextAreaElement).value = "hi";
    click("assistantSend");
    await flush();
    const text = document.getElementById("assistant-msgs")!.textContent ?? "";
    expect(text).toContain("hi");
    expect(text).toContain("answer");
    expect(document.getElementById("assistantSend").hasAttribute("hidden")).toBe(false);
    expect(document.getElementById("assistantStop").hasAttribute("hidden")).toBe(true);
  });

  it("New chat clears the transcript", async () => {
    initAssistantPanel(deps());
    (document.getElementById("assistant-input") as HTMLTextAreaElement).value = "hi";
    click("assistantSend");
    await flush();
    click("assistantNewChat");
    expect(document.getElementById("assistant-msgs")!.children.length).toBe(0);
  });

  it("Settings button delegates to onOpenSettings", () => {
    const onOpenSettings = vi.fn();
    initAssistantPanel(deps({ onOpenSettings }));
    click("assistantSettings");
    expect(onOpenSettings).toHaveBeenCalled();
  });

  it("setVisible toggles the pane", () => {
    const p = initAssistantPanel(deps());
    p.setVisible(true);
    expect(document.getElementById("assistant")!.hasAttribute("hidden")).toBe(false);
    p.setVisible(false);
    expect(document.getElementById("assistant")!.hasAttribute("hidden")).toBe(true);
  });
});
```

- [ ] **Step 3: Run to verify failure**

Run: `npx vitest run src/__tests__/ai-chat.test.ts src/__tests__/ai-panel.test.ts`
Expected: FAIL - `Cannot find module '../ai/chat'` / `'../ai/panel'`.

- [ ] **Step 4: Implement `src/ai/chat.ts`**

```ts
export interface ChatUi {
  appendUser(text: string): void;
  beginAssistant(): HTMLElement;
  appendAssistantText(el: HTMLElement, full: string): void;
  endAssistant(el: HTMLElement, full: string): void;
  addToolRow(name: string, detail: string, isError?: boolean): void;
  addError(message: string): void;
  addNotice(message: string): void;
  clear(): void;
}

export function createChatUi(container: HTMLElement, renderMd: (t: string) => string): ChatUi {
  const throttleMs = 50; // streaming re-render interval; endAssistant always renders the final text
  let lastRender = 0;

  const scrollDown = () => {
    container.scrollTop = container.scrollHeight;
  };

  const bubble = (cls: string): HTMLElement => {
    const div = document.createElement("div");
    div.className = "assistant-msg " + cls;
    container.appendChild(div);
    scrollDown();
    return div;
  };

  return {
    appendUser(text) {
      const el = bubble("user");
      el.textContent = text;
    },
    beginAssistant() {
      const el = bubble("assistant");
      lastRender = 0;
      return el;
    },
    appendAssistantText(el, full) {
      const now = Date.now();
      if (now - lastRender < throttleMs) return;
      lastRender = now;
      el.innerHTML = renderMd(full);
      scrollDown();
    },
    endAssistant(el, full) {
      el.innerHTML = renderMd(full);
      scrollDown();
    },
    addToolRow(name, detail, isError) {
      const row = document.createElement("details");
      row.className = "assistant-tool" + (isError ? " is-error" : "");
      const summary = document.createElement("summary");
      summary.textContent = (isError ? "✗ " : "✓ ") + name;
      const body = document.createElement("div");
      body.textContent = detail.slice(0, 2000);
      row.append(summary, body);
      container.appendChild(row);
      scrollDown();
    },
    addError(message) {
      const el = document.createElement("div");
      el.className = "assistant-error";
      el.textContent = message;
      container.appendChild(el);
      scrollDown();
    },
    addNotice(message) {
      const el = document.createElement("div");
      el.className = "assistant-notice";
      el.textContent = message;
      container.appendChild(el);
      scrollDown();
    },
    clear() {
      container.replaceChildren();
    },
  };
}
```

(The chat panel must not render raw model output as HTML except through `renderMd`, which is the existing sanitized markdown adapter.)

- [ ] **Step 5: Implement `src/ai/panel.ts`**

```ts
import { runAgentTurn, type AgentEvents } from "./agent";
import { createChatUi, type ChatUi } from "./chat";
import { anthropicClient } from "./providers/anthropic";
import { openaiClient } from "./providers/openai";
import { buildSystemPrompt } from "./prompts";
import { detectTypst, toolDefs } from "./tools";
import type { AiProviderSettings, Settings } from "../settings";
import type { ConvoMessage, LlmClient, ToolRuntime } from "./types";
import { renderMarkdown } from "../markdown";

function defaultMakeClient(provider: "openai" | "anthropic", cfg: AiProviderSettings): LlmClient {
  return provider === "anthropic" ? anthropicClient(cfg) : openaiClient(cfg);
}

export interface PanelDeps {
  settings: Settings;
  runtime: ToolRuntime;
  workspaceRoot(): string | null;
  openPaths(): string[];
  /** Injected by tests; defaults to the real provider clients. */
  makeClient?(provider: "openai" | "anthropic", cfg: AiProviderSettings): LlmClient;
  onOpenSettings(): void;
  /** Panel Close button delegates here so main.ts can sync the View-menu checkmark. */
  onClosePanel(): void;
}

export function initAssistantPanel(deps: PanelDeps): { setVisible(on: boolean): void } {
  const pane = document.getElementById("assistant") as HTMLElement;
  const msgs = document.getElementById("assistant-msgs") as HTMLElement;
  const input = document.getElementById("assistant-input") as HTMLTextAreaElement;
  const send = document.getElementById("assistantSend") as HTMLButtonElement;
  const stop = document.getElementById("assistantStop") as HTMLButtonElement;
  const newChat = document.getElementById("assistantNewChat") as HTMLButtonElement;
  const settingsBtn = document.getElementById("assistantSettings") as HTMLButtonElement;
  const closeBtn = document.getElementById("assistantClose") as HTMLButtonElement;

  const chat: ChatUi = createChatUi(msgs, (t) => renderMarkdown(t));
  let convo: ConvoMessage[] = [];
  let running = false;
  let currentAbort: AbortController | null = null;

  const setBusy = (busy: boolean) => {
    running = busy;
    send.hidden = busy;
    stop.hidden = !busy;
  };

  const events: AgentEvents = {
    onText: (delta) => {
      onTextAccumulate(delta);
    },
    onToolCall: (name, _args) => {
      chat.addNotice(`→ ${name}`);
    },
    onToolResult: (name, result) => {
      chat.addToolRow(name, result.content, result.isError);
    },
    onAssistantDone: () => {
      if (assistantBubble) chat.endAssistant(assistantBubble, assistantText);
    },
    onError: (message) => {
      chat.addError(message);
    },
    onStopped: () => {
      chat.addNotice("stopped");
    },
  };

  let assistantBubble: HTMLElement | null = null;
  let assistantText = "";
  const onTextAccumulate = (delta: string) => {
    if (!assistantBubble) assistantBubble = chat.beginAssistant();
    assistantText += delta;
    chat.appendAssistantText(assistantBubble, assistantText);
  };

  async function send_(): Promise<void> {
    const text = input.value.trim();
    if (!text || running) return;
    const ai = deps.settings.ai;
    const cfg = ai.provider === "anthropic" ? ai.anthropic : ai.openai;
    if (!cfg.apiKey || !cfg.model) {
      chat.appendUser(text);
      chat.addError("Configure AI settings first (Settings button in this panel).");
      input.value = "";
      return;
    }
    input.value = "";
    setBusy(true);
    assistantBubble = null;
    assistantText = "";
    chat.appendUser(text);
    try {
      const typstActive = await detectTypst(deps.openPaths(), deps.workspaceRoot(), deps.runtime.listDir);
      const controller = new AbortController();
      currentAbort = controller;
      convo = await runAgentTurn(
        convo,
        text,
        {
          client: (deps.makeClient ?? defaultMakeClient)(ai.provider, cfg),
          runtime: deps.runtime,
          ctx: { root: deps.workspaceRoot(), openPaths: deps.openPaths() },
          typstActive,
          system: buildSystemPrompt(typstActive),
          tools: toolDefs(typstActive),
        },
        events,
        controller.signal,
      );
    } finally {
      setBusy(false);
      currentAbort = null;
    }
  }

  send.onclick = () => {
    void send_();
  };
  stop.onclick = () => currentAbort?.abort();
  newChat.onclick = () => {
    convo = [];
    chat.clear();
  };
  settingsBtn.onclick = () => deps.onOpenSettings();
  closeBtn.onclick = () => deps.onClosePanel();
  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      void send_();
    }
  });

  function setVisible(on: boolean): void {
    pane.hidden = !on;
    if (on) input.focus();
  }

  return { setVisible };
}
```

(`src/markdown.ts` exports exactly one function, `renderMarkdown(text: string): string` - synchronous, sanitized inside the schets adapter, with an escaped-HTML crash fallback. The import above is correct as written.)

- [ ] **Step 6: Extend `src/uilayout.ts` with the third pane**

`UiLayout` (`uilayout.ts:3-7`) gains `assistantWidth`; constants, parse, apply, bounds, and splitter follow the existing preview-pane patterns exactly. Visibility is **not** uilayout's concern (mirroring how `preview.ts` owns preview visibility) - the panel's `setVisible` handles `#assistant`'s `hidden` attribute.

Constants next to `PREVIEW_MIN`/`PREVIEW_MAX` (`uilayout.ts:13-15`):

```ts
export const ASSISTANT_MIN = 220;
export const ASSISTANT_MAX = 600;
```

The interface and default (default width 320):

```ts
export interface UiLayout {
  sidebarWidth: number;
  previewWidth: number;
  assistantWidth: number;
  sidebarHidden: boolean;
}
```

In `parseUiLayout` (`uilayout.ts:34-49`), same field-by-field fallback:

```ts
    assistantWidth:
      typeof o.assistantWidth === "number"
        ? clampPaneWidth(o.assistantWidth, ASSISTANT_MIN, ASSISTANT_MAX)
        : DEFAULT_UI_LAYOUT.assistantWidth,
```

In `applyUiLayout` (`uilayout.ts:75-87`), next to the other CSS vars:

```ts
    content.style.setProperty("--assistant-w", `${s.assistantWidth}px`);
```

New pure bounds helper next to `previewBounds` (`uilayout.ts:25-32`):

```ts
export function assistantBounds(
  contentWidth: number,
  sidebarWidth: number,
  sidebarHidden: boolean,
  previewWidth: number,
  previewHidden: boolean,
): { min: number; max: number } {
  const avail = contentWidth - (sidebarHidden ? 0 : sidebarWidth) - (previewHidden ? 0 : previewWidth) - EDITOR_MIN;
  return { min: ASSISTANT_MIN, max: Math.max(ASSISTANT_MIN, avail) };
}
```

In `initPanelSplitters` (`uilayout.ts:89-150`): resolve `assistantHandle = document.getElementById("assistant-handle")`, extend `reset` with an `"assistant"` case resetting to `DEFAULT_UI_LAYOUT.assistantWidth`, and wire the handle. **Do not extend the top bail guard** (`if (!content || !sidebarHandle || !previewHandle) return`) with `assistantHandle` - existing describes in `uilayout.test.ts` have no `#assistant-handle` in their markup and must keep wiring sidebar/preview; guard only the assistant wiring:

```ts
  if (assistantHandle) {
    wire(
      assistantHandle,
      (e) => {
        const rect = content.getBoundingClientRect();
        const s = getUiLayout();
        // visibility is owned by preview.ts / the assistant panel; width by uilayout -
        // read the preview pane's hidden attribute to know its effective width
        const previewEl = document.getElementById("preview");
        const previewHidden = previewEl === null || previewEl.hasAttribute("hidden");
        const b = assistantBounds(rect.width, s.sidebarWidth, s.sidebarHidden, s.previewWidth, previewHidden);
        s.assistantWidth = clampPaneWidth(
          rect.right - e.clientX - (previewHidden ? 0 : s.previewWidth),
          b.min,
          b.max,
        );
        applyUiLayout(s);
      },
      () => reset("assistant"),
    );
  }
```

`assistantWidth` is a required field now - update every existing `UiLayout` object literal that misses it: `grep -n "applyUiLayout({" src/`, `grep -n "parseUiLayout(" src/`, **and** the `toEqual` expectation literals in `src/__tests__/uilayout.test.ts` (around `:72` and `:88` - deep-equality against `getUiLayout()`/`parseUiLayout()` output fails once the new required field appears, and neither grep above matches those lines): add `assistantWidth: DEFAULT_UI_LAYOUT.assistantWidth` to each. Most `main.ts` call sites spread `getUiLayout()` results (the field rides along); add `assistantWidth: DEFAULT_UI_LAYOUT.assistantWidth` to the few literal constructions, including in `src/__tests__/uilayout.test.ts` (e.g. the `applyUiLayout({ sidebarWidth: 300, previewWidth: 400, sidebarHidden: true })` literal at `uilayout.test.ts:85`).

Extend `src/__tests__/uilayout.test.ts` - the file builds its DOM inline per describe, so include `#assistant-handle`/`#assistant` in the markup, and add the imports (`ASSISTANT_MAX`, `ASSISTANT_MIN`, `assistantBounds`):

```ts
describe("assistant pane layout", () => {
  beforeEach(() => {
    localStorage.clear();
    document.body.innerHTML = `<main id="content"><aside id="sidebar"></aside><div id="sidebar-handle"></div><div id="editor"></div><div id="assistant-handle"></div><section id="assistant"></section><div id="preview-handle"></div><div id="preview"></div></main>`;
  });

  it("parseUiLayout defaults assistantWidth when absent (old layout data)", () => {
    const l = parseUiLayout({ sidebarWidth: 300, previewWidth: 400, sidebarHidden: true });
    expect(l.assistantWidth).toBe(DEFAULT_UI_LAYOUT.assistantWidth);
  });

  it("clamps assistantWidth into bounds", () => {
    expect(parseUiLayout({ assistantWidth: 9999 }).assistantWidth).toBe(ASSISTANT_MAX);
    expect(parseUiLayout({ assistantWidth: 10 }).assistantWidth).toBe(ASSISTANT_MIN);
  });

  it("applyUiLayout sets --assistant-w on #content", () => {
    applyUiLayout({ ...DEFAULT_UI_LAYOUT, assistantWidth: 340 });
    expect(document.getElementById("content")!.style.getPropertyValue("--assistant-w")).toBe("340px");
  });

  it("assistantBounds subtracts sidebar and visible preview", () => {
    expect(assistantBounds(1200, 220, false, 380, false)).toEqual({ min: 220, max: 360 });
    expect(assistantBounds(1200, 220, false, 380, true)).toEqual({ min: 220, max: 740 });
    expect(assistantBounds(1200, 220, true, 380, true)).toEqual({ min: 220, max: 960 });
  });
});
```

- [ ] **Step 7: Add CSS to `src/styles.css`**

```css
/* ---- AI assistant panel ---- */
#assistant {
  display: flex;
  flex-direction: column;
  width: var(--assistant-w, 320px);
  min-width: 220px;
  max-width: 600px;
  background: var(--panel-bg);
  border-left: 1px solid var(--border);
  overflow: hidden;
}
#assistant[hidden] {
  display: none;
}
#assistant-header {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 6px 8px;
  border-bottom: 1px solid var(--border);
}
#assistant-title {
  flex: 1;
  font-weight: 600;
}
#assistant-msgs {
  flex: 1;
  overflow-y: auto;
  padding: 8px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.assistant-msg {
  border: 1px solid var(--border);
  border-radius: var(--radius-m);
  padding: 6px 10px;
  overflow-wrap: break-word;
}
.assistant-msg.user {
  background: var(--panel-bg);
}
.assistant-msg.assistant {
  background: transparent;
}
.assistant-msg.assistant :first-child {
  margin-top: 0;
}
.assistant-msg.assistant :last-child {
  margin-bottom: 0;
}
.assistant-tool {
  border: 1px solid var(--border);
  border-radius: var(--radius-m);
  padding: 4px 8px;
  font-size: 0.9em;
}
.assistant-tool summary {
  cursor: pointer;
}
.assistant-tool.is-error {
  border-color: var(--err-border);
}
.assistant-error {
  border: 1px solid var(--err-border);
  background: var(--err-bg);
  color: var(--err-fg);
  border-radius: var(--radius-m);
  padding: 6px 10px;
}
.assistant-notice {
  color: var(--fg);
  opacity: 0.6;
  font-size: 0.9em;
}
#assistant-input-row {
  display: flex;
  gap: 8px;
  padding: 8px;
  border-top: 1px solid var(--border);
}
#assistant-input {
  flex: 1;
  resize: none;
  font: inherit;
}
#assistant-actions {
  display: flex;
  flex-direction: column;
  gap: 6px;
  justify-content: flex-end;
}
```

(Match the pane-handle/`#content` layout rules: `#assistant` participates in the same flex row as `#editor`/`#preview`; the existing `#content` children styles apply. Verify `#assistant-input` picks up the shared field styling - extend the shared `dialog input` selector list or style it here as shown.)

- [ ] **Step 8: Wire `src/main.ts` + `src/menu.ts`**

After the Task 8 wiring (and before the `setupMenu` call at `main.ts:563` - the actions object closes over `assistantPanel`; the `src/ai/panel` import in main.ts is just `initAssistantPanel`, `defaultMakeClient` stays internal to `panel.ts`):

```ts
const assistantPanel = initAssistantPanel({
  settings,
  runtime: toolRuntime,
  workspaceRoot: () => workspaceRoot,
  openPaths: () => coll.tabs.map((t) => t.meta.path).filter((p): p is string => p !== null),
  onOpenSettings: () => openAiSettingsDialog(settings),
  onClosePanel: () => {
    assistantPanel.setVisible(false);
    menuHandles?.assistantItem.setChecked(false);
  },
});
```

View-menu toggle - native Tauri menu in `src/menu.ts`, following the `previewItem` pattern (`menu.ts:92-99`):

1. `MenuActions` (`menu.ts:9-34`) gains:

```ts
toggleAssistant: (on: boolean) => void;
```

2. Next to `previewItem` (`menu.ts:92-99`) create:

```ts
const assistantItem = await CheckMenuItem.new({
  id: "aiAssistant",
  text: "AI Assistant",
  accelerator: "CmdOrCtrl+Shift+A",
  checked: false,
  // ponytail: relies on Tauri flipping CheckMenuItem state before invoking the action
  action: async () => actions.toggleAssistant(await assistantItem.isChecked()),
});
```

3. Add `assistantItem` to the View menu items after `previewItem` (`menu.ts:116-130`) and to the `MenuHandles` return (`menu.ts:36-41`, new field `assistantItem: CheckMenuItem`).

4. In `main.ts`'s `setupMenu` actions object (next to `togglePreview`, `main.ts:595-605`):

```ts
toggleAssistant: (on) => {
  assistantPanel.setVisible(on);
},
```

`Ctrl+Shift+A` is verified free: no menu accelerator, no `window.addEventListener("keydown")` binding (`main.ts:665-695` covers Ctrl+W/Tab/N/O/S/J only), no CodeMirror binding. The accelerator is reachable on both platforms - the WebView2 browser-shortcut swallowing documented at `main.ts:665-669` covers only Ctrl+N/O/S/Shift+S/W/Tab, not Shift+A - so no keydown-handler addition is needed.

- [ ] **Step 9: Run to verify pass + typecheck**

Run: `npx vitest run src/__tests__/ai-chat.test.ts src/__tests__/ai-panel.test.ts && npx tsc --noEmit && npm test`
Expected: PASS (full suite green).

- [ ] **Step 10: Commit**

```bash
git add index.html src/styles.css src/uilayout.ts src/ai/chat.ts src/ai/panel.ts src/main.ts src/__tests__/ai-chat.test.ts src/__tests__/ai-panel.test.ts src/__tests__/uilayout.test.ts
git commit -m "feat(ai): assistant chat panel"
```

---

### Task 10: Docs

**Files:**
- Modify: `README.md`
- Modify: `CHANGELOG.md`
- Modify: `AGENTS.md`

**Depends:** Task 9

**Interfaces:**
- Consumes: the finished feature (all user-visible behavior from Tasks 1–9).
- Produces: documentation only.

- [ ] **Step 1: Update `README.md`**

In `## Features` (README.md:5-19), add a bullet:

```markdown
- **AI assistant** - chat with an agent that reads and edits your project files; every edit is shown as a diff for approval, and Typst projects get Typst-aware context and compile checks.
```

Add a new `## AI assistant` section (after `## Typst packages`, README.md:176-189):

```markdown
## AI assistant

Klad has a built-in AI assistant panel (View → AI assistant). The agent can list and read
project files, propose edits, and compile Typst to check its work.

- **Providers:** OpenAI-compatible endpoints (OpenRouter, Ollama, LM Studio, ...) and
  Anthropic. Configure base URL, model, and API key under AI settings.
- **CORS note:** api.openai.com blocks direct calls from desktop apps. Use OpenRouter,
  Ollama (set `OLLAMA_ORIGINS` to allow Klad's origin), or LM Studio (enable CORS) for the
  OpenAI-compatible protocol. Anthropic works directly.
- **Edits are gated:** every edit or new file is shown as a diff in an approval dialog
  before anything is written. Approved edits open in an editor tab (undo-able) and are
  saved immediately so compile checks reflect them.
- **Typst projects:** when the open folder contains `.typ` files (or a Typst tab is open),
  a built-in Typst skill is added to the assistant's context and a `compile_typst` tool
  lets it verify its own edits.
- **Privacy:** the API key is stored in Klad's local settings (localStorage, plaintext,
  same as all Klad settings). Requests go only to the endpoint you configure. The agent
  can only access files under the open folder (or open tabs).
```

Rename the existing dev-workflow section `## AI assistance` (README.md:204-210) to `## AI development workflow` so the user-facing feature and the repo workflow do not share a name.

- [ ] **Step 2: Update `CHANGELOG.md`**

Under `[Unreleased]` → `Added` (create the section if the file has no `[Unreleased]` block, Keep a Changelog 1.1.0 style):

```markdown
### Added

- AI assistant panel: chat with an agent that reads project files, proposes edits
  (reviewed via a diff approval dialog), and compiles Typst to verify its work.
- OpenAI-compatible and Anthropic provider support with configurable base URL, model,
  and API key (AI settings dialog).
- Built-in Typst skill automatically injected when the project is a Typst project.
```

- [ ] **Step 3: Update `AGENTS.md`**

Add a row to the Components table (after the Themes/Styling rows):

```markdown
| AI assistant | `src/ai/` | Chat panel, agent loop, LLM provider adapters, file tools (approval-gated), Typst skill |
```

Add a Key Facts bullet after the Preview bullet:

```markdown
- **AI assistant:** frontend-only (`src/ai/`, plain `fetch`, no backend commands); tool paths are confined to the workspace root or open tabs; edit tools are gated by the diff-approval dialog.
```

- [ ] **Step 4: Verify**

Run: `npm test && npx tsc --noEmit`
Expected: PASS (docs only; suite green).

Catalog check (AGENTS.md "Adding features"): confirm no catalog disagrees - `main.rs`, `fileio.ts`, `tauri.conf.json`, `capabilities/default.json`, `package.json`, `Cargo.toml` are intentionally unchanged (no new commands/permissions/deps); `index.html`, `styles.css`, README, CHANGELOG, AGENTS.md updated.

- [ ] **Step 5: Commit**

```bash
git add README.md CHANGELOG.md AGENTS.md
git commit -m "docs(ai): document the AI assistant"
```

---

## Release note

The feature is a minor bump per the spec: `0.17.0 → 0.18.0`, canonical source `src-tauri/tauri.conf.json` with sync targets `package.json` and `src-tauri/Cargo.toml`. Release cutting is deliberate (per AGENTS.md) and handled by the documenter at close-out, not by a plan task.

## Wave summary

- **Wave 1:** Task 1, Task 2 (disjoint files)
- **Wave 2:** Task 3, Task 4, Task 5, Task 7
- **Wave 3:** Task 6, Task 8
- **Wave 4:** Task 9
- **Wave 5:** Task 10
