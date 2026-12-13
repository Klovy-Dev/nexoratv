import Link from "next/link";
import {
  TvIcon,
  BoltIcon,
  MonitorIcon,
  FilmIcon,
  LockIcon,
  ChatIcon,
} from "@/components/icons";
import { listOffers, listReviews, reviewStats } from "@/lib/data";
import { formatDate, formatPrice, initials } from "@/lib/validation";
import type { Offer } from "@/lib/types";

export const dynamic = "force-dynamic";

const FEATURES = [
  [TvIcon, "Catalogue immense", "Chaînes du monde entier : sport, cinéma, info, jeunesse, documentaires, réunis dans une seule application."],
  [BoltIcon, "Zapping instantané", "Serveurs optimisés et anti-freeze : les chaînes démarrent en un instant, sans coupure."],
  [MonitorIcon, "Tous vos écrans", "Smart TV, Android, Fire TV, iPhone, PC ou boîtier MAG : votre abonnement vous suit partout."],
  [FilmIcon, "Films, séries & replay", "Des milliers de films et séries à la demande, mis à jour chaque semaine, et le replay des chaînes."],
  [LockIcon, "Connexion stable", "Infrastructure redondée et compatible VPN pour une lecture fiable en toutes circonstances."],
  [ChatIcon, "Support 7j/7", "Une équipe joignable sur Discord, Telegram et par message pour vous aider à chaque étape."],
] as const;

const MARQUEE = [
  ["Sport en direct", true], ["Football", false], ["Cinéma", true], ["Séries", false],
  ["Chaînes françaises", true], ["Jeunesse", false], ["Documentaires", false], ["Info 24/24", false],
  ["Formule 1 & moto", true], ["Tennis", false], ["Basket US", false], ["Belgique · Suisse", false],
  ["Maghreb & monde arabe", true], ["Afrique", false], ["Portugal · Espagne", false], ["UK · USA", false],
  ["Musique", false], ["Replay", true],
] as const;

const DEVICES = [
  ["📺", "Smart TV"],
  ["🔥", "Fire TV"],
  ["🤖", "Android"],
  ["📱", "iPhone / iPad"],
  ["💻", "PC Windows"],
  ["📦", "Boîtier MAG"],
] as const;

const FAQ = [
  [
    "Comment fonctionne l'essai gratuit ?",
    "Créez votre compte, confirmez votre adresse e-mail et activez l'essai : vous recevez vos accès pour 24 heures, sans payer. L'essai est proposé une seule fois par personne.",
  ],
  [
    "Combien de temps pour recevoir mes accès ?",
    "L'activation est automatique : dès le paiement validé, vos identifiants apparaissent dans votre espace client et vous sont envoyés par e-mail.",
  ],
  [
    "Sur quels appareils puis-je regarder ?",
    "Smart TV (Samsung, LG, Android TV), Fire TV Stick, téléphones et tablettes Android ou iOS, ordinateurs et boîtiers MAG. Le tuto vous guide pas à pas pour chaque appareil.",
  ],
  [
    "Puis-je regarder sur plusieurs écrans ?",
    "Oui : lors de la commande, choisissez le nombre d'écrans simultanés dont vous avez besoin. Chaque écran supplémentaire est proposé à prix dégressif.",
  ],
  [
    "Comment payer ?",
    "Par carte bancaire (paiement sécurisé Stripe), PayPal ou Bitcoin. Vous pouvez prolonger votre abonnement à tout moment depuis votre espace.",
  ],
] as const;

function offerPoints(o: Offer): string[] {
  const pts: string[] = [];
  if (o.duration_label) pts.push(`Accès ${o.duration_label}`);
  pts.push(
    o.included_screens > 1 ? `${o.included_screens} écrans inclus` : "1 écran inclus",
  );
  if (o.allow_screens) pts.push("Écrans en plus au choix");
  pts.push("Chaînes, films & séries");
  pts.push("Activation automatique");
  return pts;
}

