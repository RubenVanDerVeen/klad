// @vitest-environment jsdom
import { describe, it, expect, beforeEach, vi } from "vitest";
import { initWelcome, showWelcome, hideWelcome } from "../welcome";

// Mirrors the static markup in index.html.
const SKELETON = `
  <div id="welcome" hidden>
    <div class="welcome-card">
      <h1>Welcome to Klad</h1>
      <p class="welcome-sub">Create or open a note to get started.</p>
      <div class="welcome-actions">
        <button class="btn primary" id="welcome-new" type="button">New Note</button>
        <button class="btn" id="welcome-open" type="button">Open File</button>
        <button class="btn" id="welcome-open-folder" type="button">Open Folder</button>
      </div>
      <h2 class="welcome-recents-title">Recent folders</h2>
      <div id="welcome-recents"></div>
    </div>
  </div>
`;

function seedRecents(folders: string[]): void {
  localStorage.setItem("klad-recent-folders", JSON.stringify({ folders }));
}

beforeEach(() => {
  localStorage.clear();
  document.body.innerHTML = SKELETON;
});

describe("visibility", () => {
  it("starts hidden", () => {
    expect(document.getElementById("welcome")?.hasAttribute("hidden")).toBe(true);
  });
  it("showWelcome unhides the element", () => {
    showWelcome();
    expect(document.getElementById("welcome")?.hasAttribute("hidden")).toBe(false);
  });
  it("hideWelcome re-hides the element", () => {
    showWelcome();
    hideWelcome();
    expect(document.getElementById("welcome")?.hasAttribute("hidden")).toBe(true);
  });
  it("is a no-op when the element is missing", () => {
    document.body.innerHTML = "";
    expect(() => {
      showWelcome();
      hideWelcome();
    }).not.toThrow();
  });
});

describe("recent folders list", () => {
  it("renders one row per folder with basename and full path", () => {
    seedRecents(["/home/ruben/notes", "/tmp/scratch"]);
    showWelcome();
    const rows = document.querySelectorAll(".welcome-recent-row");
    expect(rows.length).toBe(2);
    expect(rows[0].querySelector(".welcome-recent-name")?.textContent).toBe("notes");
    expect(rows[0].querySelector(".welcome-recent-path")?.textContent).toBe("/home/ruben/notes");
  });
  it("re-renders on every showWelcome", () => {
    seedRecents(["/a"]);
    showWelcome();
    seedRecents(["/a", "/b"]);
    showWelcome();
    expect(document.querySelectorAll(".welcome-recent-row").length).toBe(2);
  });
  it("shows an empty-state line when there are no folders", () => {
    showWelcome();
    const list = document.getElementById("welcome-recents")!;
    expect(list.querySelector(".welcome-empty")?.textContent).toBe("No recent folders");
    expect(list.querySelectorAll(".welcome-recent-row").length).toBe(0);
  });
});

describe("hooks", () => {
  it("fires onNew / onOpen / onOpenFolder from the action buttons", () => {
    const hooks = {
      onNew: vi.fn(),
      onOpen: vi.fn(),
      onOpenFolder: vi.fn(),
      onOpenRecentFolder: vi.fn(),
    };
    initWelcome(hooks);
    document.getElementById("welcome-new")!.click();
    document.getElementById("welcome-open")!.click();
    document.getElementById("welcome-open-folder")!.click();
    expect(hooks.onNew).toHaveBeenCalledTimes(1);
    expect(hooks.onOpen).toHaveBeenCalledTimes(1);
    expect(hooks.onOpenFolder).toHaveBeenCalledTimes(1);
  });
  it("fires onOpenRecentFolder with the folder path", () => {
    const onOpenRecentFolder = vi.fn();
    initWelcome({
      onNew() {},
      onOpen() {},
      onOpenFolder() {},
      onOpenRecentFolder,
    });
    seedRecents(["/home/ruben/notes"]);
    showWelcome();
    document.querySelector<HTMLButtonElement>(".welcome-recent-row")!.click();
    expect(onOpenRecentFolder).toHaveBeenCalledWith("/home/ruben/notes");
  });
});
