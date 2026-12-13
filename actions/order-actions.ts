"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { clientIp, requireAdmin, requireUser } from "@/lib/auth";
import { sql } from "@/lib/db";
import {
  grantReferralReward,
  hasUsedTrial,
  markTrialUsedByIp,
  offerById,
  orderById,
  releaseReferralCredit,
  reserveReferralCredit,
  subscriptionById,
  trialBlockedForIp,
} from "@/lib/data";
import {
  isOneYearOrMorePackage,
  isTrialPackage,
  loadGoldenottCatalog,
  trialPackageIds,
} from "@/lib/goldenott-catalog";
import {
  extendSubscriptionLocal,
  prepareLineCredentials,
  provisionSubscription,
  resolveProvisioningOptions,
  validateLineCredentials,
} from "@/lib/goldenott-provision";
import { getPackageBouquets, lineM3uUrl } from "@/lib/goldenott";
import { appOrigin } from "@/lib/mail";
import { errMessages, fulfillPaidOrder } from "@/lib/order-fulfillment";
import { ORDERS_DISABLED, ORDERS_DISABLED_MESSAGE } from "@/lib/orders-maintenance";
import { createPaypalOrder, paypalConfigured, refundPaypalCapture } from "@/lib/paypal";
import { bitcoinConfigured, claimBitcoinTxid, quoteBitcoinOrder } from "@/lib/bitcoin";
import { stripe, stripeConfigured } from "@/lib/stripe";
import { isMac, normalizeMac, str } from "@/lib/validation";
import { sendOrderAcceptedEmail, sendOrderRejectedEmail } from "@/lib/order-mail";
import { offerPriceCents, type FormState, type PaymentProvider } from "@/lib/types";
import {
  applyVoucherAfterFulfillment,
  checkVoucherForOrder,
  releaseVoucher,
  reserveVoucher,
} from "@/lib/vouchers";
import type { GoldenottCatalog } from "@/lib/goldenott-catalog";
import { checkTrialGuard, markTrialUsed, parseDevice } from "@/lib/trial-guard";
import { bouquetIdsFromForm, type ContentPrefs } from "@/lib/content-prefs";
import { pickedHasAdult, prefsFromSelection } from "@/lib/bouquet-select";

/**
 * Bon cadeau choisi par le client (champ `voucher_id`, facultatif) : vérifie
 * qu'il s'applique à cette commande et renvoie la remise à déduire.
 */
async function voucherForOrder(
  formData: FormData,
  userId: number,
  catalog: GoldenottCatalog,
  packageId: number,
  priceCents: number,
): Promise<{ voucherId: number; discountCents: number } | { error: string }> {
  const voucherId = Number(formData.get("voucher_id")) || 0;
  if (!voucherId) return { voucherId: 0, discountCents: 0 };
  if (priceCents <= 0) {
    return { error: "Un bon cadeau ne s'utilise que sur une offre payante." };
  }
  const check = await checkVoucherForOrder({ voucherId, userId, catalog, packageId, priceCents });
  if (!check.ok) return { error: check.error };
  return { voucherId, discountCents: check.discountCents };
}

/**
 * Ouvre une session Stripe Checkout pour une commande déjà enregistrée
 * (statut 'awaiting_payment') et enregistre son identifiant. Renvoie l'URL
 * de paiement hébergée par Stripe vers laquelle rediriger le client.
 */
async function createCheckoutSession(opts: {
  orderId: number;
  userEmail: string;
  title: string;
  priceCents: number;
  cancelPath: string;
}): Promise<string> {
  const site = await appOrigin();
  const session = await stripe().checkout.sessions.create({
    mode: "payment",
    payment_method_types: ["card"],
    customer_email: opts.userEmail,
    line_items: [
      {
        price_data: {
          currency: "eur",
          product_data: { name: opts.title },
          unit_amount: opts.priceCents,
        },
        quantity: 1,
      },
    ],
    metadata: { order_id: String(opts.orderId) },
    success_url: `${site}/profil/succes`,
    cancel_url: `${site}${opts.cancelPath}?annule=1`,
  });

  if (!session.url) {
    throw new Error("Stripe n'a pas renvoyé d'URL de paiement.");
  }

  await sql`
    UPDATE iptv_orders SET stripe_session_id = ${session.id} WHERE id = ${opts.orderId}
  `;

  return session.url;
}

