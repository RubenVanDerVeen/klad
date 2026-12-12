import { renderMarkdown } from "./render";
import { compileTypst, type PageSize, type TypstError, type TypstResult } from "./fileio";
import { parseCsv, sniffDelimiter } from "./csv";
import { mountRichBlocks } from "./rich-blocks";
import { resolveImages } from "./images";
import { loadSettings, saveSettings } from "./settings";

export function debounce<T extends unknown[]>(
  fn: (...args: T) => void,
  ms: number,
): (...args: T) => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return (...args: T) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), ms);
  };
}

function pane(): HTMLElement {
  return document.getElementById("preview")!;
}

// --- preview-kind state ---------------------------------------------------

export type PreviewKind = "md" | "typ" | "csv";
let previewKind: PreviewKind = "md";

export function setPreviewKind(kind: PreviewKind): void {
  previewKind = kind;
}

// --- preview base dir (for relative image resolution) -----------------------

let previewBaseDir: string | null = null;

/** Directory of the active tab's file; null for untitled tabs. */
export function setPreviewBaseDir(path: string | null): void {
  previewBaseDir = path;
}

// --- typst project provider (workspace mode) -------------------------------

export interface TypstProject {
  path: string | null;
  root: string | null;
  overrides: Record<string, string>;
}

// ponytail: function-valued so every compile reads fresh tab state; mirrors
// setPreviewBaseDir but the closure captures live views/active tab.
let typstProjectProvider: (() => TypstProject | null) | null = null;

export function setTypstProjectProvider(fn: (() => TypstProject | null) | null): void {
  typstProjectProvider = fn;
}

export function typstCompileArgs(
  text: string,
  proj: TypstProject | null,
): [string, string | null, string | null, Record<string, string>] {
  return [text, proj?.path ?? null, proj?.root ?? null, proj?.overrides ?? {}];
}

// ponytail: tracks the root passed to the most recent compile so the error
// bar can hide Source::detached's "/main.typ" file prefix in single-file mode.
let lastCompileRoot: string | null = null;

// --- visibility -----------------------------------------------------------

let visible = false;

export function isPreviewVisible(): boolean {
  return visible;
}

export function setPreviewVisible(on: boolean): void {
  visible = on;
  pane().hidden = !on;
  if (!on) hideErrorBar();
}

// --- race guard (spec §4.2) ----------------------------------------------
// Pure helper exported for testing. A stale compile (older token) must not
// overwrite the pane after a newer compile has already applied.
export function pickRender(currentToken: number, latestToken: number): boolean {
  return currentToken === latestToken;
}

let renderToken = 0;

// --- error bar (built from TS; no index.html change) ----------------------

let errorBar: HTMLElement | null = null;

function errorBarEl(): HTMLElement {
  // isConnected check: pane().innerHTML wipes the bar on a successful render;
  // recreate it lazily instead of returning an orphaned node.
  if (errorBar?.isConnected) return errorBar;
  const el = document.createElement("div");
  el.id = "preview-error";
  el.hidden = true;

  const msg = document.createElement("span");
  msg.className = "preview-error-msg";
  el.appendChild(msg);

  const count = document.createElement("span");
  count.className = "preview-error-count";
  el.appendChild(count);

  const close = document.createElement("button");
  close.type = "button";
  close.className = "preview-error-close";
  close.setAttribute("aria-label", "Dismiss error");
  close.textContent = "✕";
  close.addEventListener("click", () => {
    el.hidden = true;
  });
  el.appendChild(close);

  pane().prepend(el);
  errorBar = el;
  return el;
}

function showErrorBar(errors: TypstError[]): void {
  // ponytail: Source::detached still interns FileId(Project, /main.typ), so
  // err.file is non-null without a workspace — gate the file prefix on root.
  const first = errors[0]!;
  const filePart = first.file != null && lastCompileRoot != null ? `${first.file}:` : "";
  const linePart = first.line != null ? `line ${first.line}: ` : "";
  const el = errorBarEl();
  const text = `${filePart}${linePart}${first.message}`;
  const extra = errors.length - 1;
  const more = extra > 0 ? ` (+${extra} more)` : "";
  el.querySelector<HTMLElement>(".preview-error-msg")!.textContent = text;
  el.title = `${text}${more}`;
  el.querySelector<HTMLElement>(".preview-error-count")!.textContent =
    extra > 0 ? `+${extra}` : "";
  el.hidden = false;
}

