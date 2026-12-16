import { open as openDialog, save as saveDialog } from "@tauri-apps/plugin-dialog";
import { Settings, saveSettings } from "./settings";
import {
  BUILTIN_THEMES,
  applyTheme,
  isBuiltinId,
  isReservedName,
  loadCustomThemes,
  parseThemeFile,
  resolveTheme,
  serializeTheme,
  slugifyThemeName,
  themeId,
} from "./themes";
import type { ColorKey, Theme } from "./themes";
import { deleteFile, readFile, saveFile, themesDir } from "./fileio";
import { confirmBox, showError } from "./dialogs";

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

export const HUMAN_LABELS: Record<string, string> = {
  "bg": "Background",
  "panel-bg": "Panel background",
  "fg": "Text",
  "fg-muted": "Muted text",
  "border": "Border",
  "accent": "Accent",
  "hover-bg": "Hover background",
  "code-bg": "Code background",
  "heading-border": "Heading border",
  "gutter-bg": "Gutter background",
  "gutter-fg": "Gutter text",
  "gutter-active-bg": "Active gutter background",
  "gutter-active-fg": "Active gutter text",
  "caret": "Caret",
  "selection-bg": "Selection",
  "tok-keyword": "Keyword",
  "tok-string": "String",
  "tok-number": "Number",
  "tok-function": "Function name",
  "tok-interpolated": "Interpolated",
  "tok-escape": "Escape",
  "tok-comment": "Comment",
  "tok-mono": "Monospace",
  "err-bg": "Error background",
  "err-border": "Error border",
  "err-fg": "Error text",
};

const EDITOR_FIELDSETS: Array<{ el: string; keys: readonly ColorKey[] }> = [
  {
    el: "themeColorsBase",
    keys: [
      "bg", "panel-bg", "fg", "fg-muted", "border", "accent", "hover-bg",
      "code-bg", "heading-border",
    ],
  },
  {
    el: "themeColorsEditor",
    keys: [
      "gutter-bg", "gutter-fg", "gutter-active-bg", "gutter-active-fg",
      "caret", "selection-bg",
    ],
  },
  {
    el: "themeColorsSyntax",
    keys: [
      "tok-keyword", "tok-string", "tok-number", "tok-function",
      "tok-interpolated", "tok-escape", "tok-comment", "tok-mono",
    ],
  },
  {
    el: "themeColorsErrors",
    keys: ["err-bg", "err-border", "err-fg"],
  },
];

/** Path of a theme file inside the themes dir. */
function themePath(dir: string, slug: string): string {
  return `${dir}/${slug}.json`;
}

export function buildThemeRows(
  customs: Theme[],
): Array<{ theme: Theme; custom: boolean }> {
  const rows = BUILTIN_THEMES.map((theme) => ({ theme, custom: false }));
  const sorted = [...customs].sort((a, b) => a.name.localeCompare(b.name));
  return [...rows, ...sorted.map((theme) => ({ theme, custom: true }))];
}

/**
 * Validation for the editor name field. `ownSlug` is the slug of the theme
 * being edited (null for a new theme), so renaming a theme to its own name
 * is not reported as a duplicate.
 */
