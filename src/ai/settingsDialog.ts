import { saveSettings, type Settings } from "../settings";

/** Open the AI settings dialog. Edits are applied to the live `settings` object on Save and persisted. */
export function openAiSettingsDialog(settings: Settings): void {
  const dlg = document.getElementById("aiDialog") as HTMLDialogElement;
  const provider = document.getElementById("aiProviderSel") as HTMLSelectElement;
  const openaiFields = document.getElementById("aiOpenaiFields") as HTMLElement;
  const anthropicFields = document.getElementById("aiAnthropicFields") as HTMLElement;
  const oiBase = document.getElementById("aiOpenaiBaseUrl") as HTMLInputElement;
  const oiModel = document.getElementById("aiOpenaiModel") as HTMLInputElement;
  const oiKey = document.getElementById("aiOpenaiKey") as HTMLInputElement;
  const anBase = document.getElementById("aiAnthropicBaseUrl") as HTMLInputElement;
  const anModel = document.getElementById("aiAnthropicModel") as HTMLInputElement;
  const anKey = document.getElementById("aiAnthropicKey") as HTMLInputElement;
  const save = document.getElementById("aiDialogSave") as HTMLButtonElement;
  const cancel = document.getElementById("aiDialogCancel") as HTMLButtonElement;
  const guide = document.getElementById("aiSetupGuide") as HTMLButtonElement;
  const setupDlg = document.getElementById("aiSetupDialog") as HTMLDialogElement;
  const setupClose = document.getElementById("aiSetupClose") as HTMLButtonElement;

  const showFields = () => {
    const isAnthropic = provider.value === "anthropic";
    openaiFields.hidden = isAnthropic;
    anthropicFields.hidden = !isAnthropic;
  };

  provider.value = settings.ai.provider;
  oiBase.value = settings.ai.openai.baseUrl;
  oiModel.value = settings.ai.openai.model;
  oiKey.value = settings.ai.openai.apiKey;
  anBase.value = settings.ai.anthropic.baseUrl;
  anModel.value = settings.ai.anthropic.model;
  anKey.value = settings.ai.anthropic.apiKey;
  provider.onchange = showFields;
  showFields();

  save.onclick = () => {
    settings.ai.provider = provider.value === "anthropic" ? "anthropic" : "openai";
    settings.ai.openai = { baseUrl: oiBase.value.trim(), apiKey: oiKey.value.trim(), model: oiModel.value.trim() };
    settings.ai.anthropic = { baseUrl: anBase.value.trim(), apiKey: anKey.value.trim(), model: anModel.value.trim() };
    saveSettings(settings);
    dlg.close();
  };
  cancel.onclick = () => dlg.close();
  guide.onclick = () => setupDlg.showModal();
  setupClose.onclick = () => setupDlg.close();
  dlg.showModal();
}
