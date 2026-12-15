// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderPlotBlocks } from "../plot";

const fnPlot = vi.hoisted(() => vi.fn());
vi.mock("function-plot", () => ({ default: { __esModule: true, default: fnPlot } }));
const plotly = vi.hoisted(() => ({ react: vi.fn(async () => undefined) }));
vi.mock("plotly.js-gl3d-dist-min", () => ({ default: plotly }));

function plotHost(src: string): HTMLElement {
  const host = document.createElement("div");
  host.className = "plot";
  host.dataset.src = src;
  host.textContent = src;
  document.body.appendChild(host);
  return host;
}

describe("renderPlotBlocks (schets mount)", () => {
  beforeEach(() => {
    document.body.innerHTML = "";
    fnPlot.mockClear();
    plotly.react.mockClear();
  });

  it("mounts 2D function plots", async () => {
    const host = plotHost('{"data":[{"fn":"x^2"}]}');
    await renderPlotBlocks(document.body);
    expect(fnPlot).toHaveBeenCalled();
    expect(host.hasAttribute("data-rendered")).toBe(true);
  });

  it("mounts 3D surface plots via plotly", async () => {
    const host = plotHost(
      JSON.stringify({ type: "surface", fn: "sin(x) * cos(y)", x: [-3, 3], y: [-3, 3] }),
    );
    await renderPlotBlocks(document.body);
    expect(plotly.react).toHaveBeenCalled();
    expect(host.hasAttribute("data-rendered")).toBe(true);
  });

  it("marks invalid plot JSON as plot-error", async () => {
    const host = plotHost('{"bad": 1,}');
    await renderPlotBlocks(document.body);
    expect(host.classList.contains("plot-error")).toBe(true);
    expect(host.textContent).toContain('"bad"');
  });

  it("errors on unknown plot types", async () => {
    const host = plotHost('{"type":"scatter3d"}');
    await renderPlotBlocks(document.body);
    expect(host.classList.contains("plot-error")).toBe(true);
  });

  it.skip("schets 0.1.0 gap: non-object plot JSON must render plot-error (un-skip after schets adds the object gate and klad bumps the dep)", async () => {
    const host = plotHost("[1,2]");
    await renderPlotBlocks(document.body);
    expect(host.classList.contains("plot-error")).toBe(true); // fails on schets 0.1.0 - the pinned gap (spec §5.1)
  });
});
