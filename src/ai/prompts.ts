import { TYPST_SKILL } from "./typstskill";

export function buildSystemPrompt(
  typstActive: boolean,
  active?: { path: string; inProject: boolean } | null,
): string {
  const activeRule = active
    ? active.inProject
      ? `- The file the user is currently editing is ${active.path} (inside the project).`
      : `- The file the user is currently editing is ${active.path} (outside the project). Read and edit it by passing this exact absolute path to the file tools.`
    : "";
  const rules = [
    "- File paths are relative to the project root (the open folder). When no folder is open, only files that are open in editor tabs are accessible.",
    activeRule,
    "- Call list_files and read_file to ground yourself in the actual files before proposing edits.",
    "- Make focused edits: one edit_file call per change, with just enough surrounding context in old_text to be unique.",
    "- The user reviews every edit before it is applied; a rejection means they want a different approach, not a retry of the same edit.",
    "- When the project is a Typst project, verify your work by calling compile_typst after edits.",
    "- Finish by summarizing what you changed in a short message.",
  ].filter(Boolean);
  const base = `You are the AI assistant inside Klad, a local text editor. You help the user with the files in their project.\n\nRules:\n${rules.join("\n")}`;
  return typstActive ? base + "\n\n" + TYPST_SKILL : base;
}
