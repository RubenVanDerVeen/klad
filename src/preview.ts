import { renderMarkdown } from "./markdown";
import {
  compileTypst,
  typstJumpFromClick,
  typstJumpFromCursor,
  type JumpTarget,
  type PagePoint,
  type PageSize,
  type TypstError,
  type TypstResult,
} from "./fileio";
import { parseCsv, sniffDelimiter } from "./csv";
import { renderMermaidBlocks } from "./mermaid";
import { renderPlotBlocks } from "./plot";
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

/**
 * Scroll container of the preview pane: the typst doc when present (it owns the
 * scrolling in typst mode), the pane itself for markdown/CSV.
 */
function scrollEl(): HTMLElement {
  const p = pane();
  return p.querySelector<HTMLElement>(".typst-doc") ?? p;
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

/** Cross-boundary contract with the Rust stubs: see `TYPST_UNAVAILABLE` in
 *  `src-tauri/src/typst_compile.rs` (lite builds only). Change both together. */
export const TYPST_UNAVAILABLE_MARKER = "typst-preview-unavailable";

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

/**
 * Replace the pane's content without losing the scroll position: the browser
 * clamps a restored value to the new content's height on its own.
 */
function withScrollPreserved(fn: () => void): void {
  const el = scrollEl();
  const top = el.scrollTop;
  const left = el.scrollLeft;
  fn();
  // the innerHTML wipe recreates the doc, so restore into the current one
  const after = scrollEl();
  after.scrollTop = top;
  after.scrollLeft = left;
}

function applyTypstResult(result: TypstResult): void {
  if (result.errors.length > 0) {
    showErrorBar(result.errors);
    return; // keep last-good pane contents
  }
  hideErrorBar();
  const p = pane();
  p.classList.add("typst-preview"); // scopes the flex layout to typst renders
  withScrollPreserved(() => {
    p.innerHTML = `<div class="typst-doc">${result.pages
      .map((svg) => `<div class="typst-page">${svg}</div>`)
      .join("")}</div>`;
    lastRender = { gen: result.gen, pageSizes: result.page_sizes };
    ensureZoomBar(p);
    refreshZoomUI();
  });
  observeTypstDoc();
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
  // the doc's clientWidth excludes its own scrollbar: the exact fit width
  const doc = pane().querySelector<HTMLElement>(".typst-doc");
  const width = doc ? doc.clientWidth : pane().clientWidth;
  return computeFitScale(width, lastRender?.pageSizes ?? []);
}

/** Zoom the pages, not the doc: the doc stays the unzoomed scroll container. */
function applyZoom(docEl: HTMLElement): void {
  const z = String(effectiveZoomPercent() / 100);
  docEl.querySelectorAll<HTMLElement>(".typst-page").forEach((page) => {
    page.style.setProperty("zoom", z);
  });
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
  if (!e.ctrlKey || previewKind !== "typ") return;
  e.preventDefault();
  nudgePreviewZoom(e.deltaY < 0 ? 10 : -10);
}

// --- preview drag-pan ------------------------------------------------------

interface PanState {
  pointerId: number;
  startX: number;
  startY: number;
  scrollLeft: number;
  scrollTop: number;
  moved: boolean;
}

let panState: PanState | null = null;
let suppressNextClick = false;

/** True when the pointer moved far enough to count as a drag, not a click. */
export function dragThresholdExceeded(dx: number, dy: number, threshold = 4): boolean {
  return Math.abs(dx) > threshold || Math.abs(dy) > threshold;
}

function onPreviewPointerDown(e: PointerEvent): void {
  if (e.pointerType !== "mouse" && e.pointerType !== "pen") return;
  if (e.button !== 0) return;
  const target = e.target as HTMLElement | null;
  if (target?.closest(".typst-zoom")) return; // zoom bar buttons stay clickable
  suppressNextClick = false;
  const p = pane();
  p.classList.remove("panning"); // clear a stale class from an aborted drag
  const el = scrollEl();
  panState = {
    pointerId: e.pointerId,
    startX: e.clientX,
    startY: e.clientY,
    scrollLeft: el.scrollLeft,
    scrollTop: el.scrollTop,
    moved: false,
  };
}

function onPreviewPointerMove(e: PointerEvent): void {
  if (!panState || e.pointerId !== panState.pointerId) return;
  const dx = e.clientX - panState.startX;
  const dy = e.clientY - panState.startY;
  if (!panState.moved && dragThresholdExceeded(dx, dy)) {
    panState.moved = true;
    // Capture only once it is a real drag: plain clicks must keep their
    // original target so onPreviewClick can resolve jumps via e.target.
    pane().setPointerCapture(panState.pointerId);
    pane().classList.add("panning");
  }
  if (!panState.moved) return;
  const el = scrollEl();
  el.scrollLeft = panState.scrollLeft - dx;
  el.scrollTop = panState.scrollTop - dy;
}

function onPreviewPointerUp(e: PointerEvent): void {
  if (!panState || e.pointerId !== panState.pointerId) return;
  pane().classList.remove("panning");
  suppressNextClick = panState.moved;
  panState = null;
}

// A cancel produces no follow-up click: reset without arming the click guard.
function onPreviewPointerCancel(e: PointerEvent): void {
  if (!panState || e.pointerId !== panState.pointerId) return;
  pane().classList.remove("panning");
  panState = null;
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
  pane.prepend(zoomBarEl);
  refreshZoomUI();
  return zoomBarEl;
}

function refreshZoomUI(): void {
  const label = zoomBarEl?.querySelector<HTMLElement>(".typst-zoom-label");
  if (label) label.textContent = zoomLabel();
  const docEl = pane().querySelector<HTMLElement>(".typst-doc");
  if (docEl) applyZoom(docEl);
}

let zoomObserver: ResizeObserver | null = null;
let observedDoc: HTMLElement | null = null;

/**
 * Track the current .typst-doc so the fit width refreshes when its scrollbar
 * appears or disappears.
 */
function observeTypstDoc(): void {
  if (!zoomObserver) return;
  const doc = pane().querySelector<HTMLElement>(".typst-doc");
  if (doc === observedDoc) return;
  if (observedDoc) zoomObserver.unobserve(observedDoc);
  observedDoc = doc;
  if (doc) zoomObserver.observe(doc);
}

export function initPreviewZoom(): void {
  const p = pane();
  previewZoom = loadSettings().previewZoom;
  p.addEventListener("wheel", onPreviewWheel, { capture: true, passive: false });
  if (typeof ResizeObserver !== "undefined") {
    // the pane observer also covers window resizes and splitter drags;
    // the doc observer covers its own scrollbar toggling
    zoomObserver = new ResizeObserver(() => {
      if (previewZoom === 0) refreshZoomUI();
    });
    zoomObserver.observe(p);
    observeTypstDoc();
  }
}

async function renderTypstNow(
  text: string,
  origin: "edit" | "other" = "other",
  cursorByte: number | null = null,
): Promise<void> {
  const token = ++renderToken;
  const proj = typstProjectProvider?.() ?? null;
  lastCompileRoot = proj?.root ?? null;
  let result: TypstResult;
  try {
    result = await compileTypst(...typstCompileArgs(text, proj));
  } catch (err) {
    if (String(err).includes(TYPST_UNAVAILABLE_MARKER)) {
      showErrorBar([
        { message: "Typst preview is not available in this build.", line: null, file: null },
      ]);
      return;
    }
    throw err;
  }
  if (!pickRender(token, renderToken)) return; // stale; a newer render is in flight
  applyTypstResult(result);
  // edit-follow: only after a clean render (an error keeps the last-good pane)
  if (origin === "edit" && cursorByte !== null && result.errors.length === 0) {
    await ensureEditVisible(cursorByte, result.gen);
  }
}

export function renderPreviewNow(
  text: string,
  origin: "edit" | "other" = "other",
  cursorByte: number | null = null,
): void {
  if (!visible) return;
  // markdown/CSV keep the pane's normal block layout
  if (previewKind !== "typ") pane().classList.remove("typst-preview");
  if (previewKind === "csv") {
    hideErrorBar();
    withScrollPreserved(() => {
      pane().innerHTML = renderCsvTable(text);
    });
    return;
  }
  if (previewKind === "typ") {
    void renderTypstNow(text, origin, cursorByte); // fire-and-forget; race-guarded internally
    return;
  }
  // hide any typ error bar from the previous tab — sync md render doesn't go through applyTypstResult
  hideErrorBar();
  withScrollPreserved(() => {
    pane().innerHTML = renderMarkdown(text);
  });
  resolveImages(pane(), previewBaseDir);
  void renderMermaidBlocks(pane()); // fire-and-forget; schets guards detached nodes
  void renderPlotBlocks(pane()); // 2D function-plot + 3D (plotly) payloads
}

const updatePreviewMd = debounce(renderPreviewNow, 150);
const updatePreviewTyp = debounce(renderPreviewNow, 400);

export function updatePreview(
  text: string,
  origin: "edit" | "other" = "other",
  cursorByte: number | null = null,
): void {
  if (previewKind === "typ") updatePreviewTyp(text, origin, cursorByte);
  else updatePreviewMd(text);
}

// --- jumps (render <-> code) ----------------------------------------------

let jumpHandler: ((t: JumpTarget) => void) | null = null;

/** Wire the preview's click-to-jump handler (called once at startup). */
export function initPreviewInteractions(opts: { onJumpToCode: (t: JumpTarget) => void }): void {
  jumpHandler = opts.onJumpToCode;
  const el = pane();
  el.addEventListener("click", onPreviewClick);
  el.addEventListener("pointerdown", onPreviewPointerDown);
  el.addEventListener("pointermove", onPreviewPointerMove);
  el.addEventListener("pointerup", onPreviewPointerUp);
  el.addEventListener("pointercancel", onPreviewPointerCancel);
}

function onPreviewClick(e: MouseEvent): void {
  if (suppressNextClick) {
    suppressNextClick = false;
    return;
  }
  const p = pane();
  if (p.hidden || !lastRender) return;
  const target = e.target as HTMLElement;
  if (target.closest("#preview-error") || target.closest(".typst-zoom")) return;
  const pageEl = target.closest(".typst-page") as HTMLElement | null;
  if (!pageEl) return;
  const pages = Array.from(p.querySelectorAll<HTMLElement>(".typst-page"));
  const idx = pages.indexOf(pageEl);
  const svg = pageEl.querySelector("svg");
  if (idx < 0 || idx >= lastRender.pageSizes.length || !svg) return;
  const rect = svg.getBoundingClientRect();
  if (rect.width === 0 || rect.height === 0) return;
  const size = lastRender.pageSizes[idx]!;
  // ratio math: zoom-mechanism agnostic (pt in, pt out)
  const x = ((e.clientX - rect.left) / rect.width) * size.width;
  const y = ((e.clientY - rect.top) / rect.height) * size.height;
  const gen = lastRender.gen;
  typstJumpFromClick(gen, idx + 1, x, y)
    .then((t) => {
      if (t && jumpHandler && lastRender?.gen === gen) jumpHandler(t);
    })
    .catch(() => {});
}

/** Code -> render: scroll the preview to the rendered position of `byte`. */
export async function jumpToPreview(byte: number): Promise<void> {
  const gen = lastRender?.gen;
  if (gen === undefined) return;
  try {
    const pts = await typstJumpFromCursor(gen, byte);
    if (!pts.length || lastRender?.gen !== gen) return;
    const p = pts[0]!;
    flashPreviewMarker(p.page - 1, p.x, p.y, "center");
  } catch {
    /* no-op */
  }
}

/**
 * Create the jump marker at a rendered point and append it to its page.
 * Returns null when the page, its size, or its svg is missing.
 */
function placeJumpMarker(pageIdx: number, xPt: number, yPt: number): HTMLElement | null {
  const render = lastRender;
  if (!render) return null;
  const pages = pane().querySelectorAll<HTMLElement>(".typst-page");
  const pageEl = pages[pageIdx];
  const size = render.pageSizes[pageIdx];
  const svg = pageEl?.querySelector("svg") as SVGSVGElement | null;
  if (!pageEl || !size || !svg) return null;
  // local (unzoomed) coordinates: ratio against the svg's layout box
  const marker = document.createElement("div");
  marker.className = "typst-jump-marker";
  marker.style.left = `${(xPt / size.width) * svg.clientWidth}px`;
  marker.style.top = `${(yPt / size.height) * svg.clientHeight}px`;
  pageEl.appendChild(marker);
  return marker;
}

/** Place an outline marker at a rendered position; used by both jump directions. */
export function flashPreviewMarker(
  pageIdx: number,
  xPt: number,
  yPt: number,
  mode: "center" | "nearest",
): void {
  const marker = placeJumpMarker(pageIdx, xPt, yPt);
  if (!marker) return;
  marker.scrollIntoView?.({ block: mode, inline: "center" });
  setTimeout(() => marker.remove(), 600);
}

/** After an edit: keep the cursor's rendered position visible, else scroll to it. */
async function ensureEditVisible(byte: number, gen: number): Promise<void> {
  const p = pane();
  if (p.hidden) return;
  let pts: PagePoint[];
  try {
    pts = await typstJumpFromCursor(gen, byte);
  } catch {
    return;
  }
  if (!pts.length || lastRender?.gen !== gen) return;
  const pt = pts[0]!;
  const marker = placeJumpMarker(pt.page - 1, pt.x, pt.y);
  if (!marker) return;
  // the scroll container's rect: the bars occupy the pane's top strip
  const scrollRect = scrollEl().getBoundingClientRect();
  const mRect = marker.getBoundingClientRect();
  const visible = mRect.top >= scrollRect.top && mRect.bottom <= scrollRect.bottom;
  if (!visible) {
    marker.scrollIntoView?.({ block: "nearest" });
    setTimeout(() => marker.remove(), 600);
  } else {
    marker.remove();
  }
}

// --- test seams (production behavior unchanged) ---------------------------

export const applyTypstResultForTest = applyTypstResult;

/** Test seam: runs the real typst render entry point (compile invoke mocked by the test). */
export async function renderTypstForTest(
  origin: "edit" | "other",
  cursorByte: number | null,
): Promise<void> {
  await renderTypstNow("", origin, cursorByte);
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
