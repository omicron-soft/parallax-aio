import { describe, expect, it } from "vitest";
import { lookupLive, reviewsLive, soldIn } from "@/lib/app-store/live";

const json = (body: unknown) => new Response(JSON.stringify(body), { headers: { "content-type": "application/json" } });

// The US store sells app 7, the others do not.
const store = (async (input: URL | RequestInfo) => {
  const url = new URL(String(input));
  if (url.pathname === "/lookup") {
    const sold = url.searchParams.get("country") === "us";
    return json({ results: sold ? [{ trackId: 7, trackName: "Seven", userRatingCount: 1200, averageUserRating: 4.5, version: "2.0", releaseNotes: "Faster" }] : [] });
  }
  return json({ feed: { entry: [
    { id: { label: "r1" }, "im:rating": { label: "5" }, title: { label: "Great" }, content: { label: "Works" }, updated: { label: "2026-12-01T10:00:00Z" }, author: { name: { label: "Jane" } } },
    { id: { label: "r2" }, "im:rating": { label: "x" } },
  ] } });
}) as typeof fetch;

describe("live store reads", () => {
  it("maps the lookup to a snapshot, and null where the store does not sell it", async () => {
    const app = await lookupLive("7", "us", store, new Date("2026-12-29T12:00:00Z"));
    expect(app).toMatchObject({ name: "Seven", ratingCount: 1200, rating: 4.5, version: "2.0", releaseNotes: "Faster", observedOn: "2026-12-29" });
    expect(await lookupLive("7", "de", store)).toBeNull();
  });

  it("names the countries that sell it", async () => {
    expect(await soldIn("7", ["gb", "de", "us"], store)).toEqual(["us"]);
  });

  it("keeps valid reviews without the reviewer's name", async () => {
    const reviews = await reviewsLive("7", "us", store);
    expect(reviews).toHaveLength(1);
    expect(reviews[0]).toEqual({ id: "r1", rating: 5, title: "Great", body: "Works", version: null, publishedAt: new Date("2026-12-01T10:00:00Z") });
    expect(JSON.stringify(reviews)).not.toContain("Jane");
  });
});
