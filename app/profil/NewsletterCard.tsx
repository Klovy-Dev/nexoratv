"use client";

import { useActionState } from "react";
import { toggleNewsletterAction } from "@/actions/newsletter-actions";
import SubmitButton from "@/components/SubmitButton";
import type { FormState } from "@/lib/types";

const initial: FormState = {};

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
