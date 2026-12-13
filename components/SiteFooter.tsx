import Link from "next/link";
import { DISCORD_INVITE_URL, TELEGRAM_INVITE_URL } from "@/lib/community-links";

export default function SiteFooter() {
  return (
    <footer className="neo-footer">
      <div className="container">
        <div className="neo-footer-grid">
          <div className="neo-footer-brand">
            <Link href="/" className="brand">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/logo.png" alt="NexoraTV" className="brand-logo" width={36} height={36} />
              <span>
                Nexora<span className="brand-accent">TV</span>
              </span>
            </Link>
            <p>
              Chaînes en direct, films et séries sur tous vos écrans. Activation
              automatique, support 7j/7.
            </p>
            <div className="neo-social">
              <a href={DISCORD_INVITE_URL} target="_blank" rel="noopener noreferrer">
                Discord
              </a>
              <a href={TELEGRAM_INVITE_URL} target="_blank" rel="noopener noreferrer">
                Telegram
              </a>
            </div>
          </div>
          <div className="neo-footer-col">
            <h5>NexoraTV</h5>
            <Link href="/commander">Offres</Link>
            <Link href="/catalogue">Catalogue</Link>
            <Link href="/tuto">Installer</Link>
            <Link href="/telecharger">Télécharger l&apos;app</Link>
            <Link href="/avis">Avis clients</Link>
            <Link href="/concours">Concours</Link>
          </div>
          <div className="neo-footer-col">
            <h5>Compte</h5>
            <Link href="/connexion">Connexion</Link>
            <Link href="/inscription">Inscription</Link>
            <Link href="/profil">Mon espace</Link>
            <Link href="/aide">Centre d&apos;aide</Link>
            <Link href="/contact">Contact</Link>
          </div>
          <div className="neo-footer-col">
            <h5>Légal</h5>
            <Link href="/mentions-legales">Mentions légales</Link>
            <Link href="/confidentialite">Confidentialité</Link>
            <Link href="/conditions">Conditions d&apos;utilisation</Link>
            <Link href="/cookies">Cookies</Link>
          </div>
        </div>
        <div className="neo-footer-bottom">
          <span>© {new Date().getFullYear()} NexoraTV. Tous droits réservés.</span>
          <span className="neo-status">
            <i aria-hidden="true" /> Activation automatique · Support 7j/7
          </span>
        </div>
      </div>
    </footer>
  );
}
