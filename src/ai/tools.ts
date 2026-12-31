import type { ToolDef, ToolResult, ToolRuntime } from "./types";

export interface ToolContext {
  root: string | null;
  openPaths: string[];
  /** The active tab's file; with a root open, this one file is reachable even outside the root. */
  activePath?: string | null;
}

type DirEntry = { name: string; path: string; isDir: boolean };
type ListDir = (p: string) => Promise<DirEntry[]>;

const MAX_LIST = 400;
const MAX_DEPTH = 8;
const MAX_READ_BYTES = 120_000;
const SKIP_DIRS = new Set(["node_modules", "target", ".git"]);

// ---------- path confinement ----------

function normalizePath(p: string): string {
  const withSep = p.replace(/\\/g, "/");
  const abs = withSep.startsWith("/") ? withSep : "/" + withSep;
  const out: string[] = [];
  for (const part of abs.split("/")) {
    if (!part || part === ".") continue;
    if (part === "..") {
      if (out.length) out.pop();
      continue;
    }
    out.push(part);
  }
  return "/" + out.join("/");
}

/** Windows-style path: UNC (either slash style) or a drive letter. */
function isWindowsStyle(p: string): boolean {
  return p.startsWith("\\") || p.startsWith("//") || /^[A-Za-z]:[\\/]/.test(p);
}

/** Absolute-shaped input: POSIX root, UNC (either slash style), or a Windows drive letter. */
function isAbsoluteInput(p: string): boolean {
  return p.startsWith("/") || p.startsWith("\\") || /^[A-Za-z]:[\\/]/.test(p);
}

export function sameOrUnder(path: string, root: string): boolean {
  const p = normalizePath(path);
  const r = normalizePath(root);
  const fold = isWindowsStyle(root); // windows-style root: case-insensitive compare
  const a = fold ? p.toLowerCase() : p;
  const b = fold ? r.toLowerCase() : r;
  return a === b || a.startsWith(b + "/");
}

