"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireAdmin, requireUser } from "@/lib/auth";
import { sql } from "@/lib/db";
import {
  campaignById,
  isAudience,
  sendCampaign,
  sendCampaignTest,
  setMarketingOptIn,
  verifyUnsubToken,
} from "@/lib/newsletter";
import { str } from "@/lib/validation";
import type { FormState } from "@/lib/types";

/* ---------- Client ---------- */

/** Interrupteur « recevoir les offres par e-mail » du profil. */
export async function toggleNewsletterAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const user = await requireUser();
  await setMarketingOptIn(user.id, formData.get("opt_in") === "1");
  revalidatePath("/profil");
  return { ok: true };
}

/** Désinscription depuis le lien d'un e-mail (sans connexion). */
export async function unsubscribeAction(formData: FormData): Promise<void> {
  const userId = Number(formData.get("u")) || 0;
  const token = str(formData.get("t"));
  if (userId && verifyUnsubToken(userId, token)) {
    await setMarketingOptIn(userId, false);
    redirect(`/newsletter/desinscription?ok=1`);
  }
  redirect(`/newsletter/desinscription?erreur=1`);
}

/* ---------- Admin ---------- */

function campaignFields(formData: FormData) {
  const audience = str(formData.get("audience"));
  return {
    subject: str(formData.get("subject")).slice(0, 200),
    preheader: str(formData.get("preheader")).slice(0, 200),
    title: str(formData.get("title")).slice(0, 200),
    body: String(formData.get("body") ?? "").slice(0, 20_000),
    cta_label: str(formData.get("cta_label")).slice(0, 60),
    cta_url: str(formData.get("cta_url")).slice(0, 500),
    audience: isAudience(audience) ? audience : "all",
  };
}

export async function saveCampaignAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const admin = await requireAdmin();
  const id = Number(formData.get("id")) || 0;
  const f = campaignFields(formData);
  const errors: string[] = [];
  if (!f.subject) errors.push("L'objet est obligatoire.");
  if (!f.body.trim()) errors.push("Le texte est obligatoire.");
  if (f.cta_label && !/^https?:\/\//.test(f.cta_url)) {
    errors.push("Le lien du bouton doit commencer par https://");
  }
  if (errors.length) return { fieldErrors: errors };

  let campaignId = id;
  if (id) {
    const c = await campaignById(id);
    if (!c) return { fieldErrors: ["Campagne introuvable."] };
    if (c.status !== "draft") return { fieldErrors: ["Une campagne envoyée ne peut plus être modifiée."] };
    await sql`
      UPDATE newsletter_campaigns SET
        subject = ${f.subject}, preheader = ${f.preheader}, title = ${f.title}, body = ${f.body},
        cta_label = ${f.cta_label}, cta_url = ${f.cta_url}, audience = ${f.audience}, updated_at = now()
      WHERE id = ${id}
    `;
  } else {
    const rows = (await sql`
      INSERT INTO newsletter_campaigns (subject, preheader, title, body, cta_label, cta_url, audience, created_by)
      VALUES (${f.subject}, ${f.preheader}, ${f.title}, ${f.body}, ${f.cta_label}, ${f.cta_url}, ${f.audience}, ${admin.id})
      RETURNING id
    `) as unknown as { id: number }[];
    campaignId = rows[0].id;
  }
  revalidatePath("/admin/newsletter");
  redirect(`/admin/newsletter?edit=${campaignId}&ok=saved`);
}

export async function sendTestAction(formData: FormData): Promise<void> {
  const admin = await requireAdmin();
  const c = await campaignById(Number(formData.get("id")) || 0);
  if (!c) redirect("/admin/newsletter");
  let result = "test";
  try {
    await sendCampaignTest(c, { id: admin.id, name: admin.name, email: admin.email });
  } catch (err) {
    console.error("[newsletter] test :", err);
    result = "test-erreur";
  }
  redirect(`/admin/newsletter?edit=${c.id}&ok=${result}`);
}

export async function sendCampaignAction(formData: FormData): Promise<void> {
  await requireAdmin();
  const id = Number(formData.get("id")) || 0;
  let target = `/admin/newsletter?edit=${id}`;
  try {
    const { sent, remaining } = await sendCampaign(id);
    target += remaining > 0 ? `&ok=partiel&n=${sent}&r=${remaining}` : `&ok=envoye&n=${sent}`;
  } catch (err) {
    console.error("[newsletter] envoi :", err);
    target += "&ok=envoi-erreur";
  }
  revalidatePath("/admin/newsletter");
  redirect(target);
}

export async function deleteCampaignAction(formData: FormData): Promise<void> {
  await requireAdmin();
  const id = Number(formData.get("id")) || 0;
  await sql`DELETE FROM newsletter_campaigns WHERE id = ${id} AND status = 'draft'`;
  revalidatePath("/admin/newsletter");
  redirect("/admin/newsletter?ok=supprime");
}

export async function duplicateCampaignAction(formData: FormData): Promise<void> {
  const admin = await requireAdmin();
  const c = await campaignById(Number(formData.get("id")) || 0);
  if (!c) redirect("/admin/newsletter");
  const rows = (await sql`
    INSERT INTO newsletter_campaigns (subject, preheader, title, body, cta_label, cta_url, audience, created_by)
    VALUES (${c.subject}, ${c.preheader}, ${c.title}, ${c.body}, ${c.cta_label}, ${c.cta_url}, ${c.audience}, ${admin.id})
    RETURNING id
  `) as unknown as { id: number }[];
  revalidatePath("/admin/newsletter");
  redirect(`/admin/newsletter?edit=${rows[0].id}&ok=copie`);
}
