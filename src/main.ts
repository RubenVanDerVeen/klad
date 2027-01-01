import "katex/dist/katex.min.css";
import { open as openDialog, save as saveDialog } from "@tauri-apps/plugin-dialog";
import { getCurrentWindow } from "@tauri-apps/api/window";
import type { CheckMenuItem } from "@tauri-apps/api/menu";
import { gotoLine, openSearchPanel } from "@codemirror/search";
import { EditorView } from "@codemirror/view";
import { askSave, showError } from "./dialogs";
import { initAssistantPanel } from "./ai/panel";
import { openAiSettingsDialog } from "./ai/settingsDialog";
import { DocMeta, fileName, newDoc, windowTitle } from "./document";
import { createEditor, DocKind, flashLine, getText, setLanguage, setText, setWrap } from "./editor";
import {
  compileTypst,
  getStartupFile,
  listDir,
  listenOpenFile,
  readFile,
  saveFile,
  type JumpTarget,
} from "./fileio";
import { createToolRuntime } from "./ai/runtime";
import { MenuActions, MenuHandles, setupMenu, syncRecentFolders } from "./menu";
import { openPackagesDialog } from "./packages";
import { clearSession, loadSession, saveSession, Session, toSession } from "./session";
import { clampFontSize, clampZoom, loadSettings, saveSettings, Settings } from "./settings";
import { flashStatus, initStatusBar, setCursor, setEncoding, setEol, setZoomDisplay } from "./statusbar";
import {
  initPreviewInteractions,
  initPreviewZoom,
  isPreviewVisible,
  jumpToPreview,
  renderPreviewNow,
  setPreviewBaseDir,
  setPreviewKind,
  setPreviewVisible,
  setTypstProjectProvider,
  TypstProject,
  updatePreview,
} from "./preview";
import { loadRecentFolders, recordRecentFolder, removeRecentFolder } from "./recents";
import { posToUtf8, utf8ToPos } from "./textpos";
import { initTree, renderTreeRoot, clearTree, setSelectedPath } from "./tree";
import { applyUiLayout, getUiLayout, initPanelSplitters, loadUiLayout, saveUiLayout } from "./uilayout";
import { collectOverrides, clearWorkspace, loadWorkspace, OverrideEntry, saveWorkspace } from "./workspace";
import {
  closeTab,
  findTabByPath,
  genId,
  newCollection,
  nextTab,
  openTab,
  prevTab,
  switchTab,
  TabCollection,
  TabState,
} from "./tabs";
import { initTabBar, renderTabs, TabView } from "./tabbar";
import { hideWelcome, initWelcome, showWelcome } from "./welcome";
import { dirName } from "./images";
import {
  applyTheme as applyThemeData,
  isBuiltinId,
  loadCustomThemes,
  resolveTheme,
} from "./themes";
import { openThemeDialog } from "./themeDialog";

const FILTERS = [
  { name: "Text files", extensions: ["txt", "md", "markdown", "log", "ini", "cfg", "typ", "typst", "csv"] },
  { name: "All files", extensions: ["*"] },
];

const appWindow = getCurrentWindow();
const settings: Settings = loadSettings();

interface RuntimeTab extends TabState {
  view: EditorView;
}

let coll: TabCollection = newCollection();
let runtime: RuntimeTab[] = [];
let meta: DocMeta = newDoc(); // alias of activeTab().meta; rebound on switch
let workspaceRoot: string | null = null;

function currentTypstProject(): TypstProject {
  const active = runtime.find((t) => t.id === coll.activeId);
  const path = active?.meta.path ?? null;
  // ponytail: gate root on active path — preview.ts gates its error bar's
  // file prefix on lastCompileRoot, so workspace + untitled active must look
  // detached (Rust falls back anyway, but a non-null root would leak a
  // misleading `main.typ:` prefix on the error bar).
  const root = path && workspaceRoot ? workspaceRoot : null;
  const entries: OverrideEntry[] = runtime.map((t) => ({
    path: t.meta.path,
    dirty: t.meta.dirty,
    text: getText(t.view),
  }));
  const overrides = root ? collectOverrides(entries, root, path ?? undefined) : {};
  return { path, root, overrides };
}

