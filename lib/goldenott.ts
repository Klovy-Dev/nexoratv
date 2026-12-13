import "server-only";

/**
 * Client de l'API revendeur GoldenOTT (https://goldenott.net/api).
 *
 * Toutes les routes exigent l'en-tête `X-API-Key` : le token de ton compte
 * revendeur, défini dans la variable d'environnement GOLDENOTT_API_KEY.
 * Cette clé ne quitte JAMAIS le serveur (module `server-only`).
 *
 * Trois types d'abonnement existent côté GoldenOTT ; on les désigne ici par
 * un « kind » unique :
 *   - "line" : ligne M3U (identifiant + mot de passe)      → /v1/lines
 *   - "mag"  : boîtier MAG / Stalker (adresse MAC)          → /v1/mags
 *   - "code" : code d'activation (à saisir dans une appli)  → /v1/active-codes
 */

export type GoldenottKind = "line" | "mag" | "code";

const KIND_PATH: Record<GoldenottKind, string> = {
  line: "lines",
  mag: "mags",
  code: "active-codes",
};

export const KIND_LABEL: Record<GoldenottKind, string> = {
  line: "Ligne M3U",
  mag: "Boîtier MAG",
  code: "Code d'activation",
};

/**
 * Reconstruit l'URL de playlist M3U d'une ligne à partir du lien serveur
 * (dns_link / server_url) et des identifiants — format Xtream standard
 * exposé par GoldenOTT. Uniquement valable pour les abonnements "line".
 */
export function lineM3uUrl(
  serverUrl: string,
  username: string,
  password: string,
): string | null {
  if (!serverUrl || !username || !password) return null;
  const base = serverUrl.replace(/\/+$/, "");
  return `${base}/get.php?username=${encodeURIComponent(username)}&password=${encodeURIComponent(password)}&type=m3u_plus&output=ts`;
}

/* ------------------------------------------------------------------ */
/*  Configuration                                                      */
/* ------------------------------------------------------------------ */

function baseUrl(): string {
  return (process.env.GOLDENOTT_API_URL ?? "https://goldenott.net/api").replace(
    /\/+$/,
    "",
  );
}

/**
 * Site de dev (déploiement Vercel « Preview ») : seuls les essais gratuits
 * sont créés sur le vrai panel. Les lignes payantes, prolongations et
 * remboursements sont simulés (aucun crédit consommé) ; un abonnement
 * simulé a un ID GoldenOTT négatif.
 */
export const IS_DEV_SITE = process.env.VERCEL_ENV === "preview";

function devFakeId(): number {
  return -Math.floor(100_000 + Math.random() * 900_000_000);
}

function devExpiry(days: number | null | undefined): string {
  const d = new Date(Date.now() + Math.max(1, Math.round(days ?? 30)) * 86_400_000);
  return d.toISOString().slice(0, 10);
}

async function devPackage(packageId: number): Promise<GoldenottPackage | undefined> {
  return (await listPackages()).find((p) => p.id === packageId);
}

/** true si la clé API est configurée. À utiliser pour masquer l'UI sinon. */
export function goldenottConfigured(): boolean {
  return Boolean(process.env.GOLDENOTT_API_KEY);
}

/* ------------------------------------------------------------------ */
/*  Erreur typée                                                       */
/* ------------------------------------------------------------------ */

export class GoldenottError extends Error {
  status: number;
  /** Détail des erreurs de validation renvoyé par l'API (clé → messages). */
  fields: Record<string, string[]>;

  constructor(message: string, status = 0, fields: Record<string, string[]> = {}) {
    super(message);
    this.name = "GoldenottError";
    this.status = status;
    this.fields = fields;
  }

  /** Liste plate de tous les messages, pratique pour l'affichage. */
  get allMessages(): string[] {
    const flat = Object.values(this.fields).flat();
    return flat.length > 0 ? flat : [this.message];
  }
}

