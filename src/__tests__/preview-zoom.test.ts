// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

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

// The SVG carries the page size in pt, 1pt = 96/72 px.
const PAGE_W = 595.28 * (96 / 72);
const PAGE_H = 841.89 * (96 / 72);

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

/** Collect the animation frames instead of running them, so a zoom tick is
 *  applied at a chosen point in the test. */
let frames: FrameRequestCallback[] = [];

function stubFrames(): void {
  frames = [];
  vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => {
    frames.push(cb);
    return frames.length;
  });
}

function flushFrames(): void {
  const pending = frames;
  frames = [];
  for (const cb of pending) cb(0);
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
    localStorage.clear();
    vi.mocked(invoke).mockReset();
    setPreviewKind("typ");
    setPreviewVisible(true);
    vi.useFakeTimers();
    stubFrames();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("nests the pages in a scaled layer inside .typst-doc", async () => {
    vi.mocked(invoke).mockResolvedValue({ ...result, pages: ["<svg/>", "<svg/>"] });
    renderPreviewNow("#typst");
    await vi.waitFor(() => {
      expect(document.querySelector("#preview .typst-doc")).not.toBeNull();
    });
    const doc = document.querySelector<HTMLElement>("#preview > .typst-doc")!;
    const sizer = doc.querySelector<HTMLElement>(".typst-pages")!;
    const layer = sizer.querySelector<HTMLElement>(".typst-layer")!;
    expect(Array.from(layer.children).map((c) => c.className)).toEqual([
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
    flushFrames(); // the wheel zoom lands on the next animation frame
    expect(label.textContent).toBe("120%");
  });

  it("scales the page layer with a transform, not the CSS zoom property", async () => {
    vi.mocked(invoke).mockResolvedValue(result);
    renderPreviewNow("#typst");
    await vi.waitFor(() => {
      expect(document.querySelector("#preview .typst-zoom")).not.toBeNull();
    });
    initPreviewZoom();
    const layer = document.querySelector<HTMLElement>("#preview .typst-layer")!;
    const sizer = document.querySelector<HTMLElement>("#preview .typst-pages")!;
    const pages = Array.from(document.querySelectorAll<HTMLElement>("#preview .typst-page"));
    expect(pages.length).toBe(1);
    expect(pages[0]!.style.getPropertyValue("zoom")).toBe(""); // no per-page zoom

    // fit width without a measured pane (jsdom has no layout) -> 100%
    expect(layer.style.transform).toBe("scale(1)");
    expect(parseFloat(sizer.style.width)).toBeCloseTo(PAGE_W, 1);
    expect(parseFloat(sizer.style.height)).toBeCloseTo(PAGE_H, 1);

    document.querySelectorAll<HTMLButtonElement>("#preview .typst-zoom button")[1]!.click(); // +
    expect(layer.style.transform).toBe("scale(1.1)");
    expect(parseFloat(sizer.style.width)).toBeCloseTo(PAGE_W * 1.1, 1);
    expect(parseFloat(sizer.style.height)).toBeCloseTo(PAGE_H * 1.1, 1);
  });

  it("applies at most one zoom per animation frame", async () => {
    vi.mocked(invoke).mockResolvedValue(result);
    renderPreviewNow("#typst");
    await vi.waitFor(() => {
      expect(document.querySelector("#preview .typst-zoom")).not.toBeNull();
    });
    initPreviewZoom();
    const preview = document.querySelector<HTMLElement>("#preview")!;
    const label = preview.querySelector<HTMLElement>(".typst-zoom-label")!;
    for (let i = 0; i < 3; i++) {
      preview.dispatchEvent(
        new WheelEvent("wheel", { ctrlKey: true, deltaY: -100, bubbles: true, cancelable: true }),
      );
    }
    expect(label.textContent).toBe("Fit"); // nothing applied before the frame
    flushFrames();
    expect(label.textContent).toBe("130%"); // the ticks land in one frame
  });

  it("persists the zoom on a trailing debounce", async () => {
    vi.mocked(invoke).mockResolvedValue(result);
    renderPreviewNow("#typst");
    await vi.waitFor(() => {
      expect(document.querySelector("#preview .typst-zoom")).not.toBeNull();
    });
    initPreviewZoom();
    const plus = document.querySelectorAll<HTMLButtonElement>("#preview .typst-zoom button")[1]!;
    plus.click();
    plus.click();
    expect(localStorage.getItem("klad-settings")).toBeNull(); // not written per tick
    vi.advanceTimersByTime(300);
    const saved = JSON.parse(localStorage.getItem("klad-settings")!);
    expect(saved.previewZoom).toBe(120);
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

describe("fit width on resize", () => {
  let resizeCallback: (() => void) | null = null;

  class FakeResizeObserver {
    constructor(cb: () => void) {
      resizeCallback = cb;
    }
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  }

  beforeEach(() => {
    document.body.innerHTML = '<div id="preview"></div>';
    localStorage.clear();
    vi.mocked(invoke).mockReset();
    setPreviewKind("typ");
    setPreviewVisible(true);
    vi.useFakeTimers();
    vi.stubGlobal("ResizeObserver", FakeResizeObserver);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  async function renderTypst(): Promise<void> {
    vi.mocked(invoke).mockResolvedValue(result);
    renderPreviewNow("#typst");
    await vi.waitFor(() => {
      expect(document.querySelector("#preview .typst-doc")).not.toBeNull();
    });
    initPreviewZoom();
  }

  it("recomputes the fit scale when the doc width changes", async () => {
    await renderTypst();
    const doc = document.querySelector<HTMLElement>("#preview .typst-doc")!;
    Object.defineProperty(doc, "clientWidth", { value: 400, configurable: true });
    resizeCallback!(); // the observer fires
    const layer = document.querySelector<HTMLElement>("#preview .typst-layer")!;
    const sizer = document.querySelector<HTMLElement>("#preview .typst-pages")!;
    const fit = (400 - 32) / PAGE_W;
    expect(parseFloat(layer.style.transform.replace("scale(", ""))).toBeCloseTo(fit, 4);
    expect(parseFloat(sizer.style.width)).toBeCloseTo(400 - 32, 1);
  });

  it("does not rewrite the zoom when the fit width is unchanged", async () => {
    await renderTypst();
    const doc = document.querySelector<HTMLElement>("#preview .typst-doc")!;
    Object.defineProperty(doc, "clientWidth", { value: 400, configurable: true });
    const sizer = document.querySelector<HTMLElement>("#preview .typst-pages")!;
    let writes = 0;
    const observer = new MutationObserver((records) => {
      writes += records.length;
    });
    observer.observe(sizer, { attributes: true, attributeFilter: ["style"] });
    resizeCallback!();
    await Promise.resolve();
    const afterFirst = writes;
    expect(afterFirst).toBeGreaterThan(0);
    resizeCallback!(); // same fit width: no write, so the observer converges
    await Promise.resolve();
    expect(writes).toBe(afterFirst);
  });
});
