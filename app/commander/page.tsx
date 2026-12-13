import Link from "next/link";
import type { Metadata } from "next";
import { getCurrentUser } from "@/lib/auth";
import { hasUsedTrial, listOffers, ordersForUser } from "@/lib/data";
import { goldenottConfigured } from "@/lib/goldenott";
import { loadGoldenottCatalog, trialPackageIds } from "@/lib/goldenott-catalog";
import { ORDERS_DISABLED, ORDERS_DISABLED_MESSAGE } from "@/lib/orders-maintenance";
import CommanderTabs from "./CommanderTabs";
import type { OfferCardData } from "./offer-groups";

export const metadata: Metadata = {
  title: "Commander un abonnement",
  description:
    "Choisissez votre formule NexoraTV. Vos identifiants sont générés et activés après validation.",
};
export const dynamic = "force-dynamic";

export default async function CommanderPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const done = (await searchParams).commande === "1";

  if (ORDERS_DISABLED) {
    return (
      <section className="page-hero">
        <div className="container">
          <span className="eyebrow">Abonnements</span>
          <h1>Commandes temporairement suspendues</h1>
          <p className="lead" style={{ marginInline: "auto" }}>
            {ORDERS_DISABLED_MESSAGE}
          </p>
          <p style={{ marginTop: 20 }}>
            <Link href="/contact" className="btn btn-primary">
              Nous contacter
            </Link>
          </p>
        </div>
      </section>
    );
  }

  const user = await getCurrentUser();
  const configured = goldenottConfigured();
  const offers = configured ? await listOffers(true, user?.role === "admin") : [];
  const catalog = configured
    ? await loadGoldenottCatalog()
    : null;
  const trialIds = catalog ? new Set(trialPackageIds(catalog)) : new Set<number>();

  const pendingOfferIds = new Set(
    user
      ? (await ordersForUser(user.id))
          .filter((o) => o.status === "pending" && o.offer_id != null)
          .map((o) => o.offer_id as number)
      : [],
  );

  // L'essai n'est proposé qu'une fois par compte.
  const trialUsed =
    user && catalog
      ? await hasUsedTrial(user.id, trialPackageIds(catalog))
      : false;

  const cardData: OfferCardData[] = offers.map((offer) => ({
    offer,
    alreadyPending: pendingOfferIds.has(offer.id),
    trialLocked: trialUsed && trialIds.has(offer.goldenott_package_id),
  }));
  // "Formules normales" = 1 écran (y compris essai/mag/code) ; "Autres" =
  // les packs multi-écrans (Duo/Trio/Famille, included_screens > 1).
  const normalCards = cardData.filter((c) => c.offer.included_screens <= 1);
  const packCards = cardData.filter((c) => c.offer.included_screens > 1);

  return (
    <div className="of-page">
      <section className="of-hero">
        <div className="container">
          <span className="eyebrow">Abonnements</span>
          <h1>
            Choisissez votre <span className="neon-text">formule</span>
          </h1>
          <p className="lead">
            Toutes les chaînes, films et séries dans chaque offre. Vos
            identifiants sont générés automatiquement et arrivent dans votre
            espace client.
          </p>
          <ul className="of-trust">
            <li>⚡ Activation automatique</li>
            <li>🔓 Sans engagement</li>
            <li>💳 Carte, PayPal, Bitcoin</li>
            <li>💬 Support 7j/7</li>
          </ul>
        </div>
      </section>

      <section className="of-body">
        <div className="container">
          {done && (
            <div className="flash flash-success" style={{ marginBottom: 28 }}>
              Commande enregistrée ! Notre équipe la valide au plus vite —
              suivez son statut dans{" "}
              <Link href="/profil" style={{ color: "var(--text)" }}>
                votre profil
              </Link>
              .
            </div>
          )}

          {offers.length === 0 ? (
            <div className="empty-state">
              <p>Aucune offre n&apos;est disponible pour le moment.</p>
              <p style={{ marginTop: 8 }}>
                <Link href="/contact" style={{ color: "var(--text)" }}>
                  Contactez-nous
                </Link>{" "}
                pour un abonnement sur mesure.
              </p>
            </div>
          ) : (
            <>
              {!user && (
                <div className="flash flash-info" style={{ marginBottom: 28 }}>
                  <Link href="/connexion?next=/commander" style={{ color: "var(--text)", fontWeight: 600 }}>
                    Connectez-vous
                  </Link>{" "}
                  ou{" "}
                  <Link href="/inscription" style={{ color: "var(--text)", fontWeight: 600 }}>
                    créez un compte
                  </Link>{" "}
                  pour passer commande.
                </div>
              )}

              <CommanderTabs normalCards={normalCards} packCards={packCards} loggedIn={Boolean(user)} />
            </>
          )}

          <div className="of-assure">
            <div>
              <strong>Paiement sécurisé</strong>
              <span>Carte via Stripe, PayPal ou Bitcoin. Aucune donnée bancaire stockée chez nous.</span>
            </div>
            <div>
              <strong>Accès immédiat</strong>
              <span>Vos identifiants apparaissent dans votre espace dès la commande validée.</span>
            </div>
            <div>
              <strong>Prolongez quand vous voulez</strong>
              <span>Renouvelez depuis votre espace client, sans perdre vos réglages.</span>
            </div>
            <div>
              <strong>Une question ?</strong>
              <span>
                <Link href="/contact">Écrivez-nous</Link>, on vous répond rapidement.
              </span>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}