/* ------------------------------------------------------------------ */
/*  Appel bas niveau                                                   */
/* ------------------------------------------------------------------ */

interface ApiEnvelope {
  success?: boolean;
  message?: string;
  errors?: Record<string, string[]>;
  [key: string]: unknown;
}

/** GoldenOTT est le tag de cache commun : `revalidateTag("goldenott")` après mutation. */
export const GOLDENOTT_TAG = "goldenott";

async function call<T = ApiEnvelope>(
  path: string,
  init: RequestInit & { method: string },
  /** secondes de mise en cache pour les lectures (catalogue). 0/undefined = pas de cache. */
  revalidate?: number,
): Promise<T> {
  const apiKey = process.env.GOLDENOTT_API_KEY;
  if (!apiKey) {
    throw new GoldenottError(
      "GOLDENOTT_API_KEY absente : l'intégration GoldenOTT n'est pas configurée.",
    );
  }

  let res: Response;
  try {
    res = await fetch(`${baseUrl()}${path}`, {
      ...init,
      headers: {
        "X-API-Key": apiKey,
        Accept: "application/json",
        ...(init.body ? { "Content-Type": "application/json" } : {}),
        ...init.headers,
      },
      ...(revalidate
        ? { next: { revalidate, tags: [GOLDENOTT_TAG] } }
        : { cache: "no-store" as const }),
      signal: AbortSignal.timeout(20_000),
    });
  } catch (err) {
    const reason = err instanceof Error ? err.message : "erreur réseau";
    throw new GoldenottError(`GoldenOTT injoignable (${reason}).`);
  }

  const text = await res.text();
  let body: ApiEnvelope = {};
  if (text) {
    try {
      body = JSON.parse(text) as ApiEnvelope;
    } catch {
      body = { message: text.slice(0, 300) };
    }
  }

  if (!res.ok || body.success === false) {
    const msg =
      body.message ||
      {
        401: "Clé API GoldenOTT invalide ou absente.",
        403: "Ton compte revendeur GoldenOTT n'a pas la permission pour cette action.",
        404: "Ressource introuvable côté GoldenOTT.",
        422: "Données refusées par GoldenOTT.",
        429: "Trop de requêtes vers GoldenOTT, réessaie dans un instant.",
      }[res.status] ||
      `Erreur GoldenOTT (HTTP ${res.status}).`;
    throw new GoldenottError(msg, res.status, body.errors ?? {});
  }

  return body as T;
}

/* ------------------------------------------------------------------ */
/*  Compte revendeur                                                   */
/* ------------------------------------------------------------------ */

export interface GoldenottProfile {
  username: string;
  credit: number;
  role: string;
  lastLogin: string | null;
}

export async function getProfile(): Promise<GoldenottProfile> {
  const r = await call<{
    data: {
      username: string;
      credit: number | string;
      role: string;
      last_login: string | null;
    };
  }>("/v1/account/profile", { method: "GET" }, 30);

  return {
    username: r.data.username,
    credit: num(r.data.credit) ?? 0,
    role: r.data.role,
    lastLogin: r.data.last_login ?? null,
  };
}

export interface GoldenottTemplate {
  id: number;
  name: string;
  country_code: string;
  has_adult: boolean;
  scope: "global" | "parent" | "own";
}

export async function listTemplates(): Promise<GoldenottTemplate[]> {
  const r = await call<{
    data: {
      global?: Omit<GoldenottTemplate, "scope">[];
      parent_templates?: Omit<GoldenottTemplate, "scope">[];
      own?: Omit<GoldenottTemplate, "scope">[];
    };
  }>("/v1/account/templates", { method: "GET" }, 600);

  const d = r.data ?? {};
  return [
    ...(d.own ?? []).map((t) => ({ ...t, scope: "own" as const })),
    ...(d.parent_templates ?? []).map((t) => ({ ...t, scope: "parent" as const })),
    ...(d.global ?? []).map((t) => ({ ...t, scope: "global" as const })),
  ];
}