function hideErrorBar(): void {
  if (errorBar) errorBar.hidden = true;
}

// --- render paths ---------------------------------------------------------

function applyTypstResult(result: TypstResult): void {
  if (result.errors.length > 0) {
    showErrorBar(result.errors);
    return; // keep last-good pane contents
  }
  hideErrorBar();
  const p = pane();
  p.classList.add("typst-preview"); // scopes the flex layout to typst renders
  p.innerHTML = `<div class="typst-doc">${result.pages
    .map((svg) => `<div class="typst-page">${svg}</div>`)
    .join("")}</div>`;
  lastRender = { gen: result.gen, pageSizes: result.page_sizes };
  ensureZoomBar(p);
  refreshZoomUI();
}

// --- typst preview zoom ----------------------------------------------------

const PT_TO_PX = 96 / 72;

// 0 = fit width; else an explicit percent (10..500).
let previewZoom = 0;

// Last successful typst render; gen is consumed by the jump path.
let lastRender: { gen: number; pageSizes: PageSize[] } | null = null;

let zoomBarEl: HTMLElement | null = null;

export function clampZoomPercent(z: number): number {
  return Math.min(500, Math.max(10, Math.round(z)));
}

export function computeFitScale(paneWidth: number, pageSizes: { width: number }[]): number {
  if (!pageSizes.length || paneWidth <= 32) return 100;
  const maxPx = Math.max(...pageSizes.map((p) => p.width)) * PT_TO_PX;
  // unrounded: the fit scale tracks the pane width exactly, rounding is for explicit zoom
  return Math.min(500, Math.max(10, ((paneWidth - 32) / maxPx) * 100));
}

function effectiveZoomPercent(): number {
  if (previewZoom !== 0) return previewZoom;
  return computeFitScale(pane().clientWidth, lastRender?.pageSizes ?? []);
}

function applyZoom(docEl: HTMLElement): void {
  docEl.style.setProperty("zoom", String(effectiveZoomPercent() / 100));
}

function persistPreviewZoom(z: number): void {
  const s = loadSettings(); // fresh parse: don't clobber the other settings
  s.previewZoom = z;
  saveSettings(s);
}

function setPreviewZoom(z: number): void {
  // 0 means "fit width" and must survive the 10..500 clamp
  previewZoom = z === 0 ? 0 : clampZoomPercent(z);
  persistPreviewZoom(previewZoom);
  refreshZoomUI();
}

function nudgePreviewZoom(delta: number): void {
  setPreviewZoom(effectiveZoomPercent() + delta);
}

function onPreviewWheel(e: WheelEvent): void {
  if (!e.ctrlKey) return;
  e.preventDefault();
  nudgePreviewZoom(e.deltaY < 0 ? 10 : -10);
}

function zoomLabel(): string {
  return previewZoom === 0 ? "Fit" : `${previewZoom}%`;
}

function buildZoomBar(): HTMLElement {
  const bar = document.createElement("div");
  bar.className = "typst-zoom";
  const mk = (text: string, onClick: () => void): HTMLButtonElement => {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = text;
    b.addEventListener("click", (ev) => {
      ev.stopPropagation(); // a control click is never a jump click
      onClick();
    });
    return b;
  };
  const label = document.createElement("span");
  label.className = "typst-zoom-label";
  bar.append(
    mk("−", () => nudgePreviewZoom(-10)),
    label,
    mk("+", () => nudgePreviewZoom(10)),
    mk("Fit", () => setPreviewZoom(0)),
  );
  return bar;
}

function ensureZoomBar(pane: HTMLElement): HTMLElement {
  if (zoomBarEl?.isConnected) return zoomBarEl;
  zoomBarEl = buildZoomBar();
  pane.appendChild(zoomBarEl);
  refreshZoomUI();
  return zoomBarEl;
}

