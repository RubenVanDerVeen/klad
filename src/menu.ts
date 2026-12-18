import {
  CheckMenuItem,
  Menu,
  MenuItem,
  PredefinedMenuItem,
  Submenu,
} from "@tauri-apps/api/menu";

export interface MenuActions {
  newFile(): void;
  openFile(): void;
  saveFile(): void;
  saveFileAs(): void;
  print(): void;
  exit(): void;
  find(): void;
  replace(): void;
  goToLine(): void;
  setWrap(on: boolean): void;
  zoomIn(): void;
  zoomOut(): void;
  zoomReset(): void;
  jumpToPreview(): void;
  chooseFont(): void;
  chooseAiSettings(): void;
  togglePreview(on: boolean): void;
  toggleSidebar(on: boolean): void;
  toggleAssistant(on: boolean): void;
  chooseTheme(): void;
  closeTab(): void;
  nextTab(): void;
  prevTab(): void;
  onOpenFolder(): void;
  onCloseFolder(): void;
  managePackages(): void;
}

export interface MenuHandles {
  wrapItem: CheckMenuItem;
  previewItem: CheckMenuItem;
  sidebarItem: CheckMenuItem;
  assistantItem: CheckMenuItem;
  recentsMenu: Submenu;
}

export async function setupMenu(
  actions: MenuActions,
  initialWrap: boolean,
): Promise<MenuHandles> {
  const recentsMenu = await Submenu.new({ text: "Recent Folders", items: [] });
  const fileMenu = await Submenu.new({
    text: "File",
    items: [
      await MenuItem.new({ id: "new", text: "New", accelerator: "CmdOrCtrl+N", action: actions.newFile }),
      await MenuItem.new({ id: "open", text: "Open…", accelerator: "CmdOrCtrl+O", action: actions.openFile }),
      await MenuItem.new({ id: "openFolder", text: "Open Folder…", accelerator: "CmdOrCtrl+Shift+O", action: actions.onOpenFolder }),
      await MenuItem.new({ id: "closeFolder", text: "Close Folder", action: actions.onCloseFolder }),
      recentsMenu,
      await MenuItem.new({ id: "packages", text: "Typst packages…", action: actions.managePackages }),
      await MenuItem.new({ id: "save", text: "Save", accelerator: "CmdOrCtrl+S", action: actions.saveFile }),
      await MenuItem.new({ id: "saveAs", text: "Save As…", accelerator: "CmdOrCtrl+Shift+S", action: actions.saveFileAs }),
      await PredefinedMenuItem.new({ item: "Separator" }),
      await MenuItem.new({ id: "print", text: "Print…", accelerator: "CmdOrCtrl+P", action: actions.print }),
      await PredefinedMenuItem.new({ item: "Separator" }),
      await MenuItem.new({ id: "closeTab", text: "Close Tab", accelerator: "CmdOrCtrl+W", action: actions.closeTab }),
      await MenuItem.new({ id: "exit", text: "Exit", action: actions.exit }),
    ],
  });

  const editMenu = await Submenu.new({
    text: "Edit",
    items: [
      await PredefinedMenuItem.new({ item: "Undo" }),
      await PredefinedMenuItem.new({ item: "Redo" }),
      await PredefinedMenuItem.new({ item: "Separator" }),
      await PredefinedMenuItem.new({ item: "Cut" }),
      await PredefinedMenuItem.new({ item: "Copy" }),
      await PredefinedMenuItem.new({ item: "Paste" }),
      await PredefinedMenuItem.new({ item: "SelectAll" }),
      await PredefinedMenuItem.new({ item: "Separator" }),
      await MenuItem.new({ id: "find", text: "Find…", accelerator: "CmdOrCtrl+F", action: actions.find }),
      await MenuItem.new({ id: "replace", text: "Replace…", accelerator: "CmdOrCtrl+H", action: actions.replace }),
      await MenuItem.new({ id: "goto", text: "Go to Line…", accelerator: "CmdOrCtrl+G", action: actions.goToLine }),
    ],
  });

  let wrapItem: CheckMenuItem | undefined;
  wrapItem = await CheckMenuItem.new({
    id: "wrap",
    text: "Word Wrap",
    checked: initialWrap,
    action: async () => actions.setWrap(await wrapItem!.isChecked()),
  });

  const previewItem = await CheckMenuItem.new({
    id: "mdPreview",
    text: "Markdown Preview",
    accelerator: "CmdOrCtrl+Shift+M",
    checked: false,
    // ponytail: relies on Tauri flipping CheckMenuItem state before invoking the action
    action: async () => actions.togglePreview(await previewItem.isChecked()),
  });

  const sidebarItem = await CheckMenuItem.new({
    id: "toggleSidebar",
    text: "Toggle Sidebar",
    checked: true,
    // ponytail: relies on Tauri flipping CheckMenuItem state before invoking the action
    action: async () => actions.toggleSidebar(await sidebarItem.isChecked()),
  });

  const assistantItem = await CheckMenuItem.new({
    id: "aiAssistant",
    text: "AI Assistant",
    accelerator: "CmdOrCtrl+Shift+A",
    checked: false,
    // ponytail: relies on Tauri flipping CheckMenuItem state before invoking the action
    action: async () => actions.toggleAssistant(await assistantItem.isChecked()),
  });

  const themeItem = await MenuItem.new({
    id: "theme",
    text: "Theme…",
    accelerator: "CmdOrCtrl+Shift+L",
    action: actions.chooseTheme,
  });

  const viewMenu = await Submenu.new({
    text: "View",
    items: [
      wrapItem,
      await PredefinedMenuItem.new({ item: "Separator" }),
      await MenuItem.new({ id: "zoomIn", text: "Zoom In", accelerator: "CmdOrCtrl+=", action: actions.zoomIn }),
      await MenuItem.new({ id: "zoomOut", text: "Zoom Out", accelerator: "CmdOrCtrl+-", action: actions.zoomOut }),
      await MenuItem.new({ id: "zoomReset", text: "Restore Default Zoom", accelerator: "CmdOrCtrl+0", action: actions.zoomReset }),
      await MenuItem.new({ id: "jumpToPreview", text: "Jump to Preview", accelerator: "CmdOrCtrl+J", action: actions.jumpToPreview }),
      await PredefinedMenuItem.new({ item: "Separator" }),
      themeItem,
      sidebarItem,
      previewItem,
      assistantItem,
    ],
  });

  const formatMenu = await Submenu.new({
    text: "Format",
    items: [
      await MenuItem.new({ id: "font", text: "Font…", action: actions.chooseFont }),
      await MenuItem.new({ id: "aiSettings", text: "AI Settings…", action: actions.chooseAiSettings }),
    ],
  });

  const tabsMenu = await Submenu.new({
    text: "Tabs",
    items: [
      await MenuItem.new({ id: "nextTab", text: "Next Tab", accelerator: "CmdOrCtrl+Tab", action: actions.nextTab }),
      await MenuItem.new({ id: "prevTab", text: "Previous Tab", accelerator: "CmdOrCtrl+Shift+Tab", action: actions.prevTab }),
    ],
  });

  const menu = await Menu.new({ items: [fileMenu, editMenu, viewMenu, tabsMenu, formatMenu] });
  await menu.setAsAppMenu();
  return { wrapItem, previewItem, sidebarItem, assistantItem, recentsMenu };
}

/**
 * Rebuild the items of a Recent Folders submenu from `folders`.
 * Empty list shows a single disabled placeholder. Item actions call
 * onPick(dir); they are baked at construction, hence the full rebuild.
 */
export async function syncRecentFolders(
  sub: Submenu,
  folders: string[],
  onPick: (dir: string) => void,
): Promise<void> {
  for (const item of await sub.items()) {
    await sub.remove(item);
  }
  if (folders.length === 0) {
    await sub.append(await MenuItem.new({ text: "No recent folders", enabled: false }));
    return;
  }
  for (const dir of folders) {
    await sub.append(await MenuItem.new({ text: dir, action: () => onPick(dir) }));
  }
}
