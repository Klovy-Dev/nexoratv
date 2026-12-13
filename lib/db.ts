import "server-only";
import postgres from "postgres";

/**
 * Accès à la base PostgreSQL (postgres.js).
 *
 * Compatible avec n'importe quel PostgreSQL : Neon / Vercel Postgres,
 * Supabase, Railway, une instance locale…
 *
 * - Le client est créé paresseusement (rien ne s'exécute à l'import :
 *   le build reste possible sans DATABASE_URL).
 * - Le schéma est créé automatiquement, une fois par instance, au
 *   premier appel de `sql`.
 * - Le mode SSL est lu depuis l'URL (`?sslmode=require` pour Neon, etc.).
 */

type Row = Record<string, unknown>;
type SqlTag = (
  strings: TemplateStringsArray,
  ...values: unknown[]
) => Promise<Row[]>;

type PgClient = ReturnType<typeof postgres>;

const globalForPg = globalThis as unknown as { __nexoraPg?: PgClient };

let client: PgClient | null = globalForPg.__nexoraPg ?? null;

function connection(): SqlTag {
  if (!client) {
    // Déploiements de test (Preview / site de dev) : base Neon séparée
    // `nexoratv-dev`, branchée par Vercel avec le préfixe DEVDB_ (jamais
    // définie en Production). Sans elle, un déploiement de test refuse de
    // démarrer plutôt que de retomber sur la base de prod.
    const url =
      process.env.VERCEL_ENV === "preview"
        ? process.env.DEVDB_DATABASE_URL
        : process.env.DATABASE_URL;
    if (!url) {
      throw new Error(
        "DATABASE_URL manquant. Copiez .env.example en .env.local (voir README) " +
          "ou définissez la variable dans Vercel.",
      );
    }
    // Serverless (Vercel) : 1 connexion par instance. Serveur permanent (VPS) :
    // un vrai pool, pour que les requêtes lancées en parallèle (Promise.all)
    // ne fassent pas la queue, et des connexions gardées ouvertes plus longtemps.
    const serverless = Boolean(process.env.VERCEL);
    client = postgres(url, {
      max: serverless ? 1 : 10,
      idle_timeout: serverless ? 20 : 240,
      connect_timeout: 15,
      prepare: false, // compatible avec les poolers (pgbouncer / Neon pooled)
    });
    if (process.env.NODE_ENV !== "production") {
      globalForPg.__nexoraPg = client;
    }
  }
  return client as unknown as SqlTag;
}

let schemaReady: Promise<void> | null = null;

/**
 * Version courante du schéma. À incrémenter dès qu'on ajoute une migration
 * dans `ensureMigrations`. Tant que la base est déjà à cette version, on
 * saute entièrement le bloc DDL au démarrage (≈ 2 requêtes au lieu de 30).
 */
const SCHEMA_VERSION = 36;

async function readSchemaVersion(raw: SqlTag): Promise<number> {
  try {
    const r = await raw`SELECT value FROM app_meta WHERE key = 'schema_version'`;
    return Number((r[0] as { value?: string } | undefined)?.value) || 0;
  } catch {
    return 0; // table absente = base pas encore migrée
  }
}

