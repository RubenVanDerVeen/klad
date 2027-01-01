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
      'event: content_block_delta\ndata: {"type":"content_block_delta","index":1,"delta":{"type":"input_json_delta","partial_json":"{\\"path\\":"}}\n\n' +
      'event: content_block_delta\ndata: {"type":"content_block_delta","index":1,"delta":{"type":"input_json_delta","partial_json":"\\"a\\"}"}}\n\n' +
      'event: content_block_delta\ndata: {"type":"content_block_delta","index":0,"delta":{"type":"text_delta","text":"y"}}\n\n' +
      'event: message_stop\ndata: {"type":"message_stop"}\n\n';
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
});