/* ------------------------------------------------------------------ */
/*  Packages (forfaits)                                                */
/* ------------------------------------------------------------------ */

/* ------------------------------------------------------------------ */
/*  Domaines DNS                                                       */
/* ------------------------------------------------------------------ */

export interface GoldenottDomain {
  id: number;
  domain: string;
  forBypass: boolean;
  forTv: boolean;
  isDefault: boolean;
  global: boolean;
  heritable: boolean;
}

function mapDomain(d: Record<string, unknown>): GoldenottDomain {
  return {
    id: Number(d.id),
    domain: String(d.domain ?? ""),
    forBypass: bool(d.for_bypass),
    forTv: bool(d.for_tv),
    isDefault: bool(d.is_default),
    global: bool(d.global),
    heritable: bool(d.heritable),
  };
}

/**
 * Tous les domaines accessibles. L'API renvoie par défaut les domaines
 * « normaux » ; les domaines bypass ne sortent qu'avec ?bypass=true — on
 * fait donc les deux appels et on fusionne.
 */
export async function listDomains(): Promise<GoldenottDomain[]> {
  const [normal, bypass] = await Promise.all([
    call<{ data: Record<string, unknown>[] }>(
      "/v1/account/domains",
      { method: "GET" },
      600,
    ),
    call<{ data: Record<string, unknown>[] }>(
      "/v1/account/domains?bypass=true",
      { method: "GET" },
      600,
    ).catch(() => ({ data: [] as Record<string, unknown>[] })),
  ]);

  const byId = new Map<number, GoldenottDomain>();
  for (const d of [...(normal.data ?? []), ...(bypass.data ?? [])]) {
    const dom = mapDomain(d);
    if (dom.id) byId.set(dom.id, dom);
  }
  return [...byId.values()].sort(
    (a, b) => Number(b.isDefault) - Number(a.isDefault) || a.domain.localeCompare(b.domain),
  );
}

export interface GoldenottPackage {
  id: number;
  name: string;
  /** coût en crédits revendeur d'une souscription/prolongation */
  credits: number | null;
  /** ex. « 1 an », « 6 mois », « 24 heures » */
  durationLabel: string | null;
  /** durée approximative en jours (mois = 30 j, an = 365 j) — pour comparer les forfaits entre eux */
  durationDays: number | null;
  maxConnections: number | null;
  isTrial: boolean;
  isPaidTrial: boolean;
  hasAdult: boolean;
}

const DURATION_FR: Record<string, [string, string]> = {
  hours: ["heure", "heures"],
  days: ["jour", "jours"],
  weeks: ["semaine", "semaines"],
  months: ["mois", "mois"],
  years: ["an", "ans"],
};

function durationLabel(n: unknown, unit: unknown): string | null {
  const count = num(n);
  const key = typeof unit === "string" ? unit : "";
  if (!count || !DURATION_FR[key]) return null;
  const [one, many] = DURATION_FR[key];
  return `${count} ${count > 1 ? many : one}`;
}

const DURATION_UNIT_DAYS: Record<string, number> = {
  hours: 1 / 24,
  days: 1,
  weeks: 7,
  months: 30,
  years: 365,
};

function durationDays(n: unknown, unit: unknown): number | null {
  const count = num(n);
  const key = typeof unit === "string" ? unit : "";
  if (!count || !DURATION_UNIT_DAYS[key]) return null;
  return count * DURATION_UNIT_DAYS[key];
}

