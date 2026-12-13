import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { sql } from "@/lib/db";
import { emailButton, escapeHtml, p, renderEmail } from "@/lib/email-layout";
import { appOrigin, sendEmail, sendEmailBatch, type BatchEmail } from "@/lib/mail";
import { markdownToHtml } from "@/lib/tuto-format";
import { escapeTelegram } from "@/lib/telegram";
import { notifyUserTelegram } from "@/lib/telegram-users";

/**
 * Newsletter / e-mails promotionnels.
 *
 * - Envoyés uniquement aux comptes ayant donné leur accord
 *   (users.marketing_opt_in), case jamais pré-cochée (RGPD).
 * - Chaque e-mail contient un lien de désinscription signé (sans connexion)
 *   et les en-têtes List-Unsubscribe (bouton « Se désabonner » de Gmail…).
 * - Envoi par lots de 100 (API batch de Resend) ; chaque destinataire est
 *   noté dans newsletter_sends : pas de doublon, envoi reprenable.
 * - Site de dev (Preview) : envoi limité aux comptes admin, la base de dev
 *   étant une copie des vrais clients.
 */

export const IS_DEV_SITE = process.env.VERCEL_ENV === "preview";

export const AUDIENCES = {
  all: "Tous les inscrits à la newsletter",
  active: "Clients avec un abonnement actif",
  expired: "Anciens clients (abonnement expiré)",
  none: "Inscrits sans abonnement en cours",
} as const;
export type Audience = keyof typeof AUDIENCES;

export function isAudience(v: string): v is Audience {
  return v in AUDIENCES;
}

export interface Campaign {
  id: number;
  subject: string;
  preheader: string;
  title: string;
  body: string;
  cta_label: string;
  cta_url: string;
  audience: Audience;
  status: "draft" | "sending" | "sent";
  sent_count: number;
  created_at: string;
  updated_at: string;
  sent_at: string | null;
}

export interface Recipient {
  id: number;
  name: string;
  email: string;
}

/* ------------------------------------------------------------------ */
/*  Consentement & désinscription                                      */
/* ------------------------------------------------------------------ */

function unsubSignature(userId: number): string {
  return createHmac("sha256", process.env.AUTH_SECRET ?? "")
    .update(`newsletter-unsub:${userId}`)
    .digest("base64url");
}

export function verifyUnsubToken(userId: number, token: string): boolean {
  const expected = Buffer.from(unsubSignature(userId));
  const got = Buffer.from(token);
  return expected.length === got.length && timingSafeEqual(expected, got);
}

export async function unsubscribeUrl(userId: number): Promise<string> {
  return `${await appOrigin()}/newsletter/desinscription?u=${userId}&t=${unsubSignature(userId)}`;
}

export async function setMarketingOptIn(userId: number, optIn: boolean): Promise<void> {
  await sql`
    UPDATE users SET
      marketing_opt_in = ${optIn},
      marketing_opt_in_at = CASE WHEN ${optIn} THEN now() ELSE marketing_opt_in_at END
    WHERE id = ${userId}
  `;
}

export async function marketingOptIn(userId: number): Promise<boolean> {
  const rows = (await sql`SELECT marketing_opt_in FROM users WHERE id = ${userId}`) as unknown as {
    marketing_opt_in: boolean;
  }[];
  return Boolean(rows[0]?.marketing_opt_in);
}

/* ------------------------------------------------------------------ */
/*  Publics                                                            */
/* ------------------------------------------------------------------ */

/**
 * Destinataires d'un public (inscrits uniquement). `excludeCampaign` retire
 * ceux qui ont déjà reçu cette campagne (reprise d'un envoi interrompu).
 */
