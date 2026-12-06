import "server-only";
import { sql } from "@/lib/db";
import { newVoucherCode } from "@/lib/vouchers";
import { describeVoucher, type VoucherKind, type VoucherSpec } from "@/lib/voucher-format";

/**
 * Calendrier de l'avent : 24 cases, une nouvelle chaque jour à partir de la
 * date de départ (1er décembre par défaut, cf. ADVENT.startDates ; heure de
 * Paris). Chaque client ayant un abonnement actif (payant, non expiré, non
 * suspendu) les ouvre depuis l'onglet « Calendrier de l'avent » de son profil.
 * Chaque case contient un BON CADEAU nominatif (lib/vouchers.ts) :
 *   - « X mois offerts pour un abonnement de Y mois ou plus » (le client
 *     paie son abonnement, les mois offerts s'ajoutent automatiquement) ;
 *   - ou une remise (% ou €) sur un abonnement d'une durée minimale.
 * Aucun cadeau sans achat : chaque bon rapporte une commande payée.
 *
 * Contenu par défaut = ADVENT_PLAN ; chaque case est modifiable dans
 * /admin/avent (qui affiche la marge réelle de chaque bon).
 */
export const ADVENT = {
  lastDay: 24,
  /**
   * Réglages par année (dates AAAA-MM-JJ, heure de Paris). Année absente =
   * valeurs par défaut :
   *   start        : sortie de la case 1 (défaut 1er décembre) ; ensuite une
   *                  nouvelle case par jour pendant 24 jours ;
   *   openUntil    : dernier jour où les cases déjà sorties restent ouvrables
   *                  (défaut : jour de sortie de la case 24) ;
   *   vouchersUntil: fin de validité des bons (défaut : 31 janvier suivant).
   * L'onglet reste visible jusqu'à la plus tardive de ces deux dates.
   */
  seasons: {
    // Lancement en retard : cases du 7 au 30 décembre 2026, ouvrables et
    // bons valables jusqu'au 31 décembre 2027.
    2026: { start: "2026-12-07", openUntil: "2027-12-31", vouchersUntil: "2027-12-31" },
  } as Record<number, { start?: string; openUntil?: string; vouchersUntil?: string }>,
  /**
   * true : les cases des jours passés restent ouvrables (un client qui
   * découvre le calendrier le 10 peut rattraper les jours 1 à 9).
   * false : seule la case du jour s'ouvre, les jours manqués sont perdus.
   */
  allowCatchUp: true,
} as const;

export interface AdventDaySpec extends VoucherSpec {
  title: string;
  message: string;
}

const bonus = (minMonths: number, bonusMonths: number) => ({
  kind: "bonus" as const, minMonths, bonusMonths, percent: 0, amountCents: 0,
});
const pct = (percent: number, minMonths: number) => ({
  kind: "percent" as const, minMonths, bonusMonths: 0, percent, amountCents: 0,
});
const eur = (euros: number, minMonths: number) => ({
  kind: "amount" as const, minMonths, bonusMonths: 0, percent: 0, amountCents: euros * 100,
});

/**
 * Plan recommandé. Règle des mois offerts : 2 mois offerts pour 3 mois
 * achetés (6 → 4, 12 → 8), et le 24 : 1 an offert pour 1 an acheté.
 */
