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
      if (msg.role !== "tool" && msg.text) onText(msg.text);
      return { message: msg };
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
});
