// Adapter over the shared schets syntax package (public npm package).
// Grammar, math, extensions and the DOMPurify sanitize config live there;
// this file only pins klad's feature flags and error tolerance.
import { createRenderer } from "schets/render";
import { escapeHtml } from "schets/grammar";

const renderer = createRenderer({ features: { frontmatterTable: true } });

/** klad's preview survives a marked parse crash: show the raw text. */
export function renderMarkdown(text: string): string {
  try {
    return renderer.renderMarkdown(text);
  } catch {
    return `<pre>${escapeHtml(text)}</pre>`;
  }
}