function refreshZoomUI(): void {
  const label = zoomBarEl?.querySelector<HTMLElement>(".typst-zoom-label");
  if (label) label.textContent = zoomLabel();
  const docEl = pane().querySelector<HTMLElement>(".typst-doc");
  if (docEl) applyZoom(docEl);
}

export function initPreviewZoom(): void {
  const p = pane();
  previewZoom = loadSettings().previewZoom;
  p.addEventListener("wheel", onPreviewWheel, { capture: true, passive: false });
  if (typeof ResizeObserver !== "undefined") {
    // the pane observer also covers window resizes and splitter drags;
    // observe() roots the observer, no module-level handle needed
    const observer = new ResizeObserver(() => {
      if (previewZoom === 0) refreshZoomUI();
    });
    observer.observe(p);
  }
}

async function renderTypstNow(text: string): Promise<void> {
  const token = ++renderToken;
  const proj = typstProjectProvider?.() ?? null;
  lastCompileRoot = proj?.root ?? null;
  const result = await compileTypst(...typstCompileArgs(text, proj));
  if (!pickRender(token, renderToken)) return; // stale; a newer render is in flight
  applyTypstResult(result);
}

export function renderPreviewNow(text: string): void {
  if (!visible) return;
  // markdown/CSV keep the pane's normal block layout
  if (previewKind !== "typ") pane().classList.remove("typst-preview");
  if (previewKind === "csv") {
    hideErrorBar();
    pane().innerHTML = renderCsvTable(text);
    return;
  }
  if (previewKind === "typ") {
    void renderTypstNow(text); // fire-and-forget; race-guarded internally
    return;
  }
  // hide any typ error bar from the previous tab — sync md render doesn't go through applyTypstResult
  hideErrorBar();
  pane().innerHTML = renderMarkdown(text);
  resolveImages(pane(), previewBaseDir);
  void mountRichBlocks(pane()); // fire-and-forget; guards detached nodes itself
}

const updatePreviewMd = debounce(renderPreviewNow, 150);
const updatePreviewTyp = debounce(renderPreviewNow, 400);

export function updatePreview(text: string): void {
  if (previewKind === "typ") updatePreviewTyp(text);
  else updatePreviewMd(text);
}

export function syncPreviewScroll(scroller: HTMLElement): void {
  // ponytail: proportional scroll sync; upgrade to heading-anchor mapping if drift annoys
  const p = pane();
  const max = scroller.scrollHeight - scroller.clientHeight;
  if (max <= 0) return;
  const ratio = scroller.scrollTop / max;
  const previewMax = p.scrollHeight - p.clientHeight;
  if (previewMax <= 0) return;
  p.scrollTop = ratio * previewMax;
}

// --- csv table render -----------------------------------------------------

const MAX_CSV_ROWS = 5000;

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function renderCsvTable(text: string): string {
  const rows = parseCsv(text, sniffDelimiter(text));
  if (rows.length === 0) return "";
  const cols = rows.reduce((m, r) => Math.max(m, r.length), 0);
  const pad = (r: string[]): string[] => {
    const out = r.slice(0, cols);
    while (out.length < cols) out.push("");
    return out;
  };
  const head = pad(rows[0]!);
  const body = rows.slice(1);
  let html =
    "<table><thead><tr>" +
    head.map((h) => `<th>${escapeHtml(h)}</th>`).join("") +
    "</tr></thead><tbody>";
  for (const row of body.slice(0, MAX_CSV_ROWS)) {
    html +=
      "<tr>" +
      pad(row)
        .map((cell) => `<td>${escapeHtml(cell)}</td>`)
        .join("") +
      "</tr>";
  }
  html += "</tbody></table>";
  if (body.length > MAX_CSV_ROWS) {
    html += `<p class="csv-note">… ${(body.length - MAX_CSV_ROWS).toLocaleString()} more rows (preview truncated)</p>`;
  }
  return html;
}