/**
 * Ouvre une commande PayPal (Orders v2) pour une commande déjà enregistrée
 * et enregistre son identifiant. Renvoie le lien d'approbation PayPal vers
 * lequel rediriger le client.
 */
async function createPaypalCheckout(opts: {
  orderId: number;
  title: string;
  priceCents: number;
  cancelPath: string;
}): Promise<string> {
  const site = await appOrigin();
  const created = await createPaypalOrder({
    amountCents: opts.priceCents,
    description: opts.title,
    customId: String(opts.orderId),
    returnUrl: `${site}/api/paypal/return?order_id=${opts.orderId}`,
    cancelUrl: `${site}${opts.cancelPath}?annule=1`,
  });

  await sql`
    UPDATE iptv_orders SET paypal_order_id = ${created.id} WHERE id = ${opts.orderId}
  `;

  return created.approveUrl;
}

/**
 * Bitcoin : fixe le montant en satoshis (si pas déjà fait) et renvoie la
 * page de paiement interne (adresse, montant exact, QR code).
 */
async function createBitcoinCheckout(opts: {
  orderId: number;
  priceCents: number;
}): Promise<string> {
  const rows = (await sql`
    SELECT btc_amount_sats FROM iptv_orders WHERE id = ${opts.orderId}
  `) as unknown as { btc_amount_sats: number | null }[];
  if (!rows[0]?.btc_amount_sats) {
    await quoteBitcoinOrder(opts.orderId, opts.priceCents);
  }
  return `/profil/bitcoin/${opts.orderId}`;
}

/** Choisit et vérifie le moyen de paiement soumis par le client. */
function pickPaymentMethod(formData: FormData): PaymentProvider | null {
  const raw = str(formData.get("payment_method"));
  const method: PaymentProvider =
    raw === "paypal" ? "paypal" : raw === "bitcoin" ? "bitcoin" : "stripe";
  if (method === "stripe" && !stripeConfigured()) return null;
  if (method === "paypal" && !paypalConfigured()) return null;
  if (method === "bitcoin" && !bitcoinConfigured()) return null;
  return method;
}

async function openCheckout(
  method: PaymentProvider,
  opts: { orderId: number; userEmail: string; title: string; priceCents: number; cancelPath: string },
): Promise<string> {
  if (method === "bitcoin") return createBitcoinCheckout(opts);
  return method === "paypal" ? createPaypalCheckout(opts) : createCheckoutSession(opts);
}

/* ================================================================== */
/*  CÔTÉ CLIENT                                                         */
/* ================================================================== */

