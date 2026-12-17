// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const invokeMock = vi.hoisted(() => vi.fn());
vi.mock("@tauri-apps/api/core", () => ({
  invoke: (cmd: string, args: unknown) => invokeMock(cmd, args),
  convertFileSrc: (path: string) => path,
}));

import {
  applyTypstResultForTest,
  lastRenderGenForTest,
  pickRender,
  setPreviewKind,
  setPreviewVisible,
  typstCompileArgs,
  updatePreview,
} from "../preview";
import type { TypstResult } from "../fileio";

// previewKindForPath stays local here (it mirrors src/main.ts's isMarkdown/isTypst
// derivation; main.ts doesn't export it). The contract under test is the
// extension-to-kind mapping itself.
function previewKindForPath(path: string | null): "md" | "typ" | "csv" | null {
  if (/\.(md|markdown)$/i.test(path ?? "")) return "md";
  if (/\.(typ|typst)$/i.test(path ?? "")) return "typ";
  if (/\.csv$/i.test(path ?? "")) return "csv";
  return null;
}

describe("typst render race guard", () => {
  it("applies when the token is still the latest", () => {
    expect(pickRender(5, 5)).toBe(true);
  });

  it("drops when a newer render has started", () => {
    expect(pickRender(5, 7)).toBe(false);
  });

  it("drops when interleaved out of order (slow then fast)", () => {
    // Simulate: token 1 starts (slow), token 2 starts+finishes fast (latest=2),
    // then token 1's result arrives — must drop.
    expect(pickRender(1, 2)).toBe(false);
  });
});

describe("previewKindForPath", () => {
  it("detects markdown", () => {
    expect(previewKindForPath("foo.md")).toBe("md");
    expect(previewKindForPath("foo.markdown")).toBe("md");
    expect(previewKindForPath("foo.MD")).toBe("md"); // case-insensitive
  });

  it("detects typst", () => {
    expect(previewKindForPath("foo.typ")).toBe("typ");
    expect(previewKindForPath("foo.typst")).toBe("typ");
    expect(previewKindForPath("foo.TYP")).toBe("typ"); // case-insensitive
  });

  it("returns null for non-previewable files", () => {
    expect(previewKindForPath("foo.txt")).toBeNull();
    expect(previewKindForPath("foo.log")).toBeNull();
    expect(previewKindForPath(null)).toBeNull();
    expect(previewKindForPath("")).toBeNull();
  });

  it("does not confuse .typst with other dotfiles", () => {
    // .typst.bak is not a typst file — extension must be exactly .typ or .typst
    expect(previewKindForPath("foo.typst.bak")).toBeNull();
  });

  it("routes .csv to the csv kind", () => {
    expect(previewKindForPath("data.csv")).toBe("csv");
    expect(previewKindForPath("DATA.CSV")).toBe("csv");
  });

  it("does not treat .csv-in-name as csv", () => {
    expect(previewKindForPath("backup.csv.bak")).toBe(null);
  });
});

describe("typstCompileArgs", () => {
  it("legacy args when no project", () => {
    expect(typstCompileArgs("body", null)).toEqual(["body", null, null, {}]);
  });
  it("full args from provider snapshot", () => {
    expect(typstCompileArgs("body", { path: "/r/m.typ", root: "/r", overrides: { "lib.typ": "x" } }))
      .toEqual(["body", "/r/m.typ", "/r", { "lib.typ": "x" }]);
    expect(typstCompileArgs("body", { path: null, root: null, overrides: {} }))
      .toEqual(["body", null, null, {}]);
  });
});

function typstResult(pages: string[], gen: number): TypstResult {
  return {
    pages,
    errors: [],
    gen,
    page_sizes: pages.map(() => ({ width: 595, height: 842 })),
  };
}

describe("typst preview apply path", () => {
  beforeEach(() => {
    // an empty pane: every apply starts from a rebuild, whatever the cache holds
    document.body.innerHTML = '<div id="preview"></div>';
  });

  it("leaves the DOM alone when the compiled pages are identical", () => {
    const pages = ['<svg id="p1"></svg>', '<svg id="p2"></svg>'];
    applyTypstResultForTest(typstResult(pages, 1));
    const before = Array.from(document.querySelectorAll<HTMLElement>("#preview .typst-page"));
    const html = before.map((el) => el.innerHTML);
    applyTypstResultForTest(typstResult([...pages], 2));
    const after = Array.from(document.querySelectorAll<HTMLElement>("#preview .typst-page"));
    expect(after.length).toBe(2);
    expect(after[0]).toBe(before[0]); // same node: no rebuild, no re-parse
    expect(after[1]).toBe(before[1]);
    expect(after.map((el) => el.innerHTML)).toEqual(html);
    expect(lastRenderGenForTest()).toBe(2); // the jump path keys on the new gen
  });

  it("patches only the changed page when the page count stays the same", () => {
    const p1 = '<svg id="p1"></svg>';
    const p2 = '<svg id="p2"></svg>';
    applyTypstResultForTest(typstResult([p1, p2], 1));
    const before = Array.from(document.querySelectorAll<HTMLElement>("#preview .typst-page"));
    applyTypstResultForTest(typstResult([p1, '<svg id="p2-new"></svg>'], 2));
    const after = Array.from(document.querySelectorAll<HTMLElement>("#preview .typst-page"));
    expect(after[0]).toBe(before[0]); // the untouched page keeps its node
    expect(after[0]!.innerHTML).toBe(p1);
    expect(after[1]).toBe(before[1]); // the changed page is patched in place
    expect(after[1]!.innerHTML).toBe('<svg id="p2-new"></svg>');
    expect(lastRenderGenForTest()).toBe(2);
  });

  it("rebuilds the doc when the page count changes", () => {
    applyTypstResultForTest(typstResult(['<svg id="p1"></svg>'], 1));
    const before = document.querySelector("#preview .typst-page");
    applyTypstResultForTest(typstResult(['<svg id="p1"></svg>', '<svg id="p2"></svg>'], 2));
    const after = Array.from(document.querySelectorAll<HTMLElement>("#preview .typst-page"));
    expect(after.length).toBe(2);
    expect(after[0]).not.toBe(before); // fresh nodes
    expect(lastRenderGenForTest()).toBe(2);
  });

  it("renders again after an error", () => {
    applyTypstResultForTest({
      pages: [],
      errors: [{ message: "boom", line: 1, file: null }],
      gen: 1,
      page_sizes: [],
    });
    expect(document.querySelector("#preview > #preview-error")).not.toBeNull();
    applyTypstResultForTest(typstResult(['<svg id="p1"></svg>'], 2));
    expect(document.querySelector("#preview .typst-page")).not.toBeNull();
    expect(document.querySelector("#preview > #preview-error")).toBeNull();
  });
});

describe("typst preview update debounce", () => {
  beforeEach(() => {
    document.body.innerHTML = '<div id="preview"></div>';
    invokeMock.mockReset();
    setPreviewKind("typ");
    setPreviewVisible(true);
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("compiles 250ms after the last edit", async () => {
    invokeMock.mockResolvedValue({
      pages: ["<svg/>"],
      errors: [],
      gen: 1,
      page_sizes: [{ width: 595, height: 842 }],
    });
    updatePreview("#typst");
    await vi.advanceTimersByTimeAsync(249);
    expect(invokeMock).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(invokeMock).toHaveBeenCalledWith("compile_typst", expect.anything());
  });
});