export const ADVENT_PLAN: AdventDaySpec[] = [
  { title: "Ça commence !", message: "Premier cadeau de l'avent : une petite remise pour bien démarrer décembre.", ...pct(10, 1) },
  { title: "2 mois offerts", message: "Prenez 3 mois, on vous en offre 2 de plus.", ...bonus(3, 2) },
  { title: "Remise de saison", message: "15 % de réduction sur un abonnement de 3 mois ou plus.", ...pct(15, 3) },
  { title: "Encore 2 mois offerts", message: "3 mois achetés = 5 mois de télé.", ...bonus(3, 2) },
  { title: "5 € offerts", message: "5 € de réduction sur un abonnement de 6 mois ou plus.", ...eur(5, 6) },
  { title: "4 mois offerts", message: "4 mois offerts pour 6 mois achetés, soit 10 mois de télé.", ...bonus(6, 4) },
  { title: "Petit coup de pouce", message: "10 % de réduction sur n'importe quel abonnement.", ...pct(10, 1) },
  { title: "2 mois offerts", message: "Prenez 3 mois, on vous en offre 2 de plus.", ...bonus(3, 2) },
  { title: "-20 %", message: "20 % de réduction sur un abonnement de 6 mois ou plus.", ...pct(20, 6) },
  { title: "4 mois offerts", message: "6 mois achetés = 10 mois de télé.", ...bonus(6, 4) },
  { title: "Remise de saison", message: "15 % de réduction sur un abonnement de 3 mois ou plus.", ...pct(15, 3) },
  { title: "8 mois offerts", message: "Prenez 1 an, on vous offre 8 mois de plus : 20 mois de télé.", ...bonus(12, 8) },
  { title: "2 mois offerts", message: "Prenez 3 mois, on vous en offre 2 de plus.", ...bonus(3, 2) },
  { title: "10 € offerts", message: "10 € de réduction sur un abonnement d'1 an ou plus.", ...eur(10, 12) },
  { title: "4 mois offerts", message: "6 mois achetés = 10 mois de télé.", ...bonus(6, 4) },
  { title: "-20 %", message: "20 % de réduction sur un abonnement de 6 mois ou plus.", ...pct(20, 6) },
  { title: "2 mois offerts", message: "Prenez 3 mois, on vous en offre 2 de plus.", ...bonus(3, 2) },
  { title: "8 mois offerts", message: "Prenez 1 an, on vous offre 8 mois de plus : 20 mois de télé.", ...bonus(12, 8) },
  { title: "-25 %", message: "25 % de réduction sur un abonnement d'1 an ou plus.", ...pct(25, 12) },
  { title: "4 mois offerts", message: "6 mois achetés = 10 mois de télé.", ...bonus(6, 4) },
  { title: "2 mois offerts", message: "Prenez 3 mois, on vous en offre 2 de plus.", ...bonus(3, 2) },
  { title: "8 mois offerts", message: "Prenez 1 an, on vous offre 8 mois de plus : 20 mois de télé.", ...bonus(12, 8) },
  { title: "4 mois offerts", message: "Dernière ligne droite : 6 mois achetés = 10 mois de télé.", ...bonus(6, 4) },
  { title: "🎄 1 an offert !", message: "Le grand cadeau des fêtes : achetez 1 an, on vous offre 1 an. 2 ans de télé pour le prix d'un !", ...bonus(12, 12) },
];

export type AdventPhase = "upcoming" | "active" | "ended" | "off";

export interface AdventToday {
  /** année du calendrier (celle de son mois de décembre) */
  year: number;
  /**
   * numéro de la case sortie aujourd'hui (1 à 24) ; 0 avant le départ,
   * 25 une fois toutes les cases sorties
   */
  day: number;
  phase: AdventPhase;
}

const DAY_MS = 86_400_000;

/** Date du jour à Paris, en millisecondes UTC à minuit (pour compter les jours). */
function parisDayMs(now: Date): number {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Paris",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  return Date.UTC(get("year"), get("month") - 1, get("day"));
}

const fmtDay = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long", timeZone: "UTC" });
const fmtFull = new Intl.DateTimeFormat("fr-FR", {
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});
const isoMs = (iso: string) => Date.parse(`${iso}T00:00:00Z`);
const msIso = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const label = (f: Intl.DateTimeFormat, ms: number) => f.format(new Date(ms)).replace(/^1 /, "1er ");