function refreshTypstProvider(): void {
  setTypstProjectProvider(workspaceRoot ? currentTypstProject : null);
}

async function applyWorkspaceRoot(dir: string): Promise<void> {
  workspaceRoot = dir;
  saveWorkspace(dir);
  document.getElementById("sidebar")?.removeAttribute("hidden");
  menuHandles?.sidebarItem.setChecked(true);
  const s = getUiLayout();
  s.sidebarHidden = false;
  applyUiLayout(s);
  await renderTreeRoot(dir);
  refreshTypstProvider();
}

async function openFolder(): Promise<void> {
  const dir = await openDialog({ directory: true, multiple: false });
  if (typeof dir !== "string") return;
  await applyWorkspaceRoot(dir);
  await syncRecents(recordRecentFolder(dir));
}

async function switchToRecentFolder(dir: string): Promise<void> {
  try {
    await listDir(dir); // still exists?
  } catch {
    await syncRecents(removeRecentFolder(dir));
    flashStatus(`Folder no longer exists: ${dir}`);
    return;
  }
  if (dir === workspaceRoot) return;
  await applyWorkspaceRoot(dir);
  await syncRecents(recordRecentFolder(dir));
}

async function syncRecents(folders: string[]): Promise<void> {
  if (!menuHandles) return;
  await syncRecentFolders(menuHandles.recentsMenu, folders, (dir) =>
    void switchToRecentFolder(dir),
  );
}

function closeFolder(): void {
  workspaceRoot = null;
  clearWorkspace();
  clearTree();
  document.getElementById("sidebar")?.setAttribute("hidden", "");
  const s = getUiLayout();
  s.sidebarHidden = true;
  applyUiLayout(s);
  menuHandles?.sidebarItem.setChecked(false);
  refreshTypstProvider();
}

function activeTab(): RuntimeTab | undefined {
  return runtime.find((t) => t.id === coll.activeId);
}

function toTabViews(): TabView[] {
  return runtime.map((t) => ({
    id: t.id,
    label: fileName(t.meta),
    dirty: t.meta.dirty,
    active: t.id === coll.activeId,
  }));
}

function paintTabBar(): void {
  renderTabs(toTabViews());
}

function applyEditorStyle(): void {
  const root = document.documentElement.style;
  root.setProperty("--editor-font-family", settings.fontFamily);
  root.setProperty("--editor-font-size", `${(settings.fontSize * settings.zoom) / 100}px`);
}
applyEditorStyle();

async function applyStoredTheme(): Promise<void> {
  const customs = isBuiltinId(settings.theme) ? [] : await loadCustomThemes();
  applyThemeData(resolveTheme(settings.theme, customs));
}

// Built-in themes resolve without I/O, so the very first paint already carries
// the stored palette. Custom themes need a file read and land in boot.
if (isBuiltinId(settings.theme)) applyThemeData(resolveTheme(settings.theme, []));

initStatusBar({
  onEncodingChange: (encLabel) => {
    meta.encoding = encLabel;
    meta.dirty = true;
    void refreshTitle();
    paintTabBar();
  },
  onEolChange: (eol) => {
    meta.eol = eol;
    meta.dirty = true;
    void refreshTitle();
    paintTabBar();
  },
});
initWelcome({
  onNew: () => void doNew(),
  onOpen: () => void doOpen(),
  onOpenFolder: () => void openFolder(),
  onOpenRecentFolder: (dir) => void switchToRecentFolder(dir),
});
setZoomDisplay(settings.zoom);
setEncoding(meta.encoding);
setEol(meta.eol);

function setZoom(z: number): void {
  settings.zoom = clampZoom(z);
  applyEditorStyle();
  setZoomDisplay(settings.zoom);
  saveSettings(settings);
}