export async function recipients(
  audience: Audience,
  excludeCampaign: number | null = null,
): Promise<Recipient[]> {
  const devOnlyAdmins = IS_DEV_SITE;
  return (await sql`
    SELECT u.id, u.name, u.email
    FROM users u
    WHERE u.marketing_opt_in = true
      AND (${!devOnlyAdmins} OR u.role = 'admin')
      AND (${excludeCampaign}::int IS NULL OR NOT EXISTS (
        SELECT 1 FROM newsletter_sends s WHERE s.campaign_id = ${excludeCampaign}::int AND s.user_id = u.id))
      AND (
        ${audience} = 'all'
        OR (${audience} = 'active' AND EXISTS (
          SELECT 1 FROM subscriptions s WHERE s.user_id = u.id AND s.status = 'active'
            AND s.is_trial = false AND (s.expires_at IS NULL OR s.expires_at >= CURRENT_DATE)))
        OR (${audience} = 'expired'
          AND EXISTS (SELECT 1 FROM subscriptions s WHERE s.user_id = u.id
            AND s.is_trial = false AND s.expires_at < CURRENT_DATE)
          AND NOT EXISTS (SELECT 1 FROM subscriptions s WHERE s.user_id = u.id AND s.status = 'active'
            AND s.is_trial = false AND (s.expires_at IS NULL OR s.expires_at >= CURRENT_DATE)))
        OR (${audience} = 'none' AND NOT EXISTS (
          SELECT 1 FROM subscriptions s WHERE s.user_id = u.id AND s.status = 'active'
            AND s.is_trial = false AND (s.expires_at IS NULL OR s.expires_at >= CURRENT_DATE)))
      )
    ORDER BY u.id
  `) as unknown as Recipient[];
}

export async function audienceCounts(): Promise<Record<Audience, number>> {
  const out = {} as Record<Audience, number>;
  for (const a of Object.keys(AUDIENCES) as Audience[]) out[a] = (await recipients(a)).length;
  return out;
}

export async function subscriberStats(): Promise<{ optedIn: number; total: number }> {
  const rows = (await sql`
    SELECT COUNT(*) FILTER (WHERE marketing_opt_in)::int AS opted, COUNT(*)::int AS total
    FROM users WHERE role <> 'admin'
  `) as unknown as { opted: number; total: number }[];
  return { optedIn: rows[0]?.opted ?? 0, total: rows[0]?.total ?? 0 };
}

/* ------------------------------------------------------------------ */
/*  Campagnes                                                          */
/* ------------------------------------------------------------------ */

export async function listCampaigns(): Promise<Campaign[]> {
  return (await sql`SELECT * FROM newsletter_campaigns ORDER BY created_at DESC`) as unknown as Campaign[];
}

export async function campaignById(id: number): Promise<Campaign | null> {
  const rows = (await sql`SELECT * FROM newsletter_campaigns WHERE id = ${id}`) as unknown as Campaign[];
  return rows[0] ?? null;
}

/** Remplace {prenom} / {nom} par le prénom / nom du destinataire. */
function personalize(text: string, r: Recipient): string {
  const first = (r.name || "").trim().split(/\s+/)[0] || "";
  return text.replace(/\{prenom\}/gi, first).replace(/\{nom\}/gi, (r.name || "").trim());
}

function safeUrl(url: string): string | null {
  try {
    const u = new URL(url);
    return u.protocol === "https:" || u.protocol === "http:" ? u.toString() : null;
  } catch {
    return null;
  }
}

