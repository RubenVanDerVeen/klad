import { describe, expect, it } from "vitest";
import { buildSystemPrompt } from "../ai/prompts";

describe("buildSystemPrompt", () => {
  it("names the active file's exact path when it is outside the project", () => {
    const p = buildSystemPrompt(false, { path: "/home/u/n.md", inProject: false });
    expect(p).toContain("/home/u/n.md");
    expect(p).toContain("outside the project");
  });
  it("names the active file without the outside note when it is inside the project", () => {
    const p = buildSystemPrompt(false, { path: "/proj/n.md", inProject: true });
    expect(p).toContain("/proj/n.md");
    expect(p).not.toContain("outside the project");
  });
  it("omits the active-file rule when no file is open", () => {
    const p = buildSystemPrompt(false, null);
    expect(p).not.toContain("currently editing");
  });
  it("keeps the typst skill appended when active", () => {
    expect(buildSystemPrompt(true, null)).toContain("typst");
  });
});
