import { NextResponse, type NextRequest } from "next/server";
import { searchCatalog } from "@/lib/catalog";

export const dynamic = "force-dynamic";

/** GET /api/catalogue?q=… — recherche publique de chaînes / films / séries par nom. */
export async function GET(req: NextRequest) {
  const q = (req.nextUrl.searchParams.get("q") ?? "").slice(0, 60);
  if (q.trim().length < 2) return NextResponse.json({ results: [] });
  return NextResponse.json(
    { results: await searchCatalog(q) },
    { headers: { "Cache-Control": "public, s-maxage=600" } },
  );
}
