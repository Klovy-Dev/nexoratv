import "server-only";
import { createHash, randomInt } from "node:crypto";
import { sql } from "@/lib/db";
import { renderEmail, p } from "@/lib/email-layout";
import { sendEmail } from "@/lib/mail";

/**
 * Anti-abus de l'essai gratuit 24 h, en plus des limites « 1 par compte »
 * et « 1 par IP » (cf. hasUsedTrial / trial_ip_blocks) :
 *
 *  1. e-mail du compte vérifié par code à 6 chiffres ;
 *  2. adresses jetables refusées, et une seule fois par boîte réelle
 *     (jean.dupont+1@gmail.com = jeandupont@gmail.com) ;
 *  3. une seule fois par appareil (identifiant gardé dans le navigateur +
 *     empreinte du navigateur) ;
 *  4. connexions VPN / proxy / Tor / hébergeurs refusées (proxycheck.io).
 *
 * Les blocages sont définitifs (table trial_blocks) ; déblocage manuel par
 * DELETE. Les admins ne sont pas concernés (tests).
 */

/* ------------------------------------------------------------------ */
/*  E-mails : normalisation et adresses jetables                       */
/* ------------------------------------------------------------------ */

const GMAIL_DOMAINS = new Set(["gmail.com", "googlemail.com"]);

/** Boîte réelle derrière une adresse : sans « +alias », sans points chez Gmail. */
export function normalizeEmail(email: string): string {
  const e = email.trim().toLowerCase();
  const at = e.lastIndexOf("@");
  if (at < 1) return e;
  let local = e.slice(0, at).replace(/\+.*$/, "");
  let domain = e.slice(at + 1);
  if (GMAIL_DOMAINS.has(domain)) {
    local = local.replace(/\./g, "");
    domain = "gmail.com";
  }
  return `${local}@${domain}`;
}

/** Liste de secours si la liste publique est injoignable. */
const BUILTIN_DISPOSABLE = [
  "yopmail.com", "yopmail.fr", "yopmail.net", "cool.fr.nf", "jetable.fr.nf",
  "courriel.fr.nf", "moncourrier.fr.nf", "monemail.fr.nf", "monmail.fr.nf",
  "jetable.org", "jetable.com", "jetable.net", "mail-temporaire.fr",
  "mailinator.com", "guerrillamail.com", "guerrillamail.net", "guerrillamail.org",
  "guerrillamail.biz", "guerrillamail.de", "sharklasers.com", "grr.la",
  "guerrillamailblock.com", "pokemail.net", "spam4.me", "10minutemail.com",
  "10minutemail.net", "10minemail.com", "20minutemail.com", "temp-mail.org",
  "temp-mail.io", "tempmail.com", "tempmail.net", "tempmail.dev", "tempmailo.com",
  "tempmail.plus", "tempail.com", "tempr.email", "temp-mail.fr", "tmpmail.org",
  "tmpmail.net", "tmails.net", "trashmail.com", "trashmail.de", "trashmail.net",
  "trashmail.fr", "trashmail.io", "throwawaymail.com", "dispostable.com",
  "maildrop.cc", "mailnesia.com", "mailcatch.com", "mohmal.com", "getnada.com",
  "nada.email", "emailondeck.com", "fakeinbox.com", "fakemail.net", "mintemail.com",
  "mytemp.email", "spambox.us", "spamgourmet.com", "mailpoof.com", "burnermail.io",
  "33mail.com", "inboxkitten.com", "minuteinbox.com", "moakt.com", "email-fake.com",
  "fake-mail.net", "emailfake.com", "generator.email", "linshiyouxiang.net",
  "mail.tm", "mail.gw", "harakirimail.com", "discard.email", "discardmail.com",
  "dropmail.me", "emltmp.com", "spymail.one", "tempinbox.com", "mailforspam.com",
  "luxusmail.org", "wegwerfmail.de", "wegwerfmail.net", "einrot.com",
  "byom.de", "mvrht.net", "anonbox.net", "1secmail.com", "1secmail.org",
  "1secmail.net", "esiix.com", "wwjmp.com", "xojxe.com", "yoggm.com",
  "rteet.com", "dpptd.com", "kzccv.com", "qiott.com", "vjuum.com", "laafd.com",
  "txcct.com", "cuvox.de", "dayrep.com", "einrot.de", "fleckens.hu",
  "gustr.com", "jourrapide.com", "rhyta.com", "superrito.com", "teleworm.us",
  "armyspy.com", "crypt.la", "fexbox.org", "fexpost.com", "mailbox.in.ua",
  "spamdecoy.net", "tmail.ws", "zetmail.com", "kloap.com", "mailto.plus",
  "fextemp.com", "any.pink", "merepost.com", "rover.info", "inpwa.com",
  "smartnator.com", "mailsac.com", "tempmailaddress.com", "emailtemporanea.net",
  "correotemporal.org", "instaddr.ch", "throwam.com", "vomoto.com", "ezztt.com",
];

