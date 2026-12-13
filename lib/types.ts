export type Role = "client" | "admin";

export interface User {
  id: number;
  name: string;
  email: string;
  role: Role;
  created_at: string;
}

export type SubProvider = "manual" | "goldenott";
export type ProviderKind = "line" | "mag" | "code";

export interface Subscription {
  id: number;
  user_id: number;
  label: string;
  server_url: string;
  username: string;
  password_enc: string;
  expires_at: string | null;
  status: "active" | "suspended";
  note: string;
  screens: number | null;
  /** abonnement issu d'un forfait d'essai 24 h (purgé à l'expiration) */
  is_trial: boolean;
  created_at: string;
  /* --- Intégration GoldenOTT --- */
  provider: SubProvider;
  provider_kind: ProviderKind | null;
  /** identifiant de l'abonnement côté GoldenOTT */
  provider_ref: string | null;
  /** dernier package GoldenOTT utilisé (souscription / prolongation) */
  package_id: number | null;
  package_label: string | null;
  /** dernier statut connu côté GoldenOTT (Active / Expired / Banned…) */
  provider_status: string | null;
  /** adresse MAC (abonnements MAG) */
  mac: string | null;
  /** lien QR de mise à jour des bouquets */
  qr_url: string | null;
  synced_at: string | null;
  /** domaine DNS GoldenOTT assigné (id + libellé) */
  dns_domain_id: number | null;
  dns_domain: string | null;
}

/** Abonnement prêt pour l'affichage : mot de passe déchiffré + état calculé. */
export interface SubscriptionView
  extends Omit<Subscription, "password_enc"> {
  password: string;
  expired: boolean;
}

/* ---------- Offres & commandes (self-service) ---------- */

export interface Offer {
  id: number;
  kind: ProviderKind;
  goldenott_package_id: number;
  goldenott_template_id: number | null;
  dns_domain_id: number | null;
  title: string;
  tagline: string;
  duration_label: string;
  price_cents: number;
  /** écrans compris dans le prix de base (généralement 1) */
  included_screens: number;
  /** le client peut ajouter des écrans sur la page Commander */
  allow_screens: boolean;
  /** supplément pour le 1er écran au-delà des écrans inclus, en centimes — sert aussi de palier de repli */
  extra_screen_cents: number;
  /** supplément pour le 2e écran en plus ; NULL = même prix que le palier précédent */
  extra_screen_cents_2: number | null;
  /** supplément pour le 3e écran en plus ; NULL = même prix que le palier précédent */
  extra_screen_cents_3: number | null;
  /** supplément pour le 4e écran en plus ; NULL = même prix que le palier précédent */
  extra_screen_cents_4: number | null;
  /** plafond d'écrans sélectionnables */
  max_screens: number;
  /** prix barré affiché à côté du prix réel ; NULL = aucun */
  compare_at_cents: number | null;
  /** bandeau mis en avant sur /commander (ex. « Best Seller ») ; vide = aucun */
  badge: string;
  /** @deprecated remplacé par included_screens — conservé pour compat DB */
  max_connections: number | null;
  is_adult: boolean;
  active: boolean;
  /** réservée aux admins (tests) : invisible et non commandable par les clients */
  admin_only: boolean;
  sort: number;
  created_at: string;
}

/**
 * Prix du N-ième écran supplémentaire (N = 1 pour le 1er écran au-delà des
 * écrans inclus, jusqu'à 4). Un palier NULL hérite du dernier palier défini
 * avant lui, en repliant jusqu'à extra_screen_cents (palier 1, toujours
 * défini) — donc une offre sans palier 2-4 renseigné reste au tarif plat.
 */
function extraScreenTierCents(
  offer: Pick<
    Offer,
    "extra_screen_cents" | "extra_screen_cents_2" | "extra_screen_cents_3" | "extra_screen_cents_4"
  >,
  tier: number,
): number {
  const tiers = [
    offer.extra_screen_cents,
    offer.extra_screen_cents_2,
    offer.extra_screen_cents_3,
    offer.extra_screen_cents_4,
  ];
  const index = Math.min(tier, tiers.length) - 1;
  for (let i = index; i >= 0; i--) {
    const value = tiers[i];
    if (value != null) return value;
  }
  return offer.extra_screen_cents;
}

/** Calcule le prix total d'une offre pour un nombre d'écrans donné. */
export function offerPriceCents(
  offer: Pick<
    Offer,
    | "price_cents"
    | "included_screens"
    | "extra_screen_cents"
    | "extra_screen_cents_2"
    | "extra_screen_cents_3"
    | "extra_screen_cents_4"
    | "allow_screens"
  >,
  screens: number,
): number {
  if (!offer.allow_screens) return offer.price_cents;
  const extra = Math.max(0, screens - (offer.included_screens || 1));
  let total = offer.price_cents;
  for (let tier = 1; tier <= extra; tier++) {
    total += extraScreenTierCents(offer, tier);
  }
  return total;
}

