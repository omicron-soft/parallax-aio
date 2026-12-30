import { describe, expect, it } from "vitest";
import { GET } from "./route";

describe("GET /api/version", () => {
  it("names the build and is never cached", async () => {
    const res = GET();
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    const body = await res.json();
    expect(Object.keys(body)).toEqual(["build"]);
    expect(typeof body.build).toBe("string");
  });
});
