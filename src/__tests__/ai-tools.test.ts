import { describe, expect, it, vi } from "vitest";
import { detectTypst, executeTool, listProjectFiles, resolveToolPath, toolDefs } from "../ai/tools";
import type { ToolRuntime } from "../ai/types";

function fakeRuntime(overrides: Partial<ToolRuntime> = {}): ToolRuntime {
  return {
    listDir: vi.fn(async () => [] as { name: string; path: string; isDir: boolean }[]),
    readFile: vi.fn(async () => ({ text: "", encoding: "UTF-8", eol: "LF" })),
    requestEdit: vi.fn(async () => ({ approved: true })),
    compileTypstProject: vi.fn(async () => ({ errors: [], pages: 1 })),
    ...overrides,
  } as ToolRuntime;
}

describe("resolveToolPath", () => {
  it("resolves relative paths under the root", () => {
    expect(resolveToolPath("sub/a.typ", "/proj", [])).toBe("/proj/sub/a.typ");
  });
  it("accepts absolute paths under the root", () => {
    expect(resolveToolPath("/proj/b.md", "/proj", [])).toBe("/proj/b.md");
  });
  it("rejects .. escapes and outside absolute paths", () => {
    expect(resolveToolPath("../x", "/proj", [])).toBeNull();
    expect(resolveToolPath("/etc/passwd", "/proj", [])).toBeNull();
  });
  it("normalizes mixed separators (Windows-style input)", () => {
    expect(resolveToolPath("sub\\a.typ", "/proj", [])).toBe("/proj/sub/a.typ");
  });
  it("without a root only open tab paths are allowed", () => {
    expect(resolveToolPath("/home/u/notes.md", null, ["/home/u/notes.md", "/home/u/other.md"])).toBe("/home/u/notes.md");
    expect(resolveToolPath("notes.md", null, ["/home/u/notes.md"])).toBe("/home/u/notes.md");
    expect(resolveToolPath("/home/u/secret.md", null, ["/home/u/notes.md"])).toBeNull();
  });
  it("with a root, the active file's exact path resolves even outside the root", () => {
    expect(resolveToolPath("/home/u/notes.md", "/proj", [], "/home/u/notes.md")).toBe("/home/u/notes.md");
  });
  it("with a root, other outside paths stay rejected even when an active file is set", () => {
    expect(resolveToolPath("/home/u/other.md", "/proj", [], "/home/u/notes.md")).toBeNull();
    expect(resolveToolPath("/etc/passwd", "/proj", [], "/home/u/notes.md")).toBeNull();
  });
  it("with a root, .. escapes that do not land on the active file stay rejected", () => {
    expect(resolveToolPath("../notes.md", "/proj", [], "/home/u/notes.md")).toBeNull();
  });
});

