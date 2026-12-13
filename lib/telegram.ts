import "server-only";

/**
 * Notifications Telegram pour l'admin, via un bot (Bot API).
 *
 * Configuration (variables d'environnement) :
 *   TELEGRAM_BOT_TOKEN      jeton donné par @BotFather (123456:ABC…)
 *   TELEGRAM_ADMIN_CHAT_ID  identifiant de la conversation privée avec
 *                           l'admin (ou d'un groupe privé de l'équipe)
 * Sans ces variables, rien n'est envoyé.
 */

export function telegramConfigured(): boolean {
  return Boolean(process.env.TELEGRAM_BOT_TOKEN && process.env.TELEGRAM_ADMIN_CHAT_ID);
}

export function escapeTelegram(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/** Envoie un message (HTML Telegram : <b>, <i>, <a>, <code>) à l'admin. */
export async function notifyAdminTelegram(html: string, replyToMessageId?: number): Promise<void> {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_ADMIN_CHAT_ID;
  if (!token || !chatId) return;
  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: chatId,
        text: html.slice(0, 4000),
        parse_mode: "HTML",
        disable_web_page_preview: true,
        ...(replyToMessageId ? { reply_to_message_id: replyToMessageId } : {}),
      }),
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) {
      console.error(`[telegram] réponse ${res.status} : ${await res.text().catch(() => "")}`);
    }
  } catch (err) {
    console.error("[telegram] envoi échoué :", err);
  }
}
