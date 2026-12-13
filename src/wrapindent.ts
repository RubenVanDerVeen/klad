import { EditorState, StateField } from "@codemirror/state";
import { Decoration, EditorView, type DecorationSet } from "@codemirror/view";

const MAX_INDENT_COLUMNS = 40;

// Expanded column count of the leading whitespace of `text`.
// Spaces count 1, tabs count tabSize. Capped at MAX_INDENT_COLUMNS.
export function indentColumns(text: string, tabSize: number): number {
  let columns = 0;
  for (const ch of text) {
    if (ch === " ") columns += 1;
    else if (ch === "\t") columns += tabSize;
    else break;
  }
  return Math.min(columns, MAX_INDENT_COLUMNS);
}

function buildIndentDecorations(state: EditorState): DecorationSet {
  const entries = [];
  const tabSize = state.tabSize;
  for (let i = 1; i <= state.doc.lines; i += 1) {
    const line = state.doc.line(i);
    const columns = indentColumns(line.text, tabSize);
    if (columns === 0) continue;
    if (line.text.trim().length === 0) continue; // blank lines: nothing to align
    const deco = Decoration.line({
      attributes: {
        // margin-left (not padding-left:calc(...)) keeps the base theme's
        // computed paddingLeft numeric ("6px"), which CodeMirror needs for
        // its selection-rectangle math (parseInt on a calc() value is NaN).
        // text-indent pulls the first visual row back so the literal leading
        // whitespace and the wrapped rows align on the indent column.
        style: `margin-left:${columns}ch; text-indent:-${columns}ch`,
      },
    });
    entries.push(deco.range(line.from));
  }
  return Decoration.set(entries, true);
}

export const wrapIndentExtension = StateField.define<DecorationSet>({
  create: buildIndentDecorations,
  update(value, tr) {
    return tr.docChanged || tr.reconfigured
      ? buildIndentDecorations(tr.state)
      : value;
  },
  provide: (f) => EditorView.decorations.from(f),
});
