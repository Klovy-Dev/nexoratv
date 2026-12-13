import Link from "next/link";
import type { Metadata } from "next";
import { WindowsLogo, AndroidLogo, FireTvLogo } from "@/components/PlatformLogos";

export const metadata: Metadata = {
  title: "Télécharger — applis NexoraTV",
  description:
    "NexoraTV Player pour Windows, et les applis conseillées pour Fire TV, Android, Smart TV, iPhone et Mac.",
};

/**
 * Lien de l'installateur Windows (Cloudflare R2), ex.
 * https://dl.nexoratv.fr/NexoraPlayer-Setup-1.0.0.exe — sans lui : « bientôt ».
 */
const WINDOWS_URL = process.env.APP_WINDOWS_URL ?? "";
const WINDOWS_VERSION = process.env.APP_WINDOWS_VERSION ?? "1.0.0";

const OTHERS = [
  { icon: "🔥", name: "Fire TV Stick", app: "IBO Gold", how: "Via Downloader, code 5141629", href: "/tuto?appareil=firetv&appli=ibogold" },
  { icon: "📦", name: "Android TV / Box", app: "IBO Gold ou TiviMate", how: "Play Store ou Downloader", href: "/tuto?appareil=androidtv" },
  { icon: "📺", name: "Smart TV Samsung / LG", app: "IBO Player Pro", how: "Magasin d'applis de la TV", href: "/tuto?appareil=smarttv" },
  { icon: "🤖", name: "Téléphone Android", app: "IBO Gold ou IPTV Smarters", how: "Play Store ou Downloader", href: "/tuto?appareil=android" },
  { icon: "📱", name: "iPhone / iPad / Apple TV", app: "Smarters Player Lite", how: "App Store", href: "/tuto?appareil=ios" },
  { icon: "🖥️", name: "Mac", app: "VLC", how: "videolan.org + votre lien M3U", href: "/tuto?appareil=mac" },
];

export default function TelechargerPage() {
  return (
    <div className="tu-page">
      <section className="tu-hero">
        <div className="container">
          <span className="eyebrow">Télécharger</span>
          <h1>
            NexoraTV sur <span className="neon-text">tous vos écrans</span>
          </h1>
          <p className="lead">
            Notre lecteur maison pour Windows, et les meilleures applis pour vos autres appareils.
          </p>
        </div>
      </section>

      <section className="tu-body">
        <div className="container">
          <div className="dl-hero">
            <div className="dl-hero-icon">
              <WindowsLogo size={56} />
            </div>
            <div className="dl-hero-body">
              <span className="eyebrow">Notre appli</span>
              <h2>NexoraTV Player pour Windows</h2>
              <p>
                TV en direct avec guide des programmes, films, séries, replay, favoris et contrôle
                parental. Connexion avec votre compte NexoraTV : vos abonnements sont reconnus
                automatiquement.
              </p>
              <ul className="dl-specs">
                <li>Windows 10 / 11 (64 bits)</li>
                <li>Version {WINDOWS_VERSION}</li>
                <li>Installation sans droits administrateur</li>
              </ul>
            </div>
            <div className="dl-hero-cta">
              {WINDOWS_URL ? (
                <>
                  <a href={WINDOWS_URL} className="btn btn-primary btn-lg" download>
                    ⬇ Télécharger pour Windows
                  </a>
                  <small>Installateur · environ 62 Mo</small>
                </>
              ) : (
                <>
                  <span className="dl-soon">Bientôt disponible</span>
                  <small>En attendant, utilisez une appli « Xtream Codes » (voir ci-dessous).</small>
                </>
              )}
            </div>
          </div>

          <div className="tu-block" style={{ marginTop: 56 }}>
            <div className="neo-head">
              <span className="eyebrow">Autres appareils</span>
              <h2>
                Les applis <span className="neon-text">conseillées</span>
              </h2>
              <p className="lead">Votre abonnement fonctionne avec toute application compatible « Xtream Codes ».</p>
            </div>
            <div className="dl-grid">
              {OTHERS.map((o) => (
                <Link key={o.name} href={o.href} className="dl-card">
                  <span className="dl-card-icon" aria-hidden="true">{o.icon}</span>
                  <strong>{o.name}</strong>
                  <span className="dl-app">{o.app}</span>
                  <small>{o.how}</small>
                  <em>Voir le guide →</em>
                </Link>
              ))}
            </div>
            <div className="dl-logos" aria-hidden="true">
              <AndroidLogo size={26} /> <FireTvLogo size={26} /> <WindowsLogo size={22} />
            </div>
          </div>

          <div className="home-cta tu-block">
            <span className="eyebrow">Pas encore abonné ?</span>
            <h2>
              Essayez <span className="neon-text">gratuitement</span>
            </h2>
            <p className="lead">24 h d&apos;accès complet, sans carte bancaire.</p>
            <div className="home-hero-actions">
              <Link href="/commander" className="btn btn-primary btn-lg">Essai gratuit 24 h</Link>
              <Link href="/tuto" className="btn btn-ghost btn-lg">Guide d&apos;installation</Link>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
