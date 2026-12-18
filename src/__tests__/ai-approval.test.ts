// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { showEditApproval } from "../ai/approval";

const markup = `
<dialog id="aiEditDialog">
  <h3 id="aiEditTitle"></h3><div id="aiEditPath"></div><div id="aiEditDiff"></div>
  <button id="aiEditReject" class="btn danger"></button><button id="aiEditApprove" class="btn primary"></button>
</dialog>`;

function click(id: string): void {
  (document.getElementById(id) as HTMLElement & { onclick: ((e: MouseEvent) => void) | null }).onclick?.(
    new MouseEvent("click"),
  );
}

describe("showEditApproval", () => {
  beforeEach(() => {
    document.body.innerHTML = markup;
    const dlg = document.getElementById("aiEditDialog") as HTMLDialogElement & {
      showModal: () => void;
      close: () => void;
      oncancel: (() => void) | null;
    };
    // jsdom 25 ships no <dialog> methods: assign them instead of spying.
    dlg.showModal = vi.fn();
    dlg.close = vi.fn();
  });

  it("renders a unified diff with +/- prefixes and resolves true on Approve", async () => {
    const p = showEditApproval({ path: "/w/a.md", oldText: "one\ntwo\nthree", newText: "one\nTWO\nthree", isNewFile: false });
    await new Promise((r) => setTimeout(r, 0));
    expect(document.getElementById("aiEditPath")!.textContent).toBe("/w/a.md");
    const diffText = document.getElementById("aiEditDiff")!.textContent ?? "";
    expect(diffText).toContain("-two");
    expect(diffText).toContain("+TWO");
    expect(diffText).toContain("one");
    click("aiEditApprove");
    await expect(p).resolves.toBe(true);
  });

  it("resolves false on Reject and on dialog cancel", async () => {
    const p1 = showEditApproval({ path: "/w/a.md", oldText: "x", newText: "y", isNewFile: false });
    await new Promise((r) => setTimeout(r, 0));
    click("aiEditReject");
    await expect(p1).resolves.toBe(false);
    const dlg = document.getElementById("aiEditDialog") as HTMLDialogElement & { oncancel: (() => void) | null };
    const p2 = showEditApproval({ path: "/w/a.md", oldText: "x", newText: "y", isNewFile: false });
    await new Promise((r) => setTimeout(r, 0));
    dlg.oncancel?.(new Event("cancel"));
    await expect(p2).resolves.toBe(false);
  });

  it("new files render all-add lines and a create title", async () => {
    showEditApproval({ path: "/w/new.md", oldText: "", newText: "hello", isNewFile: true });
    await new Promise((r) => setTimeout(r, 0));
    expect(document.getElementById("aiEditTitle")!.textContent).toBe("Create file?");
    expect(document.getElementById("aiEditDiff")!.textContent).toContain("+hello");
  });
});