describe("resolveToolPath on a UNC root (Windows)", () => {
  const root = "\\\\192.168.178.205\\nextcloud\\users\\ruben\\05_projects\\lr-rp";
  const active = "C:\\Users\\ruben\\Downloads\\test.md";

  it("joins forward-slash relative paths with backslashes", () => {
    expect(resolveToolPath("config/config-general.typ", root, [], null)).toBe(
      "\\\\192.168.178.205\\nextcloud\\users\\ruben\\05_projects\\lr-rp\\config\\config-general.typ",
    );
  });
  it("joins backslash relative paths", () => {
    expect(resolveToolPath("config\\config-general.typ", root, [], null)).toBe(
      "\\\\192.168.178.205\\nextcloud\\users\\ruben\\05_projects\\lr-rp\\config\\config-general.typ",
    );
  });
  it("resolves deep relative paths", () => {
    expect(resolveToolPath("deliverables/literature-review/refs/literature-review.bib", root, [], null)).toBe(
      "\\\\192.168.178.205\\nextcloud\\users\\ruben\\05_projects\\lr-rp\\deliverables\\literature-review\\refs\\literature-review.bib",
    );
  });
  it("resolves root-level relative file names", () => {
    expect(resolveToolPath("tmp-klad-probe.txt", root, [], null)).toBe(
      "\\\\192.168.178.205\\nextcloud\\users\\ruben\\05_projects\\lr-rp\\tmp-klad-probe.txt",
    );
  });
  it("accepts the byte-identical UNC path that list_files returns", () => {
    const p = "\\\\192.168.178.205\\nextcloud\\users\\ruben\\05_projects\\lr-rp\\config\\config-general.typ";
    expect(resolveToolPath(p, root, [], null)).toBe(p);
  });
  it("reconstructs a native path from a forward-slash UNC form", () => {
    expect(
      resolveToolPath("/192.168.178.205/nextcloud/users/ruben/05_projects/lr-rp/config/config-general.typ", root, [], null),
    ).toBe("\\\\192.168.178.205\\nextcloud\\users\\ruben\\05_projects\\lr-rp\\config\\config-general.typ");
  });
  it("reconstructs a native path from a single-backslash UNC form", () => {
    expect(
      resolveToolPath("\\192.168.178.205\\nextcloud\\users\\ruben\\05_projects\\lr-rp\\config\\config-general.typ", root, [], null),
    ).toBe("\\\\192.168.178.205\\nextcloud\\users\\ruben\\05_projects\\lr-rp\\config\\config-general.typ");
  });
  it("resolves the active outside-root file to the tab's stored path", () => {
    expect(resolveToolPath("C:\\Users\\ruben\\Downloads\\test.md", root, [], active)).toBe(active);
  });
  it("resolves an escaped-backslash form of the active file", () => {
    expect(resolveToolPath("C:\\\\Users\\\\ruben\\\\Downloads\\\\test.md", root, [], active)).toBe(active);
  });
  it("rejects the active file's path once it is no longer active", () => {
    expect(resolveToolPath("C:\\Users\\ruben\\Downloads\\test.md", root, [], null)).toBeNull();
  });
  it("treats C:\\ and C:/ forms identically", () => {
    expect(resolveToolPath("C:/Users/ruben/Downloads/test.md", root, [], active)).toBe(active);
    expect(resolveToolPath("C:\\Users\\ruben\\Downloads\\test.md", root, [], null)).toBeNull();
    expect(resolveToolPath("C:/Users/ruben/Downloads/test.md", root, [], null)).toBeNull();
  });
  it("treats a plain word as a project-relative file name (no sentinel)", () => {
    expect(resolveToolPath("active", root, [], null)).toBe(
      "\\\\192.168.178.205\\nextcloud\\users\\ruben\\05_projects\\lr-rp\\active",
    );
  });
  it("rejects .. escapes and unrelated absolute paths", () => {
    expect(resolveToolPath("../outside.txt", root, [], null)).toBeNull();
    expect(resolveToolPath("\\\\other\\share\\x.typ", root, [], null)).toBeNull();
  });
  it("folds case under a Windows-style root but preserves input case in the result", () => {
    expect(resolveToolPath("CONFIG/CONFIG-GENERAL.TYP", root, [], null)).toBe(
      "\\\\192.168.178.205\\nextcloud\\users\\ruben\\05_projects\\lr-rp\\CONFIG\\CONFIG-GENERAL.TYP",
    );
  });
  it("returns the root itself when asked for it", () => {
    expect(resolveToolPath(root, root, [], null)).toBe(root);
  });
});

describe("resolveToolPath on a drive-letter root (Windows)", () => {
  it("joins with backslashes", () => {
    expect(resolveToolPath("notes/a.md", "N:\\05_projects\\lr-rp", [], null)).toBe("N:\\05_projects\\lr-rp\\notes\\a.md");
  });
  it("accepts drive-absolute input case-insensitively", () => {
    expect(resolveToolPath("n:/05_projects/lr-rp/notes/a.md", "N:\\05_projects\\lr-rp", [], null)).toBe(
      "N:\\05_projects\\lr-rp\\notes\\a.md",
    );
  });
});

describe("resolveToolPath on a POSIX root stays POSIX", () => {
  it("keeps forward-slash joins and exact case (case-insensitivity is Windows-only)", () => {
    expect(resolveToolPath("SRC/MAIN.TS", "/home/u/proj", [], null)).toBe("/home/u/proj/SRC/MAIN.TS");
  });
});

