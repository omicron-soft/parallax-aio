import { describe, expect, it } from "vitest";
import { band, bandsOf, moves, visibility } from "./performance";

describe("keyword performance", () => {
  it("puts positions into bands and scores visibility", () => {
    expect([1, 2, 3, 4, 10, 11, 50, 51, null].map(band)).toEqual(["1", "2–3", "2–3", "4–10", "4–10", "11–50", "11–50", "51+", "Not ranked"]);
    expect(visibility([1, 1])).toBe(100);
    expect(visibility([1, null])).toBe(50);
    expect(visibility([])).toBe(0);
  });

  it("counts bands per day and finds the big moves", () => {
    const grid = { columns: ["2026-12-28", "2026-12-29"], rows: [
      { term: "a", cells: [1, 1] },
      { term: "b", cells: [12, 4] },
      { term: "c", cells: [null, 30] },
      { term: "d", cells: [5, 6] },
    ] };
    const b = bandsOf(grid);
    expect(b.counts["1"]).toEqual([1, 1]);
    expect(b.counts["Not ranked"]).toEqual([1, 0]);
    expect(b.counts["4–10"]).toEqual([1, 2]);
    expect(moves(grid).map((m) => [m.term, m.from, m.to])).toEqual([["c", null, 30], ["b", 12, 4]]);
  });
});
