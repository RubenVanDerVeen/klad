// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@tauri-apps/api/core", () => ({
  invoke: vi.fn(),
}));

import { invoke } from "@tauri-apps/api/core";
import {
  clampZoomPercent,
  computeFitScale,
  initPreviewInteractions,
  initPreviewZoom,
  renderPreviewNow,
  setPreviewKind,
  setPreviewVisible,
} from "../preview";

const result = {
  pages: ["<svg/>"],
  errors: [],
  gen: 3,
  page_sizes: [{ width: 595.28, height: 841.89 }],
};

/** jsdom has no PointerEvent: fake the pointer fields on a MouseEvent. */
function pointerEvent(
  type: string,
  init: { pointerId: number; clientX: number; clientY: number },
): Event {
  const ev = new MouseEvent(type, {
    bubbles: true,
    cancelable: true,
    clientX: init.clientX,
    clientY: init.clientY,
    button: 0,
  });
  Object.defineProperty(ev, "pointerId", { value: init.pointerId });
  Object.defineProperty(ev, "pointerType", { value: "mouse" });
  return ev;
}

describe("computeFitScale", () => {
  it("fits the widest page into the pane minus 32px padding", () => {
    const pages = [{ width: 595.28 }, { width: 595.28 }];
    expect(computeFitScale(800, pages)).toBeCloseTo(((800 - 32) / (595.28 * (96 / 72))) * 100, 1);
  });

  it("clamps to the 10..500 percent range", () => {
    expect(computeFitScale(40, [{ width: 595.28 }])).toBe(10);
    expect(computeFitScale(10000, [{ width: 100 }])).toBe(500);
  });

  it("returns 100 for empty page lists", () => {
    expect(computeFitScale(800, [])).toBe(100);
  });
});

describe("clampZoomPercent", () => {
  it("clamps into 10..500", () => {
    expect(clampZoomPercent(5)).toBe(10);
    expect(clampZoomPercent(732)).toBe(500);
    expect(clampZoomPercent(130)).toBe(130);
  });
});

describe("typst preview structure", () => {
  beforeEach(() => {
    document.body.innerHTML = '<div id="preview"></div>';
    vi.mocked(invoke).mockReset();
    setPreviewKind("typ");
    setPreviewVisible(true);
  });

  it("nests pages in .typst-doc and prepends the zoom bar first", async () => {
    vi.mocked(invoke).mockResolvedValue({ ...result, pages: ["<svg/>", "<svg/>"] });
    renderPreviewNow("#typst");
    await vi.waitFor(() => {
      expect(document.querySelector("#preview .typst-doc")).not.toBeNull();
    });
    const doc = document.querySelector<HTMLElement>("#preview > .typst-doc")!;
    expect(Array.from(doc.children).map((c) => c.className)).toEqual([
      "typst-page",
      "typst-page",
    ]);
    const preview = document.querySelector<HTMLElement>("#preview")!;
    expect(preview.firstElementChild?.classList.contains("typst-zoom")).toBe(true);
    expect(preview.lastElementChild?.classList.contains("typst-zoom")).toBe(false);
  });

  it("drops the typst-preview scope on a markdown render", async () => {
    vi.mocked(invoke).mockResolvedValue(result);
    renderPreviewNow("#typst");
    await vi.waitFor(() => {
      expect(document.querySelector("#preview .typst-doc")).not.toBeNull();
    });
    setPreviewKind("md");
    renderPreviewNow("# md");
    const preview = document.querySelector<HTMLElement>("#preview")!;
    expect(preview.classList.contains("typst-preview")).toBe(false);
  });

  it("keeps the pane hidden when the preview is toggled off after a typst render", async () => {
    vi.mocked(invoke).mockResolvedValue(result);
    renderPreviewNow("#typst");
    await vi.waitFor(() => {
      expect(document.querySelector("#preview .typst-doc")).not.toBeNull();
    });
    const preview = document.querySelector<HTMLElement>("#preview")!;
    expect(preview.classList.contains("typst-preview")).toBe(true);
    setPreviewVisible(false); // e.g. switching to a non-previewable tab
    expect(preview.hidden).toBe(true);
    expect(preview.hasAttribute("hidden")).toBe(true);
  });

  it("ignores ctrl+wheel over a markdown preview", async () => {
    vi.mocked(invoke).mockResolvedValue(result);
    renderPreviewNow("#typst");
    await vi.waitFor(() => {
      expect(document.querySelector("#preview .typst-zoom")).not.toBeNull();
    });
    initPreviewZoom(); // wires the wheel handler
    setPreviewKind("md");
    const preview = document.getElementById("preview")!;
    const label = preview.querySelector(".typst-zoom-label")!;
    expect(label.textContent).toBe("Fit");
    const ev = new WheelEvent("wheel", {
      ctrlKey: true,
      deltaY: -100,
      bubbles: true,
      cancelable: true,
    });
    preview.dispatchEvent(ev);
    expect(ev.defaultPrevented).toBe(false);
    expect(label.textContent).toBe("Fit");
  });

  it("zooms with the zoom bar controls and ctrl+wheel", async () => {
    vi.mocked(invoke).mockResolvedValue(result);
    renderPreviewNow("#typst");
    await vi.waitFor(() => {
      expect(document.querySelector("#preview .typst-zoom")).not.toBeNull();
    });
    initPreviewZoom(); // wires the wheel handler and reloads the persisted zoom
    const preview = document.querySelector<HTMLElement>("#preview")!;
    const bar = preview.querySelector<HTMLElement>(".typst-zoom")!;
    const label = bar.querySelector<HTMLElement>(".typst-zoom-label")!;
    const buttons = Array.from(bar.querySelectorAll("button"));
    expect(buttons.map((b) => b.textContent)).toEqual(["−", "+", "Fit"]);

    buttons[2]!.click(); // Fit
    expect(label.textContent).toBe("Fit");
    buttons[1]!.click(); // +
    expect(label.textContent).toBe("110%");

    const ev = new WheelEvent("wheel", { ctrlKey: true, deltaY: -100, bubbles: true, cancelable: true });
    preview.dispatchEvent(ev);
    expect(ev.defaultPrevented).toBe(true);
    expect(label.textContent).toBe("120%");
  });

  it("drag-pans the .typst-doc, not the pane", async () => {
    vi.mocked(invoke).mockResolvedValue(result);
    renderPreviewNow("#typst");
    await vi.waitFor(() => {
      expect(document.querySelector("#preview .typst-doc")).not.toBeNull();
    });
    initPreviewInteractions({ onJumpToCode: () => {} });
    const preview = document.querySelector<HTMLElement>("#preview")!;
    const doc = preview.querySelector<HTMLElement>(".typst-doc")!;
    preview.setPointerCapture = () => {}; // jsdom has no pointer capture
    doc.dispatchEvent(pointerEvent("pointerdown", { pointerId: 1, clientX: 100, clientY: 100 }));
    doc.dispatchEvent(pointerEvent("pointermove", { pointerId: 1, clientX: 80, clientY: 60 }));
    expect(doc.scrollLeft).toBe(20);
    expect(doc.scrollTop).toBe(40);
    expect(preview.scrollLeft).toBe(0);
    expect(preview.scrollTop).toBe(0);
    doc.dispatchEvent(pointerEvent("pointerup", { pointerId: 1, clientX: 80, clientY: 60 }));
  });
});