function openFontDialog(): void {
  const dlg = document.getElementById("fontDialog") as HTMLDialogElement;
  const family = document.getElementById("fontFamilySel") as HTMLSelectElement;
  const size = document.getElementById("fontSizeInput") as HTMLInputElement;
  family.value = settings.fontFamily;
  size.value = String(settings.fontSize);
  dlg.showModal();
  document.getElementById("btnFontOk")!.onclick = () => {
    settings.fontFamily = family.value;
    settings.fontSize = clampFontSize(Number(size.value) || 14);
    applyEditorStyle();
    saveSettings(settings);
    dlg.close();
    activeTab()?.view.focus();
  };
  document.getElementById("btnFontCancel")!.onclick = () => dlg.close();
}

function createTab(initialText: string, initialMeta: DocMeta): RuntimeTab {
  const id = genId();
  const owner: RuntimeTab = {
    id,
    meta: initialMeta,
    view: undefined as unknown as EditorView, // assigned below
  };
  const view = createEditor(
    document.getElementById("editor")!,
    () => {
      // onDocChanged: mutate the owning tab's meta, not the singleton.
      if (!owner.meta.dirty) {
        owner.meta.dirty = true;
        if (owner.id === coll.activeId) {
          void refreshTitle();
          paintTabBar();
        }
      }
      if (owner.id === coll.activeId) {
        const text = getText(owner.view);
        // edit origin: the preview follows the cursor after the recompile
        updatePreview(
          text,
          "edit",
          posToUtf8(text, owner.view.state.selection.main.head),
        );
      }
    },
    (line, col) => {
      if (owner.id === coll.activeId) setCursor(line, col);
    },
    settings.wrap,
    docKind(initialMeta),
  );
  owner.view = view;
  setText(view, initialText);
  // Non-active tabs are hidden until switched to. New tabs become active below.
  view.dom.setAttribute("hidden", "");
  return owner;
}

// Wheel-zoom: attached to #editor (capture phase so it sees events from any tab's scroller)
document.getElementById("editor")!.addEventListener(
  "wheel",
  (e) => {
    if (!e.ctrlKey) return;
    e.preventDefault();
    setZoom(settings.zoom + (e.deltaY < 0 ? 10 : -10));
  },
  { passive: false },
);

// Preview zoom: Ctrl+wheel + top bar controls over the Typst preview pane.
initPreviewZoom();

// Preview click-to-jump: clicking rendered text jumps to the source.
initPreviewInteractions({ onJumpToCode: jumpToCodeTarget });

async function refreshTitle(): Promise<void> {
  await appWindow.setTitle(windowTitle(meta));
}

function isMarkdown(m: DocMeta): boolean {
  return /\.(md|markdown)$/i.test(m.path ?? "");
}

function isTypst(m: DocMeta): boolean {
  return /\.(typ|typst)$/i.test(m.path ?? "");
}

function isCsv(m: DocMeta): boolean {
  return /\.csv$/i.test(m.path ?? "");
}

// Editor language kind for a document (same values as the preview kinds).
function docKind(m: DocMeta): DocKind {
  return isMarkdown(m) ? "md" : isTypst(m) ? "typ" : isCsv(m) ? "csv" : "none";
}

function applyPreviewMode(): void {
  const t = activeTab();
  if (!t) return; // no active tab (welcome state): nothing to preview
  const kind: "md" | "typ" | "csv" | null = isMarkdown(meta) ? "md" : isTypst(meta) ? "typ" : isCsv(meta) ? "csv" : null;
  setPreviewVisible(kind !== null);
  // setPreviewKind must run before renderPreviewNow so the sync 'md' branch
  // dispatches correctly. For 'typ' the kind is read inside the async branch.
  setPreviewKind(kind ?? "md");
  setPreviewBaseDir(meta.path ? dirName(meta.path) : null);
  setLanguage(t.view, kind ?? "none");
  refreshTypstProvider();
  if (kind) renderPreviewNow(getText(t.view));
  void menuHandles?.previewItem.setChecked(kind !== null);
}

function showOnly(view: EditorView): void {
  for (const t of runtime) {
    if (t.view === view) t.view.dom.removeAttribute("hidden");
    else t.view.dom.setAttribute("hidden", "");
  }
}

