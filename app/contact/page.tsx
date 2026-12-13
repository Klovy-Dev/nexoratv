import type { Metadata } from "next";
import Link from "next/link";
import { DISCORD_INVITE_URL, TELEGRAM_INVITE_URL } from "@/lib/community-links";
import { botUsername } from "@/lib/telegram";

export const metadata: Metadata = {
  title: "Contact",
  description:
    "Contacter NexoraTV : chat en direct, bot Telegram, communauté Discord et Telegram, e-mail pour les demandes écrites.",
};

const SUPPORT_EMAIL = "contact@nexoratv.fr";

export default function ContactPage() {
  const channels = [
    {
      icon: "💬",
      title: "Chat en direct",
      text: "Le plus simple : écrivez-nous depuis n'importe quelle page du site (bulle en bas à droite). Commandes, activation, aide technique.",
      cta: { href: "/?chat=1", label: "Ouvrir le chat", primary: true, external: false },
    },
    {
      icon: "🤖",
      title: "Bot Telegram",
      text: "Écrivez au bot NexoraTV : votre message arrive directement à l'équipe et la réponse vous revient sur Telegram.",
      cta: { href: `https://t.me/${botUsername()}`, label: `@${botUsername()}`, primary: true, external: true },
    },
    {
      icon: "✈️",
      title: "Communauté Telegram",
      text: "Annonces, nouveautés, promotions et entraide entre utilisateurs.",
      cta: { href: TELEGRAM_INVITE_URL, label: "Rejoindre le Telegram", primary: false, external: true },
    },
    {
      icon: "🎮",
      title: "Communauté Discord",
      text: "Salons d'entraide, FAQ, annonces de mises à jour et suggestions.",
      cta: { href: DISCORD_INVITE_URL, label: "Rejoindre le Discord", primary: false, external: true },
    },
    {
      icon: "✉️",
      title: "Demandes écrites & légales",
      text: "Facturation, réclamations, presse, protection des données (exercice de vos droits RGPD).",
      cta: { href: `mailto:${SUPPORT_EMAIL}`, label: SUPPORT_EMAIL, primary: false, external: false },
    },
    {
      icon: "🗑️",
      title: "Supprimer mon compte",
      text: "Demandez-le depuis le chat ou par e-mail avec l'adresse de votre compte : compte et données supprimés sous 30 jours.",
      cta: { href: "/?chat=1", label: "Demander la suppression", primary: false, external: false },
    },
  ];

  return (
    <div className="tu-page">
      <section className="tu-hero">
        <div className="container">
          <span className="eyebrow">Contact</span>
          <h1>
            Une question ? <span className="neon-text">On vous répond</span>
          </h1>
          <p className="lead">
            La plupart des réponses sont dans le{" "}
            <Link href="/aide" style={{ color: "var(--cyan)" }}>centre d&apos;aide</Link>. Sinon, choisissez le
            canal qui vous convient.
          </p>
        </div>
      </section>

      <section className="tu-body">
        <div className="container">
          <div className="contact-grid">
            {channels.map((c) => (
              <div key={c.title} className={`contact-card${c.cta.primary ? " is-main" : ""}`}>
                <span className="contact-icon" aria-hidden="true">{c.icon}</span>
                <h3>{c.title}</h3>
                <p>{c.text}</p>
                {c.cta.external ? (
                  <a href={c.cta.href} target="_blank" rel="noopener noreferrer" className={`btn btn-block ${c.cta.primary ? "btn-primary" : "btn-ghost"}`}>
                    {c.cta.label}
                  </a>
                ) : c.cta.href.startsWith("mailto:") ? (
                  <a href={c.cta.href} className="btn btn-block btn-ghost">{c.cta.label}</a>
                ) : (
                  <Link href={c.cta.href} className={`btn btn-block ${c.cta.primary ? "btn-primary" : "btn-ghost"}`}>
                    {c.cta.label}
                  </Link>
                )}
              </div>
            ))}
          </div>

          <p className="muted" style={{ marginTop: 32, textAlign: "center" }}>
            Voir aussi la <Link href="/confidentialite">politique de confidentialité</Link>, les{" "}
            <Link href="/conditions">conditions d&apos;utilisation</Link> et les{" "}
            <Link href="/mentions-legales">mentions légales</Link>.
          </p>
        </div>
      </section>
    </div>
  );
}
