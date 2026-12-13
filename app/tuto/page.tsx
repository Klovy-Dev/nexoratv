import Link from "next/link";
import type { Metadata } from "next";
import { getCurrentUser } from "@/lib/auth";
import { listPublishedTutoSections, subscriptionsForUser } from "@/lib/data";
import { lineM3uUrl } from "@/lib/goldenott";
import { markdownToHtml } from "@/lib/tuto-format";
import TutoGuide, { type TutoCreds } from "./TutoGuide";
import { TROUBLESHOOTING } from "./guides";

export const metadata: Metadata = {
  title: "Installer NexoraTV — guides par appareil",
  description:
    "Guides d'installation pas à pas pour Fire TV Stick, Android TV, Smart TV Samsung et LG, iPhone, Apple TV, PC, Mac et boîtier MAG.",
};

// Identifiants du client connecté intégrés aux étapes : rendu par requête.
export const dynamic = "force-dynamic";

export default async function TutoPage() {
  const [user, sections] = await Promise.all([getCurrentUser(), listPublishedTutoSections()]);

  const creds: TutoCreds[] = user
    ? (await subscriptionsForUser(user.id))
        .filter((s) => s.status === "active")
        .sort((a, b) => Number(a.expired) - Number(b.expired))
        .map((s) => ({
          id: s.id,
          label: s.label,
          kind: s.provider_kind ?? "line",
          server: s.server_url,
          user: s.username,
          pass: s.password,
          m3u: lineM3uUrl(s.server_url, s.username, s.password) ?? "",
          mac: s.mac ?? "",
          expired: s.expired,
        }))
    : [];

  return (
    <div className="tu-page">
      <section className="tu-hero">
        <div className="container">
          <span className="eyebrow">Installation</span>
          <h1>
            Installez NexoraTV <span className="neon-text">en 5 minutes</span>
          </h1>
          <p className="lead">
            Choisissez votre appareil, puis votre application : on vous guide
            étape par étape
            {user ? ", avec vos identifiants déjà prêts à copier." : "."}
          </p>
        </div>
      </section>

      <section className="tu-body">
        <div className="container">
          <TutoGuide creds={creds} loggedIn={Boolean(user)} />

          <div id="tu-depannage" className="tu-block">
            <div className="neo-head">
              <span className="eyebrow">Dépannage</span>
              <h2>
                Un souci ? <span className="neon-text">Les solutions</span>
              </h2>
            </div>
            <div className="home-faq">
              {TROUBLESHOOTING.map(([q, a]) => (
                <details key={q}>
                  <summary>{q}</summary>
                  <p>{a}</p>
                </details>
              ))}
            </div>
          </div>

          {sections.length > 0 && (
            <div className="tu-block">
              <div className="neo-head">
                <span className="eyebrow">À savoir</span>
                <h2>
                  Plus de <span className="neon-text">guides</span>
                </h2>
              </div>
              <div className="home-faq">
                {sections.map((s) => (
                  <details key={s.id}>
                    <summary>
                      <span>
                        {s.icon && <span aria-hidden="true">{s.icon} </span>}
                        {s.title}
                        {s.description && <small className="tu-sec-desc">{s.description}</small>}
                      </span>
                    </summary>
                    <div
                      className="tuto-section-body tu-sec-body"
                      dangerouslySetInnerHTML={{ __html: markdownToHtml(s.body) }}
                    />
                  </details>
                ))}
              </div>
            </div>
          )}

          <div className="home-cta tu-block">
            <span className="eyebrow">Besoin d&apos;un coup de main ?</span>
            <h2>
              On vous <span className="neon-text">accompagne</span>
            </h2>
            <p className="lead">
              Notre équipe vous aide à installer NexoraTV sur votre appareil, 7j/7.
            </p>
            <div className="home-hero-actions">
              <Link href="/contact" className="btn btn-primary btn-lg">
                Nous contacter
              </Link>
              <Link href="/commander" className="btn btn-ghost btn-lg">
                Voir les offres
              </Link>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