/** Récupère TOUS les packages accessibles (pagine automatiquement). */
export async function listPackages(): Promise<GoldenottPackage[]> {
  const out: GoldenottPackage[] = [];
  let page = 1;
  // Garde-fou : 20 pages max.
  for (let i = 0; i < 20; i++) {
    const r = await call<{
      packages: {
        data: Record<string, unknown>[];
        current_page: number;
        last_page: number;
      };
    }>(
      `/v1/packages?per_page=100&page=${page}&sort_by=package_name&sort_order=asc`,
      { method: "GET" },
      600,
    );

    const pk = r.packages;
    for (const p of pk?.data ?? []) {
      const isTrial = bool(p.is_trial);
      out.push({
        id: Number(p.id),
        name: String(p.package_name ?? `Package #${p.id}`),
        credits: isTrial ? num(p.trial_credits) : num(p.official_credits),
        durationLabel: isTrial
          ? durationLabel(p.trial_duration, p.trial_duration_in)
          : durationLabel(p.official_duration, p.official_duration_in),
        durationDays: isTrial
          ? durationDays(p.trial_duration, p.trial_duration_in)
          : durationDays(p.official_duration, p.official_duration_in),
        maxConnections: num(p.max_connections),
        isTrial,
        isPaidTrial: bool(p.is_paid_trial),
        hasAdult: bool(p.has_adult),
      });
    }
    if (!pk || pk.current_page >= pk.last_page) break;
    page++;
  }

  // Tri par coût croissant (essais gratuits d'abord), fait côté client car
  // l'API n'accepte que sort_by=package_name.
  return out.sort((a, b) => (a.credits ?? 0) - (b.credits ?? 0));
}

/* ------------------------------------------------------------------ */
/*  Création d'un abonnement                                           */
/* ------------------------------------------------------------------ */

/* ------------------------------------------------------------------ */
/*  Bouquets d'un forfait                                              */
/* ------------------------------------------------------------------ */

export interface BouquetChild {
  id: number;
  name: string;
  adult: boolean;
}

export interface BouquetGroup {
  id: number;
  name: string;
  adult: boolean;
  childs: BouquetChild[];
}

export type BouquetKind = "live" | "vod" | "series";

export type PackageBouquets = Record<BouquetKind, BouquetGroup[]>;

function mapGroups(list: unknown): BouquetGroup[] {
  if (!Array.isArray(list)) return [];
  return list.map((g: Record<string, unknown>) => ({
    id: Number(g.id),
    name: String(g.bouquet_name ?? ""),
    adult: bool(g.adult),
    childs: (Array.isArray(g.childs) ? g.childs : []).map((c: Record<string, unknown>) => ({
      id: Number(c.id),
      name: String(c.bouquet_name ?? ""),
      adult: bool(c.adult),
    })),
  }));
}

/**
 * Bouquets qu'un abonnement de ce forfait peut recevoir (adultes compris),
 * en groupes { id, name, childs[] } pour les chaînes (live), films (vod) et
 * séries. Les lignes stockent les ID des enfants (childs[].id).
 * Mis en cache 1 h : l'API limite cet appel à 10 / min.
 */
export async function getPackageBouquets(packageId: number): Promise<PackageBouquets> {
  const r = await call<{ data?: { bouquets?: Record<string, unknown> } }>(
    `/v1/packages/${packageId}/bouquets?is_adult=true`,
    { method: "GET" },
    3600,
  );
  const b = r.data?.bouquets ?? {};
  return { live: mapGroups(b.live), vod: mapGroups(b.vod), series: mapGroups(b.series) };
}

/**
 * Remplace les bouquets d'une ligne / d'un boîtier existant (PUT …/bouquets),
 * dans l'ordre donné. Concurrence optimiste : on lit d'abord la version
 * (en-tête ETag ou champ bouquets_version) puis on l'envoie en If-Match ;
 * sur 412 (version périmée) on relit et on réessaie une fois.
 * Site de dev : simulé (la base de dev contient de vraies lignes clients).
 */
