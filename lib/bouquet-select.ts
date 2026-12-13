import "server-only";
import { getPackageBouquets, type BouquetKind, type PackageBouquets } from "@/lib/goldenott";
import type { ContentPrefs } from "@/lib/content-prefs";

/**
 * Vérification et application des bouquets choisis par le client
 * (lib/content-prefs.ts) face au catalogue réel du forfait GoldenOTT.
 */

const KINDS: BouquetKind[] = ["live", "vod", "series"];

/** Ordre « tout le catalogue » : tous les sous-bouquets dans l'ordre du forfait. */
function defaultOrder(catalog: PackageBouquets): number[] {
  return KINDS.flatMap((k) => catalog[k].flatMap((g) => g.childs.map((c) => c.id)));
}

/**
 * Valide les ID envoyés par le formulaire : seuls ceux du forfait sont
 * gardés, dans l'ordre du client. Renvoie null si le client a tout gardé
 * dans l'ordre d'origine (rien à restreindre) ou n'a rien envoyé.
 */
export function prefsFromSelection(catalog: PackageBouquets, ids: number[]): ContentPrefs | null {
  const known = new Map<number, string>();
  for (const k of KINDS) for (const g of catalog[k]) for (const c of g.childs) known.set(c.id, g.name);
  const bouquets = ids.filter((id) => known.has(id));
  if (bouquets.length === 0) return null;

  const all = defaultOrder(catalog);
  if (bouquets.length === all.length && bouquets.every((id, i) => id === all[i])) return null;

  const groups: string[] = [];
  for (const id of bouquets) {
    const name = known.get(id)!;
    if (!groups.includes(name)) groups.push(name);
  }
  return { bouquets, groups };
}

/** Le client a-t-il coché au moins un bouquet adulte (18+) du forfait ? */
export function pickedHasAdult(catalog: PackageBouquets, ids: number[]): boolean {
  const picked = new Set(ids);
  return KINDS.some((k) =>
    catalog[k].some((g) => g.childs.some((c) => picked.has(c.id) && (c.adult || g.adult))),
  );
}

/**
 * Bouquets à envoyer à la création de la ligne : ceux du client encore
 * présents dans le forfait, sans les adultes si la ligne n'est pas adulte
 * (GoldenOTT les refuserait). null = tout le catalogue.
 */
export async function bouquetIdsForOrder(
  packageId: number,
  prefs: ContentPrefs | null,
  isAdult: boolean,
): Promise<number[] | null> {
  if (!prefs || prefs.bouquets.length === 0) return null;
  const catalog = await getPackageBouquets(packageId);
  const allowed = new Set<number>();
  for (const k of KINDS) {
    for (const g of catalog[k]) {
      if (g.adult && !isAdult) continue;
      for (const c of g.childs) if (isAdult || !c.adult) allowed.add(c.id);
    }
  }
  const ids = prefs.bouquets.filter((id) => allowed.has(id));
  return ids.length > 0 ? ids : null;
}
