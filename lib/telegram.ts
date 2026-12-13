import "server-only";

/**
 * Bot Telegram NexoraTV (Bot API) — un seul bot pour l'admin et les clients.
 *
 * Configuration (variables d'environnement) :
 *   TELEGRAM_BOT_TOKEN       jeton donné par @BotFather
 *   TELEGRAM_BOT_USERNAME    nom du bot sans @ (liens t.me), ex. TVNexora_bot
 *   TELEGRAM_ADMIN_CHAT_ID   conversation privée de l'admin
 *   TELEGRAM_WEBHOOK_SECRET  secret du webhook /api/telegram
 * Sans jeton, rien n'est envoyé.
 */

export type InlineButton = { text: string; url?: string; callback_data?: string };
export type InlineKeyboard = InlineButton[][];

export function telegramConfigured(): boolean {
  return Boolean(process.env.TELEGRAM_BOT_TOKEN);
}

export function botUsername(): string {
  return process.env.TELEGRAM_BOT_USERNAME || "TVNexora_bot";
}

export function isAdminChat(chatId: string | number | undefined | null): boolean {
  const admin = process.env.TELEGRAM_ADMIN_CHAT_ID;
  return Boolean(admin && chatId != null && String(chatId) === admin);
}

export function escapeTelegram(s: string): string {
  return String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/** Appel brut à l'API du bot. Ne lève jamais d'erreur (journalise). */
export async function tg<T = unknown>(method: string, payload: Record<string, unknown>): Promise<T | null> {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) return null;
  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(8000),
    });
    const data = (await res.json().catch(() => null)) as { ok?: boolean; result?: T; description?: string } | null;
    if (!res.ok || !data?.ok) {
      console.error(`[telegram] ${method} : ${res.status} ${data?.description ?? ""}`);
      return null;
    }
    return data.result ?? null;
  } catch (err) {
    console.error(`[telegram] ${method} échoué :`, err);
    return null;
  }
}

/** Envoie un message HTML (<b>, <i>, <a>, <code>) à une conversation. */
export async function sendTelegram(
  chatId: string | number,
  html: string,
  opts: { buttons?: InlineKeyboard; replyTo?: number } = {},
): Promise<boolean> {
  const r = await tg("sendMessage", {
    chat_id: chatId,
    text: html.slice(0, 4000),
    parse_mode: "HTML",
    disable_web_page_preview: true,
    ...(opts.replyTo ? { reply_to_message_id: opts.replyTo, allow_sending_without_reply: true } : {}),
    ...(opts.buttons ? { reply_markup: { inline_keyboard: opts.buttons } } : {}),
  });
  return r != null;
}

/** Message à l'admin (sans effet si TELEGRAM_ADMIN_CHAT_ID manque). */
export async function notifyAdminTelegram(
  html: string,
  replyToOrOpts?: number | { buttons?: InlineKeyboard; replyTo?: number },
): Promise<void> {
  const chatId = process.env.TELEGRAM_ADMIN_CHAT_ID;
  if (!chatId) return;
  const opts = typeof replyToOrOpts === "number" ? { replyTo: replyToOrOpts } : replyToOrOpts ?? {};
  await sendTelegram(chatId, html, opts);
}

export async function answerCallback(id: string, text: string): Promise<void> {
  await tg("answerCallbackQuery", { callback_query_id: id, text: text.slice(0, 190) });
}

/** Remplace les boutons d'un message (ex. après « Valider »). */
export async function setButtons(chatId: string | number, messageId: number, buttons: InlineKeyboard): Promise<void> {
  await tg("editMessageReplyMarkup", {
    chat_id: chatId,
    message_id: messageId,
    reply_markup: { inline_keyboard: buttons },
  });
}
