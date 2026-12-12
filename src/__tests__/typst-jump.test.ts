// @vitest-environment jsdom
import { describe, it, expect, beforeEach, vi } from "vitest";

const invokeMock = vi.hoisted(() => vi.fn());
vi.mock("@tauri-apps/api/core", () => ({
  invoke: (cmd: string, args: unknown) => invokeMock(cmd, args),
}));

import {
  applyTypstResultForTest,
  initPreviewInteractions,
  flashPreviewMarker,
  renderTypstForTest,
} from "../preview";

const result = {
  pages: ['<svg viewBox="0 0 595 842" width="595pt" height="842pt"></svg>'],
  errors: [],
  gen: 7,
  page_sizes: [{ width: 595, height: 842 }],
};

beforeEach(() => {
  document.body.innerHTML = '<div id="preview"></div>';
  invokeMock.mockReset();
});

describe("click-to-jump math", () => {
  it("converts click fractions into pt coordinates and invokes the command", async () => {
    const onJumpToCode = vi.fn();
    initPreviewInteractions({ onJumpToCode });
    applyTypstResultForTest(result);
    const svg = document.querySelector("#preview svg") as SVGSVGElement;
    vi.spyOn(svg, "getBoundingClientRect").mockReturnValue({
      left: 0,
      top: 0,
      width: 595,
      height: 842,
      right: 595,
      bottom: 842,
    } as DOMRect);
    invokeMock.mockResolvedValueOnce({ file: null, byte: 12 });
    svg.dispatchEvent(new MouseEvent("click", { clientX: 297.5, clientY: 421, bubbles: true }));
    await vi.waitFor(() => expect(onJumpToCode).toHaveBeenCalled());
    expect(invokeMock).toHaveBeenCalledWith("typst_jump_from_click", {
      gen: 7,
      page: 1,
      x: 297.5,
      y: 421,
    });
    expect(onJumpToCode).toHaveBeenCalledWith({ file: null, byte: 12 });
  });

  it("ignores clicks on the zoom bar and error bar", () => {
    const onJumpToCode = vi.fn();
    initPreviewInteractions({ onJumpToCode });
    applyTypstResultForTest(result);
    const bar = document.createElement("div");
    bar.className = "typst-zoom";
    document.querySelector("#preview")!.appendChild(bar);
    bar.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    expect(invokeMock).not.toHaveBeenCalled();
  });

  it("no-ops when the jump target is null (whitespace/link)", async () => {
    const onJumpToCode = vi.fn();
    initPreviewInteractions({ onJumpToCode });
    applyTypstResultForTest(result);
    const svg = document.querySelector("#preview svg") as SVGSVGElement;
    vi.spyOn(svg, "getBoundingClientRect").mockReturnValue({
      left: 0,
      top: 0,
      width: 595,
      height: 842,
      right: 595,
      bottom: 842,
    } as DOMRect);
    invokeMock.mockResolvedValueOnce(null);
    svg.dispatchEvent(new MouseEvent("click", { clientX: 10, clientY: 10, bubbles: true }));
    await vi.waitFor(() => expect(invokeMock).toHaveBeenCalled());
    expect(onJumpToCode).not.toHaveBeenCalled();
  });
});

describe("scroll decoupling and preservation", () => {
  it("applyTypstResult preserves the pane scroll position", () => {
    const pane = document.querySelector("#preview") as HTMLElement;
    pane.scrollTop = 200;
    applyTypstResultForTest(result);
    expect(pane.scrollTop).toBe(200);
  });
});

describe("jump marker", () => {
  it("places a marker inside the page and removes it after 600ms", () => {
    vi.useFakeTimers();
    const scrollIntoViewSpy = vi.fn();
    const original = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = scrollIntoViewSpy;
    applyTypstResultForTest(result);
    const page = document.querySelector(".typst-page") as HTMLElement;
    const svg = page.querySelector("svg") as SVGSVGElement;
    Object.defineProperty(svg, "clientWidth", { value: 595 });
    Object.defineProperty(svg, "clientHeight", { value: 842 });
    flashPreviewMarker(0, 297.5, 421, "center");
    const marker = page.querySelector(".typst-jump-marker") as HTMLElement;
    expect(marker).not.toBeNull();
    expect(marker.style.left).toBe("297.5px");
    expect(scrollIntoViewSpy).toHaveBeenCalledWith({ block: "center", inline: "center" });
    vi.advanceTimersByTime(700);
    expect(page.querySelector(".typst-jump-marker")).toBeNull();
    Element.prototype.scrollIntoView = original;
    vi.useRealTimers();
  });
});

describe("edit follow", () => {
  it("queries the cursor position after an edit-origin render but not otherwise", async () => {
    initPreviewInteractions({ onJumpToCode: vi.fn() });
    invokeMock.mockImplementation((cmd: string) => {
      if (cmd === "compile_typst") return Promise.resolve(result);
      if (cmd === "typst_jump_from_cursor") return Promise.resolve([{ page: 1, x: 10, y: 10 }]);
      return Promise.resolve(null);
    });
    await renderTypstForTest("edit", 42); // edit-origin render with cursor byte 42
    expect(invokeMock).toHaveBeenCalledWith("typst_jump_from_cursor", { gen: 7, byte: 42 });
    invokeMock.mockClear();
    invokeMock.mockImplementation((cmd: string) => {
      if (cmd === "compile_typst") return Promise.resolve(result);
      return Promise.resolve(null);
    });
    await renderTypstForTest("other", 42);
    expect(invokeMock).not.toHaveBeenCalledWith("typst_jump_from_cursor", expect.anything());
  });
});
