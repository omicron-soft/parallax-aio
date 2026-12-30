import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ConfirmAction } from "./confirm-action";
import { stopConsequences } from "@/lib/app-store/stop-consequences";

describe("ConfirmAction", () => {
  it("shows only a plain button that cannot submit anything by itself", () => {
    const html = renderToStaticMarkup(
      <ConfirmAction action={async () => {}} fields={{ term: "x" }} trigger="Remove" title="Remove x?" confirmLabel="Remove query" consequences={[]} />
    );
    expect(html).toContain('type="button"');
    expect(html).toContain(">Remove</button>");
    expect(html).not.toContain("<form");
    expect(html).not.toContain('name="term"');
  });
});

describe("stopConsequences", () => {
  it("says what stops, stays and is lost, and how to undo, for one country", () => {
    const lines = stopConsequences("Germany", "Stopped in");
    expect(lines.map((l) => l.label)).toEqual(["Stops", "Stays", "Lost", "Undo"]);
    expect(String(lines[0].text)).toContain("in Germany. Other countries are not affected.");
    expect(String(lines[3].text)).toBe("Follow again, under Stopped in Germany, below on this page.");
    expect(String(stopConsequences("Poland", "Stopped in", undefined, "play")[0].text)).toContain("Google Play");
  });
});
