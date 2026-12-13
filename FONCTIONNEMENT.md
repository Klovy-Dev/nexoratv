# Fonctionnement de NexoraTV (site nexoratv-vercel)

Documentation de référence sur le fonctionnement du site. Écrite pour se
repérer rapidement dans le code, pas pour remplacer sa lecture.

## 1. Vue d'ensemble

- **Stack** : Next.js (App Router, Server Actions), TypeScript, PostgreSQL
  (via `postgres.js`), déployé sur Vercel.
- **Rôle du site** : vitrine + espace client (self-service) pour un service
  IPTV revendu via le panel **GoldenOTT**. Le client s'inscrit, commande une
  formule, paie par carte (Stripe), et son abonnement est provisionné
  automatiquement.
- Il n'y a pas d'app séparée pour l'admin : `/admin` fait partie du même
  projet Next.js, protégé par rôle.

## 2. Structure des dossiers

```
app/            pages (App Router) : publiques, /profil, /admin, /api
actions/        Server Actions ("use server") : toute la logique métier
                appelée depuis les formulaires
lib/            code serveur réutilisable : accès DB, auth, mails,
                intégration GoldenOTT, Stripe, validation
components/     composants React partagés (boutons, formulaires...)
```

Règle générale du repo : les pages (`app/`) restent fines et lisent les
données via `lib/data.ts` ; les mutations passent par `actions/*.ts` ; les
intégrations externes (GoldenOTT, Stripe, e-mail) sont isolées dans `lib/`.

## 3. Base de données

Une seule base Postgres. Le schéma est créé et migré **automatiquement** au
démarrage (`lib/db.ts`, fonction `ensureSchema`) — pas de migrations à jouer
à la main. Un numéro de version (`SCHEMA_VERSION`) évite de rejouer les
`ALTER TABLE` à chaque requête une fois la base à jour.

Tables principales :

| Table | Rôle |
|---|---|
| `users` | comptes (client/admin), + code et solde de parrainage |
| `subscriptions` | abonnements IPTV actifs, rattachés à un `user` |
| `iptv_offers` | formules vendables sur `/commander` (prix, durée, écrans...) |
| `iptv_orders` | commandes en cours (statuts ci-dessous) |
| `reviews` | avis clients affichés sur le site |
| `device_playlists` | playlists M3U assignées par adresse MAC (portail app) |
| `tuto_sections` | contenu éditable de la page `/tuto` |
| `goldenott_events` | journal d'audit des appels au panel GoldenOTT |
| `referral_rewards` | historique des récompenses de parrainage accordées |
| `password_resets`, `login_attempts`, `stripe_webhook_events` | technique |

## 4. Authentification

