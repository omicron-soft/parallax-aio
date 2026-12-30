import { describe, expect, it } from "vitest";
import { applyCalibration, calibrate, MIN_DOWNLOADS } from "./calibrate";
import { DEFAULT_ESTIMATE, normaliseEstimate } from "./model";

const settings = normaliseEstimate({ ...DEFAULT_ESTIMATE, countries: [{ country: "*", searchesAt100: 20_000, playMultiple: 1.5 }, { country: "de", searchesAt100: 40_000, playMultiple: 1.6 }] });

describe("calibrating the estimate with console downloads", () => {
  it("scales the country's search volume by console ÷ model", () => {
    // 280 search downloads in 28 days = 10 a day; the model says 4 a day: ×2.5.
    const c = calibrate({ country: "de", searchDownloads: 280, days: 28, estimatedInstallsPerDay: 4, settings });
    expect(c).toMatchObject({ realPerDay: 10, estimatedPerDay: 4, ratio: 2.5, current: 40_000, suggested: 100_000, reason: null });
  });

  it("a country without its own row starts from the * row", () => {
    expect(calibrate({ country: "fr", searchDownloads: 56, days: 28, estimatedInstallsPerDay: 1, settings }).suggested).toBe(40_000);
  });

  it("gives no suggestion on too few downloads or without a model figure, and says why", () => {
    const few = calibrate({ country: "de", searchDownloads: MIN_DOWNLOADS - 1, days: 28, estimatedInstallsPerDay: 1, settings });
    expect(few.suggested).toBeNull();
    expect(few.reason).toMatch(/too few/);
    const none = calibrate({ country: "de", searchDownloads: 500, days: 28, estimatedInstallsPerDay: null, settings });
    expect([none.ratio, none.suggested]).toEqual([null, null]);
    expect(none.reason).toMatch(/no installs here/);
  });

  it("applying changes only that country; a new country gets a row with the * row's Play multiple", () => {
    const de = applyCalibration(settings, "de", 100_000);
    expect(de.countries).toEqual([{ country: "*", searchesAt100: 20_000, playMultiple: 1.5 }, { country: "de", searchesAt100: 100_000, playMultiple: 1.6 }]);
    const fr = applyCalibration(settings, "fr", 33_000);
    expect(fr.countries.at(-1)).toEqual({ country: "fr", searchesAt100: 33_000, playMultiple: 1.5 });
    expect(normaliseEstimate(fr)).toEqual(fr);
  });
});
