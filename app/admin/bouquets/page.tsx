import Link from "next/link";
import type { Metadata } from "next";
import { requireAdmin } from "@/lib/auth";
import { listOffers } from "@/lib/data";
import { getPackageBouquets, type BouquetKind, type PackageBouquets } from "@/lib/goldenott";
import { loadGoldenottCatalog, isTrialPackage } from "@/lib/goldenott-catalog";
import {
  bouquetLangMap,
  guessGroupLang,
  GROUP_LANG_OPTIONS,
  type GroupLang,
} from "@/lib/bouquet-select";
import { saveBouquetLangsAction } from "@/actions/bouquet-actions";
import { errMessages } from "@/lib/order-fulfillment";

export const metadata: Metadata = { title: "Langues des bouquets — Administration" };
export const dynamic = "force-dynamic";

const KIND_FR: Record<BouquetKind, string> = {
  live: "📺 Chaînes TV",
  vod: "🎬 Films",
  series: "🍿 Séries",
};

export default async function BouquetsAdminPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireAdmin();
  const params = await searchParams;

  // Forfaits des offres payantes (les essais n'ont pas de menu de langues).
  const [offers, catalog] = await Promise.all([listOffers(true, true), loadGoldenottCatalog()]);
  const packages = [
    ...new Map(
      offers
        .filter((o) => o.price_cents > 0 && !isTrialPackage(catalog, o.goldenott_package_id))
        .map((o) => [o.goldenott_package_id, o.title] as const),
    ),
  ];
  const pkg = Number(params.package) || packages[0]?.[0] || 0;

  let bouquets: PackageBouquets | null = null;
  let error: string | null = null;
  if (pkg) {
    try {
      bouquets = await getPackageBouquets(pkg);
    } catch (err) {
      error = errMessages(err).join(" ");
    }
  }
  const langs = await bouquetLangMap();

  const okCount = typeof params.ok === "string" ? Number(params.ok) : null;
  let unclassified = 0;

  return (
    <section>
      <div className="container">
        {okCount != null && (
          <div className="flash flash-success" style={{ marginBottom: 20 }}>
            Enregistré : {okCount} groupe{okCount > 1 ? "s" : ""} classé{okCount > 1 ? "s" : ""}.
          </div>
        )}

        <p className="lead" style={{ marginBottom: 20 }}>
          Attribuez une langue à chaque groupe de bouquets. À la commande, le
          client choisit ses langues (chaînes, films, séries) et sa ligne reçoit
          les groupes correspondants, plus ceux « Toujours inclus ». Un groupe
          non classé n&apos;est donné qu&apos;avec « Tout le catalogue ». Les
          propositions <em>(suggestion)</em> sont devinées d&apos;après le nom :
          vérifiez-les puis enregistrez.
        </p>

        <form method="get" className="panel" style={{ display: "flex", gap: 12, alignItems: "end", flexWrap: "wrap" }}>
          <div className="form-group" style={{ margin: 0, minWidth: 260 }}>
            <label htmlFor="bq-pkg">Forfait</label>
            <select id="bq-pkg" name="package" className="select" defaultValue={pkg}>
              {packages.map(([id, title]) => (
                <option key={id} value={id}>
                  {title} (forfait #{id})
                </option>
              ))}
            </select>
          </div>
          <button type="submit" className="btn btn-ghost">Afficher</button>
          <span className="muted" style={{ fontSize: "0.85rem" }}>
            Les groupes sont communs aux forfaits : un classement vaut pour tous.
          </span>
        </form>

        {error && <div className="flash flash-error">Bouquets illisibles : {error}</div>}

        {bouquets && (
          <form action={saveBouquetLangsAction}>
            <input type="hidden" name="package_id" value={pkg} />
            {(["live", "vod", "series"] as BouquetKind[]).map((kind) => (
              <div className="panel" key={kind}>
                <h2>
                  {KIND_FR[kind]} ({bouquets![kind].length} groupes)
                </h2>
                {bouquets![kind].length === 0 ? (
                  <p className="muted">Aucun groupe pour ce forfait.</p>
                ) : (
                  <div className="table-wrap">
                    <table className="data">
                      <thead>
                        <tr>
                          <th>Groupe</th>
                          <th>Sous-bouquets</th>
                          <th style={{ minWidth: 240 }}>Langue</th>
                        </tr>
                      </thead>
                      <tbody>
                        {bouquets![kind].map((g) => {
                          const saved = langs.get(`${kind}:${g.id}`);
                          const guess = saved ? null : guessGroupLang(g.name);
                          const value: GroupLang | "" = saved ?? guess ?? "";
                          if (!saved) unclassified++;
                          return (
                            <tr key={g.id}>
                              <td>
                                <strong>{g.name || `#${g.id}`}</strong>
                                {g.adult && <span className="badge badge-expired" style={{ marginLeft: 8 }}>18+</span>}
                                <input type="hidden" name={`name__${kind}__${g.id}`} value={g.name} />
                              </td>
                              <td className="muted" style={{ fontSize: "0.85rem" }}>
                                {g.childs.length} —{" "}
                                {g.childs.slice(0, 4).map((c) => c.name).join(", ")}
                                {g.childs.length > 4 && "…"}
                              </td>
                              <td>
                                <select
                                  name={`lang__${kind}__${g.id}`}
                                  className="select"
                                  defaultValue={value}
                                >
                                  {GROUP_LANG_OPTIONS.map((o) => (
                                    <option key={o.id || "none"} value={o.id}>
                                      {o.label}
                                      {!saved && guess && o.id === guess ? " (suggestion)" : ""}
                                    </option>
                                  ))}
                                </select>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            ))}
            <div style={{ position: "sticky", bottom: 16, display: "flex", gap: 12, alignItems: "center" }}>
              <button type="submit" className="btn btn-primary">
                Enregistrer les langues
              </button>
              {unclassified > 0 && (
                <span className="muted" style={{ fontSize: "0.85rem" }}>
                  {unclassified} groupe{unclassified > 1 ? "s" : ""} pas encore enregistré
                  {unclassified > 1 ? "s" : ""}.
                </span>
              )}
            </div>
          </form>
        )}

        <p className="muted" style={{ marginTop: 24, fontSize: "0.85rem" }}>
          Le choix « Français » partout continue d&apos;utiliser le template
          « French ». Voir aussi <Link href="/admin/commandes">les commandes</Link>{" "}
          (ligne « Langues choisies »).
        </p>
      </div>
    </section>
  );
}