/** Le client commande une offre (nouvel abonnement). */
export async function createOrderAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  if (ORDERS_DISABLED) return { fieldErrors: [ORDERS_DISABLED_MESSAGE] };

  const user = await requireUser();

  const paymentMethod = pickPaymentMethod(formData);
  if (!paymentMethod) {
    return {
      fieldErrors: ["Ce moyen de paiement n'est pas configuré pour le moment."],
    };
  }

  const offerId = Number(formData.get("offer_id")) || 0;
  const customerNote = str(formData.get("customer_note")).slice(0, 500);
  let wantAdult = formData.get("want_adult") === "on";
  const wantFrench = formData.get("want_french") === "on";
  let mac = str(formData.get("mac"));

  const offer = await offerById(offerId);
  if (!offer || !offer.active || (offer.admin_only && user.role !== "admin")) {
    return { fieldErrors: ["Cette offre n'est plus disponible."] };
  }
  // Exclusion demandée par le client — n'a de sens que si l'offre inclut
  // déjà les chaînes adultes par défaut.
  let noAdult = offer.is_adult && formData.get("no_adult") === "on";

  // L'essai n'est autorisé qu'une seule fois par compte.
  const catalog = await loadGoldenottCatalog();
  const isTrial = isTrialPackage(catalog, offer.goldenott_package_id);
  if (isTrial && (await hasUsedTrial(user.id, trialPackageIds(catalog)))) {
    return {
      fieldErrors: [
        "Vous avez déjà profité d'un essai. Cette offre est réservée aux nouveaux comptes.",
      ],
    };
  }

  // Anti-abus : un essai gratuit déjà honoré depuis cette IP bloque les
  // comptes suivants créés uniquement pour en rejouer un (blocage
  // définitif, indépendant du compte utilisé).
  // Puis (lib/trial-guard.ts) : e-mail confirmé et non jetable, une fois par
  // boîte e-mail réelle et par appareil, pas de VPN / proxy.
  // Toute offre à 0 € est traitée comme un essai, même si le catalogue
  // GoldenOTT est momentanément injoignable (isTrial serait alors faux).
  const isFreeTrial = offerPriceCents(offer, offer.included_screens || 1) === 0;
  const device = parseDevice(str(formData.get("device_id")), str(formData.get("device_fp")));
  if (isFreeTrial) {
    const ip = await clientIp();
    if (await trialBlockedForIp(ip)) {
      return {
        fieldErrors: [
          "Cet essai gratuit a déjà été utilisé depuis votre connexion. Vous pouvez commander une offre payante normalement.",
        ],
      };
    }
    const guard = await checkTrialGuard(user, ip, device);
    if (guard?.kind === "email_unverified") {
      return { fieldErrors: ["Confirmez d'abord votre adresse e-mail avec le code reçu."] };
    }
    if (guard) return { fieldErrors: [guard.message] };
  }

  // Bouquets cochés et ordonnés par le client (hors essai), vérifiés contre
  // le catalogue du forfait. Catalogue illisible → tout le catalogue.
  let contentPrefs: ContentPrefs | null = null;
  const pickedIds = isTrial || isFreeTrial ? [] : bouquetIdsFromForm(formData);
  if (pickedIds.length > 0 && offer.kind !== "code") {
    try {
      const bouquetCatalog = await getPackageBouquets(offer.goldenott_package_id);
      contentPrefs = prefsFromSelection(bouquetCatalog, pickedIds);
      // Plus de case « exclure / inclure les adultes » : la ligne est adulte
      // seulement si le client a coché au moins un bouquet 18+.
      const adultPicked = pickedHasAdult(bouquetCatalog, pickedIds);
      wantAdult = adultPicked;
      noAdult = !adultPicked;
    } catch (err) {
      console.error("[commande] bouquets du forfait illisibles :", err);
    }
  }

  if (offer.kind === "mag") {
    if (!mac) return { fieldErrors: ["Renseignez l'adresse MAC de votre boîtier."] };
    if (!isMac(mac)) return { fieldErrors: ["Adresse MAC invalide (00:1A:79:XX:XX:XX)."] };
    mac = normalizeMac(mac);
  }

  // Nombre d'écrans choisi (lignes M3U uniquement).
  const included = offer.included_screens || 1;
  let screens = included;
  if (offer.kind === "line" && offer.allow_screens) {
    screens = Number(formData.get("screens")) || included;
    if (screens < included || screens > Math.min(5, offer.max_screens || 5)) {
      return { fieldErrors: ["Nombre d'écrans invalide."] };
    }
  }
  const priceCents = offerPriceCents(offer, screens);

  // Anti-abus : pas plus de 8 commandes sur la dernière heure.
  const recent = (await sql`
    SELECT COUNT(*)::int AS n FROM iptv_orders
    WHERE user_id = ${user.id} AND created_at > now() - interval '1 hour'
  `) as unknown as { n: number }[];
  if ((recent[0]?.n ?? 0) >= 8) {
    return { fieldErrors: ["Trop de commandes récentes. Réessayez plus tard."] };
  }

  // Une seule commande en attente (paiement ou traitement) par offre et par client.
  const existing = (await sql`
    SELECT 1 FROM iptv_orders
    WHERE user_id = ${user.id} AND offer_id = ${offerId}
      AND status IN ('awaiting_payment', 'pending')
  `) as unknown as unknown[];
  if (existing.length > 0) {
    return { fieldErrors: ["Vous avez déjà une commande en attente pour cette offre."] };
  }

  // Bon cadeau éventuel (remise déduite du prix ; les mois offerts, eux,
  // sont ajoutés après l'activation).
  const voucher = await voucherForOrder(
    formData,
    user.id,
    catalog,
    offer.goldenott_package_id,
    isTrial ? 0 : priceCents,
  );
  if ("error" in voucher) return { fieldErrors: [voucher.error] };
  const netPriceCents = priceCents - voucher.discountCents;

  // Crédit de parrainage disponible : réservé tout de suite (restitué si la
  // commande est annulée / refusée / abandonnée), déduit du montant Stripe.
  const creditApplied = await reserveReferralCredit(user.id, netPriceCents);
  const chargeCents = netPriceCents - creditApplied;

  const rows = (await sql`
    INSERT INTO iptv_orders
      (user_id, offer_id, kind, title, price_cents, package_id, template_id,
       dns_domain_id, max_connections, is_adult, want_adult, want_french, no_adult, mac,
       customer_note, status, credit_applied_cents, payment_provider, voucher_discount_cents,
       content_prefs)
    VALUES
      (${user.id}, ${offer.id}, ${offer.kind}, ${offer.title}, ${netPriceCents},
       ${offer.goldenott_package_id}, ${offer.goldenott_template_id},
       ${offer.dns_domain_id}, ${screens}, ${offer.is_adult}, ${wantAdult},
       ${wantFrench}, ${noAdult}, ${offer.kind === "mag" ? mac : null}, ${customerNote},
       'awaiting_payment', ${creditApplied}, ${paymentMethod}, ${voucher.discountCents},
       ${contentPrefs ? JSON.stringify(contentPrefs) : null}::text::jsonb)
    RETURNING id
  `) as unknown as { id: number }[];
  const orderId = rows[0].id;

  if (voucher.voucherId && !(await reserveVoucher(voucher.voucherId, user.id, orderId))) {
    await sql`DELETE FROM iptv_orders WHERE id = ${orderId}`;
    await releaseReferralCredit(user.id, creditApplied);
    return { fieldErrors: ["Ce bon cadeau est déjà utilisé sur une autre commande."] };
  }

  // Offre à 0 € (ex. essai gratuit) : rien à payer, donc rien à envoyer au
  // fournisseur de paiement. Stripe accepte un Checkout Session à 0 € (il
  // finalise sans demander de carte), mais PayPal refuse catégoriquement
  // les commandes à 0,00 € — on court-circuite donc les deux dans ce cas et
  // on valide directement, quel que soit le moyen de paiement choisi.
  if (chargeCents <= 0) {
    await fulfillPaidOrder(orderId);
    if (isTrial || isFreeTrial) {
      await markTrialUsedByIp(await clientIp(), orderId);
      if (user.role !== "admin") await markTrialUsed(user.id, orderId, device);
    }
    revalidatePath("/profil");
    redirect("/profil/succes");
  }

  let checkoutUrl: string;
  try {
    checkoutUrl = await openCheckout(paymentMethod, {
      orderId,
      userEmail: user.email,
      title: offer.title,
      priceCents: chargeCents,
      cancelPath: `/commander/${offer.id}`,
    });
  } catch (err) {
    await sql`DELETE FROM iptv_orders WHERE id = ${orderId}`;
    await releaseReferralCredit(user.id, creditApplied);
    return {
      fieldErrors: [
        err instanceof Error ? err.message : "Impossible de lancer le paiement.",
      ],
    };
  }

  revalidatePath("/profil");
  redirect(checkoutUrl);
}

