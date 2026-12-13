import Link from "next/link";
import { formatPrice } from "@/lib/validation";
import type { Offer, ProviderKind } from "@/lib/types";

export const KIND_FR: Record<ProviderKind, string> = {
  line: "Ligne M3U",
  mag: "Boîtier MAG",
  code: "Code d'activation",
};

/** Nombre de mois porté par le libellé de durée (« 12 mois », « 2 ans »…), sinon null. */
export function durationMonths(label: string): number | null {
  const months = /(\d+)\s*mois/i.exec(label);
  if (months) return Number(months[1]);
  const years = /(\d+)\s*ans?\b/i.exec(label);
  if (years) return Number(years[1]) * 12;
  return null;
}

/** Prix mensuel équivalent (centimes), ou null si la durée n'est pas en mois / années. */
export function monthlyCents(offer: Offer): number | null {
  const m = offer.duration_label ? durationMonths(offer.duration_label) : null;
  return m && offer.price_cents > 0 ? offer.price_cents / m : null;
}

export default function OfferCard({
  offer,
  loggedIn,
  alreadyPending,
  trialLocked,
  savePct,
}: {
  offer: Offer;
  loggedIn: boolean;
  alreadyPending: boolean;
  trialLocked: boolean;
  /** économie en % par rapport à la formule la plus chère au mois (même nombre d'écrans) */
  savePct?: number | null;
}) {
  const orderHref = loggedIn
    ? `/commander/${offer.id}`
    : `/connexion?next=/commander/${offer.id}`;
  const featured = Boolean(offer.badge);
  const months = offer.duration_label ? durationMonths(offer.duration_label) : null;
  const perMonth = monthlyCents(offer);
  const screens = offer.included_screens;

  return (
    <article
      className={`of-card${featured ? " is-featured" : ""}${trialLocked ? " is-locked" : ""}`}
    >
      {featured && <span className="of-ribbon">{offer.badge}</span>}

      <header className="of-card-head">
        <div className="of-chips">
          {offer.duration_label && <span className="of-chip is-time">{offer.duration_label}</span>}
          {screens > 1 && <span className="of-chip">{screens} écrans</span>}
          {savePct != null && savePct >= 5 && <span className="of-chip is-save">-{savePct} %</span>}
        </div>
        <h3>{offer.title}</h3>
        {offer.tagline && <p className="of-tagline">{offer.tagline}</p>}
      </header>

      <div className="of-price">
        {perMonth != null && months && months > 1 ? (
          <>
            <div className="of-price-main">
              <strong>{formatPrice(Math.round(perMonth))}</strong>
              <span>/ mois</span>
            </div>
            <p className="of-price-sub">
              {offer.allow_screens && "À partir de "}
              <b>{formatPrice(offer.price_cents)}</b> pour {offer.duration_label}
              {offer.compare_at_cents != null && offer.compare_at_cents > offer.price_cents && (
                <del>{formatPrice(offer.compare_at_cents)}</del>
              )}
            </p>
          </>
        ) : (
          <>
            <div className="of-price-main">
              <strong>{offer.price_cents === 0 ? "Gratuit" : formatPrice(offer.price_cents)}</strong>
              {months === 1 ? (
                <span>/ mois</span>
              ) : (
                offer.duration_label && <span>/ {offer.duration_label}</span>
              )}
            </div>
            <p className="of-price-sub">
              {offer.compare_at_cents != null && offer.compare_at_cents > offer.price_cents ? (
                <del>{formatPrice(offer.compare_at_cents)}</del>
              ) : (
                "Paiement unique, sans engagement"
              )}
            </p>
          </>
        )}
      </div>

      <ul className="of-feats">
        <li>
          <span>
            <strong>{screens} écran{screens > 1 ? "s" : ""}</strong> en simultané
          </span>
        </li>
        {offer.allow_screens && (
          <li>
            <span>
              Jusqu&apos;à {offer.max_screens} écrans, dès +{formatPrice(offer.extra_screen_cents)}
            </span>
          </li>
        )}
        <li><span>Chaînes, films, séries &amp; replay</span></li>
        <li>
          <span>{offer.is_adult ? "Chaînes adultes désactivables" : "Sans chaînes adultes"}</span>
        </li>
        <li><span>Activation automatique</span></li>
      </ul>

      <div className="of-cta">
        {trialLocked ? (
          <p className="of-note">Essai déjà utilisé — une seule fois par compte.</p>
        ) : alreadyPending ? (
          <p className="of-note">
            Commande en attente — <Link href="/profil">suivre dans mon espace</Link>
          </p>
        ) : (
          <Link
            href={orderHref}
            className={`btn btn-block ${featured ? "btn-primary" : "btn-ghost"}`}
          >
            Choisir
          </Link>
        )}
      </div>
    </article>
  );
}
