import "server-only";
import { sql } from "@/lib/db";
import { sendTelegram, type InlineKeyboard } from "@/lib/telegram";

/**
 * Message du bot à un client qui a relié son compte Telegram (profil →
 * Paramètres du compte). Sans compte relié : rien n'est envoyé.
 */
export async function notifyUserTelegram(
  who: { email: string } | { userId: number },
  html: string,
  buttons?: InlineKeyboard,
): Promise<void> {
  try {
    const rows = ("email" in who
      ? await sql`SELECT telegram_chat_id FROM users WHERE lower(email) = lower(${who.email}) LIMIT 1`
      : await sql`SELECT telegram_chat_id FROM users WHERE id = ${who.userId}`) as unknown as {
      telegram_chat_id: string | null;
    }[];
    const chatId = rows[0]?.telegram_chat_id;
    if (chatId) await sendTelegram(chatId, html, buttons ? { buttons } : {});
  } catch (err) {
    console.error("[telegram] notification client :", err);
  }
}