// --- jumps (render <-> code) ----------------------------------------------

function placeCursorAtByte(view: EditorView, byte: number): void {
  const pos = utf8ToPos(getText(view), byte);
  view.dispatch({ selection: { anchor: pos }, scrollIntoView: true });
  flashLine(view, view.state.doc.lineAt(pos).number);
  view.focus();
}

/** Preview click landed on a source position: put the cursor there. */
function jumpToCodeTarget(t: JumpTarget): void {
  const active = activeTab();
  if (!active) return; // preview clicks cannot happen without a tab; defensive
  if (t.file === null) {
    placeCursorAtByte(active.view, t.byte);
    return;
  }
  const root = currentTypstProject().root;
  if (!root) return; // import outside any resolvable root: silent no-op
  const rel = t.file.replace(/^\/+/, "");
  const abs = `${root}/${rel}`;
  const open = runtime.find(
    (tb) => tb.meta.path === abs || tb.meta.path?.endsWith(`/${rel}`),
  );
  if (open) {
    switchToTab(open.id);
    placeCursorAtByte(open.view, t.byte);
    return;
  }
  void openPath(abs, true).then((tab) => {
    if (tab) placeCursorAtByte(tab.view, t.byte);
  });
}

/** Ctrl+J / menu: scroll the preview to the cursor's rendered position. */
function jumpToPreviewFromCursor(): void {
  if (!isPreviewVisible()) return;
  if (docKind(meta) !== "typ") return;
  const view = activeTab()?.view;
  if (!view) return;
  void jumpToPreview(posToUtf8(getText(view), view.state.selection.main.head));
}

function switchToTab(id: string): void {
  if (coll.activeId === id) return;
  const t = runtime.find((x) => x.id === id);
  if (!t) return;
  coll = switchTab(coll, id);
  meta = t.meta;
  setSelectedPath(meta.path);
  showOnly(t.view);
  setEncoding(meta.encoding);
  setEol(meta.eol);
  void refreshTitle();
  applyPreviewMode();
  t.view.focus();
  paintTabBar();
  scheduleSessionSave();
}

/** Zero tabs open: show the welcome page and neutralize the per-tab chrome. */
function enterWelcomeState(): void {
  showWelcome();
  setPreviewVisible(false);
  menuHandles?.previewItem.setChecked(false);
  // Reset the statusbar to fresh-boot values; a blank "" label would append a
  // stray <option> to the #sb-encoding dropdown (statusbar appends unknown labels).
  const fresh = newDoc();
  setEncoding(fresh.encoding);
  setEol(fresh.eol);
  setCursor(0, 0);
  clearSession();
  void appWindow.setTitle("Klad");
  paintTabBar();
}

function appendAndActivate(tab: RuntimeTab): void {
  hideWelcome();
  runtime.push(tab);
  coll = openTab(coll, tab);
  meta = tab.meta;
  setSelectedPath(meta.path);
  showOnly(tab.view);
  setEncoding(meta.encoding);
  setEol(meta.eol);
  void refreshTitle();
  applyPreviewMode();
  tab.view.focus();
  paintTabBar();
  scheduleSessionSave();
}

let sessionSaveTimer: ReturnType<typeof setTimeout> | undefined;
function scheduleSessionSave(): void {
  if (sessionSaveTimer) clearTimeout(sessionSaveTimer);
  sessionSaveTimer = setTimeout(persistSessionNow, 250);
}

function persistSessionNow(): void {
  if (sessionSaveTimer) {
    clearTimeout(sessionSaveTimer);
    sessionSaveTimer = undefined;
  }
  // Sync unsavedText on ALL dirty tabs so the snapshot captures their latest content.
  for (const t of runtime) {
    if (t.meta.dirty) {
      t.unsavedText = getText(t.view);
    } else {
      t.unsavedText = undefined;
    }
  }
  saveSession(toSession(coll));
}