/** Date de sortie de la case 1 de l'année `year` (minuit UTC, en ms). */
function startMs(year: number): number {
  return isoMs(ADVENT.seasons[year]?.start ?? `${year}-12-01`);
}

/** Dernier jour où les cases déjà sorties peuvent être ouvertes (ms). */
function openUntilMs(year: number): number {
  const set = ADVENT.seasons[year]?.openUntil;
  return set ? isoMs(set) : startMs(year) + (ADVENT.lastDay - 1) * DAY_MS;
}

/** Fin de validité des bons cadeaux de l'année `year` (AAAA-MM-JJ). */
export function adventVouchersUntil(year: number): string {
  return ADVENT.seasons[year]?.vouchersUntil ?? `${year + 1}-01-31`;
}

/** Dernier jour où l'onglet est affiché aux clients (ms). */
function visibleUntilMs(year: number): number {
  return Math.max(openUntilMs(year), isoMs(adventVouchersUntil(year)));
}

/** Date de sortie de chaque case, ex. « 7 décembre » (24 libellés). */
export function adventBoxDates(year: number): string[] {
  return Array.from({ length: ADVENT.lastDay }, (_, i) =>
    label(fmtDay, startMs(year) + i * DAY_MS),
  );
}

/** Libellés de dates pour l'affichage (ex. « 31 décembre 2027 »). */
export function adventSeasonLabels(year: number) {
  const until = openUntilMs(year);
  return {
    /** jusqu'à quand on peut ouvrir les cases déjà sorties */
    openUntil: label(until - startMs(year) > 300 * DAY_MS ? fmtFull : fmtDay, until),
    openUntilIso: msIso(until),
    /** fin de validité des bons */
    vouchersUntil: label(fmtFull, isoMs(adventVouchersUntil(year))),
  };
}

/** État du calendrier aujourd'hui (heure de Paris). */
export function adventToday(now = new Date()): AdventToday {
  const today = parisDayMs(now);
  const calYear = new Date(today).getUTCFullYear();
  const month = new Date(today).getUTCMonth() + 1;
  // Le calendrier de l'année précédente garde la main tant que ses cases
  // sont ouvrables (ex. 2026 jusqu'au 31/12/2027), puis, avant la première
  // case de l'année en cours, tant qu'il reste visible (bons valables).
  const prev = calYear - 1;
  let year = calYear;
  if (
    today <= openUntilMs(prev) ||
    (today < startMs(calYear) && today <= visibleUntilMs(prev))
  ) {
    year = prev;
  }

  // Saison recouverte par la précédente (ex. 2027, dont les cases tomberaient
  // pendant la prolongation de 2026) : pas de calendrier cette année-là.
  if (startMs(year) <= openUntilMs(year - 1)) return { year, day: 0, phase: "off" };

  const box = Math.floor((today - startMs(year)) / DAY_MS) + 1;
  if (box < 1) {
    return { year, day: 0, phase: month >= 11 ? "upcoming" : "off" };
  }
  if (box <= ADVENT.lastDay) return { year, day: box, phase: "active" };
  // Toutes les cases sont sorties : encore ouvrables jusqu'à openUntil.
  if (ADVENT.allowCatchUp && today <= openUntilMs(year)) {
    return { year, day: ADVENT.lastDay + 1, phase: "active" };
  }
  return {
    year,
    day: ADVENT.lastDay + 1,
    phase: today <= visibleUntilMs(year) ? "ended" : "off",
  };
}

/**
 * Mode test admin : simule le jour d'ouverture de la case `day` (le
 * calendrier se comporte comme si on était ce jour-là). null si invalide.
 */
export function adventTestToday(day: number, now = new Date()): AdventToday | null {
  if (!Number.isInteger(day) || day < 1 || day > ADVENT.lastDay) return null;
  return { year: adventToday(now).year, day, phase: "active" };
}

