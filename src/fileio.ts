import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";

export interface FileDoc {
  text: string;
  encoding: string;
  eol: string;
}

export function readFile(path: string): Promise<FileDoc> {
  return invoke<FileDoc>("read_file", { path });
}

export function saveFile(
  path: string,
  text: string,
  encoding: string,
  eol: string,
): Promise<void> {
  return invoke<void>("save_file", { path, text, encoding, eol });
}

export function getStartupFile(): Promise<string | null> {
  return invoke<string | null>("get_startup_file");
}

export interface TypstError {
  message: string;
  line?: number | null;
  file?: string | null;
}

export interface PageSize {
  width: number; // typst pt
  height: number; // typst pt
}

export interface JumpTarget {
  file: string | null; // null = main entry (active tab)
  byte: number; // UTF-8 byte offset
}

export interface PagePoint {
  page: number; // 1-based
  x: number; // typst pt
  y: number; // typst pt
}

export interface TypstResult {
  pages: string[];
  errors: TypstError[];
  gen: number;
  page_sizes: PageSize[];
}

export function compileTypst(
  text: string,
  path: string | null,
  root: string | null,
  overrides: Record<string, string>,
): Promise<TypstResult> {
  return invoke<TypstResult>("compile_typst", { text, path, root, overrides });
}

export interface PackageInfo {
  namespace: string;
  name: string;
  version: string;
  origin: string | null;
  description: string | null;
}

export interface PullResult {
  namespace: string;
  name: string;
  version: string;
  ok: boolean;
  message: string;
}

export function listPackages(): Promise<PackageInfo[]> {
  return invoke<PackageInfo[]>("list_packages");
}

export function addPackage(url: string, namespace: string): Promise<PackageInfo> {
  return invoke<PackageInfo>("add_package", { url, namespace });
}

export function pullPackage(
  namespace: string,
  name: string,
  version: string,
): Promise<string> {
  return invoke<string>("pull_package", { namespace, name, version });
}

export function pullAllPackages(): Promise<PullResult[]> {
  return invoke<PullResult[]>("pull_all_packages");
}

export function removePackage(
  namespace: string,
  name: string,
  version: string,
): Promise<void> {
  return invoke<void>("remove_package", { namespace, name, version });
}

export function typstJumpFromClick(
  gen: number,
  page: number,
  x: number,
  y: number,
): Promise<JumpTarget | null> {
  return invoke<JumpTarget | null>("typst_jump_from_click", { gen, page, x, y });
}

export function typstJumpFromCursor(gen: number, byte: number): Promise<PagePoint[]> {
  return invoke<PagePoint[]>("typst_jump_from_cursor", { gen, byte });
}

export interface DirEntry {
  name: string;
  path: string;
  isDir: boolean;
}

export function listDir(path: string): Promise<DirEntry[]> {
  return invoke<DirEntry[]>("list_dir", { path });
}

export function themesDir(): Promise<string> {
  return invoke<string>("themes_dir");
}

export function deleteFile(path: string): Promise<void> {
  return invoke<void>("delete_file", { path });
}

/**
 * Pull the forwarded file paths out of a "single-instance" event payload.
 * Returns argv[1..] (argv[0] is the executable name) when the payload is the
 * expected shape, otherwise []. Defensive: the payload crosses a process
 * boundary and a malformed one must never crash the listener.
 *
 * `cwd` is currently ignored (spec §5: forward-compat field only).
 */
export function extractPaths(payload: unknown): string[] {
  if (typeof payload !== "object" || payload === null) return [];
  const argv = (payload as { argv?: unknown }).argv;
  if (!Array.isArray(argv)) return [];
  if (!argv.every((x) => typeof x === "string")) return [];
  return argv.slice(1) as string[];
}

/**
 * Subscribe to single-instance file-forward events. Each forwarded path
 * (argv[1..]) is passed to `handler`. Returns a Promise that resolves to
 * the Tauri unlisten function once the backend acknowledges the subscription
 * (Tauri's `listen` is async).
 *
 * Note on the return type: spec §5 notates the wrapper as `UnlistenFn`, but
 * the honest surface is `Promise<UnlistenFn>` because that is what
 * `@tauri-apps/api/event`'s `listen()` returns.
 */
export function listenOpenFile(handler: (path: string) => void): Promise<UnlistenFn> {
  return listen("single-instance", (event) => {
    for (const path of extractPaths(event.payload)) handler(path);
  });
}