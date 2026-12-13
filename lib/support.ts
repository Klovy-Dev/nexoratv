import "server-only";
import { randomBytes } from "node:crypto";
import { sql } from "@/lib/db";
import { notifySupportWebhook } from "@/lib/discord-webhook";
import { emailButton, escapeHtml, p, renderEmail } from "@/lib/email-layout";
import { appOrigin, sendEmail } from "@/lib/mail";
import { notifyEmail } from "@/lib/data";
import { escapeTelegram, notifyAdminTelegram, sendTelegram } from "@/lib/telegram";

/**
 * Chat de support du site (bulle en bas à droite, boîte de réception dans
 * /admin/support). Une conversation par client connecté ou par visiteur
 * (cookie nx_chat). Rafraîchissement par interrogation régulière de l'API.
 */

export const VISITOR_COOKIE = "nx_chat";
export const MAX_BODY = 2000;

export interface Thread {
  id: number;
  user_id: number | null;
  visitor_token: string | null;
  name: string;
  email: string;
  status: "open" | "closed";
  unread_admin: number;
  unread_client: number;
  client_seen_at: string | null;
  last_message_at: string;
  created_at: string;
  /** conversation ouverte depuis le bot Telegram : réponses renvoyées là */
  telegram_chat_id?: string | null;
}

export interface Message {
  id: number;
  thread_id: number;
  sender: "client" | "admin";
  body: string;
  created_at: string;
}

export interface ThreadView extends Thread {
  last_body: string;
  last_sender: "client" | "admin" | null;
}

/* ------------------------------------------------------------------ */
/*  Horaires du support                                                */
/* ------------------------------------------------------------------ */

/** Horaires (heure de Paris) : SUPPORT_HOURS="9-23" par défaut. */
export function supportHours(): { open: number; close: number } {
  const m = /^(\d{1,2})-(\d{1,2})$/.exec(process.env.SUPPORT_HOURS ?? "");
  return m ? { open: Number(m[1]), close: Number(m[2]) } : { open: 9, close: 23 };
}

export function parisHour(d = new Date()): number {
  return Number(new Intl.DateTimeFormat("fr-FR", { hour: "numeric", hour12: false, timeZone: "Europe/Paris" }).format(d));
}

export function supportOnline(d = new Date()): boolean {
  const { open, close } = supportHours();
  const h = parisHour(d);
  return open <= close ? h >= open && h < close : h >= open || h < close;
}

export function newVisitorToken(): string {
  return randomBytes(24).toString("base64url");
}

/* ------------------------------------------------------------------ */
/*  Lecture                                                            */
/* ------------------------------------------------------------------ */

export async function threadForUser(userId: number): Promise<Thread | null> {
  const rows = (await sql`
    SELECT * FROM support_threads WHERE user_id = ${userId}
    ORDER BY last_message_at DESC LIMIT 1
  `) as unknown as Thread[];
  return rows[0] ?? null;
}

export async function threadForVisitor(token: string): Promise<Thread | null> {
  if (!/^[A-Za-z0-9_-]{20,64}$/.test(token)) return null;
  const rows = (await sql`
    SELECT * FROM support_threads WHERE visitor_token = ${token} LIMIT 1
  `) as unknown as Thread[];
  return rows[0] ?? null;
}

export async function threadById(id: number): Promise<Thread | null> {
  const rows = (await sql`SELECT * FROM support_threads WHERE id = ${id}`) as unknown as Thread[];
  return rows[0] ?? null;
}

export async function messagesOf(threadId: number, afterId = 0): Promise<Message[]> {
  return (await sql`
    SELECT id, thread_id, sender, body, created_at FROM support_messages
    WHERE thread_id = ${threadId} AND id > ${afterId}
    ORDER BY id ASC LIMIT 500
  `) as unknown as Message[];
}

export async function listThreads(status: "open" | "closed" | "all"): Promise<ThreadView[]> {
  return (await sql`
    SELECT t.*,
      COALESCE(m.body, '') AS last_body, m.sender AS last_sender
    FROM support_threads t
    LEFT JOIN LATERAL (
      SELECT body, sender FROM support_messages WHERE thread_id = t.id ORDER BY id DESC LIMIT 1
    ) m ON true
    WHERE (${status} = 'all' OR t.status = ${status})
    ORDER BY (t.unread_admin > 0) DESC, t.last_message_at DESC
    LIMIT 200
  `) as unknown as ThreadView[];
}

/** Conversations avec des messages client non lus (badge du menu admin). */
export async function unreadThreadsCount(): Promise<number> {
  const rows = (await sql`
    SELECT COUNT(*)::int AS n FROM support_threads WHERE unread_admin > 0
  `) as unknown as { n: number }[];
  return rows[0]?.n ?? 0;
}

/* ------------------------------------------------------------------ */
/*  Écriture                                                           */
/* ------------------------------------------------------------------ */

