import "server-only";
import { sql } from "@/lib/db";
import { listOffers } from "@/lib/data";
import { getPackageBouquets, type PackageBouquets } from "@/lib/goldenott";
import { countryOfCategory } from "@/lib/catalog-countries";

/**
 * Aperçu public du catalogue (/catalogue).
 *
 * 1. Bouquets (toujours) : groupes et sous-bouquets du forfait de l'offre
 *    phare, via l'API GoldenOTT (cache 1 h).
 * 2. Détail (facultatif) : chaînes, nouveaux films et séries d'une ligne de
 *    référence (API Xtream player_api), copiés une fois par jour dans
 *    catalog_items par le cron de 3 h. Configuration :
 *      CATALOG_SERVER  ex. http://serveur:8080
 *      CATALOG_USER / CATALOG_PASS  identifiants de la ligne de référence
 */

export function catalogLineConfigured(): boolean {
  return Boolean(process.env.CATALOG_SERVER && process.env.CATALOG_USER && process.env.CATALOG_PASS);
}

/** Bouquets du forfait de l'offre mise en avant (badge), sinon de la 1re offre payante. */
export async function featuredBouquets(): Promise<PackageBouquets | null> {
  const offers = (await listOffers(true)).filter((o) => o.price_cents > 0 && o.kind === "line");
  const offer = offers.find((o) => o.badge) ?? offers[0];
  if (!offer) return null;
  try {
    return await getPackageBouquets(offer.goldenott_package_id);
  } catch (err) {
    console.error("[catalogue] bouquets illisibles :", err);
    return null;
  }
}

/* ------------------------------------------------------------------ */
/*  Copie quotidienne depuis la ligne de référence                     */
/* ------------------------------------------------------------------ */

async function xtream<T>(action: string): Promise<T> {
  const base = (process.env.CATALOG_SERVER ?? "").replace(/\/+$/, "");
  const url =
    `${base}/player_api.php?username=${encodeURIComponent(process.env.CATALOG_USER ?? "")}` +
    `&password=${encodeURIComponent(process.env.CATALOG_PASS ?? "")}&action=${action}`;
  const res = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(120_000) });
  if (!res.ok) throw new Error(`player_api ${action} : HTTP ${res.status}`);
  return (await res.json()) as T;
}

