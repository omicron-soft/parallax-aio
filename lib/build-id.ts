import { readFileSync } from "node:fs";
import { join } from "node:path";

let cached: string | null = null;

/** The id Next.js gave this build. Pages remember it, to notice when the server runs a newer one. */
export function buildId(): string {
  if (cached === null) {
    try {
      cached = readFileSync(join(process.cwd(), ".next", "BUILD_ID"), "utf8").trim() || "development";
    } catch {
      cached = "development";
    }
  }
  return cached;
}