async function closeTabById(id: string): Promise<void> {
  const t = runtime.find((x) => x.id === id);
  if (!t) return;
  // If dirty, show the tab and prompt.
  if (t.meta.dirty && coll.activeId !== id) {
    switchToTab(id);
  }
  if (t.meta.dirty) {
    const choice = await askSave(fileName(t.meta));
    if (choice === "cancel") return;
    if (choice === "save") {
      // Temporarily make this the active tab so doSave/activeTab() target it.
      // doSave reads activeTab(), so we must activate before saving.
      if (coll.activeId !== id) switchToTab(id);
      await doSave();
      if (t.meta.dirty) return; // save was cancelled in Save As
    }
    // "discard" falls through
  }
  // Tear down the view and remove from runtime + coll.
  t.view.destroy();
  runtime = runtime.filter((x) => x.id !== id);
  coll = closeTab(coll, id);
  if (coll.tabs.length === 0) {
    enterWelcomeState();
    return;
  }
  // Re-bind meta to whatever is now active.
  const newActive = activeTab();
  if (!newActive) return; // unreachable after the zero-tabs branch; defensive
  meta = newActive.meta;
  setSelectedPath(meta.path);
  showOnly(newActive.view);
  setEncoding(meta.encoding);
  setEol(meta.eol);
  void refreshTitle();
  applyPreviewMode();
  newActive.view.focus();
  paintTabBar();
  scheduleSessionSave();
}

async function doNew(): Promise<void> {
  appendAndActivate(createTab("", newDoc()));
}

async function openPath(path: string, quiet = false): Promise<RuntimeTab | null> {
  const existing = findTabByPath(coll, path);
  if (existing) {
    switchToTab(existing.id);
    return runtime.find((t) => t.id === existing.id) ?? null;
  }
  try {
    const doc = await readFile(path);
    const tab = createTab(doc.text, {
      path,
      encoding: doc.encoding,
      eol: doc.eol as DocMeta["eol"],
      dirty: false,
    });
    appendAndActivate(tab);
    return tab;
  } catch (e) {
    // quiet: a jump into an unresolvable import is a silent no-op
    if (!quiet) showError(`Could not open file:\n${e}`);
    return null;
  }
}

async function doOpen(): Promise<void> {
  const path = await openDialog({ multiple: false, filters: FILTERS });
  if (typeof path === "string") await openPath(path);
}

async function doSave(): Promise<string | null> {
  const t = activeTab();
  if (!t) return "no file is open"; // no note open (welcome state)
  if (!t.meta.path) {
    await doSaveAs();
    return null; // Save As is a manual-only flow; AI edits always carry a path
  }
  try {
    await saveFile(t.meta.path, getText(t.view), t.meta.encoding, t.meta.eol);
    t.meta.dirty = false;
    void refreshTitle();
    paintTabBar();
    scheduleSessionSave();
    return null;
  } catch (e) {
    showError(`Could not save file:\n${e}`);
    return `could not save the file: ${e instanceof Error ? e.message : String(e)}`;
  }
}

async function doSaveAs(): Promise<void> {
  const t = activeTab();
  if (!t) return; // no note open (welcome state)
  const path = await saveDialog({
    defaultPath: t.meta.path ?? `${fileName(t.meta)}.txt`,
    filters: FILTERS,
  });
  if (!path) return;
  try {
    await saveFile(path, getText(t.view), t.meta.encoding, t.meta.eol);
    t.meta.path = path;
    setSelectedPath(t.meta.path);
    t.meta.dirty = false;
    void refreshTitle();
    applyPreviewMode();
    paintTabBar();
    scheduleSessionSave();
  } catch (e) {
    showError(`Could not save file:\n${e}`);
  }
}

