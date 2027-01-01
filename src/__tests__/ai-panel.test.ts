// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { initAssistantPanel } from "../ai/panel";
import { parseSettings, type Settings } from "../settings";
import type { ConvoMessage, LlmClient, ToolRuntime, Usage } from "../ai/types";

const markup = `
<section id="assistant" hidden>
  <div id="assistant-header"><span id="assistant-usage" hidden></span><button id="assistantNewChat"></button><button id="assistantSettings"></button><button id="assistantClose"></button></div>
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

function clientReturning(msgs: ConvoMessage[], usage?: Usage): LlmClient {
  let i = 0;
  return {
    buildRequest: () => ({ url: "http://x", headers: {}, body: {} }),
    consume: async (_b, onText) => {
      const m = msgs[Math.min(i++, msgs.length - 1)];
      if (m.role !== "tool" && m.text) onText(m.text);
      return { message: m, usage };
    },
  };
}

function deps(overrides: Partial<Parameters<typeof initAssistantPanel>[0]> = {}) {
  const s = settings();
  const base = {
    settings: s,
    runtime: {
      listDir: vi.fn(async () => [] as { name: string; path: string; isDir: boolean }[]),
    } as unknown as ToolRuntime,
    workspaceRoot: () => "/w" as string | null,
    openPaths: () => [] as string[],
    activePath: () => null as string | null,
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
    expect(document.getElementById("assistantSend")!.hasAttribute("hidden")).toBe(false);
    expect(document.getElementById("assistantStop")!.hasAttribute("hidden")).toBe(true);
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

  it("the system prompt sent to the client names the active file when it is outside the root", async () => {
    let seenSystem = "";
    const capturing: LlmClient = {
      buildRequest: (_c, system) => {
        seenSystem = system;
        return { url: "http://x", headers: {}, body: {} };
      },
      consume: async () => ({ message: { role: "assistant", text: "ok" } }),
    };
    initAssistantPanel(
      deps({
        workspaceRoot: () => "/w",
        openPaths: () => [],
        activePath: () => "/outside/notes.md",
        makeClient: vi.fn(() => capturing),
      }),
    );
    (document.getElementById("assistant-input") as HTMLTextAreaElement).value = "hi";
    click("assistantSend");
    await flush();
    expect(seenSystem).toContain("/outside/notes.md");
    expect(seenSystem).toContain("outside the project");
  });

  it("setVisible toggles the pane", () => {
    const p = initAssistantPanel(deps());
    p.setVisible(true);
    expect(document.getElementById("assistant")!.hasAttribute("hidden")).toBe(false);
    p.setVisible(false);
    expect(document.getElementById("assistant")!.hasAttribute("hidden")).toBe(true);
  });

  it("shows cumulative token usage in the header and resets it on New chat", async () => {
    initAssistantPanel(
      deps({
        makeClient: vi.fn(() => clientReturning([{ role: "assistant", text: "answer" }], { inputTokens: 1500, outputTokens: 60 })),
      }),
    );
    (document.getElementById("assistant-input") as HTMLTextAreaElement).value = "hi";
    click("assistantSend");
    await flush();
    const span = document.getElementById("assistant-usage")!;
    expect(span.hasAttribute("hidden")).toBe(false);
    expect(span.textContent).toBe("in 1.5k · out 60");
    expect(span.title).toBe("in 1500 · out 60");
    click("assistantNewChat");
    expect(span.hasAttribute("hidden")).toBe(true);
    expect(span.textContent).toBe("");
  });

  it("accumulates raw sub-1000 totals across turns within one chat", async () => {
    initAssistantPanel(
      deps({
        makeClient: vi.fn(() => clientReturning([{ role: "assistant", text: "a" }], { inputTokens: 30, outputTokens: 4 })),
      }),
    );
    const input = document.getElementById("assistant-input") as HTMLTextAreaElement;
    input.value = "one";
    click("assistantSend");
    await flush();
    input.value = "two";
    click("assistantSend");
    await flush();
    expect(document.getElementById("assistant-usage")!.textContent).toBe("in 60 · out 8");
  });
});
