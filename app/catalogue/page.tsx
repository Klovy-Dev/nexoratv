import Link from "next/link";
import type { Metadata } from "next";
import { catalogStats, featuredBouquets, latest, liveCategories } from "@/lib/catalog";
import type { BouquetKind } from "@/lib/goldenott";
import CatalogSearch from "./CatalogSearch";

export const metadata: Metadata = {
  title: "Le catalogue — chaînes, films et séries",
  description: "Parcourez les chaînes par pays, les derniers films et séries ajoutés au catalogue NexoraTV.",
};
// Rendu à la demande : bouquets en cache 1 h (getPackageBouquets), catalogue copié 1 fois par jour.
export const dynamic = "force-dynamic";

const KINDS: { id: BouquetKind; label: string; icon: string }[] = [
  { id: "live", label: "Chaînes TV", icon: "📺" },
  { id: "vod", label: "Films", icon: "🎬" },
  { id: "series", label: "Séries", icon: "🍿" },
];

function fmt(n: number): string {
  return n.toLocaleString("fr-FR");
}

export default async function CataloguePage() {
  const [stats, bouquets] = await Promise.all([catalogStats(), featuredBouquets()]);
  const detailed = stats.live + stats.movie + stats.series > 0;
  const [cats, movies, series] = detailed
    ? await Promise.all([liveCategories(), latest("movie"), latest("series")])
    : [[], [], []];

  return (
    <div className="tu-page">
      <section className="tu-hero">
        <div className="container">
          <span className="eyebrow">Catalogue</span>
          <h1>
            Tout ce que vous allez <span className="neon-text">regarder</span>
          </h1>
          <p className="lead">
            Chaînes du monde entier, films et séries mis à jour chaque semaine. Au moment de commander,
            vous choisissez les bouquets que vous voulez.
          </p>
          {detailed && (
            <div className="home-stats" style={{ marginTop: 28 }}>
              <div className="home-stat"><strong className="neon-text">{fmt(stats.live)}</strong><span>chaînes en direct</span></div>
              <div className="home-stat"><strong className="neon-text">{fmt(stats.movie)}</strong><span>films</span></div>
              <div className="home-stat"><strong className="neon-text">{fmt(stats.series)}</strong><span>séries</span></div>
              <div className="home-stat"><strong className="neon-text">{cats.length}+</strong><span>pays et thèmes</span></div>
            </div>
          )}
        </div>
      </section>

      <section className="tu-body">
        <div className="container">
          {detailed && <CatalogSearch />}

          {detailed && movies.length > 0 && (
            <div className="tu-block" style={{ marginTop: 48 }}>
              <h2 className="cat-h2">🎬 Derniers films ajoutés</h2>
              <div className="cat-grid">
                {movies.map((m, i) => (
                  <div key={i} className="cat-card">
                    <strong>{m.name}</strong>
                    <small>{m.category}{m.rating && m.rating !== "0" ? ` · ⭐ ${m.rating}` : ""}</small>
                  </div>
                ))}
              </div>
            </div>
          )}

          {detailed && series.length > 0 && (
            <div className="tu-block" style={{ marginTop: 48 }}>
              <h2 className="cat-h2">🍿 Dernières séries</h2>
              <div className="cat-grid">
                {series.map((s, i) => (
                  <div key={i} className="cat-card">
                    <strong>{s.name}</strong>
                    <small>{s.category}</small>
                  </div>
                ))}
              </div>
            </div>
          )}

          {detailed && cats.length > 0 && (
            <div className="tu-block" style={{ marginTop: 48 }}>
              <h2 className="cat-h2">📺 Chaînes par catégorie</h2>
              <div className="cat-chips">
                {cats.map((c) => (
                  <span key={c.category} className="cat-chip">
                    {c.category} <em>{c.n}</em>
                  </span>
                ))}
              </div>
            </div>
          )}

          {bouquets && (
            <div className="tu-block" style={{ marginTop: detailed ? 64 : 0 }}>
              <div className="neo-head">
                <span className="eyebrow">Bouquets</span>
                <h2>
                  Les bouquets <span className="neon-text">au choix</span>
                </h2>
                <p className="lead">À la commande, cochez ceux que vous voulez et rangez-les dans votre ordre.</p>
              </div>
              <div className="cat-bouquets">
                {KINDS.filter((k) => bouquets[k.id].length > 0).map((k) => (
                  <div key={k.id} className="cat-col">
                    <h3>
                      {k.icon} {k.label} <em>{bouquets[k.id].filter((g) => !g.adult).length} groupes</em>
                    </h3>
                    {bouquets[k.id]
                      .filter((g) => !g.adult)
                      .map((g) => (
                        <details key={g.id}>
                          <summary>
                            {g.name} <em>{g.childs.filter((c) => !c.adult).length}</em>
                          </summary>
                          <ul>
                            {g.childs.filter((c) => !c.adult).map((c) => (
                              <li key={c.id}>{c.name}</li>
                            ))}
                          </ul>
                        </details>
                      ))}
                  </div>
                ))}
              </div>
            </div>
          )}

          {!bouquets && !detailed && (
            <div className="panel" style={{ textAlign: "center" }}>
              <p className="muted">Le catalogue détaillé arrive bientôt. En attendant, testez gratuitement pendant 24 h !</p>
            </div>
          )}

          <div className="home-cta tu-block">
            <span className="eyebrow">Convaincu ?</span>
            <h2>
              Testez <span className="neon-text">gratuitement</span>
            </h2>
            <p className="lead">24 h d&apos;accès complet, sans carte bancaire.</p>
            <div className="home-hero-actions">
              <Link href="/commander" className="btn btn-primary btn-lg">Essai gratuit 24 h</Link>
              <Link href="/commander" className="btn btn-ghost btn-lg">Voir les offres</Link>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