async function applyFileEdit(edit: { path: string; oldText: string; newText: string; isNewFile: boolean }): Promise<string | null> {
  if (edit.isNewFile) {
    // RuntimeTab (not TabState): the tab's EditorView lives here.
    const rt = runtime.find((t) => t.meta.path === edit.path);
    if (rt) {
      switchToTab(rt.id);
      setText(rt.view, edit.newText); // programmatic annotation keeps this undo-able
    } else {
      // createTab applies initialText via setText (main.ts:234-273)
      appendAndActivate(createTab(edit.newText, { path: edit.path, encoding: "UTF-8", eol: "LF", dirty: true }));
    }
    return await doSave(); // null = saved, string = why not; the tab stays dirty on failure
  }
  const tab = await openPath(edit.path); // opens or focuses the tab (main.ts:495-516)
  if (!tab) return "could not open the file (an error was shown)";
  const cur = getText(tab.view);
  const i = cur.indexOf(edit.oldText);
  if (i === -1) return "file changed on disk: old_text no longer present"; // file drifted since validation
  const next = cur.slice(0, i) + edit.newText + cur.slice(i + edit.oldText.length);
  setText(tab.view, next); // programmatic annotation keeps this undo-able
  return await doSave(); // save immediately so compile_typst reflects the edit
}

/**
 * Compile the open Typst project for the AI: the active tab when it is a Typst
 * file, else the first open Typst tab. Mirrors currentTypstProject() but
 * targets a Typst tab even when another file is active.
 */
async function compileTypstProjectForAi(): Promise<{ errors: { message: string; line?: number | null; file?: string | null }[]; pages: number }> {
  const typTabs = runtime.filter((t) => t.meta.path !== null && /\.(typ|typst)$/i.test(t.meta.path));
  const active = runtime.find((t) => t.id === coll.activeId);
  const target = active && typTabs.some((t) => t.id === active.id) ? active : typTabs[0];
  if (!target || target.meta.path === null) {
    return { errors: [{ message: "no Typst file is open" }], pages: 0 };
  }
  const path = target.meta.path;
  const root = workspaceRoot;
  const entries: OverrideEntry[] = runtime.map((t) => ({
    path: t.meta.path,
    dirty: t.meta.dirty,
    text: getText(t.view),
  }));
  const overrides = root ? collectOverrides(entries, root, path) : {};
  try {
    const res = await compileTypst(getText(target.view), path, root, overrides);
    return { errors: res.errors, pages: res.pages.length };
  } catch (e) {
    return { errors: [{ message: e instanceof Error ? e.message : String(e) }], pages: 0 };
  }
}

const toolRuntime = createToolRuntime({
  applyEdit: applyFileEdit,
  compileProject: compileTypstProjectForAi,
});

let menuHandles: MenuHandles | undefined;

// The panel must exist before setupMenu: the actions object closes over it.
const assistantPanel = initAssistantPanel({
  settings,
  runtime: toolRuntime,
  workspaceRoot: () => workspaceRoot,
  openPaths: () => coll.tabs.map((t) => t.meta.path).filter((p): p is string => p !== null),
  activePath: () => activeTab()?.meta.path ?? null,
  onOpenSettings: () => openAiSettingsDialog(settings),
  onClosePanel: () => {
    assistantPanel.setVisible(false);
    menuHandles?.assistantItem.setChecked(false);
  },
});