/** DDL idempotente pour les fonctionnalités ajoutées après coup. */
async function ensureMigrations(raw: SqlTag): Promise<void> {
  await raw`
    CREATE TABLE IF NOT EXISTS app_meta (
      key   TEXT PRIMARY KEY,
      value TEXT NOT NULL
    )
  `;

  await raw`
    CREATE TABLE IF NOT EXISTS password_resets (
      id         SERIAL PRIMARY KEY,
      user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      token_hash TEXT NOT NULL,
      expires_at TIMESTAMPTZ NOT NULL,
      used_at    TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )
  `;
  await raw`CREATE INDEX IF NOT EXISTS idx_pwreset_token ON password_resets (token_hash)`;

  await raw`
    CREATE TABLE IF NOT EXISTS reviews (
      id         SERIAL PRIMARY KEY,
      user_id    INTEGER NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
      rating     SMALLINT NOT NULL CHECK (rating BETWEEN 1 AND 5),
      body       TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )
  `;
  await raw`CREATE INDEX IF NOT EXISTS idx_reviews_created ON reviews (created_at DESC)`;

  await raw`ALTER TABLE subscriptions ADD COLUMN IF NOT EXISTS screens SMALLINT`;

  // Abonnement issu d'un forfait d'essai (24 h) : purgé automatiquement dès
  // qu'il expire (cf. purgeExpiredTrialsAndRejected).
  await raw`ALTER TABLE subscriptions ADD COLUMN IF NOT EXISTS is_trial BOOLEAN NOT NULL DEFAULT false`;

  /* ---------- Intégration GoldenOTT ---------- */

  // Colonnes ajoutées à `subscriptions` pour relier un abonnement local à
  // son équivalent distant sur le panel GoldenOTT.
  await raw`ALTER TABLE subscriptions ADD COLUMN IF NOT EXISTS provider TEXT NOT NULL DEFAULT 'manual'`;
  await raw`ALTER TABLE subscriptions ADD COLUMN IF NOT EXISTS provider_kind TEXT`;
  await raw`ALTER TABLE subscriptions ADD COLUMN IF NOT EXISTS provider_ref TEXT`;
  await raw`ALTER TABLE subscriptions ADD COLUMN IF NOT EXISTS package_id INTEGER`;
  await raw`ALTER TABLE subscriptions ADD COLUMN IF NOT EXISTS package_label TEXT`;
  await raw`ALTER TABLE subscriptions ADD COLUMN IF NOT EXISTS provider_status TEXT`;
  await raw`ALTER TABLE subscriptions ADD COLUMN IF NOT EXISTS mac TEXT`;
  await raw`ALTER TABLE subscriptions ADD COLUMN IF NOT EXISTS qr_url TEXT`;
  await raw`ALTER TABLE subscriptions ADD COLUMN IF NOT EXISTS synced_at TIMESTAMPTZ`;
  await raw`ALTER TABLE subscriptions ADD COLUMN IF NOT EXISTS dns_domain_id INTEGER`;
  await raw`ALTER TABLE subscriptions ADD COLUMN IF NOT EXISTS dns_domain TEXT`;

  // Offres publiques : un forfait GoldenOTT « emballé » pour la vente
  // (nom commercial, prix en euros, durée) que le client peut commander.
  await raw`
    CREATE TABLE IF NOT EXISTS iptv_offers (
      id                     SERIAL PRIMARY KEY,
      kind                   TEXT NOT NULL DEFAULT 'line',
      goldenott_package_id   INTEGER NOT NULL,
      goldenott_template_id  INTEGER,
      title                  TEXT NOT NULL,
      tagline                TEXT NOT NULL DEFAULT '',
      duration_label         TEXT NOT NULL DEFAULT '',
      price_cents            INTEGER NOT NULL DEFAULT 0,
      max_connections        SMALLINT,
      is_adult               BOOLEAN NOT NULL DEFAULT false,
      active                 BOOLEAN NOT NULL DEFAULT true,
      sort                   INTEGER NOT NULL DEFAULT 0,
      created_at             TIMESTAMPTZ NOT NULL DEFAULT now()
    )
  `;
  // Choix du nombre d'écrans par le client, avec supplément par écran.
  await raw`ALTER TABLE iptv_offers ADD COLUMN IF NOT EXISTS included_screens SMALLINT NOT NULL DEFAULT 1`;
  await raw`ALTER TABLE iptv_offers ADD COLUMN IF NOT EXISTS allow_screens BOOLEAN NOT NULL DEFAULT false`;
  await raw`ALTER TABLE iptv_offers ADD COLUMN IF NOT EXISTS extra_screen_cents INTEGER NOT NULL DEFAULT 300`;
  await raw`ALTER TABLE iptv_offers ADD COLUMN IF NOT EXISTS max_screens SMALLINT NOT NULL DEFAULT 5`;
  // Bandeau mis en avant sur la page Commander (ex. « Best Seller »). Vide = pas de bandeau.
  await raw`ALTER TABLE iptv_offers ADD COLUMN IF NOT EXISTS badge TEXT NOT NULL DEFAULT ''`;
  // Domaine DNS GoldenOTT à assigner (NULL = domaine par défaut du compte).
  await raw`ALTER TABLE iptv_offers ADD COLUMN IF NOT EXISTS dns_domain_id INTEGER`;
  // Tarif dégressif par écran supplémentaire : extra_screen_cents = 1er écran
  // en plus / palier de repli ; les paliers 2-4 sont NULL = « même prix que
  // le palier précédent » (rétro-compatible avec les offres non modifiées).
  await raw`ALTER TABLE iptv_offers ADD COLUMN IF NOT EXISTS extra_screen_cents_2 INTEGER`;
  await raw`ALTER TABLE iptv_offers ADD COLUMN IF NOT EXISTS extra_screen_cents_3 INTEGER`;
  await raw`ALTER TABLE iptv_offers ADD COLUMN IF NOT EXISTS extra_screen_cents_4 INTEGER`;
  // Prix barré affiché à côté du prix réel (NULL = aucun). Doit correspondre à
  // un prix réellement pratiqué (art. L112-1-1 code de la consommation).
  await raw`ALTER TABLE iptv_offers ADD COLUMN IF NOT EXISTS compare_at_cents INTEGER`;
  // Offre réservée aux admins (tests) : invisible et non commandable par les clients.
  await raw`ALTER TABLE iptv_offers ADD COLUMN IF NOT EXISTS admin_only BOOLEAN NOT NULL DEFAULT false`;

  // Commandes clients : demande d'un abonnement (nouveau ou renouvellement).
  // L'admin les valide → provisioning GoldenOTT → rattachement au compte.
  await raw`
    CREATE TABLE IF NOT EXISTS iptv_orders (
      id              SERIAL PRIMARY KEY,
      user_id         INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      offer_id        INTEGER REFERENCES iptv_offers(id) ON DELETE SET NULL,
      kind            TEXT NOT NULL DEFAULT 'line',
      title           TEXT NOT NULL DEFAULT 'Abonnement',
      price_cents     INTEGER NOT NULL DEFAULT 0,
      package_id      INTEGER NOT NULL,
      template_id     INTEGER,
      max_connections SMALLINT,
      is_adult        BOOLEAN NOT NULL DEFAULT false,
      mac             TEXT,
      renew_sub_id    INTEGER REFERENCES subscriptions(id) ON DELETE SET NULL,
      status          TEXT NOT NULL DEFAULT 'pending',
      subscription_id INTEGER REFERENCES subscriptions(id) ON DELETE SET NULL,
      customer_note   TEXT NOT NULL DEFAULT '',
      admin_note      TEXT NOT NULL DEFAULT '',
      created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
      decided_at      TIMESTAMPTZ
    )
  `;
  await raw`CREATE INDEX IF NOT EXISTS idx_orders_status ON iptv_orders (status, created_at DESC)`;
  await raw`CREATE INDEX IF NOT EXISTS idx_orders_user ON iptv_orders (user_id)`;
  await raw`ALTER TABLE iptv_orders ADD COLUMN IF NOT EXISTS dns_domain_id INTEGER`;
  // Options cochées par le client à la commande (préférences transmises à
  // l'admin, qui applique le bon template / réglage adulte au provisioning).
  await raw`ALTER TABLE iptv_orders ADD COLUMN IF NOT EXISTS want_adult BOOLEAN NOT NULL DEFAULT false`;
  await raw`ALTER TABLE iptv_orders ADD COLUMN IF NOT EXISTS want_french BOOLEAN NOT NULL DEFAULT false`;
  // Le client peut à l'inverse EXCLURE les chaînes adultes déjà incluses
  // dans l'offre (offer.is_adult = true) : coché → provisioning sans adulte.
  await raw`ALTER TABLE iptv_orders ADD COLUMN IF NOT EXISTS no_adult BOOLEAN NOT NULL DEFAULT false`;

  /* ---------- Paiement par carte (Stripe) ---------- */

  // Une commande n'est plus insérée « en attente » directement : elle passe
  // par 'awaiting_payment' (session Stripe ouverte, non payée) avant de
  // devenir 'pending' (payée, à provisionner) puis 'fulfilled'.
  await raw`ALTER TABLE iptv_orders ADD COLUMN IF NOT EXISTS stripe_session_id TEXT`;
  await raw`ALTER TABLE iptv_orders ADD COLUMN IF NOT EXISTS stripe_payment_intent_id TEXT`;
  await raw`ALTER TABLE iptv_orders ADD COLUMN IF NOT EXISTS paid_at TIMESTAMPTZ`;
  await raw`
    CREATE UNIQUE INDEX IF NOT EXISTS idx_orders_stripe_session
      ON iptv_orders (stripe_session_id) WHERE stripe_session_id IS NOT NULL
  `;

  // Déduplication des webhooks Stripe (un événement peut être renvoyé
  // plusieurs fois par Stripe ; on ne le traite qu'une seule fois).
  await raw`
    CREATE TABLE IF NOT EXISTS stripe_webhook_events (
      id         TEXT PRIMARY KEY,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )
  `;

  // Journal d'audit : chaque appel sensible vers GoldenOTT (création,
  // prolongation, remboursement, sync) y est tracé, succès comme échec.
  await raw`
    CREATE TABLE IF NOT EXISTS goldenott_events (
      id              SERIAL PRIMARY KEY,
      actor           TEXT NOT NULL DEFAULT 'system',
      action          TEXT NOT NULL,
      kind            TEXT,
      provider_ref    TEXT,
      subscription_id INTEGER,
      ok              BOOLEAN NOT NULL DEFAULT true,
      message         TEXT NOT NULL DEFAULT '',
      created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
    )
  `;
  await raw`CREATE INDEX IF NOT EXISTS idx_gevents_created ON goldenott_events (created_at DESC)`;

  /* ---------- Portail MAC (app NexoraTV) ---------- */

  // Playlists M3U assignées à une adresse MAC (portail à la MAG) : l'app
  // interroge /api/playlist?mac=... et charge la playlist correspondante
  // sans jamais exposer l'URL M3U au client.
  await raw`
    CREATE TABLE IF NOT EXISTS device_playlists (
      id         SERIAL PRIMARY KEY,
      mac        TEXT NOT NULL UNIQUE,
      name       TEXT NOT NULL DEFAULT 'Playlist',
      m3u_url    TEXT NOT NULL,
      epg_url    TEXT,
      note       TEXT NOT NULL DEFAULT '',
      active     BOOLEAN NOT NULL DEFAULT true,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )
  `;
  await raw`CREATE INDEX IF NOT EXISTS idx_device_playlists_mac ON device_playlists (mac)`;

  /* ---------- Page Tuto (éditable depuis /admin/tuto) ---------- */

  // Sections de la page publique /tuto : titre, picto et corps de texte
  // (paragraphes, listes « - », étapes « 1. », **gras**). Ordonnées par `sort`.
  await raw`
    CREATE TABLE IF NOT EXISTS tuto_sections (
      id         SERIAL PRIMARY KEY,
      title      TEXT NOT NULL,
      icon       TEXT NOT NULL DEFAULT '',
      body       TEXT NOT NULL DEFAULT '',
      sort       INTEGER NOT NULL DEFAULT 0,
      published  BOOLEAN NOT NULL DEFAULT true,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )
  `;
  await raw`CREATE INDEX IF NOT EXISTS idx_tuto_sections_sort ON tuto_sections (sort, id)`;
  // Sous-titre affiché sous le titre de la section.
  await raw`ALTER TABLE tuto_sections ADD COLUMN IF NOT EXISTS description TEXT NOT NULL DEFAULT ''`;

  /* ---------- Parrainage ---------- */

  // Code de parrainage (unique, généré à l'inscription) + parrain éventuel +
  // solde de crédit gagné, exprimé en centimes.
  await raw`ALTER TABLE users ADD COLUMN IF NOT EXISTS referral_code TEXT`;
  await raw`ALTER TABLE users ADD COLUMN IF NOT EXISTS referred_by INTEGER REFERENCES users(id) ON DELETE SET NULL`;
  await raw`ALTER TABLE users ADD COLUMN IF NOT EXISTS referral_balance_cents INTEGER NOT NULL DEFAULT 0`;
  // Concours de parrainage (lib/contest.ts) : compte ayant partagé le lien
  // concours utilisé à l'inscription. Distinct de referred_by (aucun crédit).
  await raw`ALTER TABLE users ADD COLUMN IF NOT EXISTS contest_referred_by INTEGER REFERENCES users(id) ON DELETE SET NULL`;
  await raw`CREATE INDEX IF NOT EXISTS idx_users_contest_referred_by ON users (contest_referred_by)`;
  // Comptes déjà existants : on leur attribue un code déterministe basé sur
  // leur id (court, unique, aucune collision possible).
  await raw`UPDATE users SET referral_code = 'NX' || UPPER(to_hex(id)) WHERE referral_code IS NULL`;
  await raw`CREATE UNIQUE INDEX IF NOT EXISTS idx_users_referral_code ON users (referral_code)`;

  // Historique des récompenses accordées (un parrain ne peut être récompensé
  // qu'une fois par filleul, sur sa toute première commande payée).
  await raw`
    CREATE TABLE IF NOT EXISTS referral_rewards (
      id               SERIAL PRIMARY KEY,
      referrer_id      INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      referred_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      order_id         INTEGER REFERENCES iptv_orders(id) ON DELETE SET NULL,
      cents            INTEGER NOT NULL,
      created_at       TIMESTAMPTZ NOT NULL DEFAULT now()
    )
  `;
  await raw`CREATE UNIQUE INDEX IF NOT EXISTS idx_referral_rewards_referred ON referral_rewards (referred_user_id)`;
  await raw`CREATE INDEX IF NOT EXISTS idx_referral_rewards_referrer ON referral_rewards (referrer_id, created_at DESC)`;

  // Crédit de parrainage déduit sur cette commande (réservé dès la création,
  // restitué si la commande est annulée / refusée / abandonnée).
  await raw`ALTER TABLE iptv_orders ADD COLUMN IF NOT EXISTS credit_applied_cents INTEGER NOT NULL DEFAULT 0`;

  /* ---------- Compte Discord lié (bot serveur NexoraTV) ---------- */

  // Identifiant Discord (snowflake) relié via OAuth2 sur /profil, permettant
  // au bot Discord d'attribuer automatiquement le rôle correspondant à
  // l'abonnement du client (cf. /api/discord/roles).
  await raw`ALTER TABLE users ADD COLUMN IF NOT EXISTS discord_id TEXT`;
  await raw`CREATE UNIQUE INDEX IF NOT EXISTS idx_users_discord_id ON users (discord_id) WHERE discord_id IS NOT NULL`;

  /* ---------- Paiement PayPal (alternative à Stripe) ---------- */

  // Moyen de paiement utilisé pour cette commande — détermine quel service
  // rembourser en cas de refus admin (cf. rejectOrderAction).
  await raw`ALTER TABLE iptv_orders ADD COLUMN IF NOT EXISTS payment_provider TEXT NOT NULL DEFAULT 'stripe'`;
  await raw`ALTER TABLE iptv_orders ADD COLUMN IF NOT EXISTS paypal_order_id TEXT`;
  await raw`ALTER TABLE iptv_orders ADD COLUMN IF NOT EXISTS paypal_capture_id TEXT`;
  await raw`
    CREATE UNIQUE INDEX IF NOT EXISTS idx_orders_paypal_order
      ON iptv_orders (paypal_order_id) WHERE paypal_order_id IS NOT NULL
  `;

  // Déduplication des webhooks PayPal (même principe que stripe_webhook_events).
  await raw`
    CREATE TABLE IF NOT EXISTS paypal_webhook_events (
      id         TEXT PRIMARY KEY,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )
  `;

  /* ---------- Anti-abus essai gratuit 24 h (blocage par IP) ---------- */

  // Une ligne est ajoutée dès qu'un essai gratuit est honoré depuis une IP
  // donnée : bloque définitivement les comptes suivants créés depuis la même
  // IP pour reprendre un essai. Déblocage manuel = DELETE sur cette table.
  await raw`
    CREATE TABLE IF NOT EXISTS trial_ip_blocks (
      ip            TEXT PRIMARY KEY,
      first_order_id INTEGER REFERENCES iptv_orders(id) ON DELETE SET NULL,
      created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
    )
  `;

  /* ---------- Communauté (Discord / Telegram) ---------- */

  // Ancienne étape /rejoindre (supprimée) : colonne conservée, plus lue.
  await raw`ALTER TABLE users ADD COLUMN IF NOT EXISTS community_joined_at TIMESTAMPTZ`;

  /* ---------- Sondage client (page /sondage, hors navigation) ---------- */

  // Formulaire libre type "Google Form" : avis + souhaits, accessible sans
  // compte, non lié depuis les onglets du site (partagé en direct par lien).
  await raw`
    CREATE TABLE IF NOT EXISTS customer_feedback (
      id         SERIAL PRIMARY KEY,
      user_id    INTEGER REFERENCES users(id) ON DELETE SET NULL,
      name       TEXT NOT NULL DEFAULT '',
      email      TEXT NOT NULL DEFAULT '',
      rating     SMALLINT,
      liked      TEXT NOT NULL DEFAULT '',
      improve    TEXT NOT NULL DEFAULT '',
      wanted     TEXT NOT NULL DEFAULT '',
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )
  `;
  await raw`CREATE INDEX IF NOT EXISTS idx_customer_feedback_created ON customer_feedback (created_at DESC)`;

  /* ---------- Comptabilité (admin) ---------- */

  // Achats de crédits auprès du fournisseur IPTV (1 crédit = 1 an de ligne,
  // cf. app/admin/comptabilite) : sert de base au calcul du coût réel et de
  // la marge, en face du chiffre d'affaires des commandes.
  await raw`
    CREATE TABLE IF NOT EXISTS credit_purchases (
      id                SERIAL PRIMARY KEY,
      purchased_at      DATE NOT NULL DEFAULT CURRENT_DATE,
      credits           NUMERIC(10,2) NOT NULL,
      total_price_cents INTEGER NOT NULL,
      note              TEXT NOT NULL DEFAULT '',
      created_by        INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_at        TIMESTAMPTZ NOT NULL DEFAULT now()
    )
  `;
  await raw`CREATE INDEX IF NOT EXISTS idx_credit_purchases_date ON credit_purchases (purchased_at DESC)`;

  // Autres dépenses (hébergement, pub, outils, remboursements...).
  await raw`
    CREATE TABLE IF NOT EXISTS expenses (
      id           SERIAL PRIMARY KEY,
      expense_date DATE NOT NULL DEFAULT CURRENT_DATE,
      label        TEXT NOT NULL,
      category     TEXT NOT NULL DEFAULT '',
      amount_cents INTEGER NOT NULL,
      note         TEXT NOT NULL DEFAULT '',
      created_by   INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
    )
  `;
  await raw`CREATE INDEX IF NOT EXISTS idx_expenses_date ON expenses (expense_date DESC)`;

  /* ---------- Mesure d'audience (dashboard admin) ---------- */

  // Une ligne par page vue. `visitor` est un hachage quotidien (IP + UA + jour
  // + secret) : compte les visiteurs uniques sans cookie ni donnée
  // identifiante. Purgé au-delà de 180 jours (cron).
  await raw`
    CREATE TABLE IF NOT EXISTS page_views (
      id         BIGSERIAL PRIMARY KEY,
      path       TEXT NOT NULL,
      visitor    TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )
  `;
  await raw`CREATE INDEX IF NOT EXISTS idx_page_views_created ON page_views (created_at DESC)`;

  /* ---------- Rappels d'échéance par e-mail ---------- */

  // Un rappel envoyé = une ligne. La clé inclut l'échéance : après un
  // renouvellement (nouvelle date), les rappels repartent pour le cycle suivant.
  await raw`
    CREATE TABLE IF NOT EXISTS expiry_reminders (
      subscription_id INTEGER NOT NULL REFERENCES subscriptions(id) ON DELETE CASCADE,
      expires_at      DATE NOT NULL,
      kind            TEXT NOT NULL,
      sent_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
      PRIMARY KEY (subscription_id, expires_at, kind)
    )
  `;

  /* ---------- Paiement Bitcoin (on-chain, adresse fixe) ---------- */

  // Montant exact en satoshis figé à la commande (unique parmi les commandes
  // BTC ouvertes : c'est lui qui permet de reconnaître le paiement sur une
  // adresse partagée), cours EUR utilisé, et transaction retenue.
  await raw`ALTER TABLE iptv_orders ADD COLUMN IF NOT EXISTS btc_amount_sats INTEGER`;
  await raw`ALTER TABLE iptv_orders ADD COLUMN IF NOT EXISTS btc_rate_eur INTEGER`;
  await raw`ALTER TABLE iptv_orders ADD COLUMN IF NOT EXISTS btc_quoted_at TIMESTAMPTZ`;
  await raw`ALTER TABLE iptv_orders ADD COLUMN IF NOT EXISTS btc_txid TEXT`;
  await raw`CREATE UNIQUE INDEX IF NOT EXISTS idx_orders_btc_txid ON iptv_orders (btc_txid) WHERE btc_txid IS NOT NULL`;

  /* ---------- Calendrier de l'avent (lib/advent.ts) ---------- */

  // Bons cadeaux (lib/vouchers.ts) : nominatifs, à usage unique, utilisables
  // sur une commande payante (nouvel abonnement ou prolongation).
  //   kind 'bonus'   : achat d'au moins min_months mois → bonus_months offerts
  //   kind 'percent' : -percent % sur une commande d'au moins min_months mois
  //   kind 'amount'  : -amount_cents sur une commande d'au moins min_months mois
  // Réservé = order_id pointe vers une commande en cours ; la commande
  // supprimée (abandon, refus) remet order_id à NULL → bon de nouveau
  // disponible. Utilisé = used_at renseigné (commande activée).
  await raw`
    CREATE TABLE IF NOT EXISTS gift_vouchers (
      id            SERIAL PRIMARY KEY,
      user_id       INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      code          TEXT NOT NULL UNIQUE,
      source        TEXT NOT NULL DEFAULT 'advent',
      title         TEXT NOT NULL,
      kind          TEXT NOT NULL CHECK (kind IN ('bonus', 'percent', 'amount')),
      min_months    SMALLINT NOT NULL DEFAULT 1,
      bonus_months  SMALLINT NOT NULL DEFAULT 0,
      percent       SMALLINT NOT NULL DEFAULT 0,
      amount_cents  INTEGER NOT NULL DEFAULT 0,
      expires_on    DATE NOT NULL,
      order_id      INTEGER REFERENCES iptv_orders(id) ON DELETE SET NULL,
      used_at       TIMESTAMPTZ,
      -- bon 'bonus' : mois réellement ajoutés sur GoldenOTT (reprise après échec)
      bonus_applied_months SMALLINT NOT NULL DEFAULT 0,
      note          TEXT NOT NULL DEFAULT '',
      created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
    )
  `;
  await raw`CREATE INDEX IF NOT EXISTS idx_gift_vouchers_user ON gift_vouchers (user_id)`;
  await raw`CREATE INDEX IF NOT EXISTS idx_gift_vouchers_order ON gift_vouchers (order_id)`;
  // Remise d'un bon déduite du prix de la commande (price_cents est déjà net).
  await raw`ALTER TABLE iptv_orders ADD COLUMN IF NOT EXISTS voucher_discount_cents INTEGER NOT NULL DEFAULT 0`;

  // Contenu de chaque case, saisi depuis /admin/avent (une ligne par année et
  // par jour ; jour non saisi = plan recommandé, cf. ADVENT_PLAN).
  await raw`
    CREATE TABLE IF NOT EXISTS advent_days (
      year         SMALLINT NOT NULL,
      day          SMALLINT NOT NULL CHECK (day BETWEEN 1 AND 24),
      title        TEXT NOT NULL DEFAULT '',
      message      TEXT NOT NULL DEFAULT '',
      kind         TEXT NOT NULL CHECK (kind IN ('bonus', 'percent', 'amount')),
      min_months   SMALLINT NOT NULL DEFAULT 1,
      bonus_months SMALLINT NOT NULL DEFAULT 0,
      percent      SMALLINT NOT NULL DEFAULT 0,
      amount_cents INTEGER NOT NULL DEFAULT 0,
      updated_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
      PRIMARY KEY (year, day)
    )
  `;
  // Cases ouvertes : une seule fois par client, par année et par jour, avec
  // le bon cadeau généré à l'ouverture.
  await raw`
    CREATE TABLE IF NOT EXISTS advent_openings (
      user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      year       SMALLINT NOT NULL,
      day        SMALLINT NOT NULL,
      voucher_code TEXT,
      message    TEXT NOT NULL DEFAULT '',
      opened_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
      PRIMARY KEY (user_id, year, day)
    )
  `;
  await raw`CREATE INDEX IF NOT EXISTS idx_advent_openings_year ON advent_openings (year, day)`;
  // v26 : bons du calendrier 2026 prolongés jusqu'au 31/12/2027 (ceux déjà
  // distribués avaient l'ancienne échéance du 31/01/2027).
  await raw`
    UPDATE gift_vouchers SET expires_on = '2027-12-31'
    WHERE source = 'advent' AND expires_on = '2027-01-31'
  `;

  /* ---------- Anti-abus essai gratuit, v27 (lib/trial-guard.ts) ---------- */

  // E-mail confirmé par code (exigé pour l'essai gratuit).
  await raw`ALTER TABLE users ADD COLUMN IF NOT EXISTS email_verified_at TIMESTAMPTZ`;
  await raw`
    CREATE TABLE IF NOT EXISTS email_verifications (
      user_id    INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      code_hash  TEXT NOT NULL,
      expires_at TIMESTAMPTZ NOT NULL,
      attempts   SMALLINT NOT NULL DEFAULT 0,
      sent_at    TIMESTAMPTZ NOT NULL DEFAULT now()
    )
  `;
  // Essai déjà accordé à cette boîte e-mail normalisée ('email'), à cet
  // appareil ('device' = identifiant du navigateur, 'fp' = empreinte).
  // Déblocage manuel = DELETE sur cette table.
  await raw`
    CREATE TABLE IF NOT EXISTS trial_blocks (
      kind           TEXT NOT NULL,
      value          TEXT NOT NULL,
      first_order_id INTEGER REFERENCES iptv_orders(id) ON DELETE SET NULL,
      created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
      PRIMARY KEY (kind, value)
    )
  `;
  // Reprise des essais passés : boîtes e-mail des comptes ayant eu un essai
  // gratuit (blocage IP) ou ayant encore un abonnement d'essai.
  await raw`
    INSERT INTO trial_blocks (kind, value, first_order_id)
    SELECT 'email',
           CASE WHEN split_part(e, '@', 2) IN ('gmail.com', 'googlemail.com')
                THEN replace(regexp_replace(split_part(e, '@', 1), '\\+.*$', ''), '.', '') || '@gmail.com'
                ELSE regexp_replace(split_part(e, '@', 1), '\\+.*$', '') || '@' || split_part(e, '@', 2)
           END,
           MIN(order_id)
    FROM (
      SELECT lower(u.email) AS e, o.id AS order_id
      FROM trial_ip_blocks b
      JOIN iptv_orders o ON o.id = b.first_order_id
      JOIN users u ON u.id = o.user_id
      UNION ALL
      SELECT lower(u.email), NULL
      FROM subscriptions s JOIN users u ON u.id = s.user_id
      WHERE s.is_trial = true
    ) t
    GROUP BY 2
    ON CONFLICT (kind, value) DO NOTHING
  `;

  /* ---------- v28 : langues choisies à la commande (lib/content-prefs.ts) ---------- */

  // { live: ["fr","en"], movies: [], series: ["fr"] } — liste vide = tout.
  await raw`ALTER TABLE iptv_orders ADD COLUMN IF NOT EXISTS content_prefs JSONB`;

  /* ---------- v29 : (obsolète) langue de chaque groupe de bouquets ---------- */

  // Table créée par une version intermédiaire du site de dev, plus utilisée :
  // le client choisit maintenant directement ses bouquets à la commande.
  await raw`
    CREATE TABLE IF NOT EXISTS bouquet_langs (
      kind       TEXT NOT NULL,
      group_id   INTEGER NOT NULL,
      group_name TEXT NOT NULL DEFAULT '',
      lang       TEXT NOT NULL,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      PRIMARY KEY (kind, group_id)
    )
  `;

  /* ---------- v30 : newsletter (lib/newsletter.ts) ---------- */

  // Consentement explicite aux e-mails promotionnels (RGPD) : jamais coché
  // par défaut, retirable à tout moment (profil ou lien dans chaque e-mail).
  await raw`ALTER TABLE users ADD COLUMN IF NOT EXISTS marketing_opt_in BOOLEAN NOT NULL DEFAULT false`;
  await raw`ALTER TABLE users ADD COLUMN IF NOT EXISTS marketing_opt_in_at TIMESTAMPTZ`;
  await raw`
    CREATE TABLE IF NOT EXISTS newsletter_campaigns (
      id          SERIAL PRIMARY KEY,
      subject     TEXT NOT NULL,
      preheader   TEXT NOT NULL DEFAULT '',
      title       TEXT NOT NULL DEFAULT '',
      body        TEXT NOT NULL DEFAULT '',
      cta_label   TEXT NOT NULL DEFAULT '',
      cta_url     TEXT NOT NULL DEFAULT '',
      audience    TEXT NOT NULL DEFAULT 'all',
      status      TEXT NOT NULL DEFAULT 'draft',
      sent_count  INTEGER NOT NULL DEFAULT 0,
      created_by  INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
      sent_at     TIMESTAMPTZ
    )
  `;
  // Un envoi par destinataire : évite les doublons et permet de reprendre.
  await raw`
    CREATE TABLE IF NOT EXISTS newsletter_sends (
      campaign_id INTEGER NOT NULL REFERENCES newsletter_campaigns(id) ON DELETE CASCADE,
      user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      sent_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
      PRIMARY KEY (campaign_id, user_id)
    )
  `;

  /* ---------- v31 : chat de support (lib/support.ts) ---------- */

  // Une conversation par client connecté (user_id) ou par visiteur (jeton
  // du cookie nx_chat, nom + e-mail saisis au premier message).
  await raw`
    CREATE TABLE IF NOT EXISTS support_threads (
      id              SERIAL PRIMARY KEY,
      user_id         INTEGER REFERENCES users(id) ON DELETE CASCADE,
      visitor_token   TEXT UNIQUE,
      name            TEXT NOT NULL DEFAULT '',
      email           TEXT NOT NULL DEFAULT '',
      status          TEXT NOT NULL DEFAULT 'open',
      unread_admin    INTEGER NOT NULL DEFAULT 0,
      unread_client   INTEGER NOT NULL DEFAULT 0,
      client_seen_at  TIMESTAMPTZ,
      last_message_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      ip              TEXT NOT NULL DEFAULT '',
      created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
    )
  `;
  await raw`CREATE INDEX IF NOT EXISTS idx_support_threads_user ON support_threads (user_id)`;
  await raw`CREATE INDEX IF NOT EXISTS idx_support_threads_last ON support_threads (last_message_at DESC)`;
  await raw`
    CREATE TABLE IF NOT EXISTS support_messages (
      id         SERIAL PRIMARY KEY,
      thread_id  INTEGER NOT NULL REFERENCES support_threads(id) ON DELETE CASCADE,
      sender     TEXT NOT NULL CHECK (sender IN ('client', 'admin')),
      body       TEXT NOT NULL,
      admin_id   INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )
  `;
  await raw`CREATE INDEX IF NOT EXISTS idx_support_messages_thread ON support_messages (thread_id, id)`;

  /* ---------- v32 : bot Telegram (lib/telegram-bot.ts) ---------- */

  // Compte client relié au bot (rappels, confirmations, promos, support).
  await raw`ALTER TABLE users ADD COLUMN IF NOT EXISTS telegram_chat_id TEXT`;
  await raw`ALTER TABLE users ADD COLUMN IF NOT EXISTS telegram_link_token TEXT`;
  await raw`ALTER TABLE users ADD COLUMN IF NOT EXISTS telegram_linked_at TIMESTAMPTZ`;
  await raw`CREATE UNIQUE INDEX IF NOT EXISTS idx_users_telegram_chat ON users (telegram_chat_id) WHERE telegram_chat_id IS NOT NULL`;
  // Conversation de support ouverte depuis Telegram : réponses renvoyées au bot.
  await raw`ALTER TABLE support_threads ADD COLUMN IF NOT EXISTS telegram_chat_id TEXT`;

  /* ---------- v33 : bouquets actuels d'un abonnement (modifiables par le client) ---------- */
  // Même format que iptv_orders.content_prefs : { bouquets: number[], groups: string[] }.
  await raw`ALTER TABLE subscriptions ADD COLUMN IF NOT EXISTS bouquet_prefs JSONB`;
  // Reprise : bouquets choisis à la commande qui a créé l'abonnement.
  await raw`
    UPDATE subscriptions s SET bouquet_prefs = o.content_prefs
    FROM iptv_orders o
    WHERE o.subscription_id = s.id AND o.content_prefs IS NOT NULL AND s.bouquet_prefs IS NULL
  `;

  /* ---------- v34 : aperçu public du catalogue (lib/catalog.ts) ---------- */
  // Copie quotidienne (cron 3 h) des chaînes / films / séries d'une ligne de
  // référence (CATALOG_SERVER / CATALOG_USER / CATALOG_PASS) : la page
  // /catalogue lit cette table, sans appeler le serveur IPTV.
  await raw`
    CREATE TABLE IF NOT EXISTS catalog_items (
      id        SERIAL PRIMARY KEY,
      kind      TEXT NOT NULL CHECK (kind IN ('live', 'movie', 'series')),
      name      TEXT NOT NULL,
      category  TEXT NOT NULL DEFAULT '',
      added_at  TIMESTAMPTZ,
      rating    TEXT NOT NULL DEFAULT ''
    )
  `;
  await raw`CREATE INDEX IF NOT EXISTS idx_catalog_items_kind ON catalog_items (kind, added_at DESC)`;
  // v35 : recherche par nom rapide sur ~200 000 lignes (ILIKE '%…%').
  await raw`CREATE EXTENSION IF NOT EXISTS pg_trgm`;
  await raw`CREATE INDEX IF NOT EXISTS idx_catalog_items_name_trgm ON catalog_items USING gin (name gin_trgm_ops)`;
  // v36 : pays / langue déduit de la catégorie (lib/catalog-countries.ts), filtre de la page.
  await raw`ALTER TABLE catalog_items ADD COLUMN IF NOT EXISTS country TEXT NOT NULL DEFAULT ''`;
  await raw`CREATE INDEX IF NOT EXISTS idx_catalog_items_country ON catalog_items (kind, country, added_at DESC)`;

  await raw`
    INSERT INTO app_meta (key, value)
    VALUES ('schema_version', ${String(SCHEMA_VERSION)})
    ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value
  `;
}