describe("listProjectFiles", () => {
  it("walks recursively, skips dot-entries/node_modules/target, sorts, truncates at 400", async () => {
    const tree: Record<string, { name: string; path: string; isDir: boolean }[]> = {
      "/proj": [
        { name: "main.typ", path: "/proj/main.typ", isDir: false },
        { name: ".git", path: "/proj/.git", isDir: true },
        { name: "node_modules", path: "/proj/node_modules", isDir: true },
        { name: "chapters", path: "/proj/chapters", isDir: true },
      ],
      "/proj/chapters": [
        { name: "one.typ", path: "/proj/chapters/one.typ", isDir: false },
        { name: "target", path: "/proj/chapters/target", isDir: true },
      ],
    };
    const { paths, truncated } = await listProjectFiles("/proj", async (p) => tree[p] ?? []);
    expect(paths).toEqual(["/proj/chapters/one.typ", "/proj/main.typ"]);
    expect(truncated).toBe(false);
  });
});

describe("detectTypst", () => {
  it("open .typ tab is enough", async () => {
    expect(await detectTypst(["/x/a.typ"], null, async () => [])).toBe(true);
    expect(await detectTypst(["/x/a.md"], null, async () => [])).toBe(false);
  });
  it("walks the root when no typst tab is open", async () => {
    const listDir = async (p: string) =>
      p === "/w" ? [{ name: "doc.typ", path: "/w/doc.typ", isDir: false }] : [];
    expect(await detectTypst([], "/w", listDir)).toBe(true);
  });
});

describe("toolDefs", () => {
  it("adds compile_typst only when typst is active", () => {
    expect(toolDefs(false).map((t) => t.name)).toEqual(["list_files", "read_file", "edit_file", "write_file"]);
    expect(toolDefs(true).map((t) => t.name)).toContain("compile_typst");
  });
});

