/**
 * Choix du contenu à la commande (hors essai 24 h) : langues / régions
 * souhaitées pour les chaînes TV, les films et les séries.
 *
 * Liste vide = tout le catalogue. Enregistré sur la commande
 * (iptv_orders.content_prefs), affiché dans l'admin et envoyé dans la note
 * de la ligne GoldenOTT. Si seul le français est choisi partout, le
 * provisioning applique le template « French » (comme want_french).
 */

/**
 * Pays / langues proposables. Le menu client n'affiche que ceux qui ont au
 * moins un groupe de bouquets classé dans /admin/bouquets (sinon les 9
 * premiers, tant que rien n'est classé). Ordre = ordre d'affichage.
 */
export const CONTENT_LANGS = [
  { id: "fr", label: "Français", flag: "🇫🇷", hint: "France" },
  { id: "be", label: "Belgique", flag: "🇧🇪", hint: "Belgique" },
  { id: "ch", label: "Suisse", flag: "🇨🇭", hint: "Suisse" },
  { id: "qc", label: "Québec / Canada", flag: "🇨🇦", hint: "Québec, Canada" },
  { id: "en", label: "Anglais", flag: "🇬🇧", hint: "Royaume-Uni, Irlande" },
  { id: "us", label: "États-Unis", flag: "🇺🇸", hint: "États-Unis" },
  { id: "ar", label: "Arabe & Maghreb", flag: "🌙", hint: "Moyen-Orient, Golfe, Maghreb" },
  { id: "ma", label: "Maroc", flag: "🇲🇦", hint: "Maroc" },
  { id: "dz", label: "Algérie", flag: "🇩🇿", hint: "Algérie" },
  { id: "tn", label: "Tunisie", flag: "🇹🇳", hint: "Tunisie" },
  { id: "es", label: "Espagnol", flag: "🇪🇸", hint: "Espagne" },
  { id: "latino", label: "Amérique latine", flag: "🌎", hint: "Mexique, Argentine, Colombie…" },
  { id: "pt", label: "Portugais", flag: "🇵🇹", hint: "Portugal" },
  { id: "br", label: "Brésil", flag: "🇧🇷", hint: "Brésil" },
  { id: "it", label: "Italien", flag: "🇮🇹", hint: "Italie" },
  { id: "de", label: "Allemand", flag: "🇩🇪", hint: "Allemagne, Autriche" },
  { id: "nl", label: "Néerlandais", flag: "🇳🇱", hint: "Pays-Bas, Flandre" },
  { id: "tr", label: "Turc", flag: "🇹🇷", hint: "Turquie" },
  { id: "pl", label: "Polonais", flag: "🇵🇱", hint: "Pologne" },
  { id: "ro", label: "Roumain", flag: "🇷🇴", hint: "Roumanie, Moldavie" },
  { id: "ru", label: "Russe", flag: "🇷🇺", hint: "Russie, Ukraine" },
  { id: "gr", label: "Grec", flag: "🇬🇷", hint: "Grèce, Chypre" },
  { id: "al", label: "Albanais", flag: "🇦🇱", hint: "Albanie, Kosovo" },
  { id: "exyu", label: "Balkans (ex-Yougoslavie)", flag: "🇷🇸", hint: "Serbie, Croatie, Bosnie…" },
  { id: "kurd", label: "Kurde", flag: "☀️", hint: "Kurdistan" },
  { id: "fa", label: "Persan", flag: "🇮🇷", hint: "Iran, Afghanistan" },
  { id: "in", label: "Inde", flag: "🇮🇳", hint: "Inde" },
  { id: "pk", label: "Pakistan", flag: "🇵🇰", hint: "Pakistan" },
  { id: "asia", label: "Asie", flag: "🌏", hint: "Chine, Japon, Corée, Philippines…" },
  { id: "af", label: "Afrique", flag: "🌍", hint: "Afrique de l'Ouest et centrale" },
] as const;

/** Affichés tant qu'aucun groupe de bouquets n'est classé dans l'admin. */
export const DEFAULT_LANG_IDS = ["fr", "en", "ar", "es", "pt", "it", "de", "tr", "af"] as const;

export type ContentLang = (typeof CONTENT_LANGS)[number]["id"];

export const CONTENT_KINDS = [
  { id: "live", label: "Chaînes TV", icon: "📺" },
  { id: "movies", label: "Films", icon: "🎬" },
  { id: "series", label: "Séries", icon: "🍿" },
] as const;

export type ContentKind = (typeof CONTENT_KINDS)[number]["id"];

export type ContentPrefs = Record<ContentKind, ContentLang[]>;

const VALID = new Set<string>(CONTENT_LANGS.map((l) => l.id));

function parseList(value: unknown): ContentLang[] {
  const raw = Array.isArray(value) ? value : String(value ?? "").split(",");
  const out: ContentLang[] = [];
  for (const v of raw) {
    const id = String(v).trim();
    if (VALID.has(id) && !out.includes(id as ContentLang)) out.push(id as ContentLang);
  }
  return out;
}

/** Lit les champs content_live / content_movies / content_series du formulaire. */
export function prefsFromForm(formData: FormData): ContentPrefs {
  return {
    live: parseList(formData.get("content_live")),
    movies: parseList(formData.get("content_movies")),
    series: parseList(formData.get("content_series")),
  };
}

/** Relit la colonne JSONB (tolère null et valeurs inconnues). */
export function prefsFromDb(value: unknown): ContentPrefs | null {
  if (!value || typeof value !== "object") return null;
  const v = value as Record<string, unknown>;
  return { live: parseList(v.live), movies: parseList(v.movies), series: parseList(v.series) };
}

export function isEverything(p: ContentPrefs): boolean {
  return p.live.length === 0 && p.movies.length === 0 && p.series.length === 0;
}

/** Seul le français, pour les trois types de contenu. */
export function isFrenchOnly(p: ContentPrefs): boolean {
  return CONTENT_KINDS.every(({ id }) => p[id].length === 1 && p[id][0] === "fr");
}

function langLabels(list: ContentLang[]): string {
  if (list.length === 0) return "tout";
  return list.map((id) => CONTENT_LANGS.find((l) => l.id === id)?.label ?? id).join(", ");
}

/** « Chaînes TV : Français, Anglais · Films : tout · Séries : Français » */
export function prefsSummary(p: ContentPrefs): string {
  return CONTENT_KINDS.map(({ id, label }) => `${label} : ${langLabels(p[id])}`).join(" · ");
}
