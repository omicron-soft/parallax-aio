import { describe, expect, it } from "vitest";
import { allowedIcon, iconSrc } from "./icon-proxy";

describe("icon proxy", () => {
  it("serves only store CDN icons over https", () => {
    expect(allowedIcon("https://is1-ssl.mzstatic.com/image/thumb/a.png")?.hostname).toBe("is1-ssl.mzstatic.com");
    expect(allowedIcon("https://play-lh.googleusercontent.com/abc=s64")?.hostname).toBe("play-lh.googleusercontent.com");
    expect(allowedIcon("http://is1-ssl.mzstatic.com/a.png")).toBeNull();
    expect(allowedIcon("https://evil.example/mzstatic.com/a.png")).toBeNull();
    expect(allowedIcon("https://mzstatic.com.evil.example/a.png")).toBeNull();
    expect(allowedIcon("https://user:pw@play-lh.googleusercontent.com/a")).toBeNull();
    expect(allowedIcon("not a url")).toBeNull();
  });

  it("routes store icons through Parallax and leaves the rest", () => {
    expect(iconSrc("https://play-lh.googleusercontent.com/abc=s64")).toBe("/api/icons?u=https%3A%2F%2Fplay-lh.googleusercontent.com%2Fabc%3Ds64");
    expect(iconSrc("https://example.org/icon.png")).toBe("https://example.org/icon.png");
    expect(iconSrc(null)).toBeNull();
  });
});