/** Le client demande le renouvellement d'un abonnement GoldenOTT existant. */
export async function createRenewalOrderAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  if (ORDERS_DISABLED) return { fieldErrors: [ORDERS_DISABLED_MESSAGE] };

  const user = await requireUser();

  const paymentMethod = pickPaymentMethod(formData);
  if (!paymentMethod) {
    return {
      fieldErrors: ["Ce moyen de paiement n'est pas configuré pour le moment."],
    };
  }

  const subId = Number(formData.get("sub_id")) || 0;
  const offerId = Number(formData.get("offer_id")) || 0;

  const sub = await subscriptionById(subId);
  if (!sub || sub.user_id !== user.id || sub.provider !== "goldenott") {
    return { fieldErrors: ["Abonnement introuvable."] };
  }
  const offer = await offerById(offerId);
  if (
    !offer ||
    !offer.active ||
    offer.kind !== sub.provider_kind ||
    (offer.admin_only && user.role !== "admin")
  ) {
    return { fieldErrors: ["Choisissez une durée de renouvellement valide."] };
  }
  // Un essai ne sert pas à prolonger : il remettrait l'abonnement en
  // statut d'essai (purgé à son échéance) pour 0 €.
  const catalog = await loadGoldenottCatalog();
  // Et un abonnement d'essai 24 h ne se prolonge pas : le client commande
  // une offre (nouvel abonnement).
  if (
    sub.is_trial ||
    (sub.package_id != null && isTrialPackage(catalog, sub.package_id))
  ) {
    return {
      fieldErrors: [
        "Un essai gratuit ne peut pas être prolongé. Choisissez une offre sur la page Offres.",
      ],
    };
  }
  if (isTrialPackage(catalog, offer.goldenott_package_id)) {
    return { fieldErrors: ["Choisissez une durée de renouvellement valide."] };
  }

  // Même nombre d'écrans que l'abonnement prolongé, facturés au tarif de l'offre.
  const screens = sub.screens ?? offer.included_screens;
  const priceCents = offerPriceCents(offer, screens);
  if (priceCents <= 0) {
    return { fieldErrors: ["Choisissez une durée de renouvellement valide."] };
  }

  const existing = (await sql`
    SELECT 1 FROM iptv_orders
    WHERE user_id = ${user.id} AND renew_sub_id = ${subId}
      AND status IN ('awaiting_payment', 'pending')
  `) as unknown as unknown[];
  if (existing.length > 0) {
    return { fieldErrors: ["Une demande de renouvellement est déjà en attente."] };
  }

  const title = `Renouvellement — ${sub.label}`;
  const voucher = await voucherForOrder(
    formData,
    user.id,
    catalog,
    offer.goldenott_package_id,
    priceCents,
  );
  if ("error" in voucher) return { fieldErrors: [voucher.error] };
  const netPriceCents = priceCents - voucher.discountCents;
  const creditApplied = await reserveReferralCredit(user.id, netPriceCents);
  const chargeCents = netPriceCents - creditApplied;

  const rows = (await sql`
    INSERT INTO iptv_orders
      (user_id, offer_id, kind, title, price_cents, package_id, template_id,
       dns_domain_id, max_connections, is_adult, renew_sub_id, customer_note, status,
       credit_applied_cents, payment_provider, voucher_discount_cents)
    VALUES
      (${user.id}, ${offer.id}, ${offer.kind},
       ${title}, ${netPriceCents},
       ${offer.goldenott_package_id}, ${offer.goldenott_template_id},
       ${offer.dns_domain_id}, ${screens},
       ${offer.is_adult}, ${subId},
       ${str(formData.get("customer_note")).slice(0, 500)}, 'awaiting_payment',
       ${creditApplied}, ${paymentMethod}, ${voucher.discountCents})
    RETURNING id
  `) as unknown as { id: number }[];
  const orderId = rows[0].id;

  if (voucher.voucherId && !(await reserveVoucher(voucher.voucherId, user.id, orderId))) {
    await sql`DELETE FROM iptv_orders WHERE id = ${orderId}`;
    await releaseReferralCredit(user.id, creditApplied);
    return { fieldErrors: ["Ce bon cadeau est déjà utilisé sur une autre commande."] };
  }

  // Cf. createOrderAction : rien à payer, on ne sollicite aucun fournisseur.
  if (chargeCents <= 0) {
    await fulfillPaidOrder(orderId);
    revalidatePath("/profil");
    redirect("/profil/succes");
  }

  let checkoutUrl: string;
  try {
    checkoutUrl = await openCheckout(paymentMethod, {
      orderId,
      userEmail: user.email,
      title,
      priceCents: chargeCents,
      cancelPath: "/profil",
    });
  } catch (err) {
    await sql`DELETE FROM iptv_orders WHERE id = ${orderId}`;
    await releaseReferralCredit(user.id, creditApplied);
    return {
      fieldErrors: [
        err instanceof Error ? err.message : "Impossible de lancer le paiement.",
      ],
    };
  }

  revalidatePath("/profil");
  redirect(checkoutUrl);
}

