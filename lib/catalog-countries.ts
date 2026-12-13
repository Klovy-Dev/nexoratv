/**
 * Pays / langue d'un élément du catalogue, déduit du nom de sa catégorie
 * sur le panel (« VOD | FR - LATEST », « EU | FR | SPORTS »,
 * « SRS | ARABIC [EN] », « AM | USA | NBC »…). Fichier sans dépendance :
 * utilisé par la copie du catalogue (lib/catalog.ts) et par la page.
 */

export interface CatalogCountry {
  code: string;
  label: string;
  flag: string;
  /** mots ou segments de catégorie qui désignent ce pays (en majuscules) */
  tokens: string[];
}

export const CATALOG_COUNTRIES: CatalogCountry[] = [
  { code: "FR", label: "France", flag: "🇫🇷", tokens: ["FR", "FRANCE", "FRENCH", "FRANCAIS", "FRANÇAIS", "VF", "VOSTFR"] },
  { code: "BE", label: "Belgique", flag: "🇧🇪", tokens: ["BE", "BELGIUM", "BELGIQUE"] },
  { code: "CH", label: "Suisse", flag: "🇨🇭", tokens: ["CH", "SWISS", "SWITZERLAND", "SUISSE"] },
  { code: "CA", label: "Canada / Québec", flag: "🇨🇦", tokens: ["CA", "CANADA", "QUEBEC", "QC"] },
  { code: "EN", label: "Anglais / UK", flag: "🇬🇧", tokens: ["EN", "UK", "GB", "ENGLISH", "IRELAND", "IE"] },
  { code: "US", label: "États-Unis", flag: "🇺🇸", tokens: ["USA", "US"] },
  { code: "AR", label: "Arabe", flag: "🌙", tokens: ["AR", "ARABIC", "ARAB", "ARABE", "MAGHREB", "MOROCCO", "MAROC", "ALGERIA", "TUNISIA", "EGYPT", "KSA", "GULF"] },
  { code: "DE", label: "Allemagne", flag: "🇩🇪", tokens: ["DE", "DEUTSCH", "GERMAN", "GERMANY", "AT", "AUSTRIA"] },
  { code: "IT", label: "Italie", flag: "🇮🇹", tokens: ["IT", "ITALY", "ITALIAN", "ITALIA"] },
  { code: "ES", label: "Espagne", flag: "🇪🇸", tokens: ["ES", "SPANISH", "SPAIN", "ESPANA"] },
  { code: "LATAM", label: "Amérique latine", flag: "🌎", tokens: ["LATINO", "LATAM", "LATIN", "MEXICO", "MX", "ARGENTINA", "COLOMBIA"] },
  { code: "PT", label: "Portugal", flag: "🇵🇹", tokens: ["PT", "PORTUGAL", "PORTUGUESE"] },
  { code: "BR", label: "Brésil", flag: "🇧🇷", tokens: ["BR", "BRAZIL", "BRASIL"] },
  { code: "TR", label: "Turquie", flag: "🇹🇷", tokens: ["TR", "TURKISH", "TURKEY", "TURKIYE"] },
  { code: "NL", label: "Pays-Bas", flag: "🇳🇱", tokens: ["NL", "NETHERLAND", "NETHERLANDS", "DUTCH", "HOLLAND"] },
  { code: "PL", label: "Pologne", flag: "🇵🇱", tokens: ["PL", "POLISH", "POLAND"] },
  { code: "RO", label: "Roumanie", flag: "🇷🇴", tokens: ["RO", "ROMANIA", "ROMANIAN"] },
  { code: "RU", label: "Russie / Ukraine", flag: "🇷🇺", tokens: ["RU", "RUSSIA", "RUSSIAN", "UA", "UKRAINE"] },
  { code: "GR", label: "Grèce", flag: "🇬🇷", tokens: ["GR", "GREECE", "GREEK"] },
  { code: "BG", label: "Bulgarie", flag: "🇧🇬", tokens: ["BG", "BULGARIA", "BULGARIAN"] },
  { code: "AL", label: "Albanie", flag: "🇦🇱", tokens: ["ALB", "ALBANIA", "ALBANIAN"] },
  { code: "EXYU", label: "Balkans (ex-Yougoslavie)", flag: "🇷🇸", tokens: ["EXYU", "EX-YU", "YU", "SERBIA", "CROATIA", "BOSNIA"] },
  { code: "NORDIC", label: "Pays nordiques", flag: "🇸🇪", tokens: ["SC", "NORDIC", "SWEDEN", "SE", "DENMARK", "DK", "NORWAY", "NO", "FINLAND", "FI"] },
  { code: "FA", label: "Persan", flag: "🇮🇷", tokens: ["PERSIAN", "FARSI", "IRAN", "AFGHAN"] },
  { code: "KU", label: "Kurde", flag: "☀️", tokens: ["KURDISH", "KURD", "KURDISTAN"] },
  { code: "IN", label: "Inde", flag: "🇮🇳", tokens: ["IN", "INDIA", "INDIAN", "HINDI", "TAMIL", "TELUGU", "MALAYALAM", "PUNJABI", "BANGLA", "SOUTH INDIAN"] },
  { code: "PK", label: "Pakistan", flag: "🇵🇰", tokens: ["PK", "PAKISTAN", "URDU"] },
  { code: "CN", label: "Chine", flag: "🇨🇳", tokens: ["CHINA", "CHINESE", "CN"] },
  { code: "JP", label: "Japon", flag: "🇯🇵", tokens: ["JAPAN", "JAPANESE", "JP"] },
  { code: "KR", label: "Corée", flag: "🇰🇷", tokens: ["KOREA", "KOREAN", "KR"] },
  { code: "ASIA", label: "Asie du Sud-Est", flag: "🌏", tokens: ["INDONESIA", "MALAYSIA", "PHILIPPINES", "THAILAND", "VIETNAM", "ASIA"] },
  { code: "AF", label: "Afrique", flag: "🌍", tokens: ["AFRICA", "AFRIQUE", "AFRICAN", "NIGERIA", "SENEGAL", "CAMEROON", "CAMEROUN", "GHANA", "KENYA"] },
  { code: "MULTI", label: "Multilingue", flag: "🌐", tokens: ["MULTI", "MULTI-LANG", "MULTILANG", "MULTI LANG"] },
];