export default async function HomePage() {
  const [reviews, stats, offers] = await Promise.all([
    listReviews(),
    reviewStats(),
    listOffers(true),
  ]);

  const trial = offers.find((o) => o.price_cents === 0);
  const paid = offers.filter((o) => o.price_cents > 0);
  const lines = paid.filter((o) => o.kind === "line");
  const shown = (lines.length >= 3 ? lines : paid).slice(0, 3);
  const featuredId =
    shown.find((o) => o.badge)?.id ?? shown[Math.min(1, shown.length - 1)]?.id;

  const highlighted = [...reviews]
    .sort((a, b) => b.rating - a.rating || +new Date(b.created_at) - +new Date(a.created_at))
    .slice(0, 3);
  const trialHref = trial ? `/commander/${trial.id}` : "/commander";

  return (
    <>
      {/* ---------- Bandeau principal ---------- */}
      <section className="home-hero">
        <div className="container">
          <div className="home-hero-grid">
            <div>
              {trial && (
                <Link href={trialHref} className="home-badge">
                  <b>24 H</b> Essai gratuit, sans carte bancaire →
                </Link>
              )}
              <h1>
                <span className="line">Toute la TV.</span>
                <span className="line neon-text">Sans limite.</span>
              </h1>
              <p className="lead">
                Des milliers de chaînes en direct, de films et de séries sur tous
                vos écrans. Zapping instantané, activation automatique, support
                7j/7.
              </p>
              <div className="home-hero-actions">
                <Link href={trial ? trialHref : "/inscription"} className="btn btn-primary btn-lg">
                  {trial ? "Essayer 24 h gratuit" : "Créer mon compte"}
                </Link>
                <Link href="/commander" className="btn btn-ghost btn-lg">
                  Voir les offres
                </Link>
              </div>
              <div className="home-hero-note">
                <span>Sans engagement</span>
                <span>Accès immédiat</span>
                <span>Carte, PayPal, Bitcoin</span>
              </div>
            </div>

            <div className="home-screen" aria-hidden="true">
              <span className="home-screen-tag t1">⚡ Zapping instantané</span>
              <div className="home-screen-frame">
                <div className="home-screen-inner">
                  <div className="home-screen-side">
                    <div className="home-screen-ch"><b>01</b> Info</div>
                    <div className="home-screen-ch on"><b>02</b> Sport 1</div>
                    <div className="home-screen-ch"><b>03</b> Cinéma</div>
                    <div className="home-screen-ch"><b>04</b> Séries</div>
                    <div className="home-screen-ch"><b>05</b> Jeunesse</div>
                    <div className="home-screen-ch"><b>06</b> Docs</div>
                  </div>
                  <div className="home-screen-main">
                    <span className="home-screen-live">● Direct</span>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src="/logo.png" alt="" />
                    <div className="home-screen-bar">
                      Match en direct
                      <small>20:45 – 22:45 · ensuite : le résumé</small>
                      <i />
                    </div>
                  </div>
                </div>
              </div>
              <span className="home-screen-tag t2">📺 Tous vos écrans</span>
            </div>
          </div>

          <div className="home-stats">
            <div className="home-stat"><strong className="neon-text">+20 000</strong><span>chaînes en direct</span></div>
            <div className="home-stat"><strong className="neon-text">100 000+</strong><span>films &amp; séries</span></div>
            <div className="home-stat">
              <strong className="neon-text">
                {stats.count > 0 ? `${stats.average.toFixed(1).replace(".", ",")}/5` : "HD"}
              </strong>
              <span>{stats.count > 0 ? `sur ${stats.count} avis clients` : "jusqu'à Full HD"}</span>
            </div>
            <div className="home-stat"><strong className="neon-text">7j/7</strong><span>support réactif</span></div>
          </div>
        </div>
      </section>

      {/* ---------- Défilé de catégories ---------- */}
      <div className="home-marquee" aria-label="Catégories disponibles">
        <div className="home-marquee-track">
          {[...MARQUEE, ...MARQUEE].map(([label, hot], i) => (
            <span key={i} className={`home-marquee-item${hot ? " hot" : ""}`} aria-hidden={i >= MARQUEE.length}>
              {label}
            </span>
          ))}
        </div>
      </div>

      {/* ---------- Offres ---------- */}
      {shown.length > 0 && (
        <section>
          <div className="container">
            <div className="neo-head reveal">
              <span className="eyebrow">Nos offres</span>
              <h2>
                Choisissez votre <span className="neon-text">formule</span>
              </h2>
              <p className="lead">
                Tout est inclus : chaînes, films, séries et replay. Prix fixe, sans
                engagement.
              </p>
            </div>
            <div className="home-plans">
              {shown.map((o) => (
                <article
                  key={o.id}
                  className={`home-plan reveal${o.id === featuredId ? " featured" : ""}`}
                >
                  {(o.badge || o.id === featuredId) && (
                    <span className="home-plan-badge">{o.badge || "Populaire"}</span>
                  )}
                  <h3>{o.title}</h3>
                  <p className="home-plan-tag">{o.tagline}</p>
                  <div className="home-plan-price">
                    <strong>{formatPrice(o.price_cents)}</strong>
                    {o.compare_at_cents && o.compare_at_cents > o.price_cents && (
                      <s>{formatPrice(o.compare_at_cents)}</s>
                    )}
                    {o.duration_label && <em>/ {o.duration_label}</em>}
                  </div>
                  <ul>
                    {offerPoints(o).map((p) => (
                      <li key={p}>{p}</li>
                    ))}
                  </ul>
                  <Link
                    href={`/commander/${o.id}`}
                    className={`btn btn-block ${o.id === featuredId ? "btn-primary" : "btn-ghost"}`}
                  >
                    Choisir
                  </Link>
                </article>
              ))}
            </div>
            <div className="center mt-40 reveal">
              <Link href="/commander" className="btn btn-ghost">
                Toutes les offres →
              </Link>
            </div>
          </div>
        </section>
      )}

      {/* ---------- Atouts ---------- */}
      <section>
        <div className="container">
          <div className="neo-head reveal">
            <span className="eyebrow">Pourquoi NexoraTV</span>
            <h2>
              Le streaming, <span className="neon-text">niveau supérieur</span>
            </h2>
          </div>
          <div className="home-features">
            {FEATURES.map(([Icon, title, text]) => (
              <div className="home-feature reveal" key={title}>
                <div className="card-icon">
                  <Icon />
                </div>
                <h3>{title}</h3>
                <p>{text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ---------- Étapes ---------- */}
      <section>
        <div className="container">
          <div className="neo-head reveal">
            <span className="eyebrow">Comment ça marche</span>
            <h2>
              Prêt en <span className="neon-text">3 minutes</span>
            </h2>
          </div>
          <div className="home-steps">
            <div className="home-step reveal">
              <h3>Choisissez votre offre</h3>
              <p>Durée, nombre d&apos;écrans, options : composez la formule qui vous convient, ou commencez par l&apos;essai 24 h.</p>
            </div>
            <div className="home-step reveal">
              <h3>Recevez vos accès</h3>
              <p>Paiement sécurisé par carte, PayPal ou Bitcoin. Vos identifiants arrivent automatiquement dans votre espace.</p>
            </div>
            <div className="home-step reveal">
              <h3>Regardez partout</h3>
              <p>Suivez le tuto pour votre appareil et profitez de toutes vos chaînes en quelques minutes.</p>
            </div>
          </div>
        </div>
      </section>

      {/* ---------- Appareils ---------- */}
      <section>
        <div className="container">
          <div className="neo-head reveal">
            <span className="eyebrow">Compatibilité</span>
            <h2>
              Sur <span className="neon-text">tous vos écrans</span>
            </h2>
            <p className="lead">Un guide d&apos;installation pas à pas pour chaque appareil.</p>
          </div>
          <div className="home-devices">
            {DEVICES.map(([icon, label]) => (
              <Link href="/tuto" className="home-device reveal" key={label}>
                <span aria-hidden="true">{icon}</span>
                {label}
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* ---------- Avis ---------- */}
      {highlighted.length > 0 && (
        <section>
          <div className="container">
            <div className="neo-head reveal">
              <span className="eyebrow">Avis clients</span>
              <h2>
                Ils regardent avec <span className="neon-text">NexoraTV</span>
              </h2>
              <p className="lead">
                {stats.average.toFixed(1).replace(".", ",")} / 5 sur {stats.count} avis clients
              </p>
            </div>
            <div className="home-reviews">
              {highlighted.map((r) => (
                <article className="home-review reveal" key={r.id}>
                  <div className="home-review-stars">
                    {"★".repeat(r.rating)}
                    {"☆".repeat(5 - r.rating)}
                  </div>
                  <p>{r.body}</p>
                  <div className="home-review-who">
                    <b>{initials(r.name)}</b>
                    <div>
                      {r.name}
                      <small>{formatDate(r.created_at)}</small>
                    </div>
                  </div>
                </article>
              ))}
            </div>
            <div className="center mt-40 reveal">
              <Link href="/avis" className="btn btn-ghost">
                Tous les avis →
              </Link>
            </div>
          </div>
        </section>
      )}

      {/* ---------- FAQ ---------- */}
      <section>
        <div className="container">
          <div className="neo-head reveal">
            <span className="eyebrow">Questions fréquentes</span>
            <h2>
              Tout savoir <span className="neon-text">avant de commencer</span>
            </h2>
          </div>
          <div className="home-faq reveal">
            {FAQ.map(([q, a]) => (
              <details key={q}>
                <summary>{q}</summary>
                <p>{a}</p>
              </details>
            ))}
          </div>
          <p className="center mt-24 muted">
            Une autre question ?{" "}
            <Link href="/contact" style={{ color: "var(--cyan)" }}>
              Contactez-nous
            </Link>
          </p>
        </div>
      </section>

      {/* ---------- Appel final ---------- */}
      <section>
        <div className="container">
          <div className="home-cta reveal">
            <span className="eyebrow">Prêt à zapper ?</span>
            <h2>
              Lancez-vous <span className="neon-text">maintenant</span>
            </h2>
            <p className="lead">
              Créez votre compte en 30 secondes et accédez à tout le catalogue
              sur tous vos écrans.
            </p>
            <div className="home-hero-actions">
              <Link href={trial ? trialHref : "/inscription"} className="btn btn-primary btn-lg">
                {trial ? "Essai gratuit 24 h" : "Créer mon compte"}
              </Link>
              <Link href="/commander" className="btn btn-ghost btn-lg">
                Voir les offres
              </Link>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