/** Le client relance le paiement d'une commande restée sans paiement. */
export async function resumeOrderPaymentAction(formData: FormData): Promise<void> {
  const user = await requireUser();
  const orderId = Number(formData.get("order_id")) || 0;

  const order = await orderById(orderId);
  if (!order || order.user_id !== user.id || order.status !== "awaiting_payment") {
    redirect("/profil?onglet=commandes");
  }

  let checkoutUrl: string;
  try {
    checkoutUrl = await openCheckout(order.payment_provider, {
      orderId: order.id,
      userEmail: user.email,
      title: order.title,
      priceCents: order.price_cents - order.credit_applied_cents,
      cancelPath: "/profil",
    });
  } catch {
    redirect("/profil?onglet=commandes");
  }

  redirect(checkoutUrl);
}

/**
 * Le client annule une commande. Réservé aux commandes non payées :
 * une fois le paiement Stripe confirmé (statut 'pending' ou 'fulfilled'),
 * une annulation doit passer par le support pour être remboursée.
 */
export async function cancelOrderAction(formData: FormData): Promise<void> {
  const user = await requireUser();
  const orderId = Number(formData.get("order_id")) || 0;
  const rows = (await sql`
    UPDATE iptv_orders SET status = 'cancelled', decided_at = now()
    WHERE id = ${orderId} AND user_id = ${user.id} AND status = 'awaiting_payment'
      AND btc_txid IS NULL
    RETURNING credit_applied_cents
  `) as unknown as { credit_applied_cents: number }[];
  if (rows[0]?.credit_applied_cents) {
    await releaseReferralCredit(user.id, rows[0].credit_applied_cents);
  }
  if (rows.length > 0) await releaseVoucher(orderId);
  revalidatePath("/profil");
  revalidatePath("/admin/commandes");
  redirect("/profil");
}

