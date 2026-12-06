import "server-only";
import { randomInt } from "node:crypto";
import { sql } from "@/lib/db";
import { logGoldenottEvent, subscriptionById } from "@/lib/data";
import { extendSubscription, type GoldenottPackage } from "@/lib/goldenott";
import type { GoldenottCatalog } from "@/lib/goldenott-catalog";
import { notifyOrderWebhook } from "@/lib/discord-webhook";
import {
  voucherCondition,
  monthsLabel,
  voucherAppliesTo,
  voucherDiscountCents,
  type UsableVoucher,
  type VoucherKind,
  type VoucherSpec,
} from "@/lib/voucher-format";
import { offerPriceCents, type Offer } from "@/lib/types";

/**
 * Bons cadeaux (calendrier de l'avent, et plus tard d'autres opérations).
 *
 * - Nominatifs (liés au compte), usage unique, valables jusqu'à `expires_on`.
 * - Utilisables sur une commande PAYANTE : nouvel abonnement ou prolongation,
 *   d'une durée d'au moins `min_months` mois. Un seul bon par commande.
 * - 'percent' / 'amount' : remise déduite du prix à la commande.
 * - 'bonus' : le client paie son abonnement plein tarif, puis les mois
 *   offerts sont ajoutés automatiquement sur GoldenOTT après l'activation
 *   (prolongation avec les forfaits les moins chers en crédits).
 */

/* ---------- Durées ---------- */

/** Durée d'un forfait GoldenOTT en mois entiers (null = essai / durée non mensuelle). */
export function packageMonths(p: GoldenottPackage | undefined): number | null {
  if (!p || p.isTrial || p.isPaidTrial || !p.durationDays) return null;
  const d = p.durationDays;
  if (d >= 360) {
    const m = Math.round((d / 365) * 12);
    return m > 0 ? m : null;
  }
  return d % 30 === 0 ? d / 30 : null;
}

export function offerMonths(catalog: GoldenottCatalog, packageId: number): number | null {
  return packageMonths(catalog.packages.find((p) => p.id === packageId));
}

/* ---------- Mois offerts : choix des forfaits de prolongation ---------- */

export interface BonusPlan {
  packages: GoldenottPackage[];
  credits: number;
}

/**
 * Combinaison de forfaits GoldenOTT la moins chère (en crédits) totalisant
 * exactement `months` mois, de préférence avec le même nombre de connexions
 * et la même option adulte que le forfait acheté. null = impossible.
 */
export function bonusPlan(
  catalog: GoldenottCatalog,
  basePackageId: number,
  months: number,
): BonusPlan | null {
  if (months <= 0) return { packages: [], credits: 0 };
  const base = catalog.packages.find((p) => p.id === basePackageId);
  const usable = catalog.packages.filter(
    (p) => packageMonths(p) != null && p.credits != null && p.credits >= 0,
  );
  const sameConn = (p: GoldenottPackage) =>
    base?.maxConnections == null || p.maxConnections === base.maxConnections;
  const sameAdult = (p: GoldenottPackage) => !base || p.hasAdult === base.hasAdult;

  for (const pool of [
    usable.filter((p) => sameConn(p) && sameAdult(p)),
    usable.filter(sameConn),
  ]) {
    const plan = cheapestCombination(pool, months);
    if (plan) return plan;
  }
  return null;
}

function cheapestCombination(pool: GoldenottPackage[], months: number): BonusPlan | null {
  // Sac à dos exact : best[m] = combinaison la moins chère pour m mois.
  const best: (BonusPlan | null)[] = Array(months + 1).fill(null);
  best[0] = { packages: [], credits: 0 };
  for (let m = 1; m <= months; m++) {
    for (const p of pool) {
      const pm = packageMonths(p)!;
      const prev = pm <= m ? best[m - pm] : null;
      if (!prev) continue;
      const credits = prev.credits + (p.credits ?? 0);
      const cur = best[m];
      if (
        !cur ||
        credits < cur.credits - 1e-9 ||
        (Math.abs(credits - cur.credits) < 1e-9 && prev.packages.length + 1 < cur.packages.length)
      ) {
        best[m] = { packages: [...prev.packages, p], credits };
      }
    }
  }
  return best[months];
}

/* ---------- Rentabilité ---------- */

/** Coût moyen d'un crédit GoldenOTT (achats saisis en comptabilité), en centimes. */
export async function creditUnitCostCents(): Promise<number | null> {
  const rows = (await sql`
    SELECT COALESCE(SUM(total_price_cents), 0)::float AS cents,
           COALESCE(SUM(credits), 0)::float AS credits
    FROM credit_purchases
  `) as unknown as { cents: number; credits: number }[];
  const r = rows[0];
  return r && r.credits > 0 ? r.cents / r.credits : null;
}

