import { existsSync, readFileSync, readdirSync, statSync } from "fs";
import { join, resolve } from "path";
import { describe, expect, it } from "vitest";

// Static guards for "light only" and the two brand fonts. The browser check
// (dark mode emulated, computed styles) lives in e2e/light-only.e2e.ts.

const root = resolve(__dirname, "..");
const css = readFileSync(join(root, "app/globals.css"), "utf8");
const layout = readFileSync(join(root, "app/layout.tsx"), "utf8");
const fonts = readFileSync(join(root, "app/fonts.ts"), "utf8");

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.(tsx?|css|svg)$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
  });
}

/** Value of a custom property declared in globals.css, following var() references. */
function token(name: string): string {
  const match = css.match(new RegExp(`\\s${name}:\\s*([^;]+);`));
  if (!match) throw new Error(`${name} is not declared`);
  const value = match[1].trim();
  const ref = value.match(/^var\((--[\w-]+)\)$/);
  return ref ? token(ref[1]) : value;
}

// Parallax has a light and a dark theme (Settings > Appearance). The dark one
// overrides the colour tokens under :root[data-theme="dark"].
const darkBlock = css.match(/:root\[data-theme="dark"\]\s*\{([\s\S]*?)\n\}/)?.[1] ?? "";
const lightBlock = css.match(/:root\s*\{([\s\S]*?)\n\}/)?.[1] ?? "";
const colourTokens = (block: string) => [...block.matchAll(/(--[\w-]+):\s*(#[0-9a-fA-F]{3,8})\s*;/g)].map((m) => m[1]);

function hexIn(block: string, name: string): string {
  const m = block.match(new RegExp(`\\s${name}:\\s*(#[0-9a-fA-F]{6})`));
  if (!m) throw new Error(`${name} has no hex value in this block`);
  return m[1];
}

function luminance(hex: string): number {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}
const contrast = (a: string, b: string) => {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};

describe("light and dark", () => {
  it("gives every light colour token a dark value, except the ones meant to stay", () => {
    const keep = new Set(["--primary-foreground", "--overlay"]);
    const missing = colourTokens(lightBlock).filter((t) => !keep.has(t) && !colourTokens(darkBlock).includes(t));
    expect(missing).toEqual([]);
  });

  it("keeps text readable on the dark surfaces", () => {
    for (const surface of ["--surface-app", "--surface-panel"]) {
      for (const text of ["--text", "--text-strong", "--text-muted"]) {
        expect(contrast(hexIn(darkBlock, text), hexIn(darkBlock, surface)), `${text} on ${surface}`).toBeGreaterThanOrEqual(4.5);
      }
      for (const mark of ["--series-1", "--series-2", "--series-3", "--series-4", "--series-5", "--series-6", "--rating-1", "--rating-2", "--rating-3", "--rating-4", "--rating-5"]) {
        expect(contrast(hexIn(darkBlock, mark), hexIn(darkBlock, surface)), `${mark} on ${surface}`).toBeGreaterThanOrEqual(3);
      }
    }
  });

  it("sets the theme before the first paint and lets the browser know both schemes", () => {
    expect(layout).toMatch(/themeScript/);
    expect(layout).toMatch(/colorScheme:\s*"light dark"/);
    expect(css).toMatch(/html\[data-theme="dark"\]\s*\{[^}]*color-scheme:\s*dark/);
  });

  it("paints the body with the tinted app background and keeps light panels white", () => {
    expect(css).toMatch(/body\s*\{[^}]*bg-background/);
    expect(token("--background").toLowerCase()).toBe(token("--surface-app").toLowerCase());
    expect(token("--surface-panel").toLowerCase()).toBe("#ffffff");
  });
});

describe("fonts", () => {
  /** The localFont({...}) calls in app/fonts.ts. */
  const calls = [...fonts.matchAll(/localFont\(\{([\s\S]*?)\n\}\);/g)].map((m) => m[1]);
  const files = calls.map((call) => call.match(/fonts\/([\w-]+)\.woff2/)?.[1]);

  it("self-hosts both fonts with next/font/local, nothing from Google at build time", () => {
    for (const file of [...sourceFiles(join(root, "app")), ...sourceFiles(join(root, "components"))]) {
      expect(readFileSync(file, "utf8"), file).not.toMatch(/from "next\/font\/google"/);
    }
    expect(layout).toMatch(/^import "\.\/fonts";$/m);
    expect(calls).toHaveLength(13);
    expect(fonts.match(/^export const \w+ = localFont\(/gm)).toHaveLength(13);
    for (const call of calls) {
      const src = call.match(/src: "\.\/(fonts\/[\w-]+\.woff2)"/)?.[1];
      expect(src && existsSync(join(root, "app", src)), call).toBe(true);
      expect(call).toMatch(/prop: "font-family", value: "(Inter|'Geist Mono')"/);
      expect(call).toMatch(/prop: "unicode-range", value: "U\+/);
    }
    // Only latin is preloaded, as next/font/google did with subsets: ["latin"].
    const preloaded = calls.filter((call) => !/preload: false/.test(call));
    expect(preloaded.map((call) => call.match(/fonts\/([\w-]+)\.woff2/)?.[1])).toEqual([
      "inter-latin",
      "geist-mono-latin",
    ]);
    // Latin is declared last in each family, as Google orders it: where
    // unicode-ranges overlap, the last face wins.
    expect(files.indexOf("inter-latin")).toBe(files.filter((f) => f?.startsWith("inter-")).length - 1);
    expect(files.at(-1)).toBe("geist-mono-latin");
    expect(existsSync(join(root, "app/fonts/Inter-OFL.txt"))).toBe(true);
    expect(existsSync(join(root, "app/fonts/GeistMono-OFL.txt"))).toBe(true);
  });

  it("names the families and their metric-matched fallbacks", () => {
    expect(token("--font-inter")).toBe('"Inter", "Inter Fallback"');
    expect(token("--font-geist-mono")).toBe('"Geist Mono", "Geist Mono Fallback"');
    expect(css).toMatch(/@font-face\s*\{\s*font-family: "Inter Fallback";\s*src: local\("Arial"\);/);
    expect(css).toMatch(/@font-face\s*\{\s*font-family: "Geist Mono Fallback";\s*src: local\("Arial"\);/);
  });

  it("maps the theme fonts to those variables with sans and monospace fallbacks", () => {
    expect(css).toMatch(/--font-sans:\s*var\(--font-inter\),[^;]*\bsans-serif;/);
    expect(css).toMatch(/--font-mono:\s*var\(--font-geist-mono\),[^;]*\bmonospace;/);
    expect(css).toMatch(/html\s*\{[^}]*font-sans/);
  });
});