/** Faux éléments servant de titres dans les listes du panel. */
const SEPARATOR = /^[\s#*=|_~.•-]{3,}|[#*=]{4,}/;

type Cat = { category_id: string; category_name: string };
type Row = { name?: string; category_id?: string; added?: string; last_modified?: string; rating?: string | number };

/** Recharge catalog_items (appelé par le cron). Renvoie le nombre d'éléments par type. */
export async function refreshCatalog(): Promise<Record<string, number> | null> {
  if (!catalogLineConfigured()) return null;
  const out: Record<string, number> = {};
  for (const [kind, catAction, listAction, dateField] of [
    ["live", "get_live_categories", "get_live_streams", "added"],
    ["movie", "get_vod_categories", "get_vod_streams", "added"],
    ["series", "get_series_categories", "get_series", "last_modified"],
  ] as const) {
    const [cats, rows] = await Promise.all([xtream<Cat[]>(catAction), xtream<Row[]>(listAction)]);
    const catName = new Map((Array.isArray(cats) ? cats : []).map((c) => [String(c.category_id), String(c.category_name ?? "")]));
    // Les « chaînes » séparateurs du panel (##### FRANCE #####) sont ignorées.
    const items = (Array.isArray(rows) ? rows : []).filter((r) => r.name && !SEPARATOR.test(String(r.name)));
    const names = items.map((r) => String(r.name).trim().slice(0, 200));
    const categories = items.map((r) => (catName.get(String(r.category_id)) ?? "").slice(0, 120));
    const dates = items.map((r) => {
      const n = Number(r[dateField as "added" | "last_modified"]);
      return n > 0 ? new Date(n * 1000).toISOString() : null;
    });
    const ratings = items.map((r) => String(r.rating ?? "").slice(0, 10));
    const countries = categories.map((c) => countryOfCategory(c));
    await sql`DELETE FROM catalog_items WHERE kind = ${kind}`;
    // Insertion groupée par lots (unnest) pour rester rapide sur ~20 000 lignes.
    for (let i = 0; i < names.length; i += 5000) {
      await sql`
        INSERT INTO catalog_items (kind, name, category, added_at, rating, country)
        SELECT ${kind}, n, c, d::timestamptz, r, k
        FROM unnest(${names.slice(i, i + 5000)}::text[], ${categories.slice(i, i + 5000)}::text[],
                    ${dates.slice(i, i + 5000)}::text[], ${ratings.slice(i, i + 5000)}::text[],
                    ${countries.slice(i, i + 5000)}::text[]) AS t(n, c, d, r, k)
      `;
    }
    out[kind] = names.length;
  }
  return out;
}

/* ------------------------------------------------------------------ */
/*  Lecture pour la page                                               */
/* ------------------------------------------------------------------ */

export interface CatalogStats { live: number; movie: number; series: number }

export async function catalogStats(): Promise<CatalogStats> {
  const rows = (await sql`SELECT kind, COUNT(*)::int AS n FROM catalog_items GROUP BY kind`) as unknown as {
    kind: keyof CatalogStats; n: number;
  }[];
  const s: CatalogStats = { live: 0, movie: 0, series: 0 };
  for (const r of rows) s[r.kind] = r.n;
  return s;
}

/** Pays présents dans le catalogue, avec le nombre de films + séries + chaînes. */
export async function catalogCountries(): Promise<{ code: string; n: number }[]> {
  return (await sql`
    SELECT country AS code, COUNT(*)::int AS n FROM catalog_items
    WHERE country <> '' AND category !~* '(adult|xxx|18\\+|porn)'
    GROUP BY country ORDER BY n DESC
  `) as unknown as { code: string; n: number }[];
}

/**
 * Catégories de chaînes avec leur nombre de chaînes (les plus fournies
 * d'abord), éventuellement limitées à certains pays.
 */
export async function liveCategories(countries: string[] = []): Promise<{ category: string; n: number }[]> {
  return (await sql`
    SELECT category, COUNT(*)::int AS n FROM catalog_items
    WHERE kind = 'live' AND category <> '' AND category !~* '(adult|xxx|18\\+|porn)'
      AND (${countries.length === 0} OR country = ANY(${countries}::text[]))
    GROUP BY category ORDER BY n DESC LIMIT 60
  `) as unknown as { category: string; n: number }[];
}

/** Derniers films / séries ajoutés, éventuellement limités à certains pays. */
export async function latest(
  kind: "movie" | "series",
  limit = 24,
  countries: string[] = [],
): Promise<{ name: string; category: string; rating: string; country: string }[]> {
  return (await sql`
    SELECT name, category, rating, country FROM catalog_items
    WHERE kind = ${kind} AND category !~* '(adult|xxx|18\\+|porn)'
      AND (${countries.length === 0} OR country = ANY(${countries}::text[]))
    ORDER BY added_at DESC NULLS LAST LIMIT ${limit}
  `) as unknown as { name: string; category: string; rating: string; country: string }[];
}

/** Recherche de chaînes / films / séries par nom (hors contenu adulte). */
export async function searchCatalog(q: string): Promise<{ kind: string; name: string; category: string }[]> {
  const words = q.trim().split(/\s+/).filter((w) => w.length > 1).slice(0, 4);
  if (!words.length) return [];
  const pattern = `%${words.join("%")}%`;
  return (await sql`
    SELECT kind, name, category FROM catalog_items
    WHERE name ILIKE ${pattern} AND category !~* '(adult|xxx|18\\+|porn)'
    ORDER BY kind, name LIMIT 60
  `) as unknown as { kind: string; name: string; category: string }[];
}