export async function createThread(o: {
  userId: number | null;
  visitorToken: string | null;
  name: string;
  email: string;
  ip: string;
}): Promise<Thread> {
  const rows = (await sql`
    INSERT INTO support_threads (user_id, visitor_token, name, email, ip)
    VALUES (${o.userId}, ${o.visitorToken}, ${o.name}, ${o.email}, ${o.ip})
    RETURNING *
  `) as unknown as Thread[];
  return rows[0];
}

/** Anti-spam : nouvelles conversations par IP (1 h) et messages par conversation (1 min). */
export async function tooManyNewThreads(ip: string): Promise<boolean> {
  const rows = (await sql`
    SELECT COUNT(*)::int AS n FROM support_threads
    WHERE ip = ${ip} AND created_at > now() - interval '1 hour'
  `) as unknown as { n: number }[];
  return (rows[0]?.n ?? 0) >= 3;
}

export async function tooManyMessages(threadId: number): Promise<boolean> {
  const rows = (await sql`
    SELECT COUNT(*)::int AS n FROM support_messages
    WHERE thread_id = ${threadId} AND sender = 'client' AND created_at > now() - interval '1 minute'
  `) as unknown as { n: number }[];
  return (rows[0]?.n ?? 0) >= 8;
}

/** Message du client : rouvre la conversation et prévient l'équipe sur Discord. */
export async function addClientMessage(thread: Thread, body: string): Promise<Message> {
  const prev = (await sql`
    SELECT created_at FROM support_messages
    WHERE thread_id = ${thread.id} AND sender = 'client' ORDER BY id DESC LIMIT 1
  `) as unknown as { created_at: string }[];

  const rows = (await sql`
    INSERT INTO support_messages (thread_id, sender, body) VALUES (${thread.id}, 'client', ${body})
    RETURNING id, thread_id, sender, body, created_at
  `) as unknown as Message[];
  await sql`
    UPDATE support_threads SET
      status = 'open', unread_admin = unread_admin + 1,
      last_message_at = now(), client_seen_at = now()
    WHERE id = ${thread.id}
  `;

  // Une alerte par « rafale » : pas plus d'une toutes les 3 minutes par conversation.
  const quiet = !prev[0] || Date.now() - new Date(prev[0].created_at).getTime() > 3 * 60_000;
  if (quiet) await alertAdmin(thread, body);

  // Hors horaires : réponse automatique (au plus une toutes les 12 h par conversation).
  if (!supportOnline()) {
    const recentAuto = (await sql`
      SELECT 1 FROM support_messages
      WHERE thread_id = ${thread.id} AND sender = 'admin' AND admin_id IS NULL
        AND created_at > now() - interval '12 hours'
      LIMIT 1
    `) as unknown as unknown[];
    if (recentAuto.length === 0) {
      const { open } = supportHours();
      await sql`
        INSERT INTO support_messages (thread_id, sender, body, admin_id)
        VALUES (${thread.id}, 'admin', ${
          `Merci pour votre message 🙏 Notre équipe est actuellement hors ligne. ` +
          `Nous vous répondons dès notre retour, à partir de ${open} h (heure de Paris). ` +
          `En attendant, le centre d'aide répond à la plupart des questions : /aide`
        }, NULL)
      `;
      await sql`UPDATE support_threads SET unread_client = unread_client + 1 WHERE id = ${thread.id}`;
      if (thread.telegram_chat_id) {
        await sendTelegram(
          thread.telegram_chat_id,
          `🌙 Notre équipe est actuellement hors ligne. Nous vous répondons dès notre retour, à partir de ${open} h (heure de Paris).`,
        );
      }
    }
  }
  return rows[0];
}

/**
 * Prévient l'admin d'un nouveau message : Telegram (bot privé), e-mail
 * (adresse de notification de l'équipe) et Discord. Jamais les clients.
 */
async function alertAdmin(thread: Thread, body: string): Promise<void> {
  const origin = await appOrigin();
  const link = `${origin}/admin/support?id=${thread.id}`;
  const who = thread.name || "Visiteur";
  const kind = (thread.user_id ? "client" : "visiteur") + (thread.telegram_chat_id ? " · via Telegram" : "");

  await Promise.all([
    notifyAdminTelegram(
      `💬 <b>Nouveau message sur le chat</b>\n` +
        `<b>${escapeTelegram(who)}</b> (${kind}) · ${escapeTelegram(thread.email || "sans e-mail")}\n\n` +
        `${escapeTelegram(body.slice(0, 1500))}\n\n` +
        `↩️ <i>Répondez à ce message pour répondre au client (/fin pour terminer).</i>\n` +
        `<a href="${escapeTelegram(link)}">Ouvrir dans l'admin</a> · #chat${thread.id}`,
      { buttons: [[{ text: "✅ Terminer la conversation", callback_data: `chat:close:${thread.id}` }]] },
    ),
    (async () => {
      const to = await notifyEmail();
      if (!to) return;
      await sendEmail({
        to,
        subject: `💬 Chat : nouveau message de ${who}`,
        replyTo: thread.email || undefined,
        html: renderEmail({
          preheader: body.slice(0, 120),
          title: "Nouveau message sur le chat",
          siteUrl: origin,
          footerNote: "alerte réservée à l'administration du site.",
          bodyHtml: `
            ${p(`<strong>${escapeHtml(who)}</strong> (${kind}) · ${escapeHtml(thread.email || "sans e-mail")}`)}
            <p style="margin:0 0 16px;white-space:pre-wrap;background:#1b1f2b;border-radius:8px;padding:14px 16px">${escapeHtml(body)}</p>
            ${emailButton(link, "Répondre dans l'admin")}
          `,
        }),
        text: `${who} (${kind}) · ${thread.email}\n\n${body}\n\nRépondre : ${link}`,
      });
    })().catch((err) => console.error("[support] e-mail admin non envoyé :", err)),
    notifySupportWebhook({
      title: "💬 Nouveau message sur le chat",
      description: `**${who}** (${thread.email || "sans e-mail"})\n${body.slice(0, 900)}`,
      color: 0x8b5cf6,
      fields: [{ name: "Répondre", value: link }],
    }),
  ]);
}

