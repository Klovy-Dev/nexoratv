import { NextResponse, type NextRequest } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { sql } from "@/lib/db";
import { addAdminMessage, cleanBody, setThreadStatus, threadById } from "@/lib/support";
import { escapeTelegram, notifyAdminTelegram } from "@/lib/telegram";

export const dynamic = "force-dynamic";

/**
 * Webhook du bot Telegram admin : l'admin répond (fonction « Répondre » de
 * Telegram) à une alerte « Nouveau message sur le chat » → la réponse part
 * dans le chat du client. « /fin » en réponse termine la conversation.
 *
 * Sécurité : en-tête X-Telegram-Bot-Api-Secret-Token = TELEGRAM_WEBHOOK_SECRET
 * (défini à l'enregistrement du webhook) et message venant uniquement de
 * TELEGRAM_ADMIN_CHAT_ID. Toujours répondre 200 à Telegram (sinon il réessaie).
 */
function secretOk(req: NextRequest): boolean {
  const expected = process.env.TELEGRAM_WEBHOOK_SECRET ?? "";
  const got = req.headers.get("x-telegram-bot-api-secret-token") ?? "";
  if (!expected || expected.length !== got.length) return false;
  return timingSafeEqual(Buffer.from(expected), Buffer.from(got));
}

export async function POST(req: NextRequest) {
  if (!secretOk(req)) return NextResponse.json({ ok: false }, { status: 401 });

  const update = (await req.json().catch(() => ({}))) as {
    message?: {
      message_id: number;
      chat?: { id: number };
      text?: string;
      reply_to_message?: { text?: string };
    };
  };
  const msg = update.message;
  if (!msg || String(msg.chat?.id) !== process.env.TELEGRAM_ADMIN_CHAT_ID) {
    return NextResponse.json({ ok: true });
  }

  const ref = /#chat(\d+)/.exec(msg.reply_to_message?.text ?? "");
  if (!ref) {
    if (msg.text && !msg.text.startsWith("/start")) {
      await notifyAdminTelegram(
        "ℹ️ Pour répondre à un client, utilisez « Répondre » sur l'alerte de sa conversation.",
        msg.message_id,
      );
    }
    return NextResponse.json({ ok: true });
  }

  const thread = await threadById(Number(ref[1]));
  if (!thread) {
    await notifyAdminTelegram("⚠️ Conversation introuvable (supprimée ?).", msg.message_id);
    return NextResponse.json({ ok: true });
  }

  const text = (msg.text ?? "").trim();
  if (/^\/fin\b/i.test(text)) {
    await setThreadStatus(thread.id, "closed");
    await notifyAdminTelegram(`✅ Conversation avec <b>${escapeTelegram(thread.name || "le visiteur")}</b> terminée.`, msg.message_id);
    return NextResponse.json({ ok: true });
  }

  const body = cleanBody(text);
  if (!body) {
    await notifyAdminTelegram("⚠️ Seuls les messages texte peuvent être envoyés au client.", msg.message_id);
    return NextResponse.json({ ok: true });
  }

  // Réponse signée au nom du premier compte admin.
  const admins = (await sql`SELECT id FROM users WHERE role = 'admin' ORDER BY id ASC LIMIT 1`) as unknown as {
    id: number;
  }[];
  await addAdminMessage(thread, body, admins[0]?.id ?? 0);
  await notifyAdminTelegram(`✅ Envoyé à <b>${escapeTelegram(thread.name || "le visiteur")}</b>.`, msg.message_id);
  return NextResponse.json({ ok: true });
}
