import { describe, expect, it } from "vitest";
import { lineDiff, toUnifiedHunks } from "../ai/diff";

describe("lineDiff", () => {
  it("identical text is all context", () => {
    const d = lineDiff("a\nb\nc", "a\nb\nc");
    expect(d.every((l) => l.kind === "ctx")).toBe(true);
  });

  it("single-line replacement yields del then add with context around", () => {
    const d = lineDiff("one\ntwo\nthree", "one\nTWO\nthree");
    expect(d).toEqual([
      { kind: "ctx", text: "one" },
      { kind: "del", text: "two" },
      { kind: "add", text: "TWO" },
      { kind: "ctx", text: "three" },
    ]);
  });

  it("pure insertion keeps context and only add lines", () => {
    const d = lineDiff("a\nz", "a\nb\nc\nz");
    const kinds = d.map((l) => l.kind).join(",");
    expect(kinds).toBe("ctx,add,add,ctx");
  });

  it("empty old text is all adds (new file)", () => {
    const d = lineDiff("", "x\ny");
    expect(d).toEqual([{ kind: "add", text: "x" }, { kind: "add", text: "y" }]);
  });

  it("falls back to whole-block del/add when the middle exceeds the guard", () => {
    const big = Array.from({ length: 1600 }, (_, i) => `l${i}`);
    const d = lineDiff(big.join("\n"), "different");
    expect(d.filter((l) => l.kind === "del").length).toBe(1600);
    expect(d.filter((l) => l.kind === "add").length).toBe(1);
  });
});

describe("toUnifiedHunks", () => {
  it("groups changes within 2*context+1 lines into one hunk", () => {
    const lines = [
      { kind: "ctx" as const, text: "1" }, { kind: "del" as const, text: "2" },
      { kind: "add" as const, text: "2'" }, { kind: "ctx" as const, text: "3" },
      { kind: "ctx" as const, text: "4" }, { kind: "add" as const, text: "6" },
    ];
    expect(toUnifiedHunks(lines, 1)).toHaveLength(1);
  });

  it("splits distant changes into separate hunks", () => {
    const lines = [
      { kind: "del" as const, text: "a" },
      ...Array.from({ length: 10 }, (_, i) => ({ kind: "ctx" as const, text: `c${i}` })),
      { kind: "add" as const, text: "z" },
    ];
    expect(toUnifiedHunks(lines, 1)).toHaveLength(2);
  });
});
