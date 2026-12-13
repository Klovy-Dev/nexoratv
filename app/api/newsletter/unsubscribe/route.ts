import { NextResponse, type NextRequest } from "next/server";
import { setMarketingOptIn, verifyUnsubToken } from "@/lib/newsletter";

/**
 * Désinscription « en un clic » (RFC 8058) : Gmail, Outlook… envoient un POST
 * sur l'URL de l'en-tête List-Unsubscribe. Lien signé, aucune connexion.
 * Paramètres u (id client) et t (signature), dans l'URL ou le corps.
 */
export async function POST(req: NextRequest) {
  const url = new URL(req.url);
  let u = url.searchParams.get("u") ?? "";
  let t = url.searchParams.get("t") ?? "";
  if (!u || !t) {
    const form = await req.formData().catch(() => null);
    u = String(form?.get("u") ?? u);
    t = String(form?.get("t") ?? t);
  }
  const userId = Number(u) || 0;
  if (!userId || !verifyUnsubToken(userId, t)) {
    return NextResponse.json({ ok: false }, { status: 400 });
  }
  await setMarketingOptIn(userId, false);
  return NextResponse.json({ ok: true });
}
