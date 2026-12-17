import { basename } from "./document";
import { loadRecentFolders } from "./recents";

export interface WelcomeHooks {
  onNew(): void;
  onOpen(): void;
  onOpenFolder(): void;
  onOpenRecentFolder(dir: string): void;
}

let hooks: WelcomeHooks | undefined;

/** Wire the static #welcome markup (index.html) to main.ts actions. */
export function initWelcome(cb: WelcomeHooks): void {
  hooks = cb;
  document.getElementById("welcome-new")?.addEventListener("click", () => hooks?.onNew());
  document.getElementById("welcome-open")?.addEventListener("click", () => hooks?.onOpen());
  document.getElementById("welcome-open-folder")?.addEventListener("click", () => hooks?.onOpenFolder());
}

/** Unhide the welcome page and re-render the recent-folders list (the MRU may
 *  have changed since the last show). The editor pane hides itself via CSS. */
export function showWelcome(): void {
  renderRecents();
  document.getElementById("welcome")?.removeAttribute("hidden");
}

/** Hide the welcome page; #editor reappears via the
 *  #editor:has(+ #welcome:not([hidden])) CSS rule. */
export function hideWelcome(): void {
  document.getElementById("welcome")?.setAttribute("hidden", "");
}

function renderRecents(): void {
  const list = document.getElementById("welcome-recents");
  if (!list) return;
  list.replaceChildren();
  const folders = loadRecentFolders();
  if (folders.length === 0) {
    const empty = document.createElement("div");
    empty.className = "welcome-empty";
    empty.textContent = "No recent folders";
    list.append(empty);
    return;
  }
  for (const dir of folders) {
    const row = document.createElement("button");
    row.type = "button";
    row.className = "welcome-recent-row";
    const name = document.createElement("span");
    name.className = "welcome-recent-name";
    name.textContent = basename(dir);
    const path = document.createElement("span");
    path.className = "welcome-recent-path";
    path.textContent = dir;
    row.append(name, path);
    row.addEventListener("click", () => hooks?.onOpenRecentFolder(dir));
    list.append(row);
  }
}
