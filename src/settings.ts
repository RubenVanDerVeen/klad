export interface Settings {
  wrap: boolean;
  zoom: number;
  previewZoom: number; // 0 = fit width; else 10..500 percent
  fontFamily: string;
  fontSize: number;
  theme: string; // theme id: built-in slug or custom theme slug
  ai: AiSettings;
}

export interface AiProviderSettings {
  baseUrl: string;
  apiKey: string;
  model: string;
}

export interface AiSettings {
  provider: "openai" | "anthropic";
  openai: AiProviderSettings;
  anthropic: AiProviderSettings;
}

export const DEFAULT_SETTINGS: Settings = {
  wrap: true,
  zoom: 100,
  previewZoom: 0,
  fontFamily: "Consolas",
  fontSize: 14,
  theme: "light",
  ai: {
    provider: "openai",
    openai: { baseUrl: "https://api.openai.com/v1", apiKey: "", model: "" },
    anthropic: { baseUrl: "https://api.anthropic.com", apiKey: "", model: "" },
  },
};

const KEY = "klad-settings";

export function clampZoom(z: number): number {
  return Math.min(500, Math.max(10, z));
}

export function clampFontSize(n: number): number {
  return Math.min(72, Math.max(8, n));
}

// 0 = fit width (a valid value, not "unset"); everything else is a percent.
function clampPreviewZoom(z: unknown): number {
  const n = typeof z === "number" && Number.isFinite(z) ? z : 0;
  if (n === 0) return 0;
  return Math.min(500, Math.max(10, Math.round(n)));
}

function clampStr(v: unknown, max: number): string {
  return typeof v === "string" ? v.trim().slice(0, max) : "";
}

function parseProviderSettings(raw: unknown, defBaseUrl: string): AiProviderSettings {
  const o = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  return { baseUrl: clampStr(o.baseUrl, 200) || defBaseUrl, apiKey: clampStr(o.apiKey, 400), model: clampStr(o.model, 100) };
}

export function parseAiSettings(raw: unknown): AiSettings {
  const o = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const provider = o.provider === "anthropic" ? "anthropic" : "openai";
  return {
    provider,
    openai: parseProviderSettings(o.openai, "https://api.openai.com/v1"),
    anthropic: parseProviderSettings(o.anthropic, "https://api.anthropic.com"),
  };
}

export function parseSettings(raw: string | null): Settings {
  if (!raw) return { ...DEFAULT_SETTINGS, ai: parseAiSettings(undefined) };
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return { ...DEFAULT_SETTINGS, ai: parseAiSettings(undefined) };
  }
  const obj = (typeof data === "object" && data !== null ? data : {}) as Record<string, unknown>;
  const out = { ...DEFAULT_SETTINGS, ai: parseAiSettings(obj.ai) };
  if (typeof obj.wrap === "boolean") out.wrap = obj.wrap;
  if (typeof obj.zoom === "number") out.zoom = clampZoom(obj.zoom);
  out.previewZoom = clampPreviewZoom(obj.previewZoom);
  if (typeof obj.fontFamily === "string") out.fontFamily = obj.fontFamily;
  if (typeof obj.fontSize === "number") out.fontSize = clampFontSize(obj.fontSize);
  if (typeof obj.theme === "string") {
    const trimmed = obj.theme.trim();
    if (trimmed.length > 0 && trimmed.length <= 60) out.theme = trimmed;
  }
  return out;
}

export function loadSettings(): Settings {
  return parseSettings(
    typeof localStorage === "undefined" ? null : localStorage.getItem(KEY),
  );
}

export function saveSettings(s: Settings): void {
  localStorage.setItem(KEY, JSON.stringify(s));
}
