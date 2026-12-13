// @vitest-environment jsdom
import { describe, expect, it, afterEach } from "vitest";
import { EditorView } from "@codemirror/view";
import { ensureSyntaxTree } from "@codemirror/language";
import {
  fieldAccessColor,
  hashColorFor,
  typstHighlightDecorations,
} from "../highlight";
import { languageExtension } from "../editor";

afterEach(() => {
  document.body.innerHTML = "";
});

describe("hashColorFor", () => {
  it("returns the keyword color when a keyword kind follows the hash", () => {
    expect(hashColorFor("Let")).toBe("var(--tok-keyword)");
    expect(hashColorFor("Set")).toBe("var(--tok-keyword)");
    expect(hashColorFor("Show")).toBe("var(--tok-keyword)");
    expect(hashColorFor("For")).toBe("var(--tok-keyword)");
    expect(hashColorFor("Import")).toBe("var(--tok-keyword)");
  });

  it("returns the function color for anything else, including no node", () => {
    expect(hashColorFor("FuncCall")).toBe("var(--tok-function)");
    expect(hashColorFor("LineComment")).toBe("var(--tok-function)");
    expect(hashColorFor(undefined)).toBe("var(--tok-function)");
  });
});

describe("fieldAccessColor", () => {
  it("returns the function color when Args (a call paren) follows the ident", () => {
    expect(fieldAccessColor("Args")).toBe("var(--tok-function)");
  });

  it("returns null for plain field reads, operators, and end of input", () => {
    expect(fieldAccessColor("Plus")).toBeNull();
    expect(fieldAccessColor("FieldAccess")).toBeNull();
    expect(fieldAccessColor(undefined)).toBeNull();
  });
});

// Marks that carry a token color, i.e. the ones the plugin adds.
function coloredMarks(text: string, color: string): HTMLElement[] {
  return Array.from(document.querySelectorAll<HTMLElement>(".cm-line span")).filter(
    (el) =>
      el.textContent === text &&
      (el.getAttribute("style") ?? "").includes(color),
  );
}

describe("typstHighlightDecorations", () => {
  // End to end through a real view: the hash of `#let` takes the keyword
  // color and the called field ident of `#a.b(1)` takes the function color.
  it("colors the hash and the called field in the rendered DOM", () => {
    const view = new EditorView({
      parent: document.body,
      doc: "#let x = 1\n#a.b(1)\n",
      extensions: [languageExtension("typ"), typstHighlightDecorations],
    });
    ensureSyntaxTree(view.state, view.state.doc.length, 1000);
    // The plugin rebuilds its decorations when the syntax tree changes.
    view.dispatch({});

    expect(coloredMarks("#", "var(--tok-keyword)")).toHaveLength(1);
    expect(coloredMarks("#", "var(--tok-function)")).toHaveLength(1);
    expect(coloredMarks("b", "var(--tok-function)")).toHaveLength(1);
    expect(coloredMarks("b", "var(--tok-keyword)")).toHaveLength(0);
    view.destroy();
  });
});
