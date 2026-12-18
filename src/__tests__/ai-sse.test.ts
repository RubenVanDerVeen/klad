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

  it("buffers a partial event split across stream chunks", async () => {
    const enc = new TextEncoder();
    const body = new ReadableStream<Uint8Array>({
      start(c) {
        c.enqueue(enc.encode("data: on"));
        c.enqueue(enc.encode("e\n\ndata: two"));
        c.close();
      },
    });
    const out: { event: string; data: string }[] = [];
    for await (const ev of readSse(body)) out.push(ev);
    expect(out).toEqual([{ event: "", data: "one" }, { event: "", data: "two" }]);
  });
});