/**
 * Bitcoin : le client déclare l'identifiant de sa transaction (utile s'il a
 * envoyé un montant légèrement différent du montant exact demandé).
 */
export async function submitBitcoinTxidAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const user = await requireUser();
  const orderId = Number(formData.get("order_id")) || 0;
  const order = await orderById(orderId);
  if (
    !order ||
    order.user_id !== user.id ||
    order.payment_provider !== "bitcoin" ||
    order.status !== "awaiting_payment"
  ) {
    return { fieldErrors: ["Commande introuvable ou déjà réglée."] };
  }

  let result;
  try {
    result = await claimBitcoinTxid(order, str(formData.get("txid")));
  } catch {
    return { fieldErrors: ["Vérification impossible pour le moment, réessayez dans un instant."] };
  }
  if (result.state === "error") return { fieldErrors: [result.message] };
  if (result.state === "paid") {
    revalidatePath("/profil");
    redirect("/profil/succes");
  }
  revalidatePath(`/profil/bitcoin/${orderId}`);
  return {};
}

/* ================================================================== */
/*  CÔTÉ ADMIN                                                          */
/* ================================================================== */

/**
 * L'admin confirme à la main une commande Bitcoin dont il a constaté le
 * paiement (montant non reconnu automatiquement…) → activation normale.
 */
