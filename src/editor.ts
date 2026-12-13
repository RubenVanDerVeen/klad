import { defaultKeymap, history, historyKeymap } from "@codemirror/commands";
import { gotoLine, openSearchPanel, search, searchKeymap } from "@codemirror/search";
import { Annotation, Compartment, EditorState, Extension, StateEffect, StateField } from "@codemirror/state";
import { Decoration, DecorationSet, EditorView, highlightActiveLineGutter, keymap, lineNumbers } from "@codemirror/view";
import { LanguageSupport, syntaxHighlighting } from "@codemirror/language";
import { markdown } from "@codemirror/lang-markdown";
import { typst_lezer } from "codemirror-lang-typst/lezer";
import { highlightStyle, typstHighlightDecorations } from "./highlight";
import { wrapIndentExtension } from "./wrapindent";

const wrapCompartment = new Compartment();
const langCompartment = new Compartment();

// Document kinds, matching the preview kinds; main.ts maps null/absent -> "none".
export type DocKind = "md" | "typ" | "csv" | "none";

/**
 * Bare typst grammar without the package's default support bundle
 * (folding/indent/lint + its own HighlightStyle). Our CSS-var HighlightStyle
 * rides along as the later extension, so it wins.
 */
function typstLanguage(): Extension {
  const support = typst_lezer();
  return support instanceof LanguageSupport ? support.language : support;
}

export function languageExtension(kind: DocKind): Extension {
  switch (kind) {
    case "typ":
      return [typstLanguage(), syntaxHighlighting(highlightStyle)];
    case "md":
      return [markdown(), syntaxHighlighting(highlightStyle)];
    default:
      return [];
  }
}

export function setLanguage(view: EditorView, kind: DocKind): void {
  view.dispatch({ effects: langCompartment.reconfigure(languageExtension(kind)) });
}

// Marks transactions produced by setText so the dirty listener can ignore them.
const programmatic = Annotation.define<boolean>();

// --- line flash (render->code jumps) ---------------------------------------

const flashEffect = StateEffect.define<{ line: number; on: boolean }>();

export const flashField = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(value, tr) {
    for (const e of tr.effects) {
      if (!e.is(flashEffect)) continue;
      if (!e.value.on) {
        value = Decoration.none;
        continue;
      }
      const n = Math.min(Math.max(1, e.value.line), tr.state.doc.lines);
      value = Decoration.set([
        Decoration.line({ class: "cm-flash-line" }).range(tr.state.doc.line(n).from),
      ]);
    }
    return value;
  },
  provide: (f) => EditorView.decorations.from(f),
});

/** Briefly highlight a line (used by render->code jumps). */
export function flashLine(view: EditorView, line: number): void {
  view.dispatch({ effects: flashEffect.of({ line, on: true }) });
  setTimeout(() => view.dispatch({ effects: flashEffect.of({ line, on: false }) }), 800);
}

export function createEditor(
  parent: HTMLElement,
  onDocChanged: () => void,
  onCursor: (line: number, col: number) => void,
  initialWrap: boolean = true,
  kind: DocKind = "none",
): EditorView {
  return new EditorView({
    state: EditorState.create({
      extensions: [
        lineNumbers(),
        highlightActiveLineGutter(),
        history(),
        search({ top: true }),
        // custom bindings first so they win over searchKeymap defaults:
        // Ctrl+G = go to line (Notepad convention), Ctrl+H = replace
        keymap.of([
          { key: "Mod-g", run: gotoLine },
          { key: "Mod-h", run: openSearchPanel },
        ]),
        keymap.of([...defaultKeymap, ...historyKeymap, ...searchKeymap]),
        wrapCompartment.of(
          initialWrap ? [EditorView.lineWrapping, wrapIndentExtension] : [],
        ),
        langCompartment.of(languageExtension(kind)),
        flashField,
        typstHighlightDecorations,
        EditorView.updateListener.of((u) => {
          if (u.docChanged) {
            const isProgrammatic = u.transactions.some(
              (tr) => tr.annotation(programmatic) === true,
            );
            if (!isProgrammatic) onDocChanged();
          }
          if (u.selectionSet || u.docChanged) {
            const pos = u.state.selection.main.head;
            const line = u.state.doc.lineAt(pos);
            onCursor(line.number, pos - line.from + 1);
          }
        }),
      ],
    }),
    parent,
  });
}

export function setWrap(view: EditorView, on: boolean): void {
  view.dispatch({
    effects: wrapCompartment.reconfigure(
      on ? [EditorView.lineWrapping, wrapIndentExtension] : [],
    ),
  });
}

export function getText(view: EditorView): string {
  return view.state.doc.toString();
}

export function setText(view: EditorView, text: string): void {
  view.dispatch({
    changes: { from: 0, to: view.state.doc.length, insert: text },
    annotations: programmatic.of(true),
  });
}
