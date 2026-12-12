import { describe, it, expect } from "vitest";
import { posToUtf8, utf8ToPos } from "../textpos";

describe("textpos", () => {
  it("round-trips ascii", () => {
    const s = "hello world";
    expect(posToUtf8(s, 6)).toBe(6);
    expect(utf8ToPos(s, 6)).toBe(6);
  });
  it("round-trips latin-1 accents", () => {
    const s = "héllo";
    expect(posToUtf8(s, 2)).toBe(3); // é is 2 bytes
    expect(utf8ToPos(s, 3)).toBe(2);
  });
  it("round-trips CJK", () => {
    const s = "a你b";
    expect(posToUtf8(s, 2)).toBe(4); // 你 is 3 bytes
    expect(utf8ToPos(s, 4)).toBe(2);
  });
  it("round-trips emoji (surrogate pair, 4 bytes)", () => {
    const s = "a😀b";
    expect(posToUtf8(s, 3)).toBe(5);
    expect(utf8ToPos(s, 5)).toBe(3);
  });
  it("byte inside a surrogate pair lands on pair start", () => {
    expect(utf8ToPos("😀", 2)).toBe(0);
    expect(utf8ToPos("a😀", 3)).toBe(1);
  });
  it("clamps past end", () => {
    expect(utf8ToPos("abc", 99)).toBe(3);
    expect(posToUtf8("abc", 99)).toBe(3);
  });
  it("empty string", () => {
    expect(posToUtf8("", 0)).toBe(0);
    expect(utf8ToPos("", 0)).toBe(0);
  });
});
