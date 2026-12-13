"use client";

import { useActionState, useEffect, useState } from "react";
import { toggleNewsletterAction } from "@/actions/newsletter-actions";
import SubmitButton from "@/components/SubmitButton";
import type { FormState } from "@/lib/types";

const initial: FormState = {};

/**
 * Bandeau d'invitation en haut de l'espace client (clients non inscrits),
 * masquable ; le choix de le masquer est gardé dans le navigateur.
 */
export function NewsletterInvite() {
  const [state, action] = useActionState(toggleNewsletterAction, initial);
  const [hidden, setHidden] = useState(false);
  useEffect(() => {
    try {
      if (localStorage.getItem("nx_nl_invite_hidden") === "1") setHidden(true);
    } catch {
      /* stockage indisponible */
    }
  }, []);
  if (hidden) return null;
  if (state.ok) {
    return <div className="dash-invite is-done">🎉 C&apos;est noté ! Vous recevrez nos prochaines offres en avant-première.</div>;
  }
  return (
    <div className="dash-invite">
      <span aria-hidden="true">📬</span>
      <p>
        <strong>Ne ratez plus nos promos</strong>
        Offres spéciales, réductions et nouveautés en avant-première. Désinscription en un clic.
      </p>
      <form action={action}>
        <input type="hidden" name="opt_in" value="1" />
        <SubmitButton className="btn btn-primary btn-sm" pendingLabel="…">M&apos;inscrire</SubmitButton>
      </form>
      <button
        type="button"
        className="dash-invite-x"
        aria-label="Masquer"
        onClick={() => {
          setHidden(true);
          try {
            localStorage.setItem("nx_nl_invite_hidden", "1");
          } catch {
            /* stockage indisponible */
          }
        }}
      >
        ×
      </button>
    </div>
  );
}

/** Abonnement aux e-mails promotionnels (profil). */
export default function NewsletterCard({ optedIn }: { optedIn: boolean }) {
  const [, action] = useActionState(toggleNewsletterAction, initial);

  return (
    <div className="panel" style={{ display: "flex", gap: 16, alignItems: "center", justifyContent: "space-between", flexWrap: "wrap" }}>
      <div style={{ flex: "1 1 280px" }}>
        <h2 style={{ fontSize: "1.15rem", marginBottom: 6 }}>
          📬 Offres &amp; nouveautés par e-mail
        </h2>
        <p className="muted" style={{ fontSize: "0.9rem" }}>
          {optedIn
            ? "Vous êtes inscrit(e) : vous recevez nos promotions et nouveautés. Désinscription possible à tout moment."
            : "Recevez en avant-première nos promotions, offres spéciales et nouveautés. Pas de spam, désinscription en un clic."}
        </p>
      </div>
      <form action={action}>
        <input type="hidden" name="opt_in" value={optedIn ? "0" : "1"} />
        <SubmitButton
          className={optedIn ? "btn btn-ghost" : "btn btn-primary"}
          pendingLabel="Enregistrement…"
        >
          {optedIn ? "Me désinscrire" : "M'inscrire"}
        </SubmitButton>
      </form>
    </div>
  );
}
