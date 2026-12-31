// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { createToolRuntime } from "../ai/runtime";
import { showEditApproval } from "../ai/approval";

vi.mock("../ai/approval", () => ({ showEditApproval: vi.fn(async () => true) }));

const deps = {
  applyEdit: vi.fn(async () => null),
  compileProject: vi.fn(async () => ({ errors: [], pages: 2 })),
};

describe("createToolRuntime", () => {
  it("requestEdit resolves approved with applyEdit result, rejects without applying", async () => {
    const rt = createToolRuntime(deps);
    const ok = await rt.requestEdit({ path: "/w/a.md", oldText: "x", newText: "y", isNewFile: false });
    expect(ok).toEqual({ approved: true });
    expect(deps.applyEdit).toHaveBeenCalledWith({ path: "/w/a.md", oldText: "x", newText: "y", isNewFile: false });
  });

  it("does not apply the edit when the approval is rejected", async () => {
    vi.mocked(showEditApproval).mockResolvedValueOnce(false);
    const applyEdit = vi.fn(async () => null);
    const rt = createToolRuntime({ ...deps, applyEdit });
    await expect(
      rt.requestEdit({ path: "/w/a.md", oldText: "x", newText: "y", isNewFile: false }),
    ).resolves.toEqual({ approved: false });
    expect(applyEdit).not.toHaveBeenCalled();
  });

  it("requestEdit surfaces applyEdit exceptions as errors", async () => {
    const rt = createToolRuntime({ ...deps, applyEdit: vi.fn(async () => { throw new Error("boom"); }) });
    const r = await rt.requestEdit({ path: "/w/a.md", oldText: "x", newText: "y", isNewFile: false });
    expect(r.approved).toBe(false);
    expect(r.error).toContain("boom");
  });

  it("requestEdit reports the applyEdit failure reason", async () => {
    const rt = createToolRuntime({ ...deps, applyEdit: vi.fn(async () => "could not save the file: os error 3") });
    const r = await rt.requestEdit({ path: "/w/a.md", oldText: "x", newText: "y", isNewFile: false });
    expect(r).toEqual({ approved: false, error: "could not save the file: os error 3" });
  });

  it("delegates compilation", async () => {
    const rt = createToolRuntime(deps);
    await expect(rt.compileTypstProject()).resolves.toEqual({ errors: [], pages: 2 });
  });
});
