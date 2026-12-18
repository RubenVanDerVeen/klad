import { listDir, readFile } from "../fileio";
import { showEditApproval } from "./approval";
import type { ToolRuntime } from "./types";

export interface RuntimeDeps {
  applyEdit(edit: { path: string; oldText: string; newText: string; isNewFile: boolean }): Promise<boolean>;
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
        const applied = await deps.applyEdit(edit);
        return applied ? { approved: true } : { approved: false, error: "failed to apply the edit (file changed on disk?)" };
      } catch (e) {
        return { approved: false, error: e instanceof Error ? e.message : String(e) };
      }
    },
    compileTypstProject: deps.compileProject,
  };
}
