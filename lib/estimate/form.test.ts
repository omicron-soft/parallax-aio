import { describe, expect, it } from "vitest";
import { estimateFromForm } from "./form";

describe("estimateFromForm", () => {
  it("reads the Settings form, drops empty rows and keeps a default country", () => {
    const f = new FormData();
    f.set("searchesAt5", "2");
    for (let i = 1; i <= 10; i++) f.set(`tap${i}`, String(11 - i));
    f.set("tapAfter10", "0,3");
    f.set("installAppStore", "45");
    f.set("installPlay", "25");
    for (const [stars, factor] of [["3", "0.5"], ["4.6", "1"], ["", ""]]) { f.append("ratingStars", stars); f.append("ratingFactor", factor); }
    for (const [code, searches, play] of [["DE", "50000", "2"], ["", "", ""]]) { f.append("countryCode", code); f.append("countrySearches", searches); f.append("countryPlay", play); }
    f.set("unratedFactor", "0.7");
    f.set("uncertainty", "3");
    const s = estimateFromForm(f);
    expect(s.tapShare).toEqual([10, 9, 8, 7, 6, 5, 4, 3, 2, 1]);
    expect(s.tapShareAfter10).toBe(0.3);
    expect(s.installShare).toEqual({ "app-store": 45, "google-play": 25 });
    expect(s.ratingFactors).toEqual([{ rating: 3, factor: 0.5 }, { rating: 4.6, factor: 1 }]);
    expect(s.countries.map((c) => c.country)).toEqual(["*", "de"]);
    expect(s.countries[1]).toEqual({ country: "de", searchesAt100: 50000, playMultiple: 2 });
    expect([s.searchesAt5, s.unratedFactor, s.uncertainty]).toEqual([2, 0.7, 3]);
  });
});
