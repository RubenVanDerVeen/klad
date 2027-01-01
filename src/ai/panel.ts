import { runAgentTurn, type AgentEvents } from "./agent";
import { createChatUi, type ChatUi } from "./chat";
import { anthropicClient } from "./providers/anthropic";
import { openaiClient } from "./providers/openai";
import { buildSystemPrompt } from "./prompts";
import { detectTypst, sameOrUnder, toolDefs } from "./tools";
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
  /** The active tab's file path (null when the tab is untitled or no tab is open). */
  activePath(): string | null;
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
  const usageEl = document.getElementById("assistant-usage") as HTMLElement;

  const chat: ChatUi = createChatUi(msgs, (t) => renderMarkdown(t));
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
    onUsage: (u) => {
      tokensIn += u.inputTokens;
      tokensOut += u.outputTokens;
      renderUsage();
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
      const root = deps.workspaceRoot();
      const activePath = deps.activePath();
      const active = activePath ? { path: activePath, inProject: root !== null && sameOrUnder(activePath, root) } : null;
      const controller = new AbortController();
      currentAbort = controller;
      convo = await runAgentTurn(
        convo,
        text,
        {
          client: (deps.makeClient ?? defaultMakeClient)(ai.provider, cfg),
          runtime: deps.runtime,
          ctx: { root, openPaths: deps.openPaths(), activePath },
          typstActive,
          system: buildSystemPrompt(typstActive, active),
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
    tokensIn = 0;
    tokensOut = 0;
    renderUsage();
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
