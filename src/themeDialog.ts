import { Settings, saveSettings } from "./settings";
import {
  BUILTIN_THEMES,
  applyTheme,
  loadCustomThemes,
  resolveTheme,
  themeId,
} from "./themes";
import type { Theme } from "./themes";

export interface ThemeDialogOptions {
  settings: Settings;
  onThemeChanged(themeId: string): void;
}

export const SWATCH_KEYS = [
  "bg",
  "panel-bg",
  "fg",
  "accent",
  "tok-keyword",
  "tok-string",
] as const;

export function buildThemeRows(
  customs: Theme[],
): Array<{ theme: Theme; custom: boolean }> {
  const rows = BUILTIN_THEMES.map((theme) => ({ theme, custom: false }));
  const sorted = [...customs].sort((a, b) => a.name.localeCompare(b.name));
  return [...rows, ...sorted.map((theme) => ({ theme, custom: true }))];
}

function renderSwatches(theme: Theme): HTMLElement {
  const box = document.createElement("span");
  box.className = "theme-swatches";
  for (const key of SWATCH_KEYS) {
    const chip = document.createElement("span");
    chip.className = "theme-swatch";
    chip.style.background = theme.colors[key];
    chip.title = key;
    box.appendChild(chip);
  }
  return box;
}

export async function openThemeDialog(options: ThemeDialogOptions): Promise<void> {
  const dlg = document.getElementById("themeDialog") as HTMLDialogElement;
  const list = document.getElementById("themeList") as HTMLUListElement;

  const customs = await loadCustomThemes();
  const persisted = resolveTheme(options.settings.theme, customs);
  let candidate = persisted;

  list.replaceChildren();
  for (const row of buildThemeRows(customs)) {
    const li = document.createElement("li");
    li.className = "theme-row";
    li.tabIndex = 0;
    const label = document.createElement("span");
    label.className = "theme-row-name";
    label.textContent = row.theme.name;
    li.appendChild(label);
    li.appendChild(renderSwatches(row.theme));
    const select = () => {
      candidate = row.theme;
      for (const other of list.querySelectorAll(".theme-row")) {
        other.classList.toggle("selected", other === li);
      }
      applyTheme(candidate);
    };
    li.addEventListener("click", select);
    li.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        select();
      }
    });
    li.addEventListener("dblclick", () => {
      select();
      finish(true);
    });
    if (themeId(row.theme) === themeId(persisted)) {
      li.classList.add("selected");
    }
    list.appendChild(li);
  }

  const finish = (save: boolean) => {
    if (save) {
      options.settings.theme = themeId(candidate);
      saveSettings(options.settings);
      options.onThemeChanged(options.settings.theme);
    } else {
      applyTheme(persisted);
    }
    dlg.close();
  };

  // Named handler assigned via the property: a later open replaces the
  // previous one instead of stacking listeners.
  const onClose = () => {
    // safety net: if closed without a button (Esc), revert the preview
    if (options.settings.theme !== themeId(candidate)) applyTheme(persisted);
  };
  document.getElementById("btnThemeOk")!.onclick = () => finish(true);
  document.getElementById("btnThemeCancel")!.onclick = () => finish(false);
  dlg.onclose = onClose;
  dlg.showModal();
}