/** Préfixes de région / de type à ignorer (« EU | FR | … », « VOD | … »). */
const SKIP = new Set(["EU", "AM", "AS", "ME", "OC", "VIP", "VOD", "SRS", "SERIES", "MOVIES", "4K", "HD", "FHD", "UHD"]);

const BY_TOKEN = new Map<string, string>();
for (const c of CATALOG_COUNTRIES) for (const t of c.tokens) BY_TOKEN.set(t, c.code);

/**
 * Code pays d'une catégorie, ou "" si aucun pays n'est reconnu.
 * On parcourt les segments dans l'ordre (le pays vient en général juste
 * après le préfixe), puis les mots de chaque segment.
 */
export function countryOfCategory(category: string): string {
  const upper = category.toUpperCase().normalize("NFC");
  if (/MULTI[\s-]?LANG/.test(upper)) return "MULTI";
  const segments = upper.split(/[|[\]()]+/).map((s) => s.trim()).filter(Boolean);
  for (const seg of segments) {
    if (SKIP.has(seg)) continue;
    const whole = BY_TOKEN.get(seg);
    if (whole) return whole;
    // « FR - LATEST MOVIES », « SOUTH INDIAN », « BULGARIAN MOVIES » : mots du segment.
    const head = seg.split(/\s+-\s+/)[0].trim();
    if (BY_TOKEN.has(head)) return BY_TOKEN.get(head)!;
    for (const w of head.split(/[\s/]+/)) {
      if (!SKIP.has(w) && BY_TOKEN.has(w)) return BY_TOKEN.get(w)!;
    }
  }
  return "";
}

export function countryInfo(code: string): CatalogCountry | undefined {
  return CATALOG_COUNTRIES.find((c) => c.code === code);
}
