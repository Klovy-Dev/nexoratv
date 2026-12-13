import { NextResponse, type NextRequest } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { sql } from "@/lib/db";
import {
  addAdminMessage,
  cleanBody,
  markReadByAdmin,
  messagesOf,
  setThreadStatus,
  threadById,
} from "@/lib/support";

export const dynamic = "force-dynamic";

/** Admin vérifié en base (un compte rétrogradé perd l'accès tout de suite). */
async function admin() {
  const user = await getCurrentUser();
  if (!user) return null;
  const rows = (await sql`SELECT role FROM users WHERE id = ${user.id}`) as unknown as { role: string }[];
  return rows[0]?.role === "admin" ? user : null;
}

/** GET /api/admin/support?id=<thread>&after=<message> — nouveaux messages (marqués lus). */
export async function GET(req: NextRequest) {
  if (!(await admin())) return NextResponse.json({ error: "Accès refusé." }, { status: 403 });
  const id = Number(req.nextUrl.searchParams.get("id")) || 0;
  const thread = await threadById(id);
  if (!thread) return NextResponse.json({ error: "Conversation introuvable." }, { status: 404 });
  const after = Number(req.nextUrl.searchParams.get("after")) || 0;
  const messages = await messagesOf(id, after);
  if (thread.unread_admin > 0) await markReadByAdmin(id);
  return NextResponse.json({
    thread: { id, status: thread.status, clientSeenAt: thread.client_seen_at },
    messages,
  });
}

/** POST /api/admin/support  { id, body } (réponse) ou { id, status } (clôture / réouverture). */
export async function POST(req: NextRequest) {
  const me = await admin();
  if (!me) return NextResponse.json({ error: "Accès refusé." }, { status: 403 });
  const data = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const thread = await threadById(Number(data.id) || 0);
  if (!thread) return NextResponse.json({ error: "Conversation introuvable." }, { status: 404 });

  if (data.status === "open" || data.status === "closed") {
    await setThreadStatus(thread.id, data.status);
    return NextResponse.json({ ok: true, status: data.status });
  }
  const body = cleanBody(data.body);
  if (!body) return NextResponse.json({ error: "Message vide." }, { status: 400 });
  const message = await addAdminMessage(thread, body, me.id);
  return NextResponse.json({ ok: true, message });
}
