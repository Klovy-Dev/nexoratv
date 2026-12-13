import "server-only";
import { sql } from "@/lib/db";

/**
 * Durées de conservation annoncées dans la politique de confidentialité
 * (app/confidentialite/page.tsx). Appelé une fois par jour par le cron de
 * 8 h (app/api/cron/expiry-reminders).
 *   - données anti-abus de l'essai (IP, e-mail normalisé, appareil) : 3 ans
 *   - conversations du chat / bot Telegram inactives : 24 mois
 *   - retours du formulaire « sondage » : 24 mois
 *   - codes de confirmation d'e-mail expirés : supprimés
 */
export async function purgeExpiredPersonalData(): Promise<Record<string, number>> {
  const n = async (q: Promise<unknown>) => ((await q) as unknown[]).length;
  return {
    trialIpBlocks: await n(sql`DELETE FROM trial_ip_blocks WHERE created_at < now() - interval '3 years' RETURNING 1`),
    trialBlocks: await n(sql`DELETE FROM trial_blocks WHERE created_at < now() - interval '3 years' RETURNING 1`),
    supportThreads: await n(sql`DELETE FROM support_threads WHERE last_message_at < now() - interval '24 months' RETURNING 1`),
    feedback: await n(sql`DELETE FROM customer_feedback WHERE created_at < now() - interval '24 months' RETURNING 1`),
    emailCodes: await n(sql`DELETE FROM email_verifications WHERE expires_at < now() - interval '1 day' RETURNING 1`),
  };
}