export interface VoucherOfferMargin {
  offerId: number;
  title: string;
  months: number;
  /** ce que le client paie */
  paidCents: number;
  /** coût fournisseur (forfait acheté + mois offerts), null = inconnu */
  costCents: number | null;
  marginCents: number | null;
  /** 'bonus' : aucun forfait GoldenOTT ne permet d'offrir cette durée */
  bonusImpossible: boolean;
}

/**
 * Marge, pour chaque offre payante à laquelle le bon s'applique (au nombre
 * d'écrans de base). Sert à vérifier dans /admin/avent qu'aucun cadeau ne
 * fait perdre d'argent.
 */
export function voucherMargins(
  spec: VoucherSpec,
  offers: Offer[],
  catalog: GoldenottCatalog,
  unitCostCents: number | null,
): VoucherOfferMargin[] {
  const out: VoucherOfferMargin[] = [];
  for (const o of offers) {
    if (!o.active || o.admin_only) continue;
    const months = offerMonths(catalog, o.goldenott_package_id);
    const price = offerPriceCents(o, o.included_screens || 1);
    if (price <= 0 || !voucherAppliesTo(spec, months)) continue;

    const base = catalog.packages.find((p) => p.id === o.goldenott_package_id);
    const plan =
      spec.kind === "bonus" ? bonusPlan(catalog, o.goldenott_package_id, spec.bonusMonths) : null;
    const bonusImpossible = spec.kind === "bonus" && !plan;
    const credits =
      base?.credits != null && !bonusImpossible ? base.credits + (plan?.credits ?? 0) : null;
    const paidCents = price - voucherDiscountCents(spec, price);
    const costCents =
      credits != null && unitCostCents != null ? Math.round(credits * unitCostCents) : null;
    out.push({
      offerId: o.id,
      title: o.title,
      months: months!,
      paidCents,
      costCents,
      marginCents: costCents != null ? paidCents - costCents : null,
      bonusImpossible,
    });
  }
  return out.sort((a, b) => (a.marginCents ?? Infinity) - (b.marginCents ?? Infinity));
}

/* ---------- Création ---------- */

const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export function newVoucherCode(prefix = "NOEL"): string {
  let s = "";
  for (let i = 0; i < 6; i++) s += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
  return `${prefix}-${s}`;
}

/* ---------- Lecture ---------- */

export type VoucherStatus = "available" | "reserved" | "used" | "expired";

export interface VoucherRow extends UsableVoucher {
  userId: number;
  status: VoucherStatus;
  orderId: number | null;
  orderTitle: string | null;
  usedAt: string | null;
  bonusAppliedMonths: number;
  note: string;
  createdAt: string;
  userName?: string;
  userEmail?: string;
}

type RawVoucher = {
  id: number;
  user_id: number;
  code: string;
  title: string;
  kind: VoucherKind;
  min_months: number;
  bonus_months: number;
  percent: number;
  amount_cents: number;
  expires_on: string | Date;
  order_id: number | null;
  order_title: string | null;
  used_at: string | Date | null;
  bonus_applied_months: number;
  note: string;
  created_at: string | Date;
  status: VoucherStatus;
  user_name?: string;
  user_email?: string;
};

const iso = (v: string | Date | null): string | null =>
  v == null ? null : v instanceof Date ? v.toISOString() : String(v);

function dateOnly(v: string | Date): string {
  // postgres.js lit une colonne DATE en minuit UTC (même règle que lib/data.ts)
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  return String(v).slice(0, 10);
}

function mapVoucher(r: RawVoucher): VoucherRow {
  return {
    id: r.id,
    userId: r.user_id,
    code: r.code,
    title: r.title,
    kind: r.kind,
    minMonths: r.min_months,
    bonusMonths: r.bonus_months,
    percent: r.percent,
    amountCents: r.amount_cents,
    expiresOn: dateOnly(r.expires_on),
    status: r.status,
    orderId: r.order_id,
    orderTitle: r.order_title,
    usedAt: iso(r.used_at),
    bonusAppliedMonths: r.bonus_applied_months,
    note: r.note,
    createdAt: iso(r.created_at)!,
    userName: r.user_name,
    userEmail: r.user_email,
  };
}

export async function vouchersForUser(userId: number): Promise<VoucherRow[]> {
  const rows = (await sql`
    SELECT v.*, o.title AS order_title,
      CASE
        WHEN v.used_at IS NOT NULL THEN 'used'
        WHEN o.status IN ('awaiting_payment', 'pending', 'fulfilled') THEN 'reserved'
        WHEN v.expires_on < (now() AT TIME ZONE 'Europe/Paris')::date THEN 'expired'
        ELSE 'available'
      END AS status
    FROM gift_vouchers v
    LEFT JOIN iptv_orders o ON o.id = v.order_id
    WHERE v.user_id = ${userId}
    ORDER BY v.created_at DESC
  `) as unknown as RawVoucher[];
  return rows.map(mapVoucher);
}

