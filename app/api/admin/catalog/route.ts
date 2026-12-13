import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { sql } from "@/lib/db";
import { refreshCatalog } from "@/lib/catalog";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/**
 * POST /api/admin/catalog — relance tout de suite la copie du catalogue
 * (normalement faite chaque jour à 8 h par le cron). Admin uniquement.
 */
export async function POST() {
  const user = await getCurrentUser();
  const r = user
    ? ((await sql`SELECT role FROM users WHERE id = ${user.id}`) as unknown as { role: string }[])
    : [];
  if (r[0]?.role !== "admin") return NextResponse.json({ error: "Accès refusé." }, { status: 403 });
  const counts = await refreshCatalog();
  return NextResponse.json({ ok: Boolean(counts), counts });
}
