// @vitest-environment jsdom
import { describe, expect, it, afterEach } from "vitest";
import { EditorView } from "@codemirror/view";
import { indentColumns, wrapIndentExtension } from "../wrapindent";

afterEach(() => {
  document.body.innerHTML = "";
});

describe("indentColumns", () => {
  it("counts leading spaces", () => {
    expect(indentColumns("  hello", 4)).toBe(2);
  });

  it("expands tabs to tabSize columns", () => {
    expect(indentColumns("\t\tfoo", 4)).toBe(8);
    expect(indentColumns("\tfoo", 2)).toBe(2);
  });

  it("mixes tabs and spaces", () => {
    expect(indentColumns(" \tx", 4)).toBe(5);
  });

  it("caps at 40 columns", () => {
    expect(indentColumns(`${" ".repeat(80)}x`, 4)).toBe(40);
  });

  it("returns 0 without leading whitespace", () => {
    expect(indentColumns("hello", 4)).toBe(0);
    expect(indentColumns("", 4)).toBe(0);
  });
});

describe("wrapIndentExtension", () => {
  // The decoration has to reach the DOM: without the
  // `provide: (f) => EditorView.decorations.from(f)` wiring the state field
  // is never rendered and the indent style never shows up on the line.
  it("puts the indent style on the rendered line", () => {
    const view = new EditorView({
      parent: document.body,
      doc: "plain\n    indented\n",
      extensions: [EditorView.lineWrapping, wrapIndentExtension],
    });
    const lines = Array.from(
      document.querySelectorAll<HTMLElement>(".cm-line"),
    );
    const plain = lines.find((el) => el.textContent === "plain");
    const indented = lines.find((el) => el.textContent === "    indented");
    expect(indented).toBeDefined();
    const style = indented?.getAttribute("style") ?? "";
    // margin-left (not padding-left:calc(...)) keeps the computed paddingLeft
    // of the line numeric, so CodeMirror's selection-rectangle math does not
    // end up with NaN.
    expect(style).toMatch(/margin-left:\s*4ch/);
    expect(style).toMatch(/text-indent:\s*-4ch/);
    expect(plain?.getAttribute("style") ?? "").not.toMatch(/margin-left/);
    view.destroy();
  });
});