/** La case `day` peut-elle être ouverte aujourd'hui ? */
export function isDayOpenable(today: AdventToday, day: number): boolean {
  if (today.phase !== "active") return false;
  if (day < 1 || day > ADVENT.lastDay || day > today.day) return false;
  return ADVENT.allowCatchUp || day === today.day;
}

/**
 * Abonnement actif = au moins un abonnement non suspendu, hors essai
 * gratuit, dont l'échéance n'est pas passée (ou sans échéance).
 */
export async function hasActiveSubscription(userId: number): Promise<boolean> {
  const rows = (await sql`
    SELECT EXISTS (
      SELECT 1 FROM subscriptions
      WHERE user_id = ${userId}
        AND status = 'active'
        AND is_trial = false
        AND (expires_at IS NULL
             OR expires_at::date >= (now() AT TIME ZONE 'Europe/Paris')::date)
    ) AS ok
  `) as unknown as { ok: boolean }[];
  return Boolean(rows[0]?.ok);
}

export interface AdventDay extends AdventDaySpec {
  day: number;
  /** false = case non modifiée par l'admin (plan recommandé) */
  configured: boolean;
}

/** Les 24 cases d'une année (plan recommandé pour celles non modifiées). */
export async function adventDays(year: number): Promise<AdventDay[]> {
  const rows = (await sql`
    SELECT day, title, message, kind, min_months, bonus_months, percent, amount_cents
    FROM advent_days WHERE year = ${year}
  `) as unknown as {
    day: number;
    title: string;
    message: string;
    kind: VoucherKind;
    min_months: number;
    bonus_months: number;
    percent: number;
    amount_cents: number;
  }[];
  const byDay = new Map(rows.map((r) => [Number(r.day), r]));
  return ADVENT_PLAN.map((plan, i) => {
    const r = byDay.get(i + 1);
    return r
      ? {
          day: i + 1,
          title: r.title,
          message: r.message,
          kind: r.kind,
          minMonths: r.min_months,
          bonusMonths: r.bonus_months,
          percent: r.percent,
          amountCents: r.amount_cents,
          configured: true,
        }
      : { day: i + 1, ...plan, configured: false };
  });
}

export interface AdventOpening {
  day: number;
  message: string;
  openedAt: string;
  voucher: {
    code: string;
    title: string;
    description: string;
    expiresOn: string;
    status: "available" | "reserved" | "used" | "expired";
  } | null;
}

export async function adventOpeningsForUser(
  userId: number,
  year: number,
): Promise<AdventOpening[]> {
  const rows = (await sql`
    SELECT a.day, a.message, a.opened_at,
           v.code, v.title, v.kind, v.min_months, v.bonus_months, v.percent,
           v.amount_cents, to_char(v.expires_on, 'YYYY-MM-DD') AS expires_on,
           CASE
             WHEN v.used_at IS NOT NULL THEN 'used'
             WHEN o.status IN ('awaiting_payment', 'pending', 'fulfilled') THEN 'reserved'
             WHEN v.expires_on < (now() AT TIME ZONE 'Europe/Paris')::date THEN 'expired'
             ELSE 'available'
           END AS status
    FROM advent_openings a
    LEFT JOIN gift_vouchers v ON v.code = a.voucher_code
    LEFT JOIN iptv_orders o ON o.id = v.order_id
    WHERE a.user_id = ${userId} AND a.year = ${year}
    ORDER BY a.day
  `) as unknown as {
    day: number;
    message: string;
    opened_at: string | Date;
    code: string | null;
    title: string | null;
    kind: VoucherKind | null;
    min_months: number;
    bonus_months: number;
    percent: number;
    amount_cents: number;
    expires_on: string | null;
    status: "available" | "reserved" | "used" | "expired";
  }[];
  return rows.map((r) => ({
    day: Number(r.day),
    message: r.message,
    openedAt: r.opened_at instanceof Date ? r.opened_at.toISOString() : String(r.opened_at),
    voucher:
      r.code && r.kind
        ? {
            code: r.code,
            title: r.title ?? "",
            description: describeVoucher({
              kind: r.kind,
              minMonths: r.min_months,
              bonusMonths: r.bonus_months,
              percent: r.percent,
              amountCents: r.amount_cents,
            }),
            expiresOn: r.expires_on ?? "",
            status: r.status,
          }
        : null,
  }));
}

