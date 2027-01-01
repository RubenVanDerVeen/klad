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
    expect(body.stream_options).toEqual({ include_usage: true });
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
    // messages[0] is the system prompt, so the convo starts at index 1.
    expect(body.messages[2].tool_calls).toEqual([
      { id: "c1", type: "function", function: { name: "read_file", arguments: '{"path":"a.typ"}' } },
    ]);
    expect(body.messages[3]).toEqual({ role: "tool", tool_call_id: "c1", content: "contents" });
  });
});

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