const DISPOSABLE_LIST_URL =
  "https://raw.githubusercontent.com/disposable-email-domains/disposable-email-domains/main/disposable_email_blocklist.conf";
const LIST_TTL_MS = 24 * 3600 * 1000;

let disposableCache: { set: Set<string>; at: number } | null = null;
let disposableLoading: Promise<Set<string>> | null = null;

async function disposableDomains(): Promise<Set<string>> {
  if (disposableCache && Date.now() - disposableCache.at < LIST_TTL_MS) {
    return disposableCache.set;
  }
  disposableLoading ??= (async () => {
    const set = new Set(BUILTIN_DISPOSABLE);
    try {
      const res = await fetch(DISPOSABLE_LIST_URL, {
        signal: AbortSignal.timeout(5000),
        cache: "no-store",
      });
      if (res.ok) {
        for (const line of (await res.text()).split("\n")) {
          const d = line.trim().toLowerCase();
          if (d && !d.startsWith("#")) set.add(d);
        }
      }
    } catch (e) {
      console.warn("[trial-guard] liste des e-mails jetables injoignable :", e);
    }
    // Liste publique ratée : on réessaie dans 1 h plutôt que 24 h.
    const at = set.size > BUILTIN_DISPOSABLE.length ? Date.now() : Date.now() - LIST_TTL_MS + 3600 * 1000;
    disposableCache = { set, at };
    return set;
  })().finally(() => {
    disposableLoading = null;
  });
  return disposableLoading;
}

/** Adresse d'un service d'e-mails temporaires (domaine ou sous-domaine listé) ? */
export async function isDisposableEmail(email: string): Promise<boolean> {
  const domain = email.trim().toLowerCase().split("@")[1] ?? "";
  if (!domain) return false;
  const set = await disposableDomains();
  const parts = domain.split(".");
  for (let i = 0; i < parts.length - 1; i++) {
    if (set.has(parts.slice(i).join("."))) return true;
  }
  return false;
}

/* ------------------------------------------------------------------ */
/*  VPN / proxy (proxycheck.io)                                        */
/* ------------------------------------------------------------------ */

const vpnCache = new Map<string, { vpn: boolean; at: number }>();
const VPN_TTL_MS = 6 * 3600 * 1000;

function isPrivateIp(ip: string): boolean {
  return (
    ip === "0.0.0.0" ||
    ip === "::1" ||
    /^(127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.)/.test(ip) ||
    /^(::ffff:127\.|fc|fd|fe80)/i.test(ip)
  );
}

/**
 * L'IP est-elle un VPN, un proxy, Tor ou un hébergeur ? `null` si la
 * vérification est impossible (service injoignable) : l'essai n'est alors
 * pas bloqué sur ce seul critère.
 * Configuration : PROXYCHECK_API_KEY (facultatif : 100 requêtes / jour sans
 * clé, 1 000 avec la clé gratuite) ; TRIAL_VPN_CHECK=off pour désactiver.
 */
export async function isVpnIp(ip: string): Promise<boolean | null> {
  if (process.env.TRIAL_VPN_CHECK === "off" || isPrivateIp(ip)) return false;
  const hit = vpnCache.get(ip);
  if (hit && Date.now() - hit.at < VPN_TTL_MS) return hit.vpn;

  const key = process.env.PROXYCHECK_API_KEY;
  const url =
    `https://proxycheck.io/v2/${encodeURIComponent(ip)}?vpn=1&risk=1` +
    (key ? `&key=${encodeURIComponent(key)}` : "");
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(4000), cache: "no-store" });
    if (!res.ok) return null;
    const data = (await res.json()) as Record<string, unknown>;
    const info = data[ip] as { proxy?: string; type?: string } | undefined;
    if (!info || (data.status !== "ok" && data.status !== "warning")) {
      console.warn("[trial-guard] proxycheck :", data.status, data.message);
      return null;
    }
    const vpn = info.proxy === "yes";
    vpnCache.set(ip, { vpn, at: Date.now() });
    if (vpnCache.size > 5000) vpnCache.clear();
    return vpn;
  } catch (e) {
    console.warn("[trial-guard] proxycheck injoignable :", e);
    return null;
  }
}