/** Bons utilisables maintenant par ce client. */
export async function usableVouchersForUser(userId: number): Promise<UsableVoucher[]> {
  return (await vouchersForUser(userId))
    .filter((v) => v.status === "available")
    .map((v) => ({
      id: v.id,
      code: v.code,
      title: v.title,
      kind: v.kind,
      minMonths: v.minMonths,
      bonusMonths: v.bonusMonths,
      percent: v.percent,
      amountCents: v.amountCents,
      expiresOn: v.expiresOn,
    }));
}

/** Tous les bons (admin), du plus récent au plus ancien. */
export async function allVouchers(source?: string): Promise<VoucherRow[]> {
  const rows = (await sql`
    SELECT v.*, o.title AS order_title, u.name AS user_name, u.email AS user_email,
      CASE
        WHEN v.used_at IS NOT NULL THEN 'used'
        WHEN o.status IN ('awaiting_payment', 'pending', 'fulfilled') THEN 'reserved'
        WHEN v.expires_on < (now() AT TIME ZONE 'Europe/Paris')::date THEN 'expired'
        ELSE 'available'
      END AS status
    FROM gift_vouchers v
    JOIN users u ON u.id = v.user_id
    LEFT JOIN iptv_orders o ON o.id = v.order_id
    WHERE ${source ?? null}::text IS NULL OR v.source = ${source ?? null}
    ORDER BY v.created_at DESC
  `) as unknown as RawVoucher[];
  return rows.map(mapVoucher);
}

/* ---------- Utilisation à la commande ---------- */

/**
 * Vérifie qu'un bon peut s'appliquer à une commande et renvoie la remise.
 * Ne réserve rien (voir `reserveVoucher`, une fois la commande créée).
 */
export async function checkVoucherForOrder(opts: {
  voucherId: number;
  userId: number;
  catalog: GoldenottCatalog;
  packageId: number;
  priceCents: number;
}): Promise<{ ok: true; spec: UsableVoucher; discountCents: number } | { ok: false; error: string }> {
  const v = (await usableVouchersForUser(opts.userId)).find((x) => x.id === opts.voucherId);
  if (!v) return { ok: false, error: "Ce bon cadeau n'est plus disponible." };
  const months = offerMonths(opts.catalog, opts.packageId);
  if (!voucherAppliesTo(v, months)) {
    return {
      ok: false,
      error: `Ce bon cadeau est valable uniquement ${voucherCondition(v)}.`,
    };
  }
  if (v.kind === "bonus" && !bonusPlan(opts.catalog, opts.packageId, v.bonusMonths)) {
    return {
      ok: false,
      error: "Ce bon cadeau ne peut pas s'appliquer à cette offre, contactez le support.",
    };
  }
  return { ok: true, spec: v, discountCents: voucherDiscountCents(v, opts.priceCents) };
}

/** Rattache le bon à la commande (atomique : un bon = une commande en cours). */
export async function reserveVoucher(
  voucherId: number,
  userId: number,
  orderId: number,
): Promise<boolean> {
  const rows = (await sql`
    UPDATE gift_vouchers v SET order_id = ${orderId}
    WHERE v.id = ${voucherId}
      AND v.user_id = ${userId}
      AND v.used_at IS NULL
      AND v.expires_on >= (now() AT TIME ZONE 'Europe/Paris')::date
      AND (
        v.order_id IS NULL
        OR NOT EXISTS (
          SELECT 1 FROM iptv_orders o
          WHERE o.id = v.order_id
            AND o.status IN ('awaiting_payment', 'pending', 'fulfilled')
        )
      )
    RETURNING v.id
  `) as unknown as { id: number }[];
  return rows.length > 0;
}

/** Libère le bon d'une commande annulée / abandonnée avant paiement. */
export async function releaseVoucher(orderId: number): Promise<void> {
  await sql`UPDATE gift_vouchers SET order_id = NULL WHERE order_id = ${orderId} AND used_at IS NULL`;
}

/**
 * À appeler une fois la commande activée (abonnement créé ou prolongé) :
 * marque le bon utilisé et, pour un bon « mois offerts », prolonge
 * l'abonnement sur GoldenOTT. Ne lève jamais d'erreur : un échec est noté
 * sur le bon, signalé sur Discord et rejouable depuis /admin/avent.
 */
