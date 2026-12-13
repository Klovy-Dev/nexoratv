import Link from "next/link";
import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { clientIp, getCurrentUser } from "@/lib/auth";
import {
  hasUsedTrial,
  offerById,
  ordersForUser,
  referralInfo,
  trialBlockedForIp,
  userById,
} from "@/lib/data";
import { checkTrialGuard } from "@/lib/trial-guard";
import TrialEmailVerify from "./TrialEmailVerify";
import { getPackageBouquets, goldenottConfigured, type PackageBouquets } from "@/lib/goldenott";
import { isTrialPackage, loadGoldenottCatalog, trialPackageIds } from "@/lib/goldenott-catalog";
import { paypalConfigured } from "@/lib/paypal";
import { bitcoinConfigured } from "@/lib/bitcoin";
import { ORDERS_DISABLED } from "@/lib/orders-maintenance";
import { formatPrice } from "@/lib/validation";
import OrderPageForm from "./OrderPageForm";
import { bonusPlan, offerMonths, usableVouchersForUser } from "@/lib/vouchers";
import { voucherAppliesTo } from "@/lib/voucher-format";
import type { ProviderKind } from "@/lib/types";
import { CheckIcon, LockIcon, BoltIcon, ChatIcon } from "@/components/icons";

export const dynamic = "force-dynamic";

const KIND_FR: Record<ProviderKind, string> = {
  line: "Ligne M3U",
  mag: "Boîtier MAG",
  code: "Code d'activation",
};

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const offer = await offerById(Number((await params).id));
  return { title: offer ? `Commander — ${offer.title}` : "Commander" };
}