async function ensureSchema(): Promise<void> {
  const raw = connection();

  const check = await raw`SELECT to_regclass('public.subscriptions') AS t`;
  if (check[0]?.t) {
    // Base déjà en place : on ne rejoue les migrations que si nécessaire.
    if ((await readSchemaVersion(raw)) >= SCHEMA_VERSION) return;
    await ensureMigrations(raw);
    return;
  }

  await raw`
    CREATE TABLE IF NOT EXISTS users (
      id            SERIAL PRIMARY KEY,
      name          TEXT NOT NULL,
      email         TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      role          TEXT NOT NULL DEFAULT 'client',
      created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
    )
  `;

  await raw`
    CREATE TABLE IF NOT EXISTS subscriptions (
      id           SERIAL PRIMARY KEY,
      user_id      INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      label        TEXT NOT NULL DEFAULT 'Abonnement',
      server_url   TEXT NOT NULL DEFAULT '',
      username     TEXT NOT NULL DEFAULT '',
      password_enc TEXT NOT NULL DEFAULT '',
      expires_at   DATE,
      status       TEXT NOT NULL DEFAULT 'active',
      note         TEXT NOT NULL DEFAULT '',
      screens      SMALLINT,
      created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
    )
  `;

  await raw`
    CREATE TABLE IF NOT EXISTS login_attempts (
      id           SERIAL PRIMARY KEY,
      email        TEXT NOT NULL,
      ip           TEXT NOT NULL,
      attempted_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )
  `;

  await raw`CREATE INDEX IF NOT EXISTS idx_attempts ON login_attempts (email, ip, attempted_at)`;
  await raw`CREATE INDEX IF NOT EXISTS idx_subs_user ON subscriptions (user_id)`;

  await ensureMigrations(raw);
}

/**
 * Fonction de requête à utiliser partout : sql`SELECT ...`.
 * Garantit que le schéma existe avant la première requête.
 */
export const sql: SqlTag = async (strings, ...values) => {
  if (!schemaReady) {
    schemaReady = ensureSchema().catch((err) => {
      schemaReady = null;
      throw err;
    });
  }
  await schemaReady;
  return connection()(strings, ...values);
};
