"use server";

import { revalidatePath } from "next/cache";
import { sql } from "@/lib/db";
import { requireAdmin, requireUser } from "@/lib/auth";
import {
  ADVENT,
  adventDays,
  adventBoxDates,
  adventTestToday,
  adventToday,
  hasActiveSubscription,
  isDayOpenable,
  openAdventDay,
  type AdventOpening,
} from "@/lib/advent";
import { loadGoldenottCatalog } from "@/lib/goldenott-catalog";
import { applyVoucherBonus } from "@/lib/vouchers";
import { str } from "@/lib/validation";
import type { FormState } from "@/lib/types";

export type OpenAdventResult =
  | { ok: true; opening: AdventOpening }
  | { ok: false; error: string };

/** Ouverture d'une case par un client (appelée depuis le calendrier du profil). */
export async function openAdventDayAction(
  day: number,
  testDay?: number,
): Promise<OpenAdventResult> {
  const user = await requireUser();

  if (!Number.isInteger(day) || day < 1 || day > ADVENT.lastDay) {
    return { ok: false, error: "Case inconnue." };
  }
  // Mode test : réservé aux admins, ignoré pour les clients.
  const simulated =
    user.role === "admin" && testDay != null ? adventTestToday(testDay) : null;
  const today = simulated ?? adventToday();
  if (!isDayOpenable(today, day)) {
    return {
      ok: false,
      error:
        today.phase === "active" && day > today.day
          ? `Patience ! Cette case s'ouvrira le ${adventBoxDates(today.year)[day - 1]}.`
          : "Cette case n'est plus ouvrable.",
    };
  }
  // Les admins peuvent tester le calendrier sans abonnement.
  if (user.role !== "admin" && !(await hasActiveSubscription(user.id))) {
    return {
      ok: false,
      error: "Le calendrier de l'avent est réservé aux clients ayant un abonnement actif.",
    };
  }

  const content = (await adventDays(today.year))[day - 1];
  const opening = await openAdventDay(user.id, today.year, content);
  revalidatePath("/profil");
  return { ok: true, opening };
}

const int = (v: FormDataEntryValue | null) => {
  const n = Number(str(v).replace(",", "."));
  return Number.isFinite(n) ? n : NaN;
};

/** Enregistrement du contenu d'une case (admin). */
export async function saveAdventDayAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  await requireAdmin();

  const year = Number(formData.get("year"));
  const day = Number(formData.get("day"));
  const title = str(formData.get("title")).slice(0, 80);
  const message = str(formData.get("message")).slice(0, 1000);
  const kind = str(formData.get("kind"));
  const minMonths = int(formData.get("min_months"));
  const bonusMonths = kind === "bonus" ? int(formData.get("bonus_months")) : 0;
  const percent = kind === "percent" ? int(formData.get("percent")) : 0;
  const amountEuros = kind === "amount" ? int(formData.get("amount")) : 0;

  const errors: string[] = [];
  if (!Number.isInteger(year) || year < 2024 || year > 2100) errors.push("Année invalide.");
  if (!Number.isInteger(day) || day < 1 || day > ADVENT.lastDay) errors.push("Jour invalide.");
  if (!title) errors.push("Le titre est obligatoire.");
  if (!message) errors.push("Le message est obligatoire.");
  if (kind !== "bonus" && kind !== "percent" && kind !== "amount") {
    errors.push("Type de bon invalide.");
  }
  if (!Number.isInteger(minMonths) || minMonths < 1 || minMonths > 36) {
    errors.push("Durée minimale d'achat invalide (1 à 36 mois).");
  }
  if (kind === "bonus" && (!Number.isInteger(bonusMonths) || bonusMonths < 1 || bonusMonths > 24)) {
    errors.push("Mois offerts invalides (1 à 24).");
  }
  if (kind === "percent" && (!Number.isInteger(percent) || percent < 1 || percent > 50)) {
    errors.push("Pourcentage invalide (1 à 50 %).");
  }
  if (kind === "amount" && (!(amountEuros > 0) || amountEuros > 50)) {
    errors.push("Montant invalide (jusqu'à 50 €).");
  }
  if (errors.length > 0) return { fieldErrors: errors };

  await sql`
    INSERT INTO advent_days
      (year, day, title, message, kind, min_months, bonus_months, percent, amount_cents)
    VALUES
      (${year}, ${day}, ${title}, ${message}, ${kind}, ${minMonths}, ${bonusMonths},
       ${percent}, ${Math.round(amountEuros * 100)})
    ON CONFLICT (year, day) DO UPDATE SET
      title = EXCLUDED.title,
      message = EXCLUDED.message,
      kind = EXCLUDED.kind,
      min_months = EXCLUDED.min_months,
      bonus_months = EXCLUDED.bonus_months,
      percent = EXCLUDED.percent,
      amount_cents = EXCLUDED.amount_cents,
      updated_at = now()
  `;
  revalidatePath("/admin/avent");
  return { ok: true };
}

/** Remet une case sur le plan recommandé (admin). */
export async function resetAdventDayAction(formData: FormData): Promise<void> {
  await requireAdmin();
  const year = Number(formData.get("year"));
  const day = Number(formData.get("day"));
  await sql`DELETE FROM advent_days WHERE year = ${year} AND day = ${day}`;
  revalidatePath("/admin/avent");
}

/** Rejoue l'ajout des mois offerts d'un bon dont la prolongation a échoué (admin). */
export async function retryVoucherBonusAction(formData: FormData): Promise<void> {
  const me = await requireAdmin();
  const voucherId = Number(formData.get("voucher_id")) || 0;
  const rows = (await sql`
    SELECT o.subscription_id FROM gift_vouchers v
    JOIN iptv_orders o ON o.id = v.order_id
    WHERE v.id = ${voucherId} AND v.used_at IS NOT NULL
  `) as unknown as { subscription_id: number | null }[];
  const subId = rows[0]?.subscription_id;
  if (subId) {
    await applyVoucherBonus(voucherId, subId, await loadGoldenottCatalog(), me.email);
  }
  revalidatePath("/admin/avent");
}

/** Marque comme traités à la main les mois offerts d'un bon (admin). */
export async function markVoucherBonusDoneAction(formData: FormData): Promise<void> {
  await requireAdmin();
  const voucherId = Number(formData.get("voucher_id")) || 0;
  await sql`
    UPDATE gift_vouchers
    SET bonus_applied_months = bonus_months, note = 'Mois offerts ajoutés manuellement par un admin'
    WHERE id = ${voucherId} AND kind = 'bonus'
  `;
  revalidatePath("/admin/avent");
}

/**
 * Mode test (admin) : efface les cases ouvertes par l'admin cette année et
 * les bons de test associés pas encore utilisés, pour recommencer à zéro.
 */
export async function resetAdventTestAction(): Promise<void> {
  const me = await requireAdmin();
  const year = adventToday().year;
  await sql`
    DELETE FROM gift_vouchers
    WHERE user_id = ${me.id} AND source = 'advent' AND used_at IS NULL
      AND code IN (
        SELECT voucher_code FROM advent_openings
        WHERE user_id = ${me.id} AND year = ${year} AND voucher_code IS NOT NULL
      )
  `;
  await sql`DELETE FROM advent_openings WHERE user_id = ${me.id} AND year = ${year}`;
  revalidatePath("/profil");
  revalidatePath("/admin/avent");
}
