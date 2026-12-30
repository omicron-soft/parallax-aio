import { describe, expect, it } from "vitest";
import { DEFAULT_ESTIMATE, estimateInstalls, normaliseEstimate, ratingFactor, roughCount, searchesPerDay, tapShare } from "./model";

const s = DEFAULT_ESTIMATE;

describe("install estimate", () => {
  it("maps popularity to searches on a log scale, per country and store", () => {
    expect(searchesPerDay(5, "us", "app-store", s)).toBeCloseTo(1);
    expect(searchesPerDay(100, "us", "app-store", s)).toBeCloseTo(150_000);
    // Halfway in popularity is the geometric middle.
    expect(searchesPerDay(52.5, "us", "app-store", s)).toBeCloseTo(Math.sqrt(150_000), 0);
    expect(searchesPerDay(100, "pl", "google-play", s)).toBeCloseTo(35_000);
    // A country without its own row takes "*".
    expect(searchesPerDay(100, "fr", "app-store", s)).toBeCloseTo(20_000);
  });

  it("gives each position its tap share and nothing past 30", () => {
    expect(tapShare(1, s)).toBe(30);
    expect(tapShare(10, s)).toBe(1.5);
    expect(tapShare(11, s)).toBe(0.5);
    expect(tapShare(31, s)).toBe(0);
  });

  it("weighs stars: a 3.0 app at #1 gets fewer installs than a 4.7 one", () => {
    expect(ratingFactor(4.5, s)).toBe(1);
    expect(ratingFactor(4.65, s)).toBeCloseTo(1.075);
    expect(ratingFactor(null, s)).toBe(0.8);
    const at = (rating: number) => estimateInstalls({ popularity: 60, position: 1, rating, country: "us", store: "app-store" }, s)!.installs;
    expect(at(3)).toBeLessThan(at(4.7));
    expect(at(4.7) / at(3)).toBeCloseTo(ratingFactor(4.7, s) / 0.5);
  });

  it("multiplies the parts and gives a range; nothing without popularity", () => {
    const e = estimateInstalls({ popularity: 100, position: 1, rating: 4.5, country: "us", store: "app-store" }, s)!;
    expect(e.visits).toBeCloseTo(150_000 * 0.3);
    expect(e.installs).toBeCloseTo(150_000 * 0.3 * 1 * 0.4);
    expect([e.low, e.high]).toEqual([e.installs / 2, e.installs * 2]);
    expect(estimateInstalls({ popularity: null, position: 1, rating: 4.5, country: "us", store: "app-store" }, s)).toBeNull();
  });

  it("makes stored settings whole and safe", () => {
    const n = normaliseEstimate({ tapShare: [50, "x"], countries: [{ country: "DE", searchesAt100: 5, playMultiple: 2 }, { country: "bad!" }], uncertainty: 0 });
    expect(n.tapShare.slice(0, 3)).toEqual([50, 16, 10]);
    expect(n.countries.map((c) => c.country)).toEqual(["*", "de"]);
    expect(n.uncertainty).toBe(1);
    expect(normaliseEstimate(null)).toEqual(DEFAULT_ESTIMATE);
  });

  it("rounds to two significant digits", () => {
    expect([roughCount(0.4), roughCount(7.4), roughCount(1234), roughCount(98_765)]).toEqual(["<1", "7", "1,200", "99,000"]);
  });
});
