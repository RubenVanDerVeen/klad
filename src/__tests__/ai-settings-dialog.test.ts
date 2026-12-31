// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { openAiSettingsDialog } from "../ai/settingsDialog";
import { parseSettings, type Settings } from "../settings";

const markup = `
<dialog id="aiDialog">
  <select id="aiProviderSel"><option value="openai"></option><option value="anthropic"></option></select>
  <div id="aiOpenaiFields"><input id="aiOpenaiBaseUrl" /><input id="aiOpenaiModel" /><input id="aiOpenaiKey" /></div>
  <div id="aiAnthropicFields" hidden><input id="aiAnthropicBaseUrl" /><input id="aiAnthropicModel" /><input id="aiAnthropicKey" /></div>
  <button id="aiSetupGuide"></button>
  <button id="aiDialogCancel"></button><button id="aiDialogSave" class="btn primary"></button>
</dialog>
<dialog id="aiSetupDialog"><button id="aiSetupClose"></button></dialog>`;

function el(id: string): HTMLElement {
  return document.getElementById(id)!;
}

function click(id: string): void {
  (el(id) as HTMLElement & { onclick: ((e: MouseEvent) => void) | null }).onclick?.(new MouseEvent("click"));
}

describe("openAiSettingsDialog", () => {
  beforeEach(() => {
    document.body.innerHTML = markup;
    const dlg = document.getElementById("aiDialog") as HTMLDialogElement & { showModal: () => void; close: () => void };
    // Assign rather than spy: jsdom's <dialog> has neither showModal nor close.
    dlg.showModal = vi.fn();
    dlg.close = vi.fn();
    const setup = document.getElementById("aiSetupDialog") as HTMLDialogElement & { showModal: () => void; close: () => void };
    setup.showModal = vi.fn();
    setup.close = vi.fn();
    localStorage.clear();
  });

  function settings(): Settings {
    return parseSettings("{}");
  }

  it("populates fields from settings and shows the active provider's group", () => {
    const s = settings();
    s.ai.provider = "anthropic";
    s.ai.anthropic = { baseUrl: "http://l:1234", apiKey: "k", model: "m" };
    openAiSettingsDialog(s);
    expect((el("aiProviderSel") as HTMLSelectElement).value).toBe("anthropic");
    expect((el("aiAnthropicBaseUrl") as HTMLInputElement).value).toBe("http://l:1234");
    expect(el("aiAnthropicFields").hidden).toBe(false);
    expect(el("aiOpenaiFields").hidden).toBe(true);
  });

  it("saving writes both provider configs and persists", () => {
    const s = settings();
    openAiSettingsDialog(s);
    (el("aiProviderSel") as HTMLSelectElement).value = "anthropic";
    (el("aiAnthropicBaseUrl") as HTMLInputElement).value = " http://x ";
    (el("aiAnthropicModel") as HTMLInputElement).value = "claude";
    (el("aiAnthropicKey") as HTMLInputElement).value = "secret";
    click("aiDialogSave");
    expect(s.ai.provider).toBe("anthropic");
    expect(s.ai.anthropic).toEqual({ baseUrl: "http://x", apiKey: "secret", model: "claude" });
    expect(s.ai.openai.baseUrl).toBe("https://api.openai.com/v1"); // untouched
    expect(localStorage.getItem("klad-settings")).toContain("anthropic");
  });

  it("cancel leaves settings untouched", () => {
    const s = settings();
    openAiSettingsDialog(s);
    (el("aiOpenaiModel") as HTMLInputElement).value = "changed";
    click("aiDialogCancel");
    expect(s.ai.openai.model).toBe("");
  });

  it("switching provider toggles field groups", () => {
    const s = settings();
    openAiSettingsDialog(s);
    (el("aiProviderSel") as HTMLSelectElement).value = "anthropic";
    (el("aiProviderSel") as HTMLSelectElement).onchange?.(new Event("change"));
    expect(el("aiAnthropicFields").hidden).toBe(false);
    expect(el("aiOpenaiFields").hidden).toBe(true);
  });

  it("setup guide button opens the guide dialog and Close dismisses it", () => {
    openAiSettingsDialog(settings());
    click("aiSetupGuide");
    const setup = document.getElementById("aiSetupDialog") as HTMLDialogElement & { showModal: ReturnType<typeof vi.fn>; close: ReturnType<typeof vi.fn> };
    expect(setup.showModal).toHaveBeenCalled();
    click("aiSetupClose");
    expect(setup.close).toHaveBeenCalled();
  });
});
