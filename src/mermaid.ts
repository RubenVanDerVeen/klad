// Adapter over schets/mermaid (the shared note-syntax package). Rendering,
// idempotency and theme application live there; this file keeps klad's own
// theme decision: schets takes an explicit theme, klad reads it off
// <html data-theme>. klad's mapping keeps undefined -> "default" (schets
// inverts that default), and klad owns the data-theme observer.
import { applyMermaidTheme as apply, type MermaidTheme } from "schets/mermaid";
import { renderMermaidBlocks } from "schets/mermaid";

export { renderMermaidBlocks };

/** klad themes: only "dark" is dark; light/undefined → "default". */
export function mermaidThemeFor(dataTheme: string | null | undefined): MermaidTheme {
  return dataTheme === "dark" ? "dark" : "default";
}

/** schets takes an explicit theme; klad reads it off the document. */
async function applyMermaidTheme(): Promise<void> {
  await apply(mermaidThemeFor(document.documentElement.dataset.theme));
}

// ponytail: the guard is for the node-env test suites that import preview.ts;
// a browser always has MutationObserver. Upgrade path: none needed - the
// observer is the whole point of keeping the theme decision klad-side.
if (typeof MutationObserver !== "undefined") {
  new MutationObserver(() => void applyMermaidTheme()).observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["data-theme"],
  });
}
