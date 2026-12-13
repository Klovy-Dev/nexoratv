import Link from "next/link";
import type { Metadata } from "next";
import { unsubscribeAction } from "@/actions/newsletter-actions";
import SubmitButton from "@/components/SubmitButton";

export const metadata: Metadata = {
  title: "Se désinscrire de la newsletter",
  robots: { index: false },
};
export const dynamic = "force-dynamic";

/** Lien « Se désinscrire » des e-mails promotionnels (aucune connexion requise). */
export default async function UnsubscribePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const u = typeof sp.u === "string" ? sp.u : "";
  const t = typeof sp.t === "string" ? sp.t : "";

  return (
    <section className="tu-hero">
      <div className="container" style={{ maxWidth: 560 }}>
        <div className="panel" style={{ textAlign: "center" }}>
          {sp.ok === "1" ? (
            <>
              <h1 style={{ fontSize: "1.6rem", marginBottom: 12 }}>C&apos;est fait ✓</h1>
              <p className="muted">
                Vous ne recevrez plus nos offres et nouveautés par e-mail. Les
                e-mails liés à votre compte (commandes, échéances) continuent
                d&apos;arriver normalement.
              </p>
              <p className="muted" style={{ marginTop: 12 }}>
                Changé d&apos;avis ? Réabonnez-vous depuis{" "}
                <Link href="/profil?onglet=compte" style={{ color: "var(--cyan)" }}>votre espace</Link>.
              </p>
            </>
          ) : sp.erreur === "1" || !u || !t ? (
            <>
              <h1 style={{ fontSize: "1.6rem", marginBottom: 12 }}>Lien invalide</h1>
              <p className="muted">
                Ce lien de désinscription n&apos;est pas valide. Vous pouvez gérer
                vos préférences depuis{" "}
                <Link href="/profil?onglet=compte" style={{ color: "var(--cyan)" }}>votre espace</Link>.
              </p>
            </>
          ) : (
            <form action={unsubscribeAction}>
              <input type="hidden" name="u" value={u} />
              <input type="hidden" name="t" value={t} />
              <h1 style={{ fontSize: "1.6rem", marginBottom: 12 }}>Se désinscrire</h1>
              <p className="muted" style={{ marginBottom: 20 }}>
                Vous ne recevrez plus les offres et nouveautés NexoraTV par e-mail.
              </p>
              <SubmitButton className="btn btn-primary btn-block" pendingLabel="Désinscription…">
                Confirmer la désinscription
              </SubmitButton>
            </form>
          )}
        </div>
      </div>
    </section>
  );
}
