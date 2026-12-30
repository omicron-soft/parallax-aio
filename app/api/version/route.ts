import { buildId } from "@/lib/build-id";

// The build the server runs now, for open pages to notice a release. An opaque id and nothing else.
export const dynamic = "force-dynamic";

export function GET() {
  return Response.json({ build: buildId() }, { headers: { "Cache-Control": "no-store" } });
}
