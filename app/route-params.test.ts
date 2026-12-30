import { readFileSync, readdirSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { describe, expect, it } from "vitest";

// A page's params type must name the dynamic segments of its folder: Next.js passes
// exactly those, and TypeScript alone does not check it without Next's generated types.
const dashboard = resolve(__dirname, "(dashboard)");

function pages(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((d) =>
    d.isDirectory() ? pages(join(dir, d.name)) : d.name === "page.tsx" ? [join(dir, d.name)] : []
  );
}

describe("route params", () => {
  it("match the dynamic folder names", () => {
    const problems: string[] = [];
    for (const file of pages(dashboard)) {
      const segments = [...relative(dashboard, file).matchAll(/\[(?:\[)?(?:\.\.\.)?(\w+)\]/g)].map((m) => m[1]);
      const src = readFileSync(file, "utf8");
      const declared = src.match(/params: Promise<\{([^}]*)\}>/)?.[1];
      if (!declared) continue;
      const keys = [...declared.matchAll(/(\w+)\??:/g)].map((m) => m[1]);
      for (const k of keys) if (!segments.includes(k)) problems.push(`${relative(dashboard, file)}: ${k} is not a segment`);
    }
    expect(problems).toEqual([]);
  });
});
