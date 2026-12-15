// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { mermaidThemeFor, renderMermaidBlocks } from "../mermaid";

const renderMock = vi.hoisted(() =>
  vi.fn(async (_id: string, _src: string) => ({ svg: "<svg>ok</svg>" })),
);
vi.mock("mermaid", () => ({
  default: { initialize: vi.fn(), render: renderMock },
}));

describe("mermaidThemeFor", () => {
  it("maps klad themes to mermaid themes", () => {
    expect(mermaidThemeFor("dark")).toBe("dark");
    expect(mermaidThemeFor("light")).toBe("default");
    expect(mermaidThemeFor(undefined)).toBe("default");
  });
});

describe("renderMermaidBlocks (schets mount)", () => {
  beforeEach(() => {
    document.body.innerHTML = "";
    renderMock.mockClear();
  });

  it("renders and stamps mermaid hosts, idempotently", async () => {
    document.body.innerHTML =
      '<div class="mermaid" data-src="graph TD; A--|edge| B">graph TD; A--|edge| B</div>';
    const host = document.body.querySelector<HTMLElement>("div.mermaid")!;
    await renderMermaidBlocks(document.body);
    expect(host.hasAttribute("data-rendered")).toBe(true);
    expect(renderMock).toHaveBeenCalled();
    renderMock.mockClear();
    await renderMermaidBlocks(document.body);
    expect(renderMock).not.toHaveBeenCalled();
  });

  it("marks failed renders as mermaid-error with visible source", async () => {
    renderMock.mockRejectedValueOnce(new Error("boom"));
    document.body.innerHTML =
      '<div class="mermaid" data-src="graph TD; A-->B">graph TD; A-->B</div>';
    const host = document.body.querySelector<HTMLElement>("div.mermaid")!;
    await renderMermaidBlocks(document.body);
    expect(host.classList.contains("mermaid-error")).toBe(true);
    expect(host.textContent).toContain("graph TD");
  });
});
