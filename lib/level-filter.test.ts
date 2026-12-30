import { describe, expect, it } from "vitest";
import { parseLevels } from "./level-filter";

describe("parseLevels", () => {
  it("reads the chosen levels and falls back to all of them", () => {
    expect([...parseLevels("core,exploratory")]).toEqual(["core", "exploratory"]);
    expect([...parseLevels(undefined)]).toEqual(["core", "secondary", "exploratory"]);
    expect([...parseLevels("nonsense")]).toEqual(["core", "secondary", "exploratory"]);
  });
});