/**
 * Ouvre une case : enregistre l'ouverture ET crée le bon cadeau en UNE
 * requête (atomique : une case ne peut pas générer deux bons, même en cas
 * de double clic). Renvoie la case ouverte — celle déjà enregistrée si le
 * client l'avait ouverte avant.
 */
export async function openAdventDay(
  userId: number,
  year: number,
  content: AdventDay,
): Promise<AdventOpening> {
  for (let attempt = 0; ; attempt++) {
    const code = newVoucherCode();
    try {
      await sql`
        WITH opened AS (
          INSERT INTO advent_openings (user_id, year, day, voucher_code, message)
          VALUES (${userId}, ${year}, ${content.day}, ${code}, ${content.message})
          ON CONFLICT (user_id, year, day) DO NOTHING
          RETURNING user_id
        )
        INSERT INTO gift_vouchers
          (user_id, code, source, title, kind, min_months, bonus_months,
           percent, amount_cents, expires_on)
        SELECT user_id, ${code}, 'advent', ${content.title}, ${content.kind},
               ${content.minMonths}, ${content.bonusMonths}, ${content.percent},
               ${content.amountCents}, ${adventVouchersUntil(year)}::date
        FROM opened
      `;
      break;
    } catch (err) {
      // Collision de code (contrainte unique) : extrêmement rare, on retente.
      if (attempt >= 2) throw err;
    }
  }
  const opened = (await adventOpeningsForUser(userId, year)).find(
    (o) => o.day === content.day,
  );
  if (!opened) throw new Error("Ouverture de la case introuvable.");
  return opened;
}

/* ---------- Admin ---------- */

export interface AdventAdminStats {
  /** clients ayant aujourd'hui un abonnement actif (= éligibles) */
  eligibleUsers: number;
  /** clients ayant ouvert au moins une case cette année */
  participants: number;
  totalOpenings: number;
  vouchersUsed: number;
  perDay: Map<number, { openings: number; used: number }>;
}

export async function adventAdminStats(year: number): Promise<AdventAdminStats> {
  const [head, perDay] = await Promise.all([
    sql`
      SELECT
        (SELECT COUNT(DISTINCT s.user_id) FROM subscriptions s
         JOIN users u ON u.id = s.user_id AND u.role = 'client'
         WHERE s.status = 'active' AND s.is_trial = false
           AND (s.expires_at IS NULL
                OR s.expires_at::date >= (now() AT TIME ZONE 'Europe/Paris')::date))::int AS eligible,
        (SELECT COUNT(DISTINCT user_id) FROM advent_openings WHERE year = ${year})::int AS participants
    ` as unknown as Promise<{ eligible: number; participants: number }[]>,
    sql`
      SELECT a.day, COUNT(*)::int AS openings, COUNT(v.used_at)::int AS used
      FROM advent_openings a
      LEFT JOIN gift_vouchers v ON v.code = a.voucher_code
      WHERE a.year = ${year}
      GROUP BY a.day
    ` as unknown as Promise<{ day: number; openings: number; used: number }[]>,
  ]);

  const map = new Map(perDay.map((r) => [Number(r.day), { openings: r.openings, used: r.used }]));
  let totalOpenings = 0;
  let vouchersUsed = 0;
  for (const v of map.values()) {
    totalOpenings += v.openings;
    vouchersUsed += v.used;
  }
  return {
    eligibleUsers: head[0]?.eligible ?? 0,
    participants: head[0]?.participants ?? 0,
    totalOpenings,
    vouchersUsed,
    perDay: map,
  };
}