/* ------------------------------------------------------------------ */
/*  Vérification de l'e-mail par code                                  */
/* ------------------------------------------------------------------ */

const CODE_TTL_MINUTES = 15;
const CODE_MAX_ATTEMPTS = 5;
const CODE_RESEND_SECONDS = 60;

function hashCode(userId: number, code: string): string {
  return createHash("sha256")
    .update(`${userId}:${code}:${process.env.AUTH_SECRET ?? ""}`)
    .digest("hex");
}

export async function isEmailVerified(userId: number): Promise<boolean> {
  const rows = (await sql`
    SELECT email_verified_at FROM users WHERE id = ${userId}
  `) as unknown as { email_verified_at: string | null }[];
  return Boolean(rows[0]?.email_verified_at);
}

/** Envoie un nouveau code. Renvoie un message d'erreur, ou null si envoyé. */
export async function sendVerificationCode(userId: number): Promise<string | null> {
  const users = (await sql`
    SELECT name, email FROM users WHERE id = ${userId}
  `) as unknown as { name: string; email: string }[];
  const user = users[0];
  if (!user) return "Compte introuvable.";

  const last = (await sql`
    SELECT EXTRACT(EPOCH FROM now() - sent_at)::int AS age
    FROM email_verifications WHERE user_id = ${userId}
  `) as unknown as { age: number }[];
  if (last[0] && last[0].age < CODE_RESEND_SECONDS) {
    return `Un code vient d'être envoyé. Patientez ${CODE_RESEND_SECONDS - last[0].age} s avant d'en demander un autre.`;
  }

  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  await sql`
    INSERT INTO email_verifications (user_id, code_hash, expires_at, attempts, sent_at)
    VALUES (${userId}, ${hashCode(userId, code)},
            now() + make_interval(mins => ${CODE_TTL_MINUTES}), 0, now())
    ON CONFLICT (user_id) DO UPDATE SET
      code_hash = EXCLUDED.code_hash, expires_at = EXCLUDED.expires_at,
      attempts = 0, sent_at = now()
  `;

  const html = renderEmail({
    preheader: `Votre code : ${code}`,
    title: "Confirmez votre adresse e-mail",
    siteUrl: "https://nexoratv.fr",
    bodyHtml: `
      ${p("Voici votre code pour confirmer votre adresse e-mail et activer votre essai gratuit :")}
      <p style="margin:8px 0 22px;font-size:32px;font-weight:800;letter-spacing:8px;color:#f1f2f7">${code}</p>
      ${p(`Ce code est valable <strong>${CODE_TTL_MINUTES} minutes</strong>.`)}
      ${p(`<span style="color:#828aa0;font-size:13px">Si vous n'êtes pas à l'origine de cette demande, ignorez cet e-mail.</span>`)}
    `,
  });
  try {
    await sendEmail({
      to: user.email,
      subject: `${code} — votre code de confirmation NexoraTV`,
      html,
      text: `Votre code de confirmation NexoraTV : ${code}\nValable ${CODE_TTL_MINUTES} minutes.`,
    });
  } catch (e) {
    console.error("[trial-guard] envoi du code impossible :", e);
    await sql`DELETE FROM email_verifications WHERE user_id = ${userId}`;
    return "L'e-mail n'a pas pu être envoyé. Réessayez dans un instant.";
  }
  return null;
}

/** Vérifie le code saisi. Renvoie un message d'erreur, ou null si l'e-mail est confirmé. */
export async function confirmVerificationCode(
  userId: number,
  code: string,
): Promise<string | null> {
  const clean = code.replace(/\D/g, "");
  if (clean.length !== 6) return "Le code comporte 6 chiffres.";

  const rows = (await sql`
    UPDATE email_verifications SET attempts = attempts + 1
    WHERE user_id = ${userId}
    RETURNING code_hash, attempts, expires_at < now() AS expired
  `) as unknown as { code_hash: string; attempts: number; expired: boolean }[];
  const row = rows[0];
  if (!row) return "Demandez d'abord un code.";
  if (row.expired) return "Ce code a expiré. Demandez-en un nouveau.";
  if (row.attempts > CODE_MAX_ATTEMPTS) {
    return "Trop d'essais. Demandez un nouveau code.";
  }
  if (row.code_hash !== hashCode(userId, clean)) return "Code incorrect.";

  await sql`UPDATE users SET email_verified_at = now() WHERE id = ${userId}`;
  await sql`DELETE FROM email_verifications WHERE user_id = ${userId}`;
  return null;
}