export async function updateSubscriptionBouquets(
  kind: GoldenottKind,
  remoteId: number | string,
  bouquetIds: number[],
): Promise<void> {
  if (IS_DEV_SITE) return;
  const apiKey = process.env.GOLDENOTT_API_KEY;
  if (!apiKey) throw new GoldenottError("GOLDENOTT_API_KEY absente.");
  const url = `${baseUrl()}/v1/${KIND_PATH[kind]}/${remoteId}/bouquets`;
  const headers = { "X-API-Key": apiKey, Accept: "application/json" };

  const readVersion = async (): Promise<string | null> => {
    try {
      const res = await fetch(url, { headers, cache: "no-store", signal: AbortSignal.timeout(15_000) });
      if (!res.ok) return null;
      const etag = res.headers.get("etag");
      const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
      const d = (body.data ?? body) as Record<string, unknown>;
      const v = d.bouquets_version ?? (d.subscription as Record<string, unknown> | undefined)?.bouquets_version;
      return v != null ? String(v) : etag ? etag.replace(/^W\//, "").replace(/"/g, "") : null;
    } catch {
      return null;
    }
  };

  for (let attempt = 0; attempt < 2; attempt++) {
    const version = await readVersion();
    const res = await fetch(url, {
      method: "PUT",
      headers: {
        ...headers,
        "Content-Type": "application/json",
        ...(version ? { "If-Match": `"${version}"` } : {}),
      },
      body: JSON.stringify({ bouquet_ids: bouquetIds }),
      cache: "no-store",
      signal: AbortSignal.timeout(20_000),
    });
    if (res.status === 412 && attempt === 0) continue;
    const body = (await res.json().catch(() => ({}))) as ApiEnvelope;
    if (!res.ok || body.success === false) {
      throw new GoldenottError(
        body.message || `Mise à jour des bouquets refusée (HTTP ${res.status}).`,
        res.status,
        body.errors ?? {},
      );
    }
    return;
  }
  throw new GoldenottError("Bouquets modifiés entre-temps sur le panel, réessayez.", 412);
}

export interface CreateInput {
  packageId: number;
  templateId?: number | null;
  /** bouquets précis (ID enfants) ; prioritaire sur templateId quand fourni */
  bouquetIds?: number[] | null;
  /** domaine DNS à assigner (lignes M3U et boîtiers MAG uniquement) */
  dnsDomainId?: number | null;
  isAdult?: boolean;
  notes?: string | null;
  /** line uniquement */
  username?: string;
  password?: string;
  maxConnections?: number | null;
  /** mag uniquement */
  mac?: string;
}

export interface CreatedSubscription {
  /** ID de l'abonnement côté GoldenOTT (sert pour extend / refund / sync). */
  id: number;
  /** ISO court AAAA-MM-JJ. */
  expiresAt: string | null;
  /** line / code activé */
  username: string | null;
  password: string | null;
  /** code uniquement */
  code: string | null;
  /** mag uniquement */
  mac: string | null;
  maxConnections: number | null;
  creditsUsed: number | null;
  remainingCredit: number | null;
  /** lien de mise à jour des bouquets (QR), valable 24 h */
  qrUrl: string | null;
}

function toDate(value: unknown): string | null {
  if (!value || typeof value !== "string") return null;
  // Les essais non activés renvoient "Waiting" au lieu d'une date.
  const m = value.match(/^(\d{4}-\d{2}-\d{2})/);
  return m ? m[1] : null;
}

/** L'API renvoie parfois les nombres sous forme de chaîne ("4.60"). */
function num(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value === "string" && value.trim() !== "") {
    const n = Number(value);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

/** L'API renvoie les booléens tantôt en true/false, tantôt en 1/0. */
function bool(value: unknown): boolean {
  return value === true || value === 1 || value === "1";
}

export async function createSubscription(
  kind: GoldenottKind,
  input: CreateInput,
): Promise<CreatedSubscription> {
  if (IS_DEV_SITE) {
    const pkg = await devPackage(input.packageId);
    if (!pkg?.isTrial || pkg.isPaidTrial) {
      const rand = Math.random().toString(36).slice(2, 8);
      return {
        id: devFakeId(),
        expiresAt: devExpiry(pkg?.durationDays),
        username: kind === "mag" ? null : (input.username ?? `dev${rand}`),
        password: kind === "mag" ? null : (input.password ?? rand),
        code: kind === "code" ? `DEV${rand.toUpperCase()}` : null,
        mac: input.mac ?? null,
        maxConnections: input.maxConnections ?? 1,
        creditsUsed: 0,
        remainingCredit: null,
        qrUrl: null,
      };
    }
  }

  const body: Record<string, unknown> = { package_id: input.packageId };
  if (input.bouquetIds && input.bouquetIds.length > 0 && kind !== "code") {
    body.bouquet_ids = input.bouquetIds;
  } else if (input.templateId) {
    body.template_id = input.templateId;
  }
  if (input.isAdult) body.is_adult = true;
  if (input.notes) body.notes = input.notes.slice(0, 1000);

  if (kind === "line") {
    body.username = input.username;
    body.password = input.password;
    if (input.maxConnections) body.max_connections = input.maxConnections;
    if (input.dnsDomainId) body.dns_domain_id = input.dnsDomainId;
  } else if (kind === "mag") {
    body.mac = input.mac;
    if (input.dnsDomainId) body.dns_domain_id = input.dnsDomainId;
  }

  const r = await call<{
    data: Record<string, unknown> | Record<string, unknown>[];
    package?: { credits_used?: number };
    account?: { remaining_credit?: number };
    qr?: { url?: string } | null;
  }>(`/v1/${KIND_PATH[kind]}`, {
    method: "POST",
    body: JSON.stringify(body),
  });

  // /v1/lines renvoie data sous forme de tableau, les autres sous forme d'objet.
  const d = (Array.isArray(r.data) ? r.data[0] : r.data) ?? {};

  return {
    id: Number(d.id),
    expiresAt: toDate(d.exp_date ?? d.expires_at),
    username: (d.username as string) ?? null,
    password: (d.password as string) ?? null,
    code: (d.code as string) ?? null,
    mac: (d.mac as string) ?? input.mac ?? null,
    maxConnections: num(d.max_connections),
    creditsUsed: num(r.package?.credits_used),
    remainingCredit: num(r.account?.remaining_credit),
    qrUrl: r.qr?.url ?? null,
  };
}

/* ------------------------------------------------------------------ */
/*  Consultation d'un abonnement (sync)                                */
/* ------------------------------------------------------------------ */

export interface RemoteSubscription {
  id: number;
  expiresAt: string | null;
  username: string | null;
  password: string | null;
  mac: string | null;
  code: string | null;
  dnsLink: string | null;
  /** état lisible : Active / Expired / Banned / Disabled… (line) */
  status: string | null;
  /** 1 = actif, 0 = désactivé (mag) */
  enabled: number | null;
  packageName: string | null;
  isUsed: boolean | null;
  /** forfait actuellement actif côté GoldenOTT est-il un essai ? null = information absente de la réponse. */
  isTrial: boolean | null;
}

export async function getSubscription(
  kind: GoldenottKind,
  remoteId: number | string,
): Promise<RemoteSubscription> {
  if (IS_DEV_SITE && Number(remoteId) < 0) {
    throw new GoldenottError("Abonnement simulé du site de dev : rien à synchroniser.", 404);
  }
  const r = await call<{ data: Record<string, unknown> }>(
    `/v1/${KIND_PATH[kind]}/${remoteId}`,
    { method: "GET" },
  );
  const d = r.data ?? {};
  const pkg = d.package as { package_name?: string; name?: string } | undefined;

  return {
    id: Number(d.id),
    expiresAt: toDate(d.exp_date ?? d.expires_at),
    username: (d.username as string) ?? null,
    password: (d.password as string) ?? null,
    mac: (d.mac as string) ?? null,
    code: (d.code as string) ?? null,
    dnsLink: (d.dns_link as string) ?? null,
    status: (d.status as string) ?? null,
    enabled:
      typeof d.enabled === "number"
        ? d.enabled
        : typeof d.admin_enabled === "number"
          ? (d.admin_enabled as number)
          : null,
    packageName: pkg?.package_name ?? pkg?.name ?? null,
    isUsed: "is_used" in d ? bool(d.is_used) : null,
    isTrial: "is_trial" in d ? bool(d.is_trial) : null,
  };
}

/* ------------------------------------------------------------------ */
/*  Liste des abonnements du compte revendeur                          */
/* ------------------------------------------------------------------ */

export interface RemoteSubscriptionRef {
  id: number;
  username: string | null;
  mac: string | null;
  code: string | null;
}

/**
 * Tous les abonnements d'un type (l'API ne filtre pas par identifiant :
 * on parcourt les pages). Sert à retrouver l'ID GoldenOTT d'une fiche
 * saisie à la main.
 */
export async function listRemoteSubscriptions(
  kind: GoldenottKind,
): Promise<RemoteSubscriptionRef[]> {
  const out: RemoteSubscriptionRef[] = [];
  // Garde-fou : 50 pages de 100 max.
  for (let page = 1; page <= 50; page++) {
    const r = await call<{
      data?: Record<string, unknown>[];
      pagination?: { current_page?: number; last_page?: number };
    }>(`/v1/${KIND_PATH[kind]}?per_page=100&page=${page}`, { method: "GET" });

    for (const d of r.data ?? []) {
      out.push({
        id: Number(d.id),
        username: (d.username as string) ?? null,
        mac: (d.mac as string) ?? null,
        code: (d.code as string) ?? null,
      });
    }
    const last = r.pagination?.last_page ?? page;
    if ((r.data ?? []).length === 0 || page >= last) break;
  }
  return out;
}

/* ------------------------------------------------------------------ */
/*  Prolongation                                                       */
/* ------------------------------------------------------------------ */

export interface ExtendResult {
  expiresAt: string | null;
  creditsUsed: number | null;
  remainingCredit: number | null;
}

export async function extendSubscription(
  kind: GoldenottKind,
  remoteId: number | string,
  packageId: number,
): Promise<ExtendResult> {
  if (IS_DEV_SITE) {
    const pkg = await devPackage(packageId);
    return { expiresAt: devExpiry(pkg?.durationDays), creditsUsed: 0, remainingCredit: null };
  }
  const r = await call<{
    data?: { exp_date?: string };
    package?: { credits_used?: number };
    account?: { remaining_credit?: number };
  }>(`/v1/${KIND_PATH[kind]}/${remoteId}/extend`, {
    method: "POST",
    body: JSON.stringify({ package_id: packageId }),
  });

  return {
    expiresAt: toDate(r.data?.exp_date),
    creditsUsed: num(r.package?.credits_used),
    remainingCredit: num(r.account?.remaining_credit),
  };
}

/* ------------------------------------------------------------------ */
/*  Remboursement                                                      */
/* ------------------------------------------------------------------ */

export interface RefundResult {
  message: string;
  remainingCredit: number | null;
}

export async function refundSubscription(
  kind: GoldenottKind,
  remoteId: number | string,
  massRefund = false,
): Promise<RefundResult> {
  if (IS_DEV_SITE) {
    return { message: "Remboursement simulé (site de dev).", remainingCredit: null };
  }
  const r = await call<{
    message?: string;
    account?: { remaining_credit?: number };
    data?: { remaining_credit?: number };
  }>(`/v1/${KIND_PATH[kind]}/${remoteId}/refund`, {
    method: "POST",
    body: JSON.stringify({ mass_refund: massRefund }),
  });

  return {
    message: r.message ?? "Remboursement effectué.",
    remainingCredit: num(r.account?.remaining_credit ?? r.data?.remaining_credit),
  };
}
