"use client";

import { useState } from "react";
import Link from "next/link";
import OfferCard, { KIND_FR, monthlyCents } from "./OfferCard";
import { groupByKind, groupByDuration, type OfferCardData } from "./offer-groups";

type Tab = "normal" | "autres";

/** Prix mensuel le plus élevé par nombre d'écrans : base de calcul des économies. */
function baselines(cards: OfferCardData[]): Map<number, number> {
  const map = new Map<number, number>();
  for (const c of cards) {
    const m = monthlyCents(c.offer);
    if (m == null) continue;
    const s = c.offer.included_screens;
    map.set(s, Math.max(map.get(s) ?? 0, m));
  }
  return map;
}

function savePct(c: OfferCardData, base: Map<number, number>): number | null {
  const m = monthlyCents(c.offer);
  const b = base.get(c.offer.included_screens);
  if (m == null || !b || m >= b) return null;
  return Math.round((1 - m / b) * 100);
}

export default function CommanderTabs({
  normalCards,
  packCards,
  loggedIn,
}: {
  normalCards: OfferCardData[];
  packCards: OfferCardData[];
  loggedIn: boolean;
}) {
  const [tab, setTab] = useState<Tab>("normal");
  const trials = normalCards.filter((c) => c.offer.price_cents === 0);
  const paidNormal = normalCards.filter((c) => c.offer.price_cents > 0);
  const hasPacks = packCards.length > 0;
  const cards = tab === "autres" && hasPacks ? packCards : paidNormal;
  const base = baselines([...paidNormal, ...packCards]);
  const maxPackScreens = Math.max(0, ...packCards.map((c) => c.offer.included_screens));

  return (
    <>
      {trials.map((t) => (
        <TrialBanner key={t.offer.id} card={t} loggedIn={loggedIn} />
      ))}

      {hasPacks && (
        <div className="of-switch" role="tablist" aria-label="Type de formule">
          <button
            type="button"
            role="tab"
            aria-selected={tab === "normal"}
            onClick={() => setTab("normal")}
          >
            <strong>1 écran</strong>
            <small>Formules solo</small>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "autres"}
            onClick={() => setTab("autres")}
          >
            <strong>Multi-écrans</strong>
            <small>{maxPackScreens > 1 ? `Packs jusqu'à ${maxPackScreens} écrans` : "Packs famille"}</small>
          </button>
          <span className="of-switch-glow" data-tab={tab} aria-hidden="true" />
        </div>
      )}

      {cards.length === 0 ? (
        <div className="empty-state">
          <p>Aucune offre dans cette catégorie pour le moment.</p>
        </div>
      ) : (
        // key : repart de la durée par défaut à chaque changement d'onglet
        <OfferGroups key={tab} cards={cards} loggedIn={loggedIn} base={base} />
      )}
    </>
  );
}

function TrialBanner({ card, loggedIn }: { card: OfferCardData; loggedIn: boolean }) {
  const { offer, trialLocked, alreadyPending } = card;
  const href = loggedIn ? `/commander/${offer.id}` : `/connexion?next=/commander/${offer.id}`;
  return (
    <div className={`of-trial${trialLocked ? " is-locked" : ""}`}>
      <div className="of-trial-badge" aria-hidden="true">
        <strong>24</strong>
        <span>heures</span>
      </div>
      <div className="of-trial-body">
        <span className="eyebrow">Essai gratuit</span>
        <h2>Testez NexoraTV pendant {offer.duration_label || "24 heures"}</h2>
        <p>
          {offer.tagline || "Toutes les chaînes, films et séries"} — sans carte
          bancaire, activé immédiatement. Une seule fois par personne.
        </p>
      </div>
      <div className="of-trial-cta">
        {trialLocked ? (
          <span className="of-note">Essai déjà utilisé</span>
        ) : alreadyPending ? (
          <Link href="/profil" className="btn btn-ghost">Suivre ma demande</Link>
        ) : (
          <Link href={href} className="btn btn-primary btn-lg">
            Activer mon essai
          </Link>
        )}
      </div>
    </div>
  );
}

function OfferGroups({
  cards,
  loggedIn,
  base,
}: {
  cards: OfferCardData[];
  loggedIn: boolean;
  base: Map<number, number>;
}) {
  const groups = groupByKind(cards);
  return (
    <>
      {groups.map(([kind, list]) => (
        <div key={kind} className="of-section">
          {groups.length > 1 && <h2 className="of-kind">{KIND_FR[kind]}</h2>}
          <KindOffers cards={list} loggedIn={loggedIn} base={base} />
        </div>
      ))}
    </>
  );
}

/**
 * Si plusieurs formules partagent une même durée (packs Duo / Trio / Famille
 * en 1, 2, 3 ans), on affiche un sélecteur de durée et seulement les cartes de
 * la durée choisie. Sinon (une offre par durée), toutes les cartes tiennent
 * dans une seule grille triée par prix.
 */
function KindOffers({
  cards,
  loggedIn,
  base,
}: {
  cards: OfferCardData[];
  loggedIn: boolean;
  base: Map<number, number>;
}) {
  const durationGroups = groupByDuration(cards);
  const useSwitcher =
    durationGroups.length > 1 && durationGroups.some(([, list]) => list.length > 1);

  const defaultDuration =
    durationGroups.find(([, list]) => list.some((c) => c.offer.badge))?.[0] ??
    durationGroups[0]?.[0] ??
    "";
  const [duration, setDuration] = useState(defaultDuration);

  const visible = useSwitcher
    ? (durationGroups.find(([d]) => d === duration)?.[1] ?? durationGroups[0][1])
    : durationGroups.flatMap(([, list]) => list);

  return (
    <>
      {useSwitcher && (
        <div className="of-durations" role="group" aria-label="Durée d'abonnement">
          <span>Durée</span>
          {durationGroups.map(([d]) => (
            <button
              key={d || "_"}
              type="button"
              aria-pressed={d === duration}
              onClick={() => setDuration(d)}
            >
              {d || "Autre"}
            </button>
          ))}
        </div>
      )}
      <div className={`of-grid of-grid-${Math.min(visible.length, 5)}`}>
        {visible.map((c) => (
          <OfferCard
            key={c.offer.id}
            offer={c.offer}
            loggedIn={loggedIn}
            alreadyPending={c.alreadyPending}
            trialLocked={c.trialLocked}
            savePct={savePct(c, base)}
          />
        ))}
      </div>
    </>
  );
}
