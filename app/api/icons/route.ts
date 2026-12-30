import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { allowedIcon } from "@/lib/icon-proxy";

// One store icon, fetched once from the store's CDN and kept on disk; the browser keeps it for a year.
export const dynamic = "force-dynamic";

const DIR = process.env.PARALLAX_ICON_CACHE ?? join(tmpdir(), "parallax-icons");
const MAX_BYTES = 512 * 1024;
const KEEP = { "Cache-Control": "public, max-age=31536000, immutable", "X-Content-Type-Options": "nosniff" };

export async function GET(request: Request) {
  const url = allowedIcon(new URL(request.url).searchParams.get("u") ?? "");
  if (!url) return new Response("Not a store icon", { status: 400 });
  const key = createHash("sha256").update(url.href).digest("hex");
  const file = join(DIR, key);
  try {
    const [body, type] = await Promise.all([readFile(file), readFile(`${file}.type`, "utf8")]);
    return new Response(new Uint8Array(body), { headers: { "Content-Type": type, ...KEEP } });
  } catch {
    // not kept yet
  }
  let response: Response;
  try {
    response = await fetch(url, { signal: AbortSignal.timeout(10_000), redirect: "error" });
  } catch {
    return new Response("Icon not reachable", { status: 502 });
  }
  const type = response.headers.get("content-type") ?? "";
  if (!response.ok || !type.startsWith("image/")) return new Response("Icon not available", { status: 502 });
  const body = new Uint8Array(await response.arrayBuffer());
  if (body.byteLength > MAX_BYTES) return new Response("Icon too large", { status: 502 });
  try {
    await mkdir(DIR, { recursive: true });
    await Promise.all([writeFile(file, body), writeFile(`${file}.type`, type)]);
  } catch {
    // a read-only disk only costs the next fetch
  }
  return new Response(body, { headers: { "Content-Type": type, ...KEEP } });
}
