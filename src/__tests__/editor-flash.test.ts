// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from "vitest";
import { EditorView } from "@codemirror/view";
import { flashLine, flashField } from "../editor";

afterEach(() => {
  document.body.innerHTML = "";
  vi.useRealTimers();
});

describe("flashLine", () => {
  it("adds a flash class and removes it after 800ms", () => {
    vi.useFakeTimers();
    const view = new EditorView({
      parent: document.body,
      doc: "a\nb\nc",
      extensions: [flashField],
    });
    flashLine(view, 2);
    expect(document.querySelector(".cm-flash-line")).not.toBeNull();
    vi.advanceTimersByTime(900);
    expect(document.querySelector(".cm-flash-line")).toBeNull();
    view.destroy();
  });
});