/* ------------------------------------------------------------------ */
/*  Contrôle global avant l'essai                                      */
/* ------------------------------------------------------------------ */

export interface TrialDevice {
  /** identifiant aléatoire gardé dans le navigateur (localStorage + cookie) */
  deviceId: string;
  /** empreinte du navigateur (SHA-256 hex) */
  fingerprint: string;
}

export type TrialBlock =
  | { kind: "email_unverified" }
  | { kind: "refused"; message: string };

function cleanDeviceValue(v: string): string {
  return /^[a-f0-9-]{16,80}$/i.test(v) ? v.toLowerCase() : "";
}

export function parseDevice(deviceId: string, fingerprint: string): TrialDevice {
  return {
    deviceId: cleanDeviceValue(deviceId),
    fingerprint: cleanDeviceValue(fingerprint),
  };
}

async function blocked(kind: string, value: string): Promise<boolean> {
  if (!value) return false;
  const rows = (await sql`
    SELECT 1 FROM trial_blocks WHERE kind = ${kind} AND value = ${value} LIMIT 1
  `) as unknown as unknown[];
  return rows.length > 0;
}

/**
 * Vérifie tout ce qui peut l'être pour l'essai gratuit de ce client.
 * `device` absent = affichage de la page (l'appareil n'est contrôlé qu'à
 * l'envoi du formulaire).
 */
export async function checkTrialGuard(
  user: { id: number; role: string },
  ip: string,
  device?: TrialDevice,
): Promise<TrialBlock | null> {
  if (user.role === "admin") return null;

  const rows = (await sql`
    SELECT email, email_verified_at FROM users WHERE id = ${user.id}
  `) as unknown as { email: string; email_verified_at: string | null }[];
  const email = rows[0]?.email ?? "";

  if (await isDisposableEmail(email)) {
    return {
      kind: "refused",
      message:
        "L'essai gratuit n'est pas disponible avec une adresse e-mail temporaire. Créez un compte avec votre adresse habituelle.",
    };
  }
  if (await blocked("email", normalizeEmail(email))) {
    return {
      kind: "refused",
      message: "Cette adresse e-mail a déjà profité d'un essai gratuit.",
    };
  }
  if ((await isVpnIp(ip)) === true) {
    return {
      kind: "refused",
      message:
        "L'essai gratuit n'est pas disponible via un VPN, un proxy ou un relais privé (iCloud…). Désactivez-le puis rechargez la page.",
    };
  }
  if (!rows[0]?.email_verified_at) return { kind: "email_unverified" };

  if (device) {
    if (!device.deviceId || !device.fingerprint) {
      return {
        kind: "refused",
        message:
          "Impossible de vérifier votre appareil. Rechargez la page (JavaScript doit être activé) puis réessayez.",
      };
    }
    if ((await blocked("device", device.deviceId)) || (await blocked("fp", device.fingerprint))) {
      return {
        kind: "refused",
        message: "Un essai gratuit a déjà été utilisé sur cet appareil.",
      };
    }
  }
  return null;
}

/** Enregistre l'essai accordé : bloque cette boîte e-mail et cet appareil. */
export async function markTrialUsed(
  userId: number,
  orderId: number,
  device: TrialDevice,
): Promise<void> {
  const rows = (await sql`SELECT email FROM users WHERE id = ${userId}`) as unknown as {
    email: string;
  }[];
  const entries: [string, string][] = [
    ["email", rows[0] ? normalizeEmail(rows[0].email) : ""],
    ["device", device.deviceId],
    ["fp", device.fingerprint],
  ];
  for (const [kind, value] of entries) {
    if (!value) continue;
    await sql`
      INSERT INTO trial_blocks (kind, value, first_order_id)
      VALUES (${kind}, ${value}, ${orderId})
      ON CONFLICT (kind, value) DO NOTHING
    `;
  }
}