export function resolveToolPath(
  input: string,
  root: string | null,
  openPaths: string[],
  activePath?: string | null,
): string | null {
  if (typeof input !== "string" || !input.trim()) return null;
  const p = input.trim();
  if (root) {
    const rootNative = root.replace(/[\\/]+$/, "");
    const windowsRoot = isWindowsStyle(root);
    const fold = (s: string) => (windowsRoot ? s.toLowerCase() : s);
    const nRoot = normalizePath(root);
    // Comparison candidates in slash-folded space: the input as given, and
    // (for relative input) joined onto the root. Relative input that already
    // carries the root path must not be joined a second time, so `alone` is
    // checked first. Never return the synthetic form: emit the root verbatim
    // plus the suffix in the root's own separator style.
    const alone = normalizePath(p);
    const abs = isAbsoluteInput(p) ? alone : normalizePath(rootNative + "/" + p);
    for (const n of isAbsoluteInput(p) ? [alone] : [alone, abs]) {
      const a = fold(n);
      const b = fold(nRoot);
      if (a === b || a.startsWith(b + "/")) {
        const suffix = a === b ? "" : n.slice(nRoot.length).replace(/^\//, "");
        const sep = windowsRoot ? "\\" : "/";
        return suffix ? rootNative + sep + suffix.split("/").join(sep) : rootNative;
      }
    }
    if (activePath && fold(abs) === fold(normalizePath(activePath))) return activePath;
    return null;
  }
  const hit = openPaths.find((op) => op === p || normalizePath(op).endsWith(normalizePath(p)));
  return hit ?? null;
}

// ---------- file listing ----------

export async function listProjectFiles(root: string, listDir: ListDir): Promise<{ paths: string[]; truncated: boolean }> {
  const rootNorm = normalizePath(root);
  const depth = (dir: string): number =>
    normalizePath(dir).slice(rootNorm.length).split("/").filter(Boolean).length;
  const out: string[] = [];
  const queue: string[] = [root];
  let truncated = false;
  while (queue.length) {
    const dir = queue.shift()!;
    if (depth(dir) > MAX_DEPTH) continue;
    let entries: DirEntry[];
    try {
      entries = await listDir(dir);
    } catch {
      continue; // unreadable directory: skip, do not fail the walk
    }
    for (const e of entries) {
      if (e.name.startsWith(".")) continue;
      if (out.length >= MAX_LIST) {
        truncated = true;
        break;
      }
      if (e.isDir) {
        if (!SKIP_DIRS.has(e.name)) queue.push(e.path);
      } else {
        out.push(e.path);
      }
    }
    if (truncated) break;
  }
  out.sort();
  return { paths: out, truncated };
}

export async function detectTypst(openPaths: string[], root: string | null, listDir: ListDir): Promise<boolean> {
  if (openPaths.some((p) => /\.(typ|typst)$/i.test(p))) return true;
  if (!root) return false;
  const { paths } = await listProjectFiles(root, listDir);
  return paths.some((p) => /\.(typ|typst)$/i.test(p));
}

// ---------- tool definitions ----------

const PATH_DESC =
  "File path: project-relative, absolute under the project root (UNC and drive-letter forms accepted), or the currently active file";

export function toolDefs(typstActive: boolean): ToolDef[] {
  const defs: ToolDef[] = [
    {
      name: "list_files",
      description:
        "List the files of the project, one path per line, absolute under the project root. Skips dot-directories, node_modules, target. Max 400 entries.",
      parameters: { type: "object", properties: {}, additionalProperties: false },
    },
    {
      name: "read_file",
      description:
        "Read a file's full text. path may be project-relative or an absolute path under the project root (UNC and drive-letter forms accepted); the currently active file is reachable even when it lies outside the project; with no folder open, use an open file's path. Files larger than 120 KB are rejected - use edit_file with unique snippets instead.",
      parameters: {
        type: "object",
        properties: { path: { type: "string", description: PATH_DESC } },
        required: ["path"],
        additionalProperties: false,
      },
    },
    {
      name: "edit_file",
      description:
        "Replace exactly one occurrence of old_text with new_text. old_text must appear exactly once in the file - include surrounding lines when needed. The user reviews each edit before it is applied.",
      parameters: {
        type: "object",
        properties: {
          path: { type: "string", description: PATH_DESC },
          old_text: { type: "string", description: "Exact existing text to replace" },
          new_text: { type: "string", description: "Replacement text" },
        },
        required: ["path", "old_text", "new_text"],
        additionalProperties: false,
      },
    },
    {
      name: "write_file",
      description:
        "Write the full new content of a file (create or overwrite). The user reviews a diff before it is applied.",
      parameters: {
        type: "object",
        properties: {
          path: { type: "string", description: PATH_DESC },
          content: { type: "string", description: "Complete new file content" },
        },
        required: ["path", "content"],
        additionalProperties: false,
      },
    },
  ];
  if (typstActive) {
    defs.push({
      name: "compile_typst",
      description:
        "Compile the Typst project and report errors with 1-based line numbers. Call this after every Typst edit to verify the document still compiles.",
      parameters: { type: "object", properties: {}, additionalProperties: false },
    });
  }
  return defs;
}

// ---------- execution ----------

function err(content: string): ToolResult {
  return { content, isError: true };
}

function outsideMsg(ctx: ToolContext): string {
  return ctx.root
    ? "path is outside the project and is not the active file; with a folder open, only project files and the currently active file are accessible"
    : "no open file matches this path";
}

export async function executeTool(
  name: string,
  args: unknown,
  runtime: ToolRuntime,
  ctx: ToolContext,
  typstActive: boolean,
): Promise<ToolResult> {
  if (typeof args !== "object" || args === null || Array.isArray(args)) {
    return err("tool arguments must be a JSON object");
  }
  const a = args as Record<string, unknown>;
  switch (name) {
    case "list_files": {
      if (!ctx.root) return { content: ctx.openPaths.join("\n") };
      const { paths, truncated } = await listProjectFiles(ctx.root, runtime.listDir);
      const lines = [paths.join("\n") + (truncated ? "\n...truncated at 400 entries" : "")];
      if (ctx.activePath && !sameOrUnder(ctx.activePath, ctx.root)) {
        lines.push(`open (outside the project): ${ctx.activePath}`);
      }
      return { content: lines.filter(Boolean).join("\n") };
    }
    case "read_file": {
      const abs = resolveToolPath(String(a.path ?? ""), ctx.root, ctx.openPaths, ctx.activePath);
      if (!abs) return err(outsideMsg(ctx));
      try {
        const doc = await runtime.readFile(abs);
        if (doc.text.length > MAX_READ_BYTES) {
          return err(`file is too large to read in one call (${doc.text.length} bytes > ${MAX_READ_BYTES} cap); use edit_file with unique snippets instead`);
        }
        return { content: doc.text };
      } catch (e) {
        return err(`read failed: ${e instanceof Error ? e.message : String(e)}`);
      }
    }
    case "edit_file": {
      const abs = resolveToolPath(String(a.path ?? ""), ctx.root, ctx.openPaths, ctx.activePath);
      if (!abs) return err(outsideMsg(ctx));
      const oldText = String(a.old_text ?? "");
      const newText = String(a.new_text ?? "");
      if (!oldText) return err("old_text must not be empty");
      let text: string;
      try {
        text = (await runtime.readFile(abs)).text;
      } catch (e) {
        return err(`read failed: ${e instanceof Error ? e.message : String(e)}`);
      }
      const first = text.indexOf(oldText);
      if (first === -1) return err("old_text not found in the file; re-read the file and copy the exact text");
      if (text.indexOf(oldText, first + 1) !== -1) {
        return err("old_text is not unique in the file; include more surrounding lines");
      }
      const r = await runtime.requestEdit({ path: abs, oldText, newText, isNewFile: false });
      return r.approved
        ? { content: "edit applied and saved" }
        : err(r.error ? `edit not applied: ${r.error}` : "user rejected this edit");
    }
    case "write_file": {
      const abs = resolveToolPath(String(a.path ?? ""), ctx.root, ctx.openPaths, ctx.activePath);
      if (!abs) return err(outsideMsg(ctx));
      const content = String(a.content ?? "");
      let existing = "";
      let isNewFile = true;
      try {
        existing = (await runtime.readFile(abs)).text;
        isNewFile = false;
      } catch {
        isNewFile = true; // treat read failure as a new file
      }
      const r = await runtime.requestEdit({ path: abs, oldText: existing, newText: content, isNewFile });
      return r.approved
        ? { content: isNewFile ? "file created" : "file written" }
        : err(r.error ? `file not written: ${r.error}` : "user rejected this write");
    }
    case "compile_typst": {
      if (!typstActive) return err("compile_typst is not available (not a Typst project)");
      try {
        const r = await runtime.compileTypstProject();
        if (r.errors.length) {
          return err(r.errors.map((e) => `${e.file ?? ""}${e.line ? ":" + e.line : ""}: ${e.message}`.replace(/^:/, "")).join("\n"));
        }
        return { content: `compiled successfully (${r.pages} page${r.pages === 1 ? "" : "s"})` };
      } catch (e) {
        return err(`compile failed: ${e instanceof Error ? e.message : String(e)}`);
      }
    }
    default:
      return err(`unknown tool: ${name}`);
  }
}
