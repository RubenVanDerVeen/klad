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