export async function applyVoucherAfterFulfillment(
  orderId: number,
  subscriptionId: number,
  catalog: GoldenottCatalog,
  actor: string,
): Promise<void> {
  try {
    const rows = (await sql`
      UPDATE gift_vouchers SET used_at = now()
      WHERE order_id = ${orderId} AND used_at IS NULL
      RETURNING id
    `) as unknown as { id: number }[];
    if (rows.length === 0) return;
    await applyVoucherBonus(rows[0].id, subscriptionId, catalog, actor);
  } catch (err) {
    console.error("[vouchers] application du bon échouée :", err);
  }
}

/**
 * Ajoute les mois offerts restants d'un bon 'bonus' déjà utilisé. Rejouable
 * sans risque : seuls les mois pas encore ajoutés le sont.
 */
export async function applyVoucherBonus(
  voucherId: number,
  subscriptionId: number,
  catalog: GoldenottCatalog,
  actor: string,
): Promise<{ ok: boolean; message: string }> {
  const rows = (await sql`
    SELECT v.id, v.code, v.kind, v.bonus_months, v.bonus_applied_months, v.order_id,
           o.package_id, u.name AS user_name, u.email AS user_email
    FROM gift_vouchers v
    JOIN users u ON u.id = v.user_id
    LEFT JOIN iptv_orders o ON o.id = v.order_id
    WHERE v.id = ${voucherId}
  `) as unknown as {
    id: number;
    code: string;
    kind: VoucherKind;
    bonus_months: number;
    bonus_applied_months: number;
    order_id: number | null;
    package_id: number | null;
    user_name: string;
    user_email: string;
  }[];
  const v = rows[0];
  if (!v || v.kind !== "bonus") return { ok: true, message: "" };
  const remaining = v.bonus_months - v.bonus_applied_months;
  if (remaining <= 0) return { ok: true, message: "Mois offerts déjà ajoutés." };

  const fail = async (reason: string) => {
    await sql`UPDATE gift_vouchers SET note = ${reason.slice(0, 500)} WHERE id = ${v.id}`;
    await notifyOrderWebhook({
      title: "🎁 Bon cadeau : mois offerts à ajouter manuellement",
      description: `**${v.user_name}** (${v.user_email})\nBon ${v.code} — ${monthsLabel(remaining)} à ajouter`,
      color: 0xe67e22,
      fields: [{ name: "Raison", value: reason.slice(0, 1000) }],
    });
    return { ok: false, message: reason };
  };

  const sub = await subscriptionById(subscriptionId);
  if (!sub || sub.provider !== "goldenott" || !sub.provider_kind || !sub.provider_ref) {
    return fail("Abonnement GoldenOTT introuvable pour ajouter les mois offerts.");
  }
  const plan = bonusPlan(catalog, v.package_id ?? sub.package_id ?? 0, remaining);
  if (!plan) {
    return fail(`Aucun forfait GoldenOTT ne permet d'ajouter ${monthsLabel(remaining)}.`);
  }

  let applied = 0;
  let expiresAt: string | null = null;
  for (const p of plan.packages) {
    try {
      const r = await extendSubscription(sub.provider_kind, sub.provider_ref, p.id);
      expiresAt = r.expiresAt ?? expiresAt;
      applied += packageMonths(p)!;
      await sql`
        UPDATE gift_vouchers SET bonus_applied_months = bonus_applied_months + ${packageMonths(p)!}
        WHERE id = ${v.id}
      `;
      await sql`
        UPDATE subscriptions
        SET expires_at = COALESCE(${r.expiresAt}::date, expires_at), status = 'active', synced_at = now()
        WHERE id = ${sub.id}
      `;
      await logGoldenottEvent({
        actor,
        action: "voucher_bonus",
        kind: sub.provider_kind,
        providerRef: sub.provider_ref,
        subscriptionId: sub.id,
        ok: true,
        message: `bon ${v.code} : +${monthsLabel(packageMonths(p)!)} · expire le ${r.expiresAt ?? "?"} · reste ${r.remainingCredit ?? "?"}`,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "échec de prolongation";
      await logGoldenottEvent({
        actor,
        action: "voucher_bonus",
        kind: sub.provider_kind,
        providerRef: sub.provider_ref,
        subscriptionId: sub.id,
        ok: false,
        message: `bon ${v.code} : ${msg}`,
      });
      return fail(
        `Prolongation GoldenOTT échouée après ${monthsLabel(applied)} ajouté(s) sur ${monthsLabel(remaining)} : ${msg}`,
      );
    }
  }

  const note = `${monthsLabel(v.bonus_months)} offert${v.bonus_months > 1 ? "s" : ""} ajouté${v.bonus_months > 1 ? "s" : ""}${expiresAt ? ` — nouvelle échéance ${expiresAt}` : ""}`;
  await sql`UPDATE gift_vouchers SET note = ${note} WHERE id = ${v.id}`;
  return { ok: true, message: note };
}
