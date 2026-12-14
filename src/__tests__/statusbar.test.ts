// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { initStatusBar, flashStatus } from "../statusbar";

beforeEach(() => {
  document.body.innerHTML = '<div id="statusbar"></div>';
  initStatusBar({ onEncodingChange() {}, onEolChange() {} });
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("flashStatus", () => {
  it("sets the message text in #sb-msg", () => {
    flashStatus("Folder no longer exists: /gone");
    expect(document.getElementById("sb-msg")?.textContent).toBe(
      "Folder no longer exists: /gone",
    );
  });
  it("clears the message after 4 seconds", () => {
    flashStatus("note");
    vi.advanceTimersByTime(4000);
    expect(document.getElementById("sb-msg")?.textContent).toBe("");
  });
  it("resets the timer on a repeat call", () => {
    flashStatus("first");
    vi.advanceTimersByTime(3000);
    flashStatus("second");
    vi.advanceTimersByTime(3000); // 6s total, only 3s since the last call
    expect(document.getElementById("sb-msg")?.textContent).toBe("second");
    vi.advanceTimersByTime(1000);
    expect(document.getElementById("sb-msg")?.textContent).toBe("");
  });
  it("is a no-op when the slot is missing", () => {
    document.body.innerHTML = "";
    expect(() => flashStatus("x")).not.toThrow();
  });
});
