// @vitest-environment jsdom
import { describe, it, expect } from "vitest";
import { EditorState } from "@codemirror/state";
import { syntaxTree } from "@codemirror/language";
import { languageExtension, createEditor } from "../editor";

// A parsed document has children under the tree's top node; a document
// without a language stays a single opaque node (no children).
function topChildName(kind: "md" | "typ" | "csv" | "none", doc: string): string | null {
  const state = EditorState.create({ doc, extensions: languageExtension(kind) });
  return syntaxTree(state).topNode.firstChild?.type.name ?? null;
}

describe("languageExtension", () => {
  it("installs a parser for typst documents", () => {
    expect(topChildName("typ", "= Heading\n// note")).not.toBeNull();
  });
  it("installs a parser for markdown documents", () => {
    expect(topChildName("md", "# Title\n**bold**")).not.toBeNull();
  });
  it("plain kinds get no parser", () => {
    expect(topChildName("csv", "= Heading")).toBeNull();
    expect(topChildName("none", "= Heading")).toBeNull();
  });
});

describe("editor gutters", () => {
  it("createEditor installs line numbers", () => {
    const view = createEditor(document.body, () => {}, () => {}, false, "typ");
    expect(view.dom.querySelector(".cm-lineNumbers")).not.toBeNull();
    view.destroy();
    document.body.innerHTML = "";
  });
});