const menuActions: MenuActions = {
  newFile: () => void doNew(),
  openFile: () => void doOpen(),
  saveFile: () => void doSave(),
  saveFileAs: () => void doSaveAs(),
  print: () => window.print(),
  exit: () => void appWindow.close(),
  find: () => {
    const t = activeTab();
    if (t) openSearchPanel(t.view);
  },
  replace: () => {
    const t = activeTab();
    if (t) openSearchPanel(t.view);
  },
  goToLine: () => {
    const t = activeTab();
    if (t) gotoLine(t.view);
  },
  setWrap: (on) => {
    settings.wrap = on;
    for (const t of runtime) setWrap(t.view, on);
    saveSettings(settings);
  },
  zoomIn: () => setZoom(settings.zoom + 10),
  zoomOut: () => setZoom(settings.zoom - 10),
  zoomReset: () => setZoom(100),
  jumpToPreview: () => jumpToPreviewFromCursor(),
  chooseFont: () => openFontDialog(),
  chooseAiSettings: () => openAiSettingsDialog(settings),
  togglePreview: (on) => {
    const t = activeTab();
    if (!t) {
      // No note open: there is nothing to preview. Keep the pane hidden
      // and revert the checkmark the menu already flipped.
      void menuHandles?.previewItem.setChecked(false);
      return;
    }
    setPreviewVisible(on);
    if (on) renderPreviewNow(getText(t.view));
  },
  toggleSidebar: (on) => {
    const s = getUiLayout();
    s.sidebarHidden = !on;
    saveUiLayout(s);
    applyUiLayout(s);
  },
  toggleAssistant: (on) => {
    assistantPanel.setVisible(on);
  },
  chooseTheme: () => {
    void openThemeDialog({
      settings,
      onThemeChanged: () => activeTab()?.view.focus(),
    });
  },
  closeTab: () => {
    const id = coll.activeId;
    if (id) void closeTabById(id);
  },
  onOpenFolder: () => void openFolder(),
  onCloseFolder: () => closeFolder(),
  nextTab: () => {
    const next = nextTab(coll);
    if (next.activeId && next.activeId !== coll.activeId) switchToTab(next.activeId);
  },
  prevTab: () => {
    const prev = prevTab(coll);
    if (prev.activeId && prev.activeId !== coll.activeId) switchToTab(prev.activeId);
  },
  managePackages: () =>
    openPackagesDialog({
      onPackagesChanged: () => {
        const t = activeTab();
        if (isPreviewVisible() && t) renderPreviewNow(getText(t.view));
      },
    }),
};
try {
  menuHandles = await setupMenu(menuActions, settings.wrap);
  await syncRecents(loadRecentFolders());
} catch (e) {
  console.error("menu setup failed:", e);
}

void appWindow.onCloseRequested(async (event) => {
  event.preventDefault();
  // Hot exit: silently stash every dirty buffer to localStorage and close.
  // Edits are restored dirty on next launch (restoreSessionOrNew), so the user
  // can save or discard then. Disk is never written here — save_file runs only
  // on explicit Save/Save As. Per-tab close (closeTabById) still prompts.
  persistSessionNow();
  await appWindow.destroy();
});

initTabBar({
  onSwitch: (id) => switchToTab(id),
  onClose: (id) => void closeTabById(id),
  onNew: () => void doNew(),
});

initTree({ onOpen: openPath, listDir });

// ponytail: mirrors the CheckMenuItem menu path. The menu action reads the check
// state after Tauri flipped it; on the reroute path we flip it ourselves, so the
// menu checkmark stays in sync with the pane it drives.
async function rerouteCheckItem(
  item: CheckMenuItem | undefined,
  act: (on: boolean) => void,
): Promise<void> {
  if (!item) return;
  const on = !(await item.isChecked());
  await item.setChecked(on);
  act(on);
}

// WebView2 (Windows) swallows a fixed set of "browser shortcuts" — Ctrl+N/O/S/Shift+S,
// Ctrl+W and Ctrl+Shift+A/M/L — before the Tauri menu accelerator can see them. The
// accelerator is unreachable from app code for these keys, but the keydown still fires
// on window, so we reroute them here to the same fns the menu uses. On Linux (WebKitGTK)
// the accelerator handles them and this is a no-op duplicate, neutralized by preventDefault.
window.addEventListener("keydown", (e) => {
  const ctrl = e.ctrlKey || e.metaKey;
  if (!ctrl) return;
  const key = e.key.toLowerCase();
  if (key === "w") {
    e.preventDefault();
    const id = coll.activeId;
    if (id) void closeTabById(id);
  } else if (key === "tab") {
    e.preventDefault();
    const target = e.shiftKey ? prevTab(coll) : nextTab(coll);
    if (target.activeId && target.activeId !== coll.activeId) switchToTab(target.activeId);
  } else if (key === "n") {
    e.preventDefault();
    void doNew();
  } else if (key === "o") {
    e.preventDefault();
    void (e.shiftKey ? openFolder() : doOpen());
  } else if (key === "s") {
    e.preventDefault();
    void (e.shiftKey ? doSaveAs() : doSave());
  } else if (key === "j") {
    e.preventDefault();
    jumpToPreviewFromCursor();
  } else if (key === "m" && e.shiftKey) {
    e.preventDefault();
    void rerouteCheckItem(menuHandles?.previewItem, (on) => menuActions.togglePreview(on));
  } else if (key === "a" && e.shiftKey) {
    e.preventDefault();
    void rerouteCheckItem(menuHandles?.assistantItem, (on) => menuActions.toggleAssistant(on));
  } else if (key === "l" && e.shiftKey) {
    e.preventDefault();
    menuActions.chooseTheme();
  }
});