export async function confirmBitcoinPaymentAction(formData: FormData): Promise<void> {
  await requireAdmin();
  const orderId = Number(formData.get("order_id")) || 0;
  const txid = str(formData.get("txid")).toLowerCase();

  const rows = (await sql`
    UPDATE iptv_orders
    SET paid_at = COALESCE(paid_at, now()),
        btc_txid = COALESCE(${/^[0-9a-f]{64}$/.test(txid) ? txid : null}, btc_txid)
    WHERE id = ${orderId} AND payment_provider = 'bitcoin' AND status = 'awaiting_payment'
    RETURNING id
  `) as unknown as { id: number }[];
  if (rows.length > 0) {
    await fulfillPaidOrder(orderId);
  }

  revalidatePath("/admin/commandes");
  revalidatePath("/admin");
  redirect("/admin/commandes?ok=1");
}

/** L'admin valide une commande → provisioning GoldenOTT. */
export async function approveOrderAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const me = await requireAdmin();
  const orderId = Number(formData.get("order_id")) || 0;

  const order = await orderById(orderId);
  if (!order) return { fieldErrors: ["Commande introuvable."] };
  if (order.status !== "pending") {
    return { fieldErrors: ["Cette commande a déjà été traitée."] };
  }

  /* ----- Renouvellement d'un abonnement existant ----- */
  if (order.renew_sub_id) {
    const sub = await subscriptionById(order.renew_sub_id);
    if (!sub) return { fieldErrors: ["Abonnement à renouveler introuvable."] };
    try {
      await extendSubscriptionLocal(sub, order.package_id, me.email, order.title);
    } catch (err) {
      return { fieldErrors: errMessages(err) };
    }
    await sql`
      UPDATE iptv_orders
      SET status = 'fulfilled', subscription_id = ${sub.id},
          admin_note = ${str(formData.get("admin_note"))}, decided_at = now()
      WHERE id = ${orderId}
    `;
    await applyVoucherAfterFulfillment(orderId, sub.id, await loadGoldenottCatalog(), me.email);
    await sendOrderAcceptedEmail({
      customerName: order.user_name,
      customerEmail: order.user_email,
      title: order.title,
      priceCents: order.price_cents,
      kind: order.kind,
      screens: order.max_connections,
      isRenewal: true,
      subscriptionLabel: sub.label,
      m3uUrl:
        sub.provider_kind === "line"
          ? lineM3uUrl(sub.server_url, sub.username, sub.password)
          : null,
    });
    revalidatePath("/admin/commandes");
    revalidatePath("/admin");
    redirect("/admin/commandes?ok=1");
  }

  /* ----- Nouvel abonnement ----- */
  const label = str(formData.get("label")) || order.title;
  const creds = prepareLineCredentials(
    str(formData.get("username")),
    String(formData.get("password") ?? ""),
  );
  if (order.kind === "line") {
    const credErrors = validateLineCredentials(creds.username, creds.password);
    if (credErrors.length > 0) return { fieldErrors: credErrors };
  }

  // Un forfait d'essai (24 h) donne un abonnement jetable, purgé à l'expiration.
  const catalog = await loadGoldenottCatalog();
  const isTrial = isTrialPackage(catalog, order.package_id);

  const { isAdult, templateId } = resolveProvisioningOptions(order, catalog);

  let provisioned: { subscriptionId: number };
  try {
    provisioned = await provisionSubscription({
      userId: order.user_id,
      kind: order.kind,
      packageId: order.package_id,
      packageLabel: order.title,
      templateId,
      dnsDomainId: order.dns_domain_id,
      isAdult,
      isTrial,
      label,
      note: order.customer_note,
      actor: me.email,
      username: order.kind === "line" ? creds.username : undefined,
      password: order.kind === "line" ? creds.password : undefined,
      maxConnections: order.max_connections,
      mac: order.kind === "mag" ? order.mac ?? undefined : undefined,
      orderId,
    });
  } catch (err) {
    return { fieldErrors: errMessages(err) };
  }

  if (str(formData.get("admin_note"))) {
    await sql`
      UPDATE iptv_orders SET admin_note = ${str(formData.get("admin_note"))}
      WHERE id = ${orderId}
    `;
  }

  await applyVoucherAfterFulfillment(orderId, provisioned.subscriptionId, catalog, me.email);

  const newSub =
    order.kind === "line" ? await subscriptionById(provisioned.subscriptionId) : null;

  await sendOrderAcceptedEmail({
    customerName: order.user_name,
    customerEmail: order.user_email,
    title: order.title,
    priceCents: order.price_cents,
    kind: order.kind,
    screens: order.max_connections,
    isRenewal: false,
    subscriptionLabel: label,
    m3uUrl: newSub
      ? lineM3uUrl(newSub.server_url, newSub.username, newSub.password)
      : null,
  });

  try {
    await grantReferralReward(order, isOneYearOrMorePackage(catalog, order.package_id));
  } catch (err) {
    console.error("[order-actions] récompense de parrainage échouée :", err);
  }

  revalidatePath("/admin/commandes");
  revalidatePath("/admin");
  redirect("/admin/commandes?ok=1");
}

