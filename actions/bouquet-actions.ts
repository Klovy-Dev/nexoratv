"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";
import { sql } from "@/lib/db";
import { subscriptionById } from "@/lib/data";
import { prefsFromSelection } from "@/lib/bouquet-select";
import { bouquetIdsFromForm, prefsSummary } from "@/lib/content-prefs";
import { getPackageBouquets, updateSubscriptionBouquets } from "@/lib/goldenott";
import { addClientMessage, createThread, threadForUser } from "@/lib/support";
import type { FormState } from "@/lib/types";

/**
 * Le client modifie les bouquets (et leur ordre) de son abonnement.
 * Appliqué directement sur GoldenOTT ; si le panel refuse, la demande est
 * transmise au support (chat + alertes admin) pour être faite à la main.
 */
export async function updateMyBouquetsAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState & { manual?: boolean }> {
  const user = await requireUser();
  const sub = await subscriptionById(Number(formData.get("sub_id")) || 0);
  if (!sub || sub.user_id !== user.id) return { fieldErrors: ["Abonnement introuvable."] };
  if (sub.is_trial) return { fieldErrors: ["Les bouquets d'un essai gratuit ne sont pas modifiables."] };
  if (sub.provider !== "goldenott" || !sub.provider_ref || !sub.package_id || sub.provider_kind === "code") {
    return { fieldErrors: ["Cet abonnement ne permet pas de choisir ses bouquets en ligne : contactez le support."] };
  }

  const ids = bouquetIdsFromForm(formData);
  if (ids.length === 0) return { fieldErrors: ["Cochez au moins un bouquet."] };

  const catalog = await getPackageBouquets(sub.package_id);
  const prefs = prefsFromSelection(catalog, ids) ?? { bouquets: ids, groups: [] };
  if (prefs.bouquets.length === 0) return { fieldErrors: ["Sélection invalide, rechargez la page."] };

  try {
    await updateSubscriptionBouquets(sub.provider_kind ?? "line", sub.provider_ref, prefs.bouquets);
    await sql`UPDATE subscriptions SET bouquet_prefs = ${JSON.stringify(prefs)}::text::jsonb WHERE id = ${sub.id}`;
    revalidatePath("/profil");
    return { ok: true };
  } catch (err) {
    console.error(`[bouquets] mise à jour refusée pour l'abonnement #${sub.id} :`, err);
    // Repli : demande transmise au support, appliquée à la main par l'équipe.
    const thread =
      (await threadForUser(user.id)) ??
      (await createThread({ userId: user.id, visitorToken: null, name: user.name, email: user.email, ip: "profil" }));
    await addClientMessage(
      thread,
      `🔧 Demande de modification de bouquets pour « ${sub.label} » (identifiant ${sub.username || sub.mac || sub.id}).\n` +
        `Nouvelle sélection, dans l'ordre : ${prefsSummary(prefs, 60)}\n` +
        `IDs : ${prefs.bouquets.join(",")}`,
    );
    await sql`UPDATE subscriptions SET bouquet_prefs = ${JSON.stringify(prefs)}::text::jsonb WHERE id = ${sub.id}`;
    return { ok: true, manual: true };
  }
}
