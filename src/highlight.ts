import { HighlightStyle } from "@codemirror/language";
import { tags as t } from "@lezer/highlight";
import { typstTags } from "codemirror-lang-typst/lezer";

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
