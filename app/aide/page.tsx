import Link from "next/link";
import type { Metadata } from "next";
import { DISCORD_INVITE_URL, TELEGRAM_INVITE_URL } from "@/lib/community-links";
import HelpCenter from "./HelpCenter";

export const metadata: Metadata = {
  title: "Centre d'aide",
  description: "Toutes les réponses : essai gratuit, installation, identifiants, paiement, prolongation, parrainage.",
};

export default function AidePage() {
  return (
    <div className="tu-page">
      <section className="tu-hero">
        <div className="container">
          <span className="eyebrow">Centre d&apos;aide</span>
          <h1>
            Comment pouvons-nous <span className="neon-text">vous aider ?</span>
          </h1>
          <p className="lead">Recherchez une réponse, ou contactez-nous : l&apos;équipe répond 7j/7.</p>
        </div>
      </section>

      <section className="tu-body">
        <div className="container" style={{ maxWidth: 900 }}>
          <HelpCenter />

          <div className="hc-contact">
            <h2>Toujours bloqué ?</h2>
            <div className="hc-contact-grid">
              <Link href="/?chat=1" className="hc-card">
                <span aria-hidden="true">💬</span>
                <strong>Chat en direct</strong>
                <small>Écrivez-nous depuis le site</small>
              </Link>
              <a href={TELEGRAM_INVITE_URL} target="_blank" rel="noopener noreferrer" className="hc-card">
                <span aria-hidden="true">✈️</span>
                <strong>Telegram</strong>
                <small>Rejoignez la communauté</small>
              </a>
              <a href={DISCORD_INVITE_URL} target="_blank" rel="noopener noreferrer" className="hc-card">
                <span aria-hidden="true">🎮</span>
                <strong>Discord</strong>
                <small>Entraide et annonces</small>
              </a>
              <Link href="/contact" className="hc-card">
                <span aria-hidden="true">✉️</span>
                <strong>Formulaire</strong>
                <small>Réponse par e-mail</small>
              </Link>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
