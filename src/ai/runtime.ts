import { listDir, readFile } from "../fileio";
import { showEditApproval } from "./approval";
import type { ToolRuntime } from "./types";

export interface RuntimeDeps {
  applyEdit(edit: { path: string; oldText: string; newText: string; isNewFile: boolean }): Promise<string | null>;
  compileProject(): Promise<{ errors: { message: string; line?: number | null; file?: string | null }[]; pages: number }>;
}

/** ToolRuntime wired to the editor: approval dialog gates every write; main.ts does the tab work. */
export function createToolRuntime(deps: RuntimeDeps): ToolRuntime {
  return {
    listDir,
    readFile,
    async requestEdit(edit) {
      const approved = await showEditApproval(edit);
      if (!approved) return { approved: false };
      try {
        const failure = await deps.applyEdit(edit); // null = applied and saved
        return failure === null ? { approved: true } : { approved: false, error: failure };
      } catch (e) {
        return { approved: false, error: e instanceof Error ? e.message : String(e) };
      }
    },
    compileTypstProject: deps.compileProject,
  };
}
