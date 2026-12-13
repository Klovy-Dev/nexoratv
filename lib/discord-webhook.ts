import "server-only";
import { escapeTelegram, notifyAdminTelegram, type InlineKeyboard } from "@/lib/telegram";

/**
 * Notifications "instantanées" vers Discord via de simples webhooks de salon
 * (Discord > salon > Intégrations > Webhooks). Volontairement découplé du
 * bot Discord : ça fonctionne même si le bot est hors ligne, sans dépendre
 * de son polling.
 */

export interface DiscordEmbedField {
  name: string;
  value: string;
  inline?: boolean;
}

export interface DiscordEmbed {
  title: string;
  description?: string;
  color?: number;
  fields?: DiscordEmbedField[];
}

async function postToWebhook(url: string | undefined, embed: DiscordEmbed): Promise<void> {
  if (!url) return;
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ embeds: [{ ...embed, timestamp: new Date().toISOString() }] }),
    });
    if (!res.ok) {
      console.error(`[discord-webhook] réponse ${res.status} : ${await res.text().catch(() => "")}`);
    }
  } catch (err) {
    console.error("[discord-webhook] envoi échoué :", err);
  }
}

/**
 * Même alerte en message privé Telegram à l'admin (bot NexoraTV), avec
 * d'éventuels boutons d'action (ex. relancer / refuser une commande).
 */
async function mirrorToTelegram(embed: DiscordEmbed, buttons?: InlineKeyboard): Promise<void> {
  const md = (s: string) => escapeTelegram(s).replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>");
  const fields = (embed.fields ?? []).map((f) => `<b>${escapeTelegram(f.name)}</b> : ${md(f.value)}`).join("\n");
  await notifyAdminTelegram(
    `<b>${escapeTelegram(embed.title)}</b>\n${embed.description ? md(embed.description) : ""}${fields ? `\n\n${fields}` : ""}`,
    buttons ? { buttons } : undefined,
  );
}

export async function notifyOrderWebhook(embed: DiscordEmbed, buttons?: InlineKeyboard): Promise<void> {
  await Promise.all([
    postToWebhook(process.env.DISCORD_ORDER_WEBHOOK_URL, embed),
    mirrorToTelegram(embed, buttons),
  ]);
}

export async function notifyReviewWebhook(embed: DiscordEmbed): Promise<void> {
  await Promise.all([postToWebhook(process.env.DISCORD_REVIEW_WEBHOOK_URL, embed), mirrorToTelegram(embed)]);
}

/** Chat de support : salon dédié si DISCORD_SUPPORT_WEBHOOK_URL, sinon celui des commandes. */
export function notifySupportWebhook(embed: DiscordEmbed): Promise<void> {
  return postToWebhook(
    process.env.DISCORD_SUPPORT_WEBHOOK_URL || process.env.DISCORD_ORDER_WEBHOOK_URL,
    embed,
  );
}

export async function notifyFeedbackWebhook(embed: DiscordEmbed): Promise<void> {
  await Promise.all([postToWebhook(process.env.DISCORD_FEEDBACK_WEBHOOK_URL, embed), mirrorToTelegram(embed)]);
}
