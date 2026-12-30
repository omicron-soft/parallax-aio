import { describe, expect, it } from "vitest";
import { compactTick } from "./charts";

describe("compactTick", () => {
  it("keeps axis numbers within the gutter", () => {
    expect([0, 50, 999, 1200, 9500, 50_000, 250_000, 3_400_000].map(compactTick)).toEqual(["0", "50", "999", "1.2k", "9.5k", "50k", "250k", "3.4M"]);
  });
});