- `lib/auth.ts` : sessions par cookie JWT (`nexoratv_session`, 7 jours),
  signé avec `AUTH_SECRET`. Le jeton porte l'identité complète (nom, e-mail,
  rôle) pour éviter une requête DB à chaque page ; `requireAdmin` revérifie
  quand même le rôle en base (un compte rétrogradé perd l'accès aussitôt).
- `middleware.ts` protège `/profil` et `/admin` (redirection vers
  `/connexion` si non connecté) et gère le **mode maintenance** (§10).
- Mots de passe : `bcryptjs`. Réinitialisation par lien à durée de vie
  limitée (`password_resets`), anti-énumération (réponse identique que le
  compte existe ou non).

## 5. Parcours client

### Inscription (`/inscription`)
`actions/auth-actions.ts::registerAction`. Un lien `/inscription?ref=CODE`
pré-remplit le parrainage (voir §7). Les adresses e-mail jetables (yopmail,
temp-mail… : liste publique `disposable-email-domains` rechargée chaque jour,
plus une liste de secours) sont refusées.

### Essai gratuit 24 h (anti-abus)
Contrôles cumulés à l'affichage de `/commander/[id]` et à la commande
(`createOrderAction`, `lib/trial-guard.ts`), admins exemptés sauf l'IP :
- une fois par compte (`hasUsedTrial`) et par IP (`trial_ip_blocks`) ;
- adresse e-mail non jetable et **confirmée par un code à 6 chiffres**
  (valable 15 min, 5 essais, renvoi après 60 s ; `users.email_verified_at`,
  `email_verifications`). Une adresse modifiée par l'admin est à reconfirmer ;
- une fois par **boîte e-mail réelle** : `Jean.Dupont+1@gmail.com` =
  `jeandupont@gmail.com` (« +alias » retiré partout, points retirés chez Gmail) ;
- une fois par **appareil** : identifiant aléatoire gardé dans le navigateur
  (localStorage + cookie `nx_did`) et empreinte du navigateur (canvas, WebGL,
  écran, fuseau, langues, matériel), envoyés par `components/DeviceFields.tsx` ;
- **pas de VPN / proxy / Tor / relais privé** : proxycheck.io
  (`PROXYCHECK_API_KEY` facultatif — 100 vérifications / jour sans clé, 1 000
  avec la clé gratuite ; `TRIAL_VPN_CHECK=off` pour couper). Service
  injoignable = ce critère est ignoré.

Blocages définitifs dans `trial_blocks` (`kind` = `email` / `device` / `fp`) ;
déblocage manuel : `DELETE FROM trial_blocks WHERE ...`.

### Commande (`/commander` → `/commander/[id]`)
1. Le client choisit une offre (`iptv_offers`), le nombre d'écrans si
   l'offre le permet, coche d'éventuelles options (adulte, contenu FR).
2. `createOrderAction` (`actions/order-actions.ts`) crée une ligne
   `iptv_orders` en statut **`awaiting_payment`**, déduit un éventuel crédit
   de parrainage disponible, puis ouvre une session **Stripe Checkout** pour
   le montant restant.
3. Le renouvellement d'un abonnement existant suit le même principe
   (`createRenewalOrderAction`) : bouton « Prolonger cet abonnement » sur
   chaque carte de `/profil` (`app/profil/RenewForm.tsx`). Le client choisit
   une offre payante du même type (ligne / MAG / code, essais exclus) et son
   moyen de paiement (carte, PayPal, Bitcoin). Le prix tient compte du
   nombre d'écrans de l'abonnement ; à la confirmation du paiement, GoldenOTT
   prolonge les **mêmes identifiants**.

### Paiement (Stripe)
- Webhook `POST /api/stripe/webhook`, événement `checkout.session.completed`.
  Vérifie la signature (`STRIPE_WEBHOOK_SECRET`), déduplique (table
  `stripe_webhook_events`), marque la commande payée (`paid_at`,
  `stripe_payment_intent_id`), puis appelle `fulfillPaidOrder`.

### Paiement (Bitcoin, ajouté 2026-09)
`lib/bitcoin.ts`. Paiement on-chain direct sur l'adresse NexoraTV (constante
`DEFAULT_ADDRESS`, surchargeable par `BITCOIN_ADDRESS` ; `BITCOIN_DISABLED=1`
masque l'option). Aucune clé privée côté serveur.
- À la commande, le prix est converti au cours EUR de mempool.space en un
  montant **exact en satoshis, unique** parmi les commandes BTC ouvertes
  (`btc_amount_sats`) : c'est lui qui rattache une transaction à sa
  commande, l'adresse étant partagée. Montant garanti 60 min, recalculé
  ensuite si rien n'a été reçu.
- Page client `/profil/bitcoin/[id]` (QR code BIP21, adresse, montant) qui
  interroge `/api/bitcoin/status` toutes les 20 s. Transaction vue en
  mempool → `btc_txid` ; commande payée après **1 confirmation** →
  `fulfillPaidOrder`.
- Détection aussi à l'ouverture de `/profil`, de `/admin/commandes` et au
  cron quotidien (`sweepBitcoinOrders`).
- Montant différent (frais déduits par une plateforme…) : le client déclare
  son txid (accepté si ≥ 99 % du montant), ou l'admin confirme à la main
  dans `/admin/commandes` (section « Paiements Bitcoin en attente »).
- Commande BTC non payée purgée après 24 h (jamais si une transaction est
  repérée). Refus d'une commande BTC payée : **pas de remboursement
  automatique**, le client est invité par e-mail à donner une adresse de
  remboursement.

### Activation automatique
`lib/order-fulfillment.ts::fulfillPaidOrder` :
- **Nouvel abonnement** → `provisionSubscription` (GoldenOTT) crée la ligne
  / le MAG / le code, l'enregistre dans `subscriptions`, envoie l'e-mail de
  confirmation, et déclenche une éventuelle récompense de parrainage (§7).
- **Renouvellement** → `extendSubscriptionLocal` prolonge l'abonnement
  existant côté GoldenOTT.
- En cas d'échec technique (panel injoignable, crédit revendeur épuisé...),
  la commande repasse en statut **`pending`** : le paiement est déjà
  confirmé, rien n'est perdu, un admin termine à la main depuis
  `/admin/commandes` (`approveOrderAction`).

### Statuts d'une commande (`iptv_orders.status`)
`awaiting_payment` → `pending` (payée) → `fulfilled` (activée) ; ou
`rejected` (refusée + remboursement Stripe auto) / `cancelled` (annulée par
le client avant paiement).

### Espace client (`/profil`)
Onglets : **Mes abonnements** (identifiants, échéance), **Mes commandes**
(suivi + reprise de paiement), **Parrainage** (§7), **Paramètres du compte**.

## 6. Intégration GoldenOTT (panel revendeur)

- `lib/goldenott.ts` : client HTTP brut de l'API revendeur
  (`GOLDENOTT_API_KEY`, jamais exposée côté client — module `server-only`).
  Trois types d'abonnement : `line` (M3U), `mag` (boîtier MAC), `code`
  (code d'activation).
- `lib/goldenott-provision.ts` : couche métier entre les Server Actions et
  ce client — création, prolongation, remboursement, synchronisation —
  chaque opération est journalisée dans `goldenott_events`.
- **Synchronisation planifiée** : cron Vercel quotidien (3h,
  `vercel.json` → `/api/cron/goldenott-sync`) qui reprend le statut réel de
  chaque abonnement GoldenOTT (jusqu'à 200 par exécution, les plus anciens
  d'abord) et purge les commandes/essais expirés.
- **Rappels d'échéance par e-mail** : cron quotidien (8h UTC,
  `/api/cron/expiry-reminders`, `lib/expiry-mail.ts`). Un mail à J-5 (fenêtre
  2-5 jours restants) puis un dernier à J-1 (0-1 jour), abonnements payants
  actifs uniquement (pas les essais), sauté si un renouvellement payé est en
  attente. Dédoublonnage par échéance dans `expiry_reminders` : après un
  renouvellement, les rappels repartent pour la nouvelle date.

## 7. Parrainage (ajouté 2026-09)

- Chaque compte a un **code de parrainage** unique (`users.referral_code`,
  généré à l'inscription) et un **solde de crédit** (`referral_balance_cents`).
- Un lien `/inscription?ref=CODE` enregistre `users.referred_by` sur le
  nouveau compte.
- Dès que ce filleul voit sa **toute première commande payée** activée
  (jamais sur un essai gratuit ni un renouvellement, et uniquement sur une
  offre d'**au moins 1 an** — `isOneYearOrMorePackage`, `lib/goldenott-catalog.ts`),
  le parrain reçoit 5 € de crédit (`grantReferralReward`, `lib/data.ts` —
  constante `REFERRAL_REWARD_CENTS`). Une seule récompense par filleul
  (contrainte unique en base).
- Le crédit est appliqué **automatiquement** à la commande suivante du
  parrain (réservé à la création de la commande, restitué si elle est
  annulée / refusée / abandonnée). Au moins 1 € reste toujours à régler par
  carte (`REFERRAL_MIN_PAYABLE_CENTS`).
- Visible côté client dans `/profil` → onglet **Parrainage** (code, lien à
  copier, solde, historique).

### Calendrier de l'avent (ajouté 2026-12)

- `lib/advent.ts` : 24 cases, une par jour à partir de la date de départ
  (`ADVENT.seasons`, 1er décembre par défaut ; 2026 : du 7 au 30
  décembre, cases ouvrables et bons valables jusqu'au 31/12/2027 — la
  saison 2027, recouverte, n'a donc pas lieu), heure de Paris. L'admin peut simuler n'importe quel jour
  (`/profil?onglet=avent&avent_jour=N`) et réinitialiser ses cases de test. Onglet
  **Calendrier de l'avent** dans `/profil`. Seuls les clients avec un
  abonnement actif (non suspendu, non expiré, hors essai) peuvent ouvrir
  les cases ; les autres voient le calendrier verrouillé avec un lien vers
  `/commander`. L'admin le voit toute l'année et peut ouvrir les cases pour
  tester.
- Chaque case donne un **bon cadeau** nominatif (`gift_vouchers`,
  `lib/vouchers.ts`), valable jusqu'au 31 janvier suivant par défaut (`vouchersUntil`), utilisable sur
  une commande payante (nouvel abonnement ou prolongation) d'une durée
  minimale, un bon par commande :
  - `bonus` : X mois offerts pour Y mois achetés. Le client paie plein tarif ;
    après l'activation, `applyVoucherAfterFulfillment` prolonge l'abonnement
    sur GoldenOTT avec la combinaison de forfaits la moins chère en crédits.
    Un échec est signalé sur Discord et rejouable depuis `/admin/avent`.
  - `percent` / `amount` : remise déduite de `price_cents` à la commande
    (`voucher_discount_cents` garde la trace), au moins 1 € reste à payer.
  - Bon réservé = `order_id` vers une commande en cours ; commande supprimée
    ou annulée → bon de nouveau disponible. Utilisé = `used_at`.
- Contenu par défaut des 24 cases : `ADVENT_PLAN` (`lib/advent.ts`), modifiable
  case par case dans `/admin/avent` (table `advent_days`), qui affiche la
  marge de chaque bon (prix payé − crédits GoldenOTT au coût moyen des achats
  saisis en comptabilité) et liste les bons de tous les clients.
- Ouvertures dans `advent_openings` (une par client / année / jour) ;
  ouverture + création du bon en une seule requête, donc pas de double bon.
  `ADVENT.allowCatchUp` règle le rattrapage des jours passés.

## 8. Espace admin (`/admin`, rôle `admin` uniquement)

- `/admin` : tableau de bord (nombre de clients, abonnements actifs,
  commandes en attente).
- `/admin/commandes` : validation manuelle des commandes payées non encore
  activées automatiquement, refus + remboursement Stripe.
- `/admin/offres` : gestion des formules vendables (`iptv_offers`).
- `/admin/playlist` : playlists M3U par adresse MAC (portail app, §9).
- `/admin/tuto` : contenu éditable de la page publique `/tuto`.

## 9. Portail MAC / application NexoraTV

- `GET /api/playlist?mac=...` : l'application boîtier (Fire TV / Android
  TV / box) interroge cette route avec son adresse MAC pour récupérer sa
  playlist M3U — l'URL M3U réelle n'est jamais exposée côté client.
  L'adresse MAC fait office de secret, comme un portail MAG classique.
- `lib/app-release.ts` : source de vérité des versions d'application =
  le manifeste `update.json` du dépôt `Klovy-Dev/nexoratv-app` (un bloc par
  plateforme : `win-v*`, `android-v*`, `ios-v*`). Sert les liens de
  téléchargement (`/telecharger`, `/apk`) et le code Downloader pour le
  sideload sur boîtier.

## 10. Mode maintenance

- Contrôlé par la variable d'environnement `MAINTENANCE_MODE` (`"true"` =
  actif), lue par `middleware.ts`.
- Actif : tout le site est réécrit vers `/maintenance`, **sauf** pour les
  comptes admin connectés et une liste d'exceptions techniques
  (`/connexion`, `/api`, `/apk`, les binaires de l'app) pour ne pas casser
  les boîtiers déjà installés chez les clients.
- Changer cette variable sur Vercel nécessite un redéploiement pour
  prendre effet en production (les Server/Edge Functions embarquent les
  variables au déploiement).

## 11 bis. Newsletter (e-mails promotionnels)

`lib/newsletter.ts`, admin `/admin/newsletter`.
- **Consentement (RGPD)** : `users.marketing_opt_in`, jamais pré-coché. Case
  facultative à l'inscription, carte « Offres & nouveautés » dans le profil
  (onglet Paramètres du compte). Les comptes existants ne sont pas inscrits.
- **Désinscription** : lien signé (HMAC `AUTH_SECRET`, sans connexion)
  `/newsletter/desinscription?u=…&t=…` dans chaque e-mail, plus les en-têtes
  `List-Unsubscribe` / `List-Unsubscribe-Post` (bouton « Se désabonner » de
  Gmail / Outlook) vers `POST /api/newsletter/unsubscribe`.
- **Campagnes** : objet, aperçu, titre, texte (Markdown léger, `{prenom}` /
  `{nom}`), bouton facultatif, public (tous les inscrits, abonnés actifs,
  anciens clients, sans abonnement). Aperçu, e-mail de test, envoi par lots
  de 100 (API batch Resend), `newsletter_sends` évite les doublons et
  permet de reprendre un envoi interrompu.
- **Site de dev** : envoi limité aux comptes admin inscrits.

## 11 ter. Chat de support

`lib/support.ts`, bulle `components/ChatWidget.tsx` (pages publiques),
boîte de réception `/admin/support` (menu Ventes, badge des non-lus).
- Une conversation par client connecté (`user_id`) ou par visiteur (cookie
  httpOnly `nx_chat`, nom + e-mail demandés au premier message).
- Rafraîchissement par interrogation : `/api/support` (client, toutes les
  4 s chat ouvert / 45 s fermé), `/api/admin/support` (admin, 4 s).
- Alertes : Discord à chaque nouveau message client (une par rafale de
  3 min) sur `DISCORD_SUPPORT_WEBHOOK_URL`, sinon le salon des commandes ;
  e-mail au client quand l'équipe répond et qu'il a quitté le site depuis
  plus de 2 min (lien `/?chat=1` qui rouvre le chat).
- Anti-spam : 3 nouvelles conversations / IP / heure, 8 messages / minute,
  2 000 caractères max, champ piège.

## 11. E-mails

`lib/mail.ts` (envoi via Resend, `RESEND_API_KEY`) + gabarits dans
`lib/order-mail.ts` / `lib/email-layout.ts` : confirmation de commande
acceptée, alerte de provisioning échoué (à l'équipe), refus de commande,
réinitialisation de mot de passe.

## 12. Variables d'environnement (rôle, pas valeur)

| Variable | Rôle |
|---|---|
| `DATABASE_URL` | connexion PostgreSQL |
| `AUTH_SECRET` | signature des sessions JWT |
| `ENCRYPTION_KEY` | chiffrement des mots de passe d'abonnement stockés |
| `GOLDENOTT_API_KEY` / `GOLDENOTT_API_URL` | panel revendeur IPTV |
| `STRIPE_SECRET_KEY` / `STRIPE_PUBLISHABLE_KEY` / `STRIPE_WEBHOOK_SECRET` | paiement carte |
| `RESEND_API_KEY` / `MAIL_FROM` | envoi d'e-mails |
| `CRON_SECRET` | protège la route de synchronisation planifiée |
| `MAINTENANCE_MODE` | active/désactive le mode maintenance |
| `ORDER_NOTIFY_EMAIL` | (optionnel) adresse alertée des nouvelles commandes |

Voir `.env.example` pour la liste complète et les commentaires associés.

## 13. Déploiement

- Hébergé sur Vercel (projet `syrendevs-projects/nexoratv`), déploiement à
  chaque push sur la branche liée. Le cron de synchronisation GoldenOTT est
  déclaré dans `vercel.json`.
- Le schéma DB se met à jour tout seul au premier appel après déploiement
  (`ensureSchema`) — aucune commande de migration à lancer manuellement.

### Site de dev (`dev.nexoratv.fr`)
- Branche Git **`dev`** → déploiement Vercel « Preview » relié au domaine
  `dev.nexoratv.fr`. Les changements se font d'abord sur `dev`, puis
  `dev` est fusionnée dans `main` pour passer en prod.
- **Base séparée** : Neon `nexoratv-dev` (variables `DEVDB_*`, Preview
  uniquement). `lib/db.ts` n'utilise jamais `DATABASE_URL` (prod) en Preview.
- **Accès protégé** : mot de passe navigateur `DEV_SITE_PASSWORD`
  (`middleware.ts`), sauf `/api` (webhooks, appli Windows).
- **Aucun vrai coût** (`IS_DEV_SITE`, `lib/goldenott.ts`) : lignes payantes,
  prolongations et remboursements GoldenOTT simulés (ID négatif) ; seuls
  les essais gratuits sont créés sur le vrai panel. PayPal en sandbox,
  Stripe seulement avec des clés de test. Pas de cron, pas de Discord.
- Partagé avec la prod : `AUTH_SECRET`, `ENCRYPTION_KEY` (pour relire les
  données copiées), `GOLDENOTT_API_KEY`, `RESEND_API_KEY`, `MAIL_FROM`,
  `PROXYCHECK_API_KEY`.
