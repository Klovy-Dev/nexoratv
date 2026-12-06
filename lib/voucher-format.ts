/**
 * Bons cadeaux — fonctions pures, utilisables côté serveur ET navigateur
 * (description, calcul de la remise). La logique base de données / GoldenOTT
 * est dans lib/vouchers.ts.
 */

export type VoucherKind = "bonus" | "percent" | "amount";

export interface VoucherSpec {
  kind: VoucherKind;
  /** durée minimale de l'abonnement acheté, en mois */
  minMonths: number;
  /** 'bonus' : mois offerts en plus */
  bonusMonths: number;
  /** 'percent' : remise en % */
  percent: number;
  /** 'amount' : remise en centimes */
  amountCents: number;
}

/** Un client règle toujours au moins 1 € (minimum des moyens de paiement). */
export const VOUCHER_MIN_PAYABLE_CENTS = 100;

export function monthsLabel(m: number): string {
  if (m > 0 && m % 12 === 0) return m === 12 ? "1 an" : `${m / 12} ans`;
  return `${m} mois`;
}

function euros(cents: number): string {
  return new Intl.NumberFormat("fr-FR", {
    style: "currency",
    currency: "EUR",
    minimumFractionDigits: cents % 100 === 0 ? 0 : 2,
  }).format(cents / 100);
}

/** Titre court du cadeau : « 2 mois offerts », « -15 % », « -5 € ». */
export function voucherHeadline(s: VoucherSpec): string {
  if (s.kind === "bonus") return `${monthsLabel(s.bonusMonths)} offert${s.bonusMonths > 1 ? "s" : ""}`;
  if (s.kind === "percent") return `-${s.percent} %`;
  return `-${euros(s.amountCents)}`;
}

/** Condition d'utilisation : « pour un abonnement de 3 mois ou plus ». */
export function voucherCondition(s: VoucherSpec): string {
  return s.minMonths <= 1
    ? "sur n'importe quel abonnement"
    : `pour un abonnement de ${monthsLabel(s.minMonths)} ou plus`;
}

/** Phrase complète : « 2 mois offerts pour un abonnement de 3 mois ou plus ». */
export function describeVoucher(s: VoucherSpec): string {
  return `${voucherHeadline(s)} ${voucherCondition(s)}`;
}

/** Le bon s'applique-t-il à une offre de `offerMonths` mois ? */
export function voucherAppliesTo(s: VoucherSpec, offerMonths: number | null): boolean {
  return offerMonths != null && offerMonths >= s.minMonths;
}

/**
 * Remise en centimes sur un prix donné (0 pour un bon « mois offerts »).
 * Plafonnée pour qu'il reste toujours au moins 1 € à payer.
 */
export function voucherDiscountCents(s: VoucherSpec, priceCents: number): number {
  const max = Math.max(0, priceCents - VOUCHER_MIN_PAYABLE_CENTS);
  let d = 0;
  if (s.kind === "percent") d = Math.round((priceCents * s.percent) / 100);
  else if (s.kind === "amount") d = s.amountCents;
  return Math.max(0, Math.min(d, max));
}

/** Bon cadeau disponible, tel que transmis aux formulaires de commande. */
export interface UsableVoucher extends VoucherSpec {
  id: number;
  code: string;
  title: string;
  expiresOn: string;
}
