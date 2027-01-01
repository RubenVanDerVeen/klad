import type { ConvoMessage, LlmClient, ToolDef, ToolRuntime, ToolResult, Usage } from "./types";
import { executeTool, type ToolContext } from "./tools";

export const MAX_TOOL_ROUNDS = 12;
export const MAX_MESSAGES_SENT = 50;

export interface AgentDeps {
  client: LlmClient;
  runtime: ToolRuntime;
  ctx: ToolContext;
  typstActive: boolean;
  system: string;
  tools: ToolDef[];
}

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

function isAbortError(e: unknown): boolean {
  return e instanceof DOMException && e.name === "AbortError";
}

function httpErrorMessage(status: number, body: string): string {
  const detail = body.slice(0, 300).replace(/\s+/g, " ").trim();
  return `request failed (HTTP ${status})${detail ? `: ${detail}` : ""}`;
}

function networkErrorMessage(e: unknown): string {
  const why = e instanceof Error ? e.message : String(e);
  return `request failed (${why}). Note: the endpoint must allow browser (CORS) requests - ` +
    `if one provider protocol fails, try the other. See the setup guide in AI settings for tested endpoints.`;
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
      const { message: assistant, usage } = await deps.client.consume(resp.body, events.onText);
      history.push(assistant);
      events.onAssistantDone(assistant);
      if (usage) events.onUsage?.(usage);
      const calls = assistant.role === "assistant" ? assistant.toolCalls : undefined;
      if (!calls?.length) return history;
      for (const call of calls) {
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
