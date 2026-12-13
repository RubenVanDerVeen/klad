import { describe, expect, it } from "vitest";
import { dragThresholdExceeded } from "../preview";

describe("dragThresholdExceeded", () => {
  it("is false for small pointer jitter", () => {
    expect(dragThresholdExceeded(2, -3)).toBe(false);
    expect(dragThresholdExceeded(-4, 4)).toBe(false);
  });

  it("is true past the threshold on either axis", () => {
    expect(dragThresholdExceeded(5, 0)).toBe(true);
    expect(dragThresholdExceeded(0, -6)).toBe(true);
    expect(dragThresholdExceeded(-10, 2)).toBe(true);
  });
});
