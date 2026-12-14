// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@tauri-apps/api/core", () => ({
  invoke: vi.fn(),
}));

import { invoke } from "@tauri-apps/api/core";
import { renderPreviewNow, setPreviewKind, setPreviewVisible } from "../preview";

const invokeMock = vi.mocked(invoke);

describe("typst unavailable notice (lite builds)", () => {
  beforeEach(() => {
    document.body.innerHTML = '<div id="content"><div id="preview"></div></div>';
    invokeMock.mockReset();
    setPreviewKind("typ");
    setPreviewVisible(true);
  });

  it("shows the unavailable notice when compile_typst rejects with the marker", async () => {
    invokeMock.mockRejectedValueOnce(
      "typst-preview-unavailable: Typst preview is not available in this build",
    );
    renderPreviewNow("= Hello");
    await vi.waitFor(() => {
      expect(document.getElementById("preview-error")).not.toBeNull();
    });
    const bar = document.getElementById("preview-error");
    expect(bar?.textContent).toContain("Typst preview is not available in this build");
  });
});