export default async function OrderStepPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  if (ORDERS_DISABLED) redirect("/commander");

  const id = Number((await params).id);
  const dest = `/commander/${id}`;

  const user = await getCurrentUser();
  if (!user) redirect(`/connexion?next=${dest}`);

  if (!goldenottConfigured()) redirect("/commander");
  const offer = await offerById(id);
  if (!offer || !offer.active || (offer.admin_only && user.role !== "admin")) {
    redirect("/commander");
  }

  const pending = (await ordersForUser(user.id)).some(
    (o) =>
      (o.status === "pending" || o.status === "awaiting_payment") &&
      o.offer_id === offer.id,
  );

  const catalog = await loadGoldenottCatalog();
  const trialLocked =
    isTrialPackage(catalog, offer.goldenott_package_id) &&
    (await hasUsedTrial(user.id, trialPackageIds(catalog)));
  const referral = await referralInfo(user.id);
  const isFreeOffer = offer.price_cents === 0;

  // Essai gratuit : IP, e-mail (jetable, déjà utilisé, à confirmer) et VPN
  // contrôlés dès l'affichage ; l'appareil l'est à l'envoi du formulaire.
  let trialRefused: string | null = null;
  let needEmailCode = false;
  let userEmail = "";
  // Bouquets du forfait que le client coche et ordonne (hors essai et codes).
  // Catalogue illisible : menu masqué, la ligne aura tout le catalogue.
  let packageBouquets: PackageBouquets | null = null;
  if (!isFreeOffer && offer.kind !== "code") {
    try {
      const b = await getPackageBouquets(offer.goldenott_package_id);
      if (b.live.length + b.vod.length + b.series.length > 0) packageBouquets = b;
    } catch (err) {
      console.error(`[commande] bouquets du forfait ${offer.goldenott_package_id} illisibles :`, err);
    }
  }

  // Toute offre à 0 € est contrôlée, même si le catalogue GoldenOTT est injoignable.
  if (isFreeOffer && !trialLocked) {
    const ip = await clientIp();
    if (await trialBlockedForIp(ip)) {
      trialRefused = "Cet essai gratuit a déjà été utilisé depuis votre connexion.";
    } else {
      const guard = await checkTrialGuard(user, ip);
      if (guard?.kind === "refused") trialRefused = guard.message;
      if (guard?.kind === "email_unverified") {
        needEmailCode = true;
        userEmail = (await userById(user.id))?.email ?? user.email;
      }
    }
  }

  // Bons cadeaux du client applicables à cette offre (jamais sur un essai).
  const months = offerMonths(catalog, offer.goldenott_package_id);
  const vouchers = isTrialPackage(catalog, offer.goldenott_package_id)
    ? []
    : (await usableVouchersForUser(user.id)).filter(
        (v) =>
          voucherAppliesTo(v, months) &&
          (v.kind !== "bonus" || bonusPlan(catalog, offer.goldenott_package_id, v.bonusMonths)),
      );

  return (
    <section className="order-step">
      <div className="container" style={{ maxWidth: packageBouquets ? 1180 : 940 }}>
        <Link href="/commander" className="order-back">
          ← Toutes les offres
        </Link>

        <ol className="order-steps" aria-label="Étapes de la commande">
          <li className="done">Choix de la formule</li>
          <li className="current">{isFreeOffer ? "Confirmation" : "Paiement"}</li>
          <li>Activation automatique</li>
        </ol>

        <div className={`order-layout${packageBouquets ? " has-bouquets" : ""}`}>
          <div className="order-main">
            <header className="order-head">
              {offer.badge && <span className="offer-ribbon-static">{offer.badge}</span>}
              <h1>{offer.title}</h1>
              {offer.tagline && <p className="lead">{offer.tagline}</p>}
            </header>

            {trialLocked ? (
              <div className="empty-state" style={{ textAlign: "left" }}>
                <p>
                  Vous avez déjà profité d&apos;un essai. Cette offre est
                  réservée aux nouveaux comptes — une seule fois par client.
                </p>
                <p style={{ marginTop: 10 }}>
                  <Link href="/commander" style={{ color: "var(--text)" }}>
                    Voir nos formules complètes →
                  </Link>
                </p>
              </div>
            ) : trialRefused ? (
              <div className="empty-state" style={{ textAlign: "left" }}>
                <p>{trialRefused}</p>
                <p style={{ marginTop: 10 }}>
                  <Link href="/commander" style={{ color: "var(--text)" }}>
                    Voir nos formules complètes →
                  </Link>
                </p>
              </div>
            ) : needEmailCode ? (
              <TrialEmailVerify email={userEmail} back={dest} />
            ) : pending ? (
              <div className="empty-state" style={{ textAlign: "left" }}>
                <p>Vous avez déjà une commande en attente pour cette offre.</p>
                <p style={{ marginTop: 10 }}>
                  <Link href="/profil?onglet=commandes" style={{ color: "var(--text)" }}>
                    Suivre ma commande →
                  </Link>
                </p>
              </div>
            ) : (
              <>
                {!isFreeOffer && referral && referral.balance_cents > 0 && (
                  <div className="flash flash-success" style={{ marginBottom: 16 }}>
                    Vous avez {formatPrice(referral.balance_cents)} de crédit
                    parrainage — il sera déduit automatiquement de cette
                    commande (1 € minimum reste à régler).
                  </div>
                )}
                <OrderPageForm
                  vouchers={vouchers}
                  bouquets={packageBouquets}
                  offer={{
                    id: offer.id,
                    title: offer.title,
                    kind: offer.kind,
                    price_cents: offer.price_cents,
                    included_screens: offer.included_screens,
                    allow_screens: offer.allow_screens,
                    extra_screen_cents: offer.extra_screen_cents,
                    extra_screen_cents_2: offer.extra_screen_cents_2,
                    extra_screen_cents_3: offer.extra_screen_cents_3,
                    extra_screen_cents_4: offer.extra_screen_cents_4,
                    max_screens: offer.max_screens,
                    is_adult: offer.is_adult,
                  }}
                  paypalEnabled={paypalConfigured()}
                  bitcoinEnabled={bitcoinConfigured()}
                />
              </>
            )}

            <ul className="order-reassure">
              {isFreeOffer ? (
                <li>
                  <CheckIcon size={16} /> Aucun paiement requis pour cet essai
                </li>
              ) : (
                <li>
                  <LockIcon size={16} /> Paiement sécurisé par Stripe
                </li>
              )}
              <li>
                <BoltIcon size={16} /> Activation{" "}
                {isFreeOffer ? "immédiate" : "automatique après paiement"}
              </li>
              <li>
                <ChatIcon size={16} /> Support si besoin d&apos;aide
              </li>
            </ul>
          </div>

          <aside className="order-recap">
            <span className="order-recap-kicker">Récapitulatif</span>
            <div className="order-recap-price">
              {offer.allow_screens && <small>à partir de</small>}
              <strong>{formatPrice(offer.price_cents)}</strong>
              {offer.duration_label && <em>/ {offer.duration_label}</em>}
            </div>
            <dl>
              <div>
                <dt>Formule</dt>
                <dd>{KIND_FR[offer.kind]}</dd>
              </div>
              {offer.duration_label && (
                <div>
                  <dt>Durée</dt>
                  <dd>{offer.duration_label}</dd>
                </div>
              )}
              <div>
                <dt>Écrans inclus</dt>
                <dd>{offer.included_screens}</dd>
              </div>
              {offer.allow_screens && (
                <div>
                  <dt>Écran en plus</dt>
                  <dd>à partir de +{formatPrice(offer.extra_screen_cents)}</dd>
                </div>
              )}
              <div>
                <dt>Chaîne adulte</dt>
                <dd>
                  {packageBouquets
                    ? "Au choix (dans vos bouquets)"
                    : offer.is_adult
                      ? "Incluse (désactivable ci-contre)"
                      : "Non incluse"}
                </dd>
              </div>
            </dl>
          </aside>
        </div>
      </div>
    </section>
  );
}
