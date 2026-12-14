// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from "vitest";
import {
  RECENT_FOLDERS_LIMIT,
  parseRecentFolders,
  loadRecentFolders,
  recordRecentFolder,
  removeRecentFolder,
} from "../recents";

beforeEach(() => {
  localStorage.clear();
});

describe("parseRecentFolders", () => {
  it("accepts {folders: string[]}", () => {
    expect(parseRecentFolders(JSON.stringify({ folders: ["/a", "/b"] }))).toEqual(["/a", "/b"]);
  });
  it("accepts an empty folders array", () => {
    expect(parseRecentFolders(JSON.stringify({ folders: [] }))).toEqual([]);
  });
  it("rejects null, junk, partial, and non-string entries", () => {
    expect(parseRecentFolders(null)).toBeNull();
    expect(parseRecentFolders("{")).toBeNull();
    expect(parseRecentFolders(JSON.stringify({}))).toBeNull();
    expect(parseRecentFolders(JSON.stringify({ folders: "nope" }))).toBeNull();
    expect(parseRecentFolders(JSON.stringify({ folders: ["/a", 42] }))).toBeNull();
    expect(parseRecentFolders(JSON.stringify({ folders: [""] }))).toBeNull();
  });
  it("caps oversized stored lists at the limit", () => {
    const many = Array.from({ length: RECENT_FOLDERS_LIMIT + 5 }, (_, i) => `/d${i}`);
    expect(parseRecentFolders(JSON.stringify({ folders: many }))).toEqual(
      many.slice(0, RECENT_FOLDERS_LIMIT),
    );
  });
});

describe("localStorage round-trip", () => {
  it("missing key loads as []", () => {
    expect(loadRecentFolders()).toEqual([]);
  });
  it("record then load round-trips", () => {
    recordRecentFolder("/w");
    expect(loadRecentFolders()).toEqual(["/w"]);
  });
  it("record returns the updated list", () => {
    expect(recordRecentFolder("/x")).toEqual(["/x"]);
  });
});

describe("recordRecentFolder", () => {
  it("prepends and dedupes (moves an existing entry to front)", () => {
    recordRecentFolder("/a");
    recordRecentFolder("/b");
    recordRecentFolder("/a");
    expect(loadRecentFolders()).toEqual(["/a", "/b"]);
  });
  it("caps the list at the limit, dropping the oldest", () => {
    for (let i = 0; i < RECENT_FOLDERS_LIMIT + 2; i++) recordRecentFolder(`/d${i}`);
    const expected = Array.from(
      { length: RECENT_FOLDERS_LIMIT },
      (_, i) => `/d${RECENT_FOLDERS_LIMIT + 1 - i}`,
    );
    expect(loadRecentFolders()).toEqual(expected);
  });
});

describe("removeRecentFolder", () => {
  it("removes a matching entry", () => {
    recordRecentFolder("/a");
    recordRecentFolder("/b");
    removeRecentFolder("/a");
    expect(loadRecentFolders()).toEqual(["/b"]);
  });
  it("is a no-op for an absent entry", () => {
    recordRecentFolder("/a");
    removeRecentFolder("/zzz");
    expect(loadRecentFolders()).toEqual(["/a"]);
  });
});
