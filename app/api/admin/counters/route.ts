import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { sql } from "@/lib/db";
import { pendingOrdersCount } from "@/lib/data";
import { unreadThreadsCount } from "@/lib/support";

export const dynamic = "force-dynamic";

/** GET /api/admin/counters — compteurs du menu admin (rafraîchis en direct). */
export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Accès refusé." }, { status: 403 });
  const r = (await sql`SELECT role FROM users WHERE id = ${user.id}`) as unknown as { role: string }[];
  if (r[0]?.role !== "admin") return NextResponse.json({ error: "Accès refusé." }, { status: 403 });
  const [pending, unread] = await Promise.all([pendingOrdersCount(), unreadThreadsCount()]);
  return NextResponse.json({ pending, unread }, { headers: { "Cache-Control": "no-store" } });
}