/**
 * Réponse de l'équipe. Si le client n'est plus sur le site depuis 2 min,
 * il est prévenu par e-mail (avec le texte de la réponse).
 */
export async function addAdminMessage(thread: Thread, body: string, adminId: number): Promise<Message> {
  const rows = (await sql`
    INSERT INTO support_messages (thread_id, sender, body, admin_id)
    VALUES (${thread.id}, 'admin', ${body}, ${adminId})
    RETURNING id, thread_id, sender, body, created_at
  `) as unknown as Message[];
  await sql`
    UPDATE support_threads SET unread_client = unread_client + 1, unread_admin = 0, last_message_at = now()
    WHERE id = ${thread.id}
  `;

  // Client joignable sur Telegram (conversation venue du bot, ou compte relié) :
  // la réponse lui est envoyée par le bot.
  let tgChat = thread.telegram_chat_id ?? null;
  if (!tgChat && thread.user_id) {
    const r = (await sql`SELECT telegram_chat_id FROM users WHERE id = ${thread.user_id}`) as unknown as {
      telegram_chat_id: string | null;
    }[];
    tgChat = r[0]?.telegram_chat_id ?? null;
  }
  if (tgChat) {
    await sendTelegram(tgChat, `💬 <b>Support NexoraTV</b>\n\n${escapeTelegram(body)}\n\n<i>Répondez ici pour continuer la conversation.</i>`);
  }

  const away =
    !thread.client_seen_at || Date.now() - new Date(thread.client_seen_at).getTime() > 2 * 60_000;
  if (away && thread.email && !thread.telegram_chat_id) {
    try {
      const origin = await appOrigin();
      const link = `${origin}/?chat=1`;
      await sendEmail({
        to: thread.email,
        subject: "Le support NexoraTV vous a répondu",
        html: renderEmail({
          preheader: body.slice(0, 120),
          title: "Nouvelle réponse du support",
          siteUrl: origin,
          bodyHtml: `
            ${p(`Bonjour ${escapeHtml(thread.name || "")},`)}
            ${p("Notre équipe a répondu à votre message :")}
            <p style="margin:0 0 16px;white-space:pre-wrap;background:#1b1f2b;border-radius:8px;padding:14px 16px">${escapeHtml(body)}</p>
            ${emailButton(link, "Continuer la conversation")}
          `,
        }),
        text: `Notre équipe a répondu à votre message :\n\n${body}\n\nContinuer la conversation : ${link}`,
      });
    } catch (err) {
      console.error("[support] e-mail de réponse non envoyé :", err);
    }
  }
  return rows[0];
}

export async function markReadByClient(threadId: number): Promise<void> {
  await sql`UPDATE support_threads SET unread_client = 0, client_seen_at = now() WHERE id = ${threadId}`;
}

export async function markReadByAdmin(threadId: number): Promise<void> {
  await sql`UPDATE support_threads SET unread_admin = 0 WHERE id = ${threadId}`;
}

export async function setThreadStatus(threadId: number, status: "open" | "closed"): Promise<void> {
  await sql`UPDATE support_threads SET status = ${status}, unread_admin = 0 WHERE id = ${threadId}`;
}

/** Texte de message nettoyé (espaces, longueur), ou null s'il est vide. */
export function cleanBody(raw: unknown): string | null {
  const s = String(raw ?? "").replace(/\r\n/g, "\n").replace(/\n{4,}/g, "\n\n\n").trim();
  return s ? s.slice(0, MAX_BODY) : null;
}