describe("executeTool", () => {
  it("list_files without root lists open paths", async () => {
    const r = await executeTool("list_files", {}, fakeRuntime(), { root: null, openPaths: ["/a.md", "/b.typ"] }, false);
    expect(r.content).toBe("/a.md\n/b.typ");
    expect(r.isError).toBeFalsy();
  });

  it("list_files with a root appends the active file when it is outside the project", async () => {
    const rt = fakeRuntime({
      listDir: vi.fn(async () => [{ name: "a.md", path: "/proj/a.md", isDir: false }]),
    });
    const r = await executeTool("list_files", {}, rt, { root: "/proj", openPaths: [], activePath: "/home/u/n.md" }, false);
    expect(r.content).toBe("/proj/a.md\nopen (outside the project): /home/u/n.md");
    expect(r.isError).toBeFalsy();
  });

  it("list_files with a root does not append the active file when it is inside the project", async () => {
    const rt = fakeRuntime({
      listDir: vi.fn(async () => [{ name: "a.md", path: "/proj/a.md", isDir: false }]),
    });
    const r = await executeTool("list_files", {}, rt, { root: "/proj", openPaths: [], activePath: "/proj/a.md" }, false);
    expect(r.content).toBe("/proj/a.md");
  });

  it("read_file reads the active file outside the root and still rejects other outside files", async () => {
    const rt = fakeRuntime({ readFile: vi.fn(async () => ({ text: "hi", encoding: "UTF-8", eol: "LF" })) });
    const ok = await executeTool("read_file", { path: "/home/u/n.md" }, rt, { root: "/proj", openPaths: [], activePath: "/home/u/n.md" }, false);
    expect(ok).toEqual({ content: "hi" });
    const bad = await executeTool("read_file", { path: "/home/u/other.md" }, rt, { root: "/proj", openPaths: [], activePath: "/home/u/n.md" }, false);
    expect(bad.isError).toBe(true);
    expect(bad.content).toContain("active file");
  });

  it("read_file enforces confinement and the size cap", async () => {
    const rt = fakeRuntime({ readFile: vi.fn(async () => ({ text: "x".repeat(120_001), encoding: "UTF-8", eol: "LF" })) });
    const r = await executeTool("read_file", { path: "big.txt" }, rt, { root: "/w", openPaths: [] }, false);
    expect(r.isError).toBe(true);
    expect(r.content).toContain("120");
  });

  it("edit_file rejects not-found and non-unique old_text without calling requestEdit", async () => {
    const rt = fakeRuntime({ readFile: vi.fn(async () => ({ text: "a\nb\na\n", encoding: "UTF-8", eol: "LF" })) });
    const missing = await executeTool("edit_file", { path: "x", old_text: "zz", new_text: "y" }, rt, { root: "/w", openPaths: [] }, false);
    expect(missing.isError).toBe(true);
    expect(missing.content).toContain("not found");
    const dup = await executeTool("edit_file", { path: "x", old_text: "a", new_text: "y" }, rt, { root: "/w", openPaths: [] }, false);
    expect(dup.isError).toBe(true);
    expect(dup.content).toContain("not unique");
    expect(rt.requestEdit).not.toHaveBeenCalled();
  });

  it("edit_file applies via requestEdit and reports rejection as an error result", async () => {
    const rt = fakeRuntime({ readFile: vi.fn(async () => ({ text: "a\nb\n", encoding: "UTF-8", eol: "LF" })) });
    const ok = await executeTool("edit_file", { path: "x", old_text: "b", new_text: "B" }, rt, { root: "/w", openPaths: [] }, false);
    expect(ok).toEqual({ content: "edit applied and saved" });
    const rejectRt = fakeRuntime({
      readFile: vi.fn(async () => ({ text: "a\nb\n", encoding: "UTF-8", eol: "LF" })),
      requestEdit: vi.fn(async () => ({ approved: false })),
    });
    const rej = await executeTool("edit_file", { path: "x", old_text: "b", new_text: "B" }, rejectRt, { root: "/w", openPaths: [] }, false);
    expect(rej.isError).toBe(true);
    expect(rej.content).toContain("rejected");
  });

  it("write_file marks new files and passes full old content for rewrites", async () => {
    const rt = fakeRuntime({ readFile: vi.fn(async () => { throw new Error("no such file"); }) });
    await executeTool("write_file", { path: "new.md", content: "hi" }, rt, { root: "/w", openPaths: [] }, false);
    expect(rt.requestEdit).toHaveBeenCalledWith({ path: "/w/new.md", oldText: "", newText: "hi", isNewFile: true });
  });

  it("write_file reports an error result when the apply/save fails, without claiming rejection", async () => {
    const rt = fakeRuntime({
      readFile: vi.fn(async () => { throw new Error("no such file"); }),
      requestEdit: vi.fn(async () => ({ approved: false, error: "could not save the file: os error 3" })),
    });
    const r = await executeTool("write_file", { path: "new.md", content: "hi" }, rt, { root: "/w", openPaths: [] }, false);
    expect(r.isError).toBe(true);
    expect(r.content).toContain("os error 3");
    expect(r.content).not.toContain("rejected");
  });

  it("edit_file keeps reporting plain user rejection as rejection", async () => {
    const rt = fakeRuntime({
      readFile: vi.fn(async () => ({ text: "a\nb\n", encoding: "UTF-8", eol: "LF" })),
      requestEdit: vi.fn(async () => ({ approved: false })),
    });
    const rej = await executeTool("edit_file", { path: "x", old_text: "b", new_text: "B" }, rt, { root: "/w", openPaths: [] }, false);
    expect(rej.isError).toBe(true);
    expect(rej.content).toContain("rejected");
  });

  it("compile_typst returns formatted errors, and is refused when not typst-active", async () => {
    const rt = fakeRuntime({
      compileTypstProject: vi.fn(async () => ({ errors: [{ message: "unknown variable: x", line: 3, file: "main.typ" }], pages: 0 })),
    });
    const bad = await executeTool("compile_typst", {}, rt, { root: "/w", openPaths: [] }, true);
    expect(bad.isError).toBe(true);
    expect(bad.content).toContain("main.typ:3: unknown variable: x");
    const off = await executeTool("compile_typst", {}, rt, { root: "/w", openPaths: [] }, false);
    expect(off.isError).toBe(true);
  });

  it("unknown tools and non-object args are errors", async () => {
    expect((await executeTool("nope", {}, fakeRuntime(), { root: null, openPaths: [] }, false)).isError).toBe(true);
    expect((await executeTool("read_file", "x", fakeRuntime(), { root: null, openPaths: [] }, false)).isError).toBe(true);
  });
});