/** E-mail d'une campagne pour un destinataire. */
export async function renderCampaign(c: Campaign, r: Recipient): Promise<BatchEmail> {
  const siteUrl = await appOrigin();
  const unsub = await unsubscribeUrl(r.id);
  const body = personalize(c.body, r);
  const cta = c.cta_label && safeUrl(c.cta_url);
  const title = personalize(c.title || c.subject, r);

  const html = renderEmail({
    preheader: personalize(c.preheader, r),
    title,
    siteUrl,
    footerNote:
      `vous recevez cet e-mail car vous êtes inscrit(e) à la newsletter NexoraTV. ` +
      `<a href="${escapeHtml(unsub)}" style="color:#828aa0;text-decoration:underline">Se désinscrire</a>`,
    bodyHtml: `
      <div style="font-size:15px;line-height:1.65">${markdownToHtml(body)
        .replace(/<p>/g, '<p style="margin:0 0 16px">')
        .replace(/<(ul|ol)>/g, '<$1 style="margin:0 0 16px;padding-left:22px">')}</div>
      ${cta ? emailButton(escapeHtml(cta), escapeHtml(c.cta_label)) : ""}
      ${p(`<span style="color:#828aa0;font-size:12px">Ne plus recevoir nos offres : <a href="${escapeHtml(unsub)}" style="color:#828aa0">se désinscrire</a>.</span>`)}
    `,
  });

  const text =
    `${title}\n\n${body}\n\n` +
    (cta ? `${c.cta_label} : ${cta}\n\n` : "") +
    `—\nSe désinscrire : ${unsub}`;

  return {
    to: r.email,
    subject: personalize(c.subject, r),
    html,
    text,
    headers: {
      // POST « un clic » (Gmail, Outlook) sur la route API ; le lien visible
      // de l'e-mail mène, lui, à la page de confirmation.
      "List-Unsubscribe": `<${siteUrl}/api/newsletter/unsubscribe?u=${r.id}&t=${unsubSignature(r.id)}>`,
      "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
    },
  };
}

/** Envoie la campagne en test à une seule adresse (l'admin). */
export async function sendCampaignTest(c: Campaign, to: Recipient): Promise<void> {
  const mail = await renderCampaign(c, to);
  await sendEmail({ to: to.email, subject: `[TEST] ${mail.subject}`, html: mail.html, text: mail.text });
}

/**
 * Envoie (ou reprend) une campagne. S'arrête au bout de `timeBudgetMs` pour
 * rester dans la durée maximale d'une fonction ; renvoie le reste à envoyer.
 */
export async function sendCampaign(
  campaignId: number,
  timeBudgetMs = 45_000,
): Promise<{ sent: number; remaining: number }> {
  const c = await campaignById(campaignId);
  if (!c) throw new Error("Campagne introuvable.");
  await sql`UPDATE newsletter_campaigns SET status = 'sending', updated_at = now() WHERE id = ${c.id} AND status <> 'sent'`;

  const started = Date.now();
  const todo = await recipients(c.audience, c.id);
  let sent = 0;
  for (let i = 0; i < todo.length; i += 100) {
    if (Date.now() - started > timeBudgetMs) break;
    const chunk = todo.slice(i, i + 100);
    const mails = await Promise.all(chunk.map((r) => renderCampaign(c, r)));
    await sendEmailBatch(mails);
    for (const r of chunk) {
      await sql`
        INSERT INTO newsletter_sends (campaign_id, user_id) VALUES (${c.id}, ${r.id})
        ON CONFLICT DO NOTHING
      `;
    }
    sent += chunk.length;
    await sql`UPDATE newsletter_campaigns SET sent_count = sent_count + ${chunk.length} WHERE id = ${c.id}`;
    // Aussi sur Telegram pour les inscrits qui ont relié leur compte.
    for (const r of chunk) {
      const cta = c.cta_label && safeUrl(c.cta_url);
      await notifyUserTelegram(
        { userId: r.id },
        `📣 <b>${escapeTelegram(personalize(c.title || c.subject, r))}</b>\n\n` +
          escapeTelegram(personalize(c.body, r)).replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>") +
          `\n\n<i>Ne plus recevoir nos offres : /compte puis votre espace client.</i>`,
        cta ? [[{ text: c.cta_label, url: cta }]] : undefined,
      );
    }
    // Resend limite le débit : petite pause entre deux lots.
    if (i + 100 < todo.length) await new Promise((r) => setTimeout(r, 600));
  }

  const remaining = todo.length - sent;
  if (remaining === 0) {
    await sql`UPDATE newsletter_campaigns SET status = 'sent', sent_at = now(), updated_at = now() WHERE id = ${c.id}`;
  }
  return { sent, remaining };
}