void (async () => {
  // Register the single-instance listener BEFORE the first await: a forwarded
  // file can arrive during the getStartupFile() IPC roundtrip or during
  // restoreSessionOrNew(), and openPath's dedup (findTabByPath) makes either
  // arrival safe. Fire-and-forget the registration Promise.
  void listenOpenFile((p) => void openPath(p));

  const startupFile = await getStartupFile();
  // Resolve the stored theme before restoreSessionOrNew() creates the first
  // editor, so no editor is ever painted with the wrong palette.
  await applyStoredTheme();
  // Always restore the saved session (untitled notes + previously opened files),
  // then open the OS-provided startup file alongside it. openPath dedups by path,
  // so if the startup file is already in the session it just switches to it.
  // See docs/artifacts/features/restore-on-launch/2026-08-02-restore-on-launch-design.md
  // (supersedes the old tabs-§8 "skip restore on file arg" rule).
  await restoreSessionOrNew();
  const stored = loadWorkspace();
  if (stored) {
    try {
      await listDir(stored.root); // dir still exists?
      workspaceRoot = stored.root;
      await renderTreeRoot(stored.root);
      refreshTypstProvider();
    } catch {
      clearWorkspace(); // moved/deleted: forget it silently
    }
  }
  const ui = loadUiLayout();
  applyUiLayout({ ...ui, sidebarHidden: !workspaceRoot ? true : ui.sidebarHidden });
  initPanelSplitters();
  menuHandles?.sidebarItem.setChecked(!getUiLayout().sidebarHidden);
  if (startupFile) {
    await openPath(startupFile);
  }
})();

async function restoreSessionOrNew(): Promise<void> {
  const session = loadSession();
  if (!session) {
    enterWelcomeState();
    return;
  }
  for (const entry of session.entries) {
    if (entry.path && entry.text !== undefined) {
      // Dirty named buffer: restore the user's unsaved edits (do NOT re-read disk).
      // Dedup like openPath: a forwarded single-instance file for the same path
      // may arrive during restore; switch to the existing tab instead of duping.
      // ponytail: stale-buffer ceiling -- if the file changed on disk since this
      // snapshot, the stale buffer wins. Upgrade to an mtime comparison if that bites.
      const existing = findTabByPath(coll, entry.path);
      if (existing) {
        switchToTab(existing.id);
      } else {
        const m: DocMeta = {
          path: entry.path,
          encoding: entry.encoding,
          eol: entry.eol,
          dirty: true,
        };
        appendAndActivate(createTab(entry.text, m));
      }
    } else if (entry.path) {
      // Clean named file: re-read from disk (picks up external edits). Dedup applies.
      await openPath(entry.path);
    } else {
      // Untitled dirty buffer: restore text from the session blob.
      const m: DocMeta = {
        path: null,
        encoding: entry.encoding,
        eol: entry.eol,
        dirty: true, // still unsaved
      };
      appendAndActivate(createTab(entry.text ?? "", m));
    }
  }
  if (coll.tabs.length === 0) {
    // Every restored file failed to open: no tabs, so the welcome state.
    enterWelcomeState();
    return;
  }
  // Activate the tab the user had active (clamped index).
  const targetId = coll.tabs[session.activeIndex]?.id;
  if (targetId && targetId !== coll.activeId) {
    switchToTab(targetId);
  }
  // Cancel the debounce from N switchToTab/appendAndActivate calls and persist now,
  // so the startup snapshot reflects what's actually on screen (not whatever the 250ms
  // timer would have captured if it fired later).
  persistSessionNow();
}
