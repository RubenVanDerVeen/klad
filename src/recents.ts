// Recent workspace folders (MRU list), persisted in localStorage.
// Follows the per-module storage discipline of workspace.ts / settings.ts:
// shape-checked parse, best-effort persistence, never throws.

const KEY = "klad-recent-folders";

export const RECENT_FOLDERS_LIMIT = 10;

function isNonEmptyString(v: unknown): v is string {
  return typeof v === "string" && v.length > 0;
}

/** Parse a stored payload; null when invalid. Caps the list at the limit. */
export function parseRecentFolders(raw: string | null): string[] | null {
  if (raw === null) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null) return null;
    const folders = (parsed as { folders?: unknown }).folders;
    if (!Array.isArray(folders) || !folders.every(isNonEmptyString)) return null;
    return folders.slice(0, RECENT_FOLDERS_LIMIT);
  } catch {
    return null;
  }
}

function persist(folders: string[]): void {
  try {
    if (typeof localStorage === "undefined") return;
    localStorage.setItem(KEY, JSON.stringify({ folders }));
  } catch {
    // best-effort: storage unavailable or full
  }
}

/** Load the MRU list; [] when absent or invalid. */
export function loadRecentFolders(): string[] {
  try {
    const raw =
      typeof localStorage === "undefined" ? null : localStorage.getItem(KEY);
    return parseRecentFolders(raw) ?? [];
  } catch {
    return [];
  }
}

/** Dedupe, move to front, cap, persist best-effort; returns the new list. */
export function recordRecentFolder(dir: string): string[] {
  const folders = loadRecentFolders().filter((f) => f !== dir);
  folders.unshift(dir);
  const capped = folders.slice(0, RECENT_FOLDERS_LIMIT);
  persist(capped);
  return capped;
}

/** Remove an exact match if present; returns the new list. */
export function removeRecentFolder(dir: string): string[] {
  const folders = loadRecentFolders().filter((f) => f !== dir);
  persist(folders);
  return folders;
}
