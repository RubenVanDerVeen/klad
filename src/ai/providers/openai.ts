import type { AiProviderSettings } from "../../settings";
import { readSse } from "../sse";
import { safeParseJson } from "../types";
import type { ConvoMessage, LlmClient, LlmResponse, ToolCall, ToolDef, Usage } from "../types";
import { joinUrl } from "./shared";

interface OpenAiToolCallDelta {
  index: number;
  id?: string;
  function?: { name?: string; arguments?: string };
}

interface OpenAiChunk {
  choices?: { delta?: { content?: string; tool_calls?: OpenAiToolCallDelta[] }; finish_reason?: string | null }[];
  usage?: { prompt_tokens?: number; completion_tokens?: number };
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
          stream_options: { include_usage: true },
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
      const res: LlmResponse = { message: msg, usage };
      return res;
    },
  };
}