export async function rejectOrderAction(formData: FormData): Promise<void> {
  await requireAdmin();
  const orderId = Number(formData.get("order_id")) || 0;
  const adminNote = str(formData.get("admin_note")).slice(0, 500);

  const order = await orderById(orderId);
  // Refus = notification par e-mail puis suppression : on ne garde aucun
  // historique de commande refusée.
  const rows = (await sql`
    DELETE FROM iptv_orders
    WHERE id = ${orderId} AND status = 'pending'
    RETURNING id
  `) as unknown as { id: number }[];

  if (rows.length > 0 && order) {
    // Une commande 'pending' est désormais toujours une commande déjà payée
    // par carte (le paiement est confirmé avant provisioning) : la refuser
    // doit rembourser le client automatiquement.
    if (order.credit_applied_cents) {
      await releaseReferralCredit(order.user_id, order.credit_applied_cents);
    }
    // Bitcoin : aucun remboursement automatique possible (pas d'intermédiaire,
    // adresse de retour inconnue) — l'admin rembourse à la main.
    const bitcoinPaid = order.payment_provider === "bitcoin" && Boolean(order.paid_at);
    const hadPayment =
      order.payment_provider === "paypal"
        ? Boolean(order.paypal_capture_id)
        : order.payment_provider === "stripe" && Boolean(order.stripe_payment_intent_id);
    if (hadPayment) {
      try {
        if (order.payment_provider === "paypal") {
          await refundPaypalCapture(order.paypal_capture_id!);
        } else {
          await stripe().refunds.create({
            payment_intent: order.stripe_payment_intent_id!,
          });
        }
      } catch (err) {
        console.error(
          `[order-actions] remboursement ${order.payment_provider} échoué pour la commande #${orderId}`,
          err,
        );
      }
    }

    await sendOrderRejectedEmail({
      customerName: order.user_name,
      customerEmail: order.user_email,
      title: order.title,
      priceCents: order.price_cents,
      kind: order.kind,
      screens: order.max_connections,
      isRenewal: Boolean(order.renew_sub_id),
      reason: adminNote,
      refunded: hadPayment,
      bitcoinRefund: bitcoinPaid,
    });
  }

  revalidatePath("/admin/commandes");
  revalidatePath("/admin");
  redirect("/admin/commandes?ok=1");
}

