import { describe, expect, it } from "vitest";
import { breakdown, change, periods, rate, rates, STEPS, totals, type ConsoleRow } from "./funnel";

const row = (day: string, country: string, source: string, metric: ConsoleRow["metric"], value: number): ConsoleRow => ({ day, country, source, metric, value });

describe("store funnel", () => {
  const rows = [
    row("2026-03-01", "us", "search", "impressions", 1000),
    row("2026-03-01", "us", "search", "page_views", 200),
    row("2026-03-01", "us", "search", "downloads", 40),
    row("2026-03-01", "us", "browse", "impressions", 500),
    row("2026-03-01", "de", "search", "impressions", 300),
    row("2026-03-01", "de", "search", "downloads", 30),
  ];

  it("sums each metric and gives App Store rates per 100 impressions", () => {
    const t = totals(rows);
    expect([t.impressions, t.page_views, t.downloads]).toEqual([1800, 200, 70]);
    expect(rates("app-store", t).map((r) => [r.label, r.value?.toFixed(2)])).toEqual([["Page view rate", "11.11"], ["Conversion", "3.89"]]);
  });

  it("a rate without a base is unknown, not zero", () => {
    expect(rate(5, 0)).toBeNull();
    expect(rates("google-play", totals([])).every((r) => r.value === null)).toBe(true);
    expect(change(10, 0)).toBeNull();
    expect(change(15, 10)).toBe(50);
  });

  it("breaks down by country and by source, biggest first", () => {
    expect(breakdown(rows, "country", STEPS["app-store"]).map((l) => [l.key, l.totals.impressions, l.totals.downloads])).toEqual([["us", 1500, 40], ["de", 300, 30]]);
    expect(breakdown(rows, "source", STEPS["app-store"]).map((l) => l.key)).toEqual(["search", "browse"]);
    expect(breakdown([row("2026-03-01", "pl", "", "uninstalls", 3)], "country", STEPS["google-play"])).toEqual([]);
  });

  it("the period ends on the newest day with figures; the previous one is the same span before", () => {
    expect(periods("2026-03-28")).toEqual({ current: ["2026-03-01", "2026-03-28"], previous: ["2026-02-01", "2026-02-28"] });
    expect(periods("2026-01-07", 7)).toEqual({ current: ["2026-01-01", "2026-01-07"], previous: ["2025-12-25", "2025-12-31"] });
  });
});
