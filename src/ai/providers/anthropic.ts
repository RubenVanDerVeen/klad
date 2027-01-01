import type { AiProviderSettings } from "../../settings";
import { readSse } from "../sse";
import { safeParseJson } from "../types";
import type { ConvoMessage, LlmClient, LlmResponse, ToolCall } from "../types";
import { joinUrl } from "./shared";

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
  message?: { usage?: { input_tokens?: number; output_tokens?: number } };
  usage?: { output_tokens?: number };
  error?: { message?: string };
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
