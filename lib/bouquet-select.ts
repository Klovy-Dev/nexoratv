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
  DEFAULT_LANG_IDS,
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
  // Du plus précis au plus large (Belgique avant France, Maroc avant Arabe…).
  // « IT » / « DE » / « IN » seuls sont trop ambigus (mots anglais / français).
  const rules: [ContentLang, RegExp][] = [
    ["be", / (BE|BEL|BELGIQUE|BELGIUM|BELGIE) /],
    ["ch", / (CH|SUISSE|SWISS|SWITZERLAND|SCHWEIZ) /],
    ["qc", / (QC|QUEBEC|CANADA|CA) /],
    ["fr", / (FR|FRA|FRANCE|FRENCH|FRANCAIS|VF|VOSTFR) /],
    ["ma", / (MA|MAROC|MOROCCO|MAROCAIN) /],
    ["dz", / (DZ|ALGERIE|ALGERIA|ALGERIEN) /],
    ["tn", / (TN|TUNISIE|TUNISIA|TUNISIEN) /],
    ["kurd", / (KURD|KURDISH|KURDE|KURDISTAN) /],
    ["fa", / (IR|IRAN|PERSIAN|PERSAN|FARSI|AFGHAN|AFGHANISTAN) /],
    ["ar", / (AR|ARA|ARAB|ARABIC|ARABE|MAGHREB|EGYPT|EGYPTE|OSN|MBC|ROTANA|KSA|SAUDI|GULF|IRAQ|LEBANON|LIBAN|SYRIA|JORDAN|QATAR|UAE|EMIRATES) /],
    ["us", / (USA|US|AMERICA) /],
    ["en", / (UK|GB|EN|ENG|ENGLISH|BRITISH|IRELAND|IRISH|AUSTRALIA) /],
    ["latino", / (LATINO|LATIN|LATAM|MEXICO|MEXIQUE|ARGENTINA|COLOMBIA|CHILE|PERU|VENEZUELA) /],
    ["es", / (ES|ESP|SPAIN|ESPANA|SPANISH|ESPAGNE) /],
    ["br", / (BR|BRASIL|BRAZIL|BRESIL) /],
    ["pt", / (PT|POR|PORTUGAL|PORTUGUESE) /],
    ["it", / (ITA|ITALY|ITALIA|ITALIAN|ITALIE) /],
    ["de", / (GER|GERMANY|DEUTSCH|DEUTSCHLAND|AUSTRIA|ALLEMAGNE) /],
    ["nl", / (NL|NED|NETHERLANDS|NEDERLAND|HOLLAND|DUTCH|PAYS BAS) /],
    ["tr", / (TR|TUR|TURK|TURKEY|TURKIYE|TURKISH|TURQUIE) /],
    ["pl", / (PL|POL|POLAND|POLSKA|POLISH|POLOGNE) /],
    ["ro", / (RO|ROM|ROMANIA|ROUMANIE|MOLDOVA) /],
    ["ru", / (RU|RUS|RUSSIA|RUSSIAN|RUSSIE|UKRAINE|UA) /],
    ["gr", / (GR|GRE|GREECE|GREEK|GRECE|CYPRUS) /],
    // Pas « AL » seul : « AL JAZEERA », « AL ARABIYA »… sont arabes.
    ["al", / (ALB|ALBANIA|ALBANIE|ALBANIAN|KOSOVO) /],
    ["exyu", / (EXYU|EX YU|YU|SERBIA|SERBIE|CROATIA|CROATIE|BOSNIA|BOSNIE|SLOVENIA|MACEDONIA|MONTENEGRO|BALKAN|BALKANS) /],
    ["in", / (INDIA|INDE|INDIAN|HINDI|TAMIL|PUNJABI|TELUGU|MALAYALAM|BANGLA|BANGLADESH) /],
    ["pk", / (PK|PAKISTAN|URDU) /],
    ["asia", / (ASIA|ASIE|CHINA|CHINE|CHINESE|JAPAN|JAPON|KOREA|COREE|PHILIPPINES|THAILAND|VIETNAM|INDONESIA|MALAYSIA) /],
    ["af", / (AFRICA|AFRIQUE|AFRICAN|SENEGAL|CAMEROUN|CAMEROON|CONGO|IVOIRE|NIGERIA|GHANA|MALI|KENYA|SOUTH AFRICA) /],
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

/**
 * Langues réellement proposables au client, par type de contenu : celles
 * qui ont au moins un groupe classé. Rien de classé → liste par défaut.
 */
export async function availableLangs(): Promise<Record<ContentKind, ContentLang[]>> {
  const rows = (await sql`
    SELECT DISTINCT kind, lang FROM bouquet_langs WHERE lang <> 'always'
  `) as unknown as { kind: BouquetKind; lang: ContentLang }[];
  const order = CONTENT_LANGS.map((l) => l.id as ContentLang);
  const pick = (kind: BouquetKind): ContentLang[] => {
    const set = new Set(rows.filter((r) => r.kind === kind).map((r) => r.lang));
    return order.filter((id) => set.has(id));
  };
  if (rows.length === 0) {
    const def = [...DEFAULT_LANG_IDS] as ContentLang[];
    return { live: def, movies: def, series: def };
  }
  return { live: pick("live"), movies: pick("vod"), series: pick("series") };
}

export const GROUP_LANG_OPTIONS: { id: GroupLang | ""; label: string }[] = [
  { id: "", label: "— Non classé (seulement avec « Tout »)" },
  { id: "always", label: "✅ Toujours inclus" },
  ...CONTENT_LANGS.map((l) => ({ id: l.id as GroupLang, label: `${l.flag} ${l.label}` })),
];
