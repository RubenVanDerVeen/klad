import { HighlightStyle, syntaxTree } from "@codemirror/language";
import { tags as t } from "@lezer/highlight";
import { typstTags } from "codemirror-lang-typst/lezer";
import { Decoration, ViewPlugin } from "@codemirror/view";
import type { DecorationSet, EditorView, ViewUpdate } from "@codemirror/view";
import type { Extension } from "@codemirror/state";

/**
 * One HighlightStyle for typst + markdown, colors via CSS variables so the
 * existing [data-theme="dark"] switch themes it without reconfiguration.
 * Light palette = typst.app (authoritative); dark palette = derived
 * (typst.app's dark values are closed-source). Values live in styles.css.
 * Headings/strong/emphasis are weight/italic only, typst.app style.
 */
export const highlightStyle = HighlightStyle.define([
  { tag: t.keyword, color: "var(--tok-keyword)" },
  { tag: t.string, color: "var(--tok-string)" },
  { tag: t.number, color: "var(--tok-number)" },
  { tag: [t.variableName, t.link], color: "var(--tok-function)" },
  { tag: [t.escape, t.labelName, t.url], color: "var(--tok-escape)" },
  { tag: t.comment, color: "var(--tok-comment)" },
  { tag: t.monospace, color: "var(--tok-mono)" },
  // typst package custom tags (standalone, no standard-tag parent):
  { tag: typstTags.mathDelimiter, color: "var(--tok-string)" },
  { tag: [typstTags.listMarker, typstTags.interpolated], color: "var(--tok-interpolated)" },
  // weight-only styling, typst.app-like:
  { tag: [t.heading, t.strong], fontWeight: "600" },
  { tag: t.emphasis, fontStyle: "italic" },
]);

const typstKeywordKinds = new Set([
  "Not", "And", "Or", "None", "Auto", "Let", "Set", "Show", "Context",
  "If", "Else", "For", "In", "While", "Break", "Continue", "Return",
  "Import", "Include", "As",
]);

// typst.app parity: the `#` inherits the color of what it introduces
// (keyword red for `#let`, function blue for `#figure`). Everything else
// after a hash is treated as an expression -> function color.
export function hashColorFor(name: string | undefined): string {
  return name !== undefined && typstKeywordKinds.has(name)
    ? "var(--tok-keyword)"
    : "var(--tok-function)";
}

// typst.app parity: an ident directly under a FieldAccess node gets the
// function color only when a call paren follows (node `Args` starts right
// after the ident). Plain field reads stay default-colored (null = no deco).
export function fieldAccessColor(name: string | undefined): string | null {
  return name === "Args" ? "var(--tok-function)" : null;
}

function tokenDecoration(color: string): Decoration {
  return Decoration.mark({ attributes: { style: `color:${color}` } });
}

function buildTypstDecorations(view: EditorView): DecorationSet {
  const tree = syntaxTree(view.state);
  const nameAt = new Map<number, string>();
  // `Args` and its first child `LeftParen` share a start offset, so the
  // generic name map keeps only the last one. Keep the call-paren starts
  // in their own set: an `Args` starting right after an ident means the
  // ident is called, not just read.
  const argsStarts = new Set<number>();
  const hashEnds: number[] = [];
  const fieldIdents: Array<{ from: number; to: number }> = [];
  tree.iterate({
    enter(node) {
      nameAt.set(node.from, node.name);
      if (node.name === "Args") argsStarts.add(node.from);
      if (node.name === "Hash") hashEnds.push(node.to);
      if (node.name === "Ident" && node.node.parent?.name === "FieldAccess") {
        fieldIdents.push({ from: node.from, to: node.to });
      }
    },
  });
  const decorations = [];
  for (const end of hashEnds) {
    // the `#` is exactly one character: mark [end - 1, end)
    decorations.push(tokenDecoration(hashColorFor(nameAt.get(end))).range(end - 1, end));
  }
  for (const { from, to } of fieldIdents) {
    const color = fieldAccessColor(argsStarts.has(to) ? "Args" : undefined);
    if (color !== null) decorations.push(tokenDecoration(color).range(from, to));
  }
  return Decoration.set(decorations, true);
}

export const typstHighlightDecorations: Extension = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet;

    constructor(view: EditorView) {
      this.decorations = buildTypstDecorations(view);
    }

    update(update: ViewUpdate): void {
      if (
        update.docChanged ||
        update.viewportChanged ||
        syntaxTree(update.startState) !== syntaxTree(update.state)
      ) {
        this.decorations = buildTypstDecorations(update.view);
      }
    }
  },
  { decorations: (plugin) => plugin.decorations },
);
