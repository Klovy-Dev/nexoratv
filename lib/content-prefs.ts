/**
 * Bouquets choisis par le client à la commande (hors essai 24 h).
 *
 * Le client voit tous les groupes de bouquets du forfait (chaînes, films,
 * séries), coche ceux qu'il veut et les met dans l'ordre souhaité. Le
 * formulaire envoie content_bouquets = liste ordonnée des ID de
 * sous-bouquets (childs[].id), que GoldenOTT applique « tels qu'envoyés,
 * dans cet ordre ». Liste vide = tout le catalogue, ordre du forfait.
 *
 * Stocké dans iptv_orders.content_prefs : { bouquets: number[], groups: string[] }.
 */

export interface ContentPrefs {
  /** ID des sous-bouquets, dans l'ordre choisi */
  bouquets: number[];
  /** noms des groupes choisis, dans l'ordre (affichage admin / note) */
  groups: string[];
}

/** Lit le champ content_bouquets (JSON : tableau d'entiers). */
export function bouquetIdsFromForm(formData: FormData): number[] {
  try {
    const raw = JSON.parse(String(formData.get("content_bouquets") ?? "[]"));
    if (!Array.isArray(raw)) return [];
    const out: number[] = [];
    for (const v of raw) {
      const n = Number(v);
      if (Number.isInteger(n) && n > 0 && !out.includes(n)) out.push(n);
      if (out.length >= 2000) break;
    }
    return out;
  } catch {
    return [];
  }
}

/** Relit la colonne JSONB (null ou ancien format → null). */
export function prefsFromDb(value: unknown): ContentPrefs | null {
  if (!value || typeof value !== "object") return null;
  const v = value as Record<string, unknown>;
  if (!Array.isArray(v.bouquets) || v.bouquets.length === 0) return null;
  return {
    bouquets: v.bouquets.map(Number).filter((n) => Number.isInteger(n) && n > 0),
    groups: Array.isArray(v.groups) ? v.groups.map(String) : [],
  };
}

/** « 12 bouquets : FRANCE, BELGIQUE, SPORT… » */
export function prefsSummary(p: ContentPrefs, max = 12): string {
  const names = p.groups.slice(0, max).join(", ") + (p.groups.length > max ? "…" : "");
  return `${p.bouquets.length} bouquet${p.bouquets.length > 1 ? "s" : ""}${names ? ` : ${names}` : ""}`;
}
