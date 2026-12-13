import { NextResponse, type NextRequest } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { handleTelegramUpdate, type TgUpdate } from "@/lib/telegram-bot";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Webhook du bot Telegram NexoraTV (logique : lib/telegram-bot.ts).
 * Sécurité : en-tête X-Telegram-Bot-Api-Secret-Token = TELEGRAM_WEBHOOK_SECRET
 * (défini à l'enregistrement du webhook). Toujours 200 pour Telegram,
 * sinon il renvoie la même mise à jour en boucle.
 */
function secretOk(req: NextRequest): boolean {
  const expected = process.env.TELEGRAM_WEBHOOK_SECRET ?? "";
  const got = req.headers.get("x-telegram-bot-api-secret-token") ?? "";
  if (!expected || expected.length !== got.length) return false;
  return timingSafeEqual(Buffer.from(expected), Buffer.from(got));
}

export async function POST(req: NextRequest) {
  if (!secretOk(req)) return NextResponse.json({ ok: false }, { status: 401 });
  const update = (await req.json().catch(() => ({}))) as TgUpdate;
  try {
    await handleTelegramUpdate(update);
  } catch (err) {
    console.error("[telegram] mise à jour non traitée :", err);
  }
  return NextResponse.json({ ok: true });
}
