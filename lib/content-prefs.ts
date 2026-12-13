/**
 * Choix du contenu à la commande (hors essai 24 h) : langues / régions
 * souhaitées pour les chaînes TV, les films et les séries.
 *
 * Liste vide = tout le catalogue. Enregistré sur la commande
 * (iptv_orders.content_prefs), affiché dans l'admin et envoyé dans la note
 * de la ligne GoldenOTT. Si seul le français est choisi partout, le
 * provisioning applique le template « French » (comme want_french).
 */

export const CONTENT_LANGS = [
  { id: "fr", label: "Français", flag: "🇫🇷", hint: "France, Belgique, Suisse, Québec" },
  { id: "en", label: "Anglais", flag: "🇬🇧", hint: "Royaume-Uni, États-Unis" },
  { id: "ar", label: "Arabe & Maghreb", flag: "🌙", hint: "Maroc, Algérie, Tunisie, Moyen-Orient" },
  { id: "es", label: "Espagnol", flag: "🇪🇸", hint: "Espagne, Amérique latine" },
  { id: "pt", label: "Portugais", flag: "🇵🇹", hint: "Portugal, Brésil" },
  { id: "it", label: "Italien", flag: "🇮🇹", hint: "Italie" },
  { id: "de", label: "Allemand", flag: "🇩🇪", hint: "Allemagne, Autriche" },
  { id: "tr", label: "Turc", flag: "🇹🇷", hint: "Turquie" },
  { id: "af", label: "Afrique", flag: "🌍", hint: "Afrique de l'Ouest et centrale" },
] as const;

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
