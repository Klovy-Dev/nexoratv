import "server-only";
import { sql } from "@/lib/db";
import {
  getPackageBouquets,
  type BouquetGroup,
  type BouquetKind,
  type PackageBouquets,
} from "@/lib/goldenott";
import {
  CONTENT_LANGS,
  type ContentKind,
  type ContentLang,
  type ContentPrefs,
} from "@/lib/content-prefs";

/**
 * Traduit les langues choisies à la commande (lib/content-prefs.ts) en
 * bouquets GoldenOTT (bouquet_ids = ID des sous-bouquets), grâce à la langue
 * attribuée à chaque groupe dans /admin/bouquets (table bouquet_langs).
 *
 * Pour chaque type (chaînes / films / séries) :
 *   - « Tout le catalogue » → tous les bouquets du type ;
 *   - langues choisies → groupes de ces langues + groupes « toujours inclus » ;
 *     si aucun groupe ne correspond, on garde tout le type (jamais de ligne vide).
 * Bouquets adultes : seulement si la ligne est adulte (sinon GoldenOTT refuse).
 */

export type GroupLang = ContentLang | "always";

const KIND_TO_PREF: Record<BouquetKind, ContentKind> = { live: "live", vod: "movies", series: "series" };

export async function bouquetLangMap(): Promise<Map<string, GroupLang>> {
  const rows = (await sql`SELECT kind, group_id, lang FROM bouquet_langs`) as unknown as {
    kind: string;
    group_id: number;
    lang: GroupLang;
  }[];
  return new Map(rows.map((r) => [`${r.kind}:${r.group_id}`, r.lang]));
}

/** Langue devinée d'après le nom du groupe (« FR | SPORT », « UK », « ARABIC »…). */
export function guessGroupLang(name: string): GroupLang | null {
  const n = ` ${name.toUpperCase().replace(/[^A-Z0-9]+/g, " ")} `;
  const rules: [ContentLang, RegExp][] = [
    ["fr", / (FR|FRA|FRANCE|FRENCH|FRANCAIS|VF|VOSTFR|BE|BELGIQUE|BELGIUM|CH|SUISSE|QC|QUEBEC|CANADA FR) /],
    ["ar", / (AR|ARA|ARAB|ARABIC|ARABE|MAGHREB|MAROC|MOROCCO|ALGERIE|ALGERIA|TUNISIE|TUNISIA|EGYPT|OSN|MBC|ROTANA|KSA|GULF|IRAQ|LEBANON|SYRIA) /],
    ["en", / (UK|GB|USA|US|EN|ENG|ENGLISH|CANADA|AUSTRALIA|IRELAND) /],
    ["es", / (ES|ESP|SPAIN|ESPANA|SPANISH|LATINO|LATIN|MEXICO|ARGENTINA|COLOMBIA) /],
    ["pt", / (PT|POR|PORTUGAL|PORTUGUESE|BR|BRASIL|BRAZIL) /],
    // « IT » / « DE » seuls sont trop ambigus (mots anglais / français).
    ["it", / (ITA|ITALY|ITALIA|ITALIAN) /],
    ["de", / (GER|GERMANY|DEUTSCH|DEUTSCHLAND|AUSTRIA) /],
    ["tr", / (TR|TUR|TURK|TURKEY|TURKIYE|TURKISH) /],
    ["af", / (AFRICA|AFRIQUE|AFRICAN|SENEGAL|CAMEROUN|CAMEROON|CONGO|IVOIRE|NIGERIA|GHANA|MALI) /],
  ];
  for (const [lang, re] of rules) if (re.test(n)) return lang;
  return null;
}

function childIds(groups: BouquetGroup[], isAdult: boolean): number[] {
  const out: number[] = [];
  for (const g of groups) {
    if (g.adult && !isAdult) continue;
    for (const c of g.childs) if (isAdult || !c.adult) out.push(c.id);
  }
  return out;
}

/** Bouquets à envoyer pour ce forfait et ces préférences, ou null = rien à préciser. */
export function selectBouquets(
  catalog: PackageBouquets,
  langs: Map<string, GroupLang>,
  prefs: ContentPrefs,
  isAdult: boolean,
): number[] {
  const ids: number[] = [];
  for (const kind of ["live", "vod", "series"] as BouquetKind[]) {
    const groups = catalog[kind];
    const wanted = prefs[KIND_TO_PREF[kind]];
    if (wanted.length === 0) {
      ids.push(...childIds(groups, isAdult));
      continue;
    }
    const picked = groups.filter((g) => {
      const lang = langs.get(`${kind}:${g.id}`);
      return lang === "always" || (lang != null && wanted.includes(lang as ContentLang));
    });
    // Langue sans aucun groupe correspondant : on n'enlève rien à ce type.
    const hasLangGroup = picked.some((g) => langs.get(`${kind}:${g.id}`) !== "always");
    ids.push(...childIds(hasLangGroup ? picked : groups, isAdult));
  }
  return [...new Set(ids)];
}

/**
 * Bouquets pour une commande : null quand il n'y a rien à restreindre
 * (pas de préférences, ou tout le catalogue partout).
 */
export async function bouquetIdsForOrder(
  packageId: number,
  prefs: ContentPrefs | null,
  isAdult: boolean,
): Promise<number[] | null> {
  if (!prefs || (prefs.live.length === 0 && prefs.movies.length === 0 && prefs.series.length === 0)) {
    return null;
  }
  const [catalog, langs] = await Promise.all([getPackageBouquets(packageId), bouquetLangMap()]);
  const ids = selectBouquets(catalog, langs, prefs, isAdult);
  return ids.length > 0 ? ids : null;
}

export const GROUP_LANG_OPTIONS: { id: GroupLang | ""; label: string }[] = [
  { id: "", label: "— Non classé (seulement avec « Tout »)" },
  { id: "always", label: "✅ Toujours inclus" },
  ...CONTENT_LANGS.map((l) => ({ id: l.id as GroupLang, label: `${l.flag} ${l.label}` })),
];