export type PaymentProvider = "stripe" | "paypal" | "bitcoin";

export type OrderStatus =
  | "awaiting_payment"
  | "pending"
  | "fulfilled"
  | "rejected"
  | "cancelled";

export interface Order {
  id: number;
  user_id: number;
  offer_id: number | null;
  kind: ProviderKind;
  title: string;
  price_cents: number;
  package_id: number;
  template_id: number | null;
  dns_domain_id: number | null;
  max_connections: number | null;
  is_adult: boolean;
  /** le client a coché « inclure les chaînes adultes » à la commande */
  want_adult: boolean;
  /** le client a coché « uniquement le contenu français » à la commande */
  want_french: boolean;
  /** le client a coché « exclure les chaînes adultes » (offre is_adult=true) */
  no_adult: boolean;
  /** langues choisies à la commande (lib/content-prefs.ts) ; null = non renseigné */
  content_prefs: unknown;
  mac: string | null;
  renew_sub_id: number | null;
  status: OrderStatus;
  subscription_id: number | null;
  customer_note: string;
  admin_note: string;
  /** moyen de paiement choisi par le client pour cette commande */
  payment_provider: PaymentProvider;
  /** identifiant de la session Stripe Checkout ouverte pour cette commande */
  stripe_session_id: string | null;
  stripe_payment_intent_id: string | null;
  /** identifiant de la commande PayPal (Orders v2) ouverte pour cette commande */
  paypal_order_id: string | null;
  paypal_capture_id: string | null;
  /** Bitcoin : montant exact attendu (satoshis), unique parmi les commandes ouvertes */
  btc_amount_sats: number | null;
  /** Bitcoin : cours BTC/EUR (euros entiers) utilisé pour le montant */
  btc_rate_eur: number | null;
  btc_quoted_at: string | null;
  /** Bitcoin : transaction reconnue (vue en mempool ou confirmée) */
  btc_txid: string | null;
  /** horodatage de la confirmation de paiement (Stripe, PayPal ou Bitcoin) */
  paid_at: string | null;
  /** crédit de parrainage déduit du prix affiché, réservé sur cette commande */
  credit_applied_cents: number;
  /** remise d'un bon cadeau, déjà déduite de price_cents */
  voucher_discount_cents: number;
  created_at: string;
  decided_at: string | null;
}

/** Commande enrichie du nom / e-mail du client (vue admin). */
export interface OrderView extends Order {
  user_name: string;
  user_email: string;
}

export type FormState = {
  error?: string;
  fieldErrors?: string[];
  ok?: boolean;
};

export interface Review {
  id: number;
  user_id: number;
  rating: number;
  body: string;
  created_at: string;
  name: string;
}

export interface ReviewStats {
  count: number;
  average: number;
  distribution: Record<1 | 2 | 3 | 4 | 5, number>;
}

/* ---------- Portail MAC (app NexoraTV) ---------- */

/** Section de la page publique /tuto — éditable depuis /admin/tuto. */
export interface TutoSection {
  id: number;
  title: string;
  /** sous-titre affiché sous le titre ; vide = aucun */
  description: string;
  /** picto (emoji) affiché à côté du titre ; vide = aucun */
  icon: string;
  /** corps : paragraphes, listes « - », étapes « 1. », **gras** */
  body: string;
  sort: number;
  published: boolean;
  created_at: string;
  updated_at: string;
}

/* ---------- Parrainage ---------- */

/** Solde et code de parrainage d'un client. */
export interface ReferralInfo {
  code: string;
  balance_cents: number;
}

/** Une récompense accordée à un parrain (ligne d'historique). */
export interface ReferralReward {
  id: number;
  cents: number;
  created_at: string;
  /** nom du filleul à l'origine de la récompense */
  referred_name: string;
}

/** Playlist M3U assignée à une adresse MAC — cf. /admin/playlist. */
export interface DevicePlaylist {
  id: number;
  mac: string;
  name: string;
  m3u_url: string;
  epg_url: string | null;
  note: string;
  active: boolean;
  created_at: string;
  updated_at: string;
}

/** Achat de crédits fournisseur — cf. /admin/comptabilite/credits. */
export interface CreditPurchase {
  id: number;
  purchased_at: string;
  credits: number;
  total_price_cents: number;
  note: string;
  created_by: number | null;
  created_at: string;
}

/** Dépense diverse (hébergement, pub, remboursement...) — cf. /admin/comptabilite/depenses. */
export interface Expense {
  id: number;
  expense_date: string;
  label: string;
  category: string;
  amount_cents: number;
  note: string;
  created_by: number | null;
  created_at: string;
}

/** Résumé CA / coûts / marge sur une période — cf. /admin/comptabilite. */
export interface AccountingSummary {
  revenueCents: number;
  creditCostCents: number;
  expenseCents: number;
  costCents: number;
  marginCents: number;
  orderCount: number;
}