export function editorNameErrors(
  name: string,
  otherThemes: Theme[],
  ownSlug?: string,
): string[] {
  const errors: string[] = [];
  const trimmed = name.trim();
  if (trimmed.length === 0 || trimmed.length > 60) {
    errors.push("name must be 1-60 characters");
    return errors;
  }
  if (isReservedName(trimmed)) {
    errors.push(`"${trimmed}" is a built-in theme name`);
  }
  const slug = slugifyThemeName(trimmed);
  if (
    slug !== ownSlug &&
    otherThemes.some((t) => slugifyThemeName(t.name) === slug)
  ) {
    errors.push(`a theme named "${trimmed}" already exists`);
  }
  return errors;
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

interface EditorOptions {
  seed: Theme;
  /** the custom theme being edited, or null for a new theme */
  original: Theme | null;
  /** all other custom themes (for duplicate-name checks) */
  others: Theme[];
  onSaved(theme: Theme): void;
  onCancelled(): void;
}

function openThemeEditor(opts: EditorOptions): void {
  const dlg = document.getElementById("themeEditorDialog") as HTMLDialogElement;
  const title = document.getElementById("themeEditorTitle")!;
  const nameInput = document.getElementById("themeNameInput") as HTMLInputElement;
  const appearanceSel = document.getElementById(
    "themeAppearanceSel",
  ) as HTMLSelectElement;
  const candidate: Theme = {
    name: opts.seed.name,
    appearance: opts.seed.appearance,
    colors: { ...opts.seed.colors },
  };

  title.textContent = opts.original ? `Edit "${opts.original.name}"` : "New Theme";
  nameInput.value = candidate.name;
  appearanceSel.value = candidate.appearance;
  for (const fs of EDITOR_FIELDSETS) {
    const fieldset = document.getElementById(fs.el)!;
    fieldset.replaceChildren();
    for (const key of fs.keys) {
      const input = document.createElement("input");
      input.type = "color";
      input.value = candidate.colors[key];
      input.oninput = () => {
        candidate.colors[key] = input.value;
        applyTheme(candidate);
      };
      const label = document.createElement("label");
      label.textContent = `${HUMAN_LABELS[key]} `;
      label.appendChild(input);
      fieldset.appendChild(label);
    }
  }
  // Property assignment (not addEventListener): the inputs are reused across
  // opens, so a stacked listener would write into a stale candidate.
  nameInput.oninput = () => {
    candidate.name = nameInput.value;
  };
  appearanceSel.onchange = () => {
    candidate.appearance = appearanceSel.value as Theme["appearance"];
    applyTheme(candidate);
  };

  const save = async () => {
    const errors = editorNameErrors(
      candidate.name,
      opts.others,
      opts.original ? themeId(opts.original) : undefined,
    );
    if (errors.length > 0) {
      showError(`Invalid theme name: ${errors.join("\n")}`);
      return;
    }
    try {
      const dir = await themesDir();
      const path = themePath(dir, slugifyThemeName(candidate.name));
      await saveFile(path, serializeTheme(candidate), "UTF-8", "LF");
      if (opts.original && themeId(opts.original) !== slugifyThemeName(candidate.name)) {
        await deleteFile(themePath(dir, themeId(opts.original)));
      }
      opts.onSaved(candidate);
      dlg.close();
    } catch (e) {
      showError(`Could not save theme: ${String(e)}`);
    }
  };

  const cancel = () => {
    opts.onCancelled();
    dlg.close();
  };

  document.getElementById("btnThemeEditorSave")!.onclick = () => void save();
  document.getElementById("btnThemeEditorCancel")!.onclick = cancel;
  // Esc behaves like Cancel: the live preview is reverted.
  dlg.oncancel = (e) => {
    e.preventDefault();
    cancel();
  };
  dlg.showModal();
}

export async function openThemeDialog(options: ThemeDialogOptions): Promise<void> {
  const dlg = document.getElementById("themeDialog") as HTMLDialogElement;
  const list = document.getElementById("themeList") as HTMLUListElement;

  let customs: Theme[] = [];
  let persisted: Theme = BUILTIN_THEMES[0];
  let candidate: Theme = persisted;
  let selectedCustom = false;
  let finished = false;

  const setActionState = () => {
    for (const id of ["btnThemeEdit", "btnThemeExport", "btnThemeDelete"]) {
      (document.getElementById(id) as HTMLButtonElement).disabled = !selectedCustom;
    }
  };

  const select = (row: { theme: Theme; custom: boolean }, li: HTMLElement) => {
    candidate = row.theme;
    selectedCustom = row.custom;
    for (const other of list.querySelectorAll(".theme-row")) {
      (other as HTMLElement).classList.toggle("selected", other === li);
    }
    setActionState();
    applyTheme(candidate);
  };

  const renderList = () => {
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
      li.addEventListener("click", () => select(row, li));
      li.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          select(row, li);
        }
      });
      li.addEventListener("dblclick", () => {
        select(row, li);
        finish(true);
      });
      if (themeId(row.theme) === themeId(candidate)) {
        li.classList.add("selected");
        selectedCustom = row.custom;
      }
      list.appendChild(li);
    }
    setActionState();
  };

  const finish = (save: boolean) => {
    if (save) {
      options.settings.theme = themeId(candidate);
      saveSettings(options.settings);
      finished = true;
      options.onThemeChanged(options.settings.theme);
    } else {
      applyTheme(persisted);
    }
    dlg.close();
  };

  const refresh = async () => {
    customs = await loadCustomThemes();
    persisted = resolveTheme(options.settings.theme, customs);
    const stillThere = buildThemeRows(customs).find(
      (r) => themeId(r.theme) === themeId(candidate),
    );
    if (stillThere) {
      candidate = stillThere.theme;
      selectedCustom = stillThere.custom;
    } else {
      // candidate was deleted (or renamed away): fall back
      candidate = persisted;
      selectedCustom = false;
      if (themeId(persisted) !== options.settings.theme) {
        // the persisted theme itself is gone: persist the fallback
        options.settings.theme = themeId(persisted);
        saveSettings(options.settings);
        options.onThemeChanged(options.settings.theme);
      }
      applyTheme(persisted);
    }
    renderList();
  };

  customs = await loadCustomThemes();
  persisted = resolveTheme(options.settings.theme, customs);
  candidate = persisted;
  selectedCustom = !isBuiltinId(options.settings.theme);
  renderList();

  document.getElementById("btnThemeNew")!.onclick = () => {
    openThemeEditor({
      seed: { ...candidate, name: "New Theme", colors: { ...candidate.colors } },
      original: null,
      others: customs,
      onSaved: (theme) => {
        options.settings.theme = themeId(theme);
        saveSettings(options.settings);
        candidate = theme;
        persisted = theme;
        void refresh();
      },
      onCancelled: () => applyTheme(candidate),
    });
  };
  document.getElementById("btnThemeEdit")!.onclick = () => {
    if (!selectedCustom) return;
    openThemeEditor({
      seed: { ...candidate, colors: { ...candidate.colors } },
      original: candidate,
      others: customs.filter((t) => themeId(t) !== themeId(candidate)),
      onSaved: (theme) => {
        options.settings.theme = themeId(theme);
        saveSettings(options.settings);
        candidate = theme;
        persisted = theme;
        void refresh();
      },
      onCancelled: () => applyTheme(candidate),
    });
  };
  document.getElementById("btnThemeExport")!.onclick = async () => {
    if (!selectedCustom) return;
    const path = await saveDialog({ defaultPath: `${themeId(candidate)}.json` });
    if (!path) return;
    try {
      await saveFile(path, serializeTheme(candidate), "UTF-8", "LF");
    } catch (e) {
      showError(`Could not export theme: ${String(e)}`);
    }
  };
  document.getElementById("btnThemeImport")!.onclick = async () => {
    const picked = await openDialog({
      filters: [{ name: "Theme files", extensions: ["json"] }],
      multiple: false,
    });
    const path = typeof picked === "string" ? picked : undefined;
    if (!path) return;
    try {
      const doc = await readFile(path);
      const result = parseThemeFile(doc.text);
      if (!result.ok) {
        showError(`Invalid theme file: ${result.errors.join("\n")}`);
        return;
      }
      if (isReservedName(result.theme.name)) {
        showError(`Invalid theme name: "${result.theme.name}" is a built-in theme name`);
        return;
      }
      if (customs.some((t) => themeId(t) === themeId(result.theme))) {
        showError(`Theme exists: a theme named "${result.theme.name}" already exists`);
        return;
      }
      const dir = await themesDir();
      const target = themePath(dir, slugifyThemeName(result.theme.name));
      await saveFile(target, serializeTheme(result.theme), "UTF-8", "LF");
      await refresh();
    } catch (e) {
      showError(`Could not import theme: ${String(e)}`);
    }
  };
  document.getElementById("btnThemeDelete")!.onclick = async () => {
    if (!selectedCustom) return;
    const confirmed = await confirmBox(`Delete theme "${candidate.name}"?`);
    if (!confirmed) return;
    try {
      const dir = await themesDir();
      await deleteFile(themePath(dir, themeId(candidate)));
      await refresh();
    } catch (e) {
      showError(`Could not delete theme: ${String(e)}`);
    }
  };

  document.getElementById("btnThemeOk")!.onclick = () => finish(true);
  document.getElementById("btnThemeCancel")!.onclick = () => finish(false);
  // Named handler assigned via the property: a later open replaces the
  // previous one instead of stacking listeners.
  dlg.onclose = () => {
    // safety net: if closed without a button (Esc), revert the preview
    if (!finished && options.settings.theme !== themeId(candidate)) {
      applyTheme(persisted);
    }
  };
  dlg.showModal();
}
