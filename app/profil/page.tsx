import Link from "next/link";
import type { Metadata } from "next";
import { requireUser } from "@/lib/auth";
import {
  listOffers,
  ordersForUser,
  purgeExpiredTrialsAndRejected,
  referralInfo,
  referralRewardsForUser,
  REFERRAL_REWARD_CENTS,
  subscriptionsForUser,
} from "@/lib/data";
import { appOrigin } from "@/lib/mail";
import { sweepBitcoinOrders } from "@/lib/bitcoin";
import { goldenottConfigured, lineM3uUrl } from "@/lib/goldenott";
import { isTrialPackage, loadGoldenottCatalog } from "@/lib/goldenott-catalog";
import { paypalConfigured } from "@/lib/paypal";
import { bitcoinConfigured } from "@/lib/bitcoin";
import { ORDERS_DISABLED } from "@/lib/orders-maintenance";
import {
  daysUntil,
  expiryLabel,
  formatDate,
  formatPrice,
  initials,
} from "@/lib/validation";
import CopyButton from "@/components/CopyButton";
import QRCode from "qrcode";
import SecretValue from "@/components/SecretValue";
import NameForm from "./NameForm";
import PasswordForm from "./PasswordForm";
import DiscordLinkCard from "./DiscordLinkCard";
import NewsletterCard, { NewsletterInvite } from "./NewsletterCard";
import TelegramCard from "./TelegramCard";
import { sql } from "@/lib/db";
import { marketingOptIn } from "@/lib/newsletter";
import { discordIdForUser } from "@/lib/data";
import { DISCORD_INVITE_URL, TELEGRAM_INVITE_URL } from "@/lib/community-links";
import ProfilTabs, { type ProfilTab } from "./ProfilTabs";
import ContestPanel from "./ContestPanel";
import RenewForm, { type RenewOffer } from "./RenewForm";
import { contestPhase } from "@/lib/contest";
import { adventTestToday, adventToday } from "@/lib/advent";
import AdventPanel from "./AdventPanel";
import { bonusPlan, offerMonths, usableVouchersForUser } from "@/lib/vouchers";
import { voucherAppliesTo } from "@/lib/voucher-format";
import { cancelOrderAction, resumeOrderPaymentAction } from "@/actions/order-actions";
import ConfirmSubmit from "@/components/ConfirmSubmit";
import SubmitButton from "@/components/SubmitButton";
import { offerPriceCents, type Order, type ProviderKind } from "@/lib/types";

export const metadata: Metadata = { title: "Mon profil" };
export const dynamic = "force-dynamic";

const KIND_CRED_LABEL: Record<ProviderKind, string> = {
  line: "Utilisateur",
  mag: "Adresse MAC",
  code: "Code d'activation",
};

const ORDER_STATUS: Record<string, { cls: string; label: string; dot: string }> = {
  awaiting_payment: { cls: "badge-suspended", label: "En attente de paiement", dot: "warning" },
  pending: { cls: "badge-suspended", label: "Payée — activation en cours", dot: "warning" },
  fulfilled: { cls: "badge-active", label: "Activée", dot: "success" },
  rejected: { cls: "badge-expired", label: "Refusée", dot: "danger" },
  cancelled: { cls: "badge", label: "Annulée", dot: "muted" },
};

export default async function ProfilPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requireUser();
  const params = await searchParams;

  await sweepBitcoinOrders(user.id);
  await purgeExpiredTrialsAndRejected();
  const bienvenue = params.bienvenue;
  const commande = params.commande === "1";
  const tabParam = typeof params.onglet === "string" ? params.onglet : undefined;
  const discordStatus =
    params.discord === "linked" || params.discord === "conflict" || params.discord === "error"
      ? params.discord
      : undefined;

  const [subs, orders, referral, referralRewards, origin, discordId] = await Promise.all([
    subscriptionsForUser(user.id),
    ordersForUser(user.id),
    referralInfo(user.id),
    referralRewardsForUser(user.id),
    appOrigin(),
    discordIdForUser(user.id),
  ]);
  // Prolongation sur les mêmes identifiants GoldenOTT : offres payantes du
  // même type (ligne / MAG / code), hors essais.
  const canRenew = !ORDERS_DISABLED && goldenottConfigured();
  const [renewableOffers, renewCatalog] = canRenew
    ? await (async () => {
        const [offers, catalog] = await Promise.all([
          listOffers(true),
          loadGoldenottCatalog(),
        ]);
        return [
          offers.filter(
            (o) => !isTrialPackage(catalog, o.goldenott_package_id) && o.price_cents > 0,
          ),
          catalog,
        ] as const;
      })()
    : ([[], null] as const);
  // Un abonnement d'essai 24 h ne se prolonge pas (cf. createRenewalOrderAction).
  const isTrialSub = (s: { is_trial: boolean; package_id: number | null }) =>
    s.is_trial ||
    Boolean(renewCatalog && s.package_id != null && isTrialPackage(renewCatalog, s.package_id));
  // Bons cadeaux utilisables sur une prolongation.
  const usableVouchers = canRenew ? await usableVouchersForUser(user.id) : [];
  const voucherIdsFor = (packageId: number): number[] => {
    if (!renewCatalog) return [];
    const months = offerMonths(renewCatalog, packageId);
    return usableVouchers
      .filter(
        (v) =>
          voucherAppliesTo(v, months) &&
          (v.kind !== "bonus" || bonusPlan(renewCatalog, packageId, v.bonusMonths)),
      )
      .map((v) => v.id);
  };
  const renewingSubIds = new Set(
    orders
      .filter(
        (o) =>
          o.renew_sub_id &&
          (o.status === "awaiting_payment" || o.status === "pending"),
      )
      .map((o) => o.renew_sub_id),
  );
  const paypalEnabled = paypalConfigured();
  const bitcoinEnabled = bitcoinConfigured();

  const referralLink = referral ? `${origin}/inscription?ref=${referral.code}` : "";

  // QR codes des liens M3U (affichés à la demande, SVG inline).
  const qrSvgs = new Map<number, string>();
  for (const s of subs) {
    const m3u = (s.provider_kind ?? "line") === "line" ? lineM3uUrl(s.server_url, s.username, s.password) : null;
    if (m3u) qrSvgs.set(s.id, await QRCode.toString(m3u, { type: "svg", margin: 1, width: 200 }));
  }

  // Tableau de bord : abonnement principal = actif qui expire en dernier.
  const activeSubs = subs.filter((s) => !s.expired && s.status === "active");
  const mainSub =
    [...activeSubs].sort((a, b) => (daysUntil(b.expires_at) ?? 99999) - (daysUntil(a.expires_at) ?? 99999))[0] ?? null;
  const mainLeft = mainSub ? daysUntil(mainSub.expires_at) : null;

  const visibleOrders = orders.filter(
    (o) =>
      o.status === "pending" ||
      o.status === "awaiting_payment" ||
      o.status === "rejected",
  );
  const pendingCount = orders.filter(
    (o) => o.status === "pending" || o.status === "awaiting_payment",
  ).length;

  /* ---------- Contenu des onglets ---------- */

  const subsPanel = (
    <>
      {subs.length === 0 ? (
        <div className="empty-state">
          <p>Aucun abonnement n&apos;est encore associé à votre compte.</p>
          <p style={{ marginTop: 8 }}>
            <Link href="/commander" style={{ color: "var(--text)" }}>
              Commandez une formule
            </Link>{" "}
            ou{" "}
            <Link href="/contact" style={{ color: "var(--text)" }}>
              contactez le support
            </Link>
            .
          </p>
        </div>
      ) : (
        <>
          {subs.map((sub) => {
            const [cls, text] =
              sub.status === "suspended"
                ? ["badge-suspended", "Suspendu"]
                : sub.expired
                  ? ["badge-expired", "Expiré"]
                  : ["badge-active", "Actif"];
            const kind = sub.provider_kind ?? "line";
            const credValue = kind === "mag" ? sub.mac ?? "" : sub.username;
            const left = daysUntil(sub.expires_at);
            const soon = left !== null && left >= 0 && left <= 7;

            return (
              <div className="sub-card reveal" key={sub.id}>
                <div className="sub-card-head">
                  <div>
                    <h3>{sub.label}</h3>
                    <div
                      className="muted"
                      style={{ fontSize: "0.85rem", marginTop: 2 }}
                    >
                      {sub.expires_at ? (
                        <>
                          Échéance {formatDate(sub.expires_at)}
                          {expiryLabel(sub.expires_at) && (
                            <span
                              className={`expiry-chip${soon ? " soon" : ""}${sub.expired ? " over" : ""}`}
                            >
                              {expiryLabel(sub.expires_at)}
                            </span>
                          )}
                        </>
                      ) : (
                        "Sans date d'expiration"
                      )}
                    </div>
                  </div>
                  <span className={`badge ${cls}`}>{text}</span>
                </div>

                {/* Jauge de temps restant + actions rapides */}
                {(() => {
                  const start = new Date(sub.created_at).getTime();
                  const end = sub.expires_at ? new Date(sub.expires_at).getTime() : null;
                  const pct = end && end > start ? Math.min(100, Math.max(0, ((end - Date.now()) / (end - start)) * 100)) : null;
                  const canBouquets =
                    !isTrialSub(sub) && sub.provider === "goldenott" && sub.provider_ref && sub.package_id && kind !== "code";
                  return (
                    <>
                      {pct != null && !sub.expired && (
                        <div className={`sub-meter${soon ? " is-soon" : ""}`} title={`${left} jour(s) restant(s)`}>
                          <i style={{ width: `${pct}%` }} />
                        </div>
                      )}
                      <div className="sub-actions">
                        <Link href={`/tuto?appareil=${kind === "mag" ? "mag" : "firetv"}`} className="btn btn-ghost btn-sm">📲 Installer</Link>
                        {canBouquets && (
                          <Link href={`/profil/bouquets/${sub.id}`} className="btn btn-ghost btn-sm">🎛 Mes bouquets</Link>
                        )}
                        {sub.provider === "goldenott" && sub.provider_ref && !isTrialSub(sub) && (
                          <a href={`#renew-${sub.id}`} className="btn btn-ghost btn-sm">🔄 Prolonger</a>
                        )}
                        <Link href="/?chat=1" className="btn btn-ghost btn-sm">💬 Aide</Link>
                      </div>
                    </>
                  );
                })()}

                <div className="cred-list">
                  {sub.server_url && (
                    <div className="cred-row">
                      <span className="k">Serveur / URL</span>
                      <span className="v">{sub.server_url}</span>
                      <CopyButton value={sub.server_url} />
                    </div>
                  )}
                  <div className="cred-row">
                    <span className="k">{KIND_CRED_LABEL[kind]}</span>
                    <span className="v">{credValue || "—"}</span>
                    {credValue && <CopyButton value={credValue} />}
                  </div>
                  {kind === "line" && (
                    <div className="cred-row">
                      <span className="k">Mot de passe</span>
                      <SecretValue value={sub.password} />
                    </div>
                  )}
                  {kind === "line" &&
                    (() => {
                      const m3u = lineM3uUrl(
                        sub.server_url,
                        sub.username,
                        sub.password,
                      );
                      return (
                        m3u && (
                          <>
                            <div className="cred-row">
                              <span className="k">Lien M3U</span>
                              <SecretValue value={m3u} />
                            </div>
                            {qrSvgs.get(sub.id) && (
                              <details className="sub-qr">
                                <summary>📷 QR code du lien M3U (à scanner avec votre appli)</summary>
                                <div
                                  className="sub-qr-img"
                                  dangerouslySetInnerHTML={{ __html: qrSvgs.get(sub.id)! }}
                                />
                                <small className="muted">Ne le partagez pas : il contient vos identifiants.</small>
                              </details>
                            )}
                          </>
                        )
                      );
                    })()}
                  {sub.screens && (
                    <div className="cred-row">
                      <span className="k">Écrans simultanés</span>
                      <span className="v" style={{ fontFamily: "inherit" }}>
                        {sub.screens}
                      </span>
                      <span />
                    </div>
                  )}
                  {sub.note && (
                    <div className="cred-row">
                      <span className="k">Note</span>
                      <span className="v" style={{ fontFamily: "inherit" }}>
                        {sub.note}
                      </span>
                      <span />
                    </div>
                  )}
                </div>

                {isTrialSub(sub) ? (
                  <p className="muted" style={{ fontSize: "0.85rem", marginTop: 14 }}>
                    Un essai gratuit ne peut pas être prolongé.{" "}
                    <Link href="/commander" style={{ color: "var(--text)" }}>
                      Choisissez une offre
                    </Link>{" "}
                    pour continuer à regarder NexoraTV.
                  </p>
                ) : canRenew && !(sub.provider === "goldenott" && sub.provider_ref) && (
                  <p className="muted" style={{ fontSize: "0.85rem", marginTop: 14 }}>
                    Pour prolonger cet abonnement,{" "}
                    <Link href="/contact" style={{ color: "var(--text)" }}>
                      contactez le support
                    </Link>
                    .
                  </p>
                )}
                {sub.provider === "goldenott" && sub.provider_ref && !isTrialSub(sub) && (
                  <span id={`renew-${sub.id}`} className="sub-anchor" />
                )}
                {sub.provider === "goldenott" && sub.provider_ref && !isTrialSub(sub) && (
                  <RenewForm
                    subId={sub.id}
                    pending={renewingSubIds.has(sub.id)}
                    paypalEnabled={paypalEnabled}
                    bitcoinEnabled={bitcoinEnabled}
                    vouchers={usableVouchers}
                    offers={renewableOffers
                      .filter((o) => o.kind === kind)
                      .map(
                        (o): RenewOffer => ({
                          id: o.id,
                          title: o.title,
                          duration_label: o.duration_label,
                          // Offre à écrans réglables : ceux de l'abonnement ;
                          // sinon le format fixe de l'offre.
                          screens: o.allow_screens
                            ? sub.screens || o.included_screens || 1
                            : o.included_screens || 1,
                          total_cents: offerPriceCents(
                            o,
                            sub.screens ?? o.included_screens,
                          ),
                          voucher_ids: voucherIdsFor(o.goldenott_package_id),
                        }),
                      )
                      // Par nombre d'écrans, puis du moins cher au plus cher.
                      .sort(
                        (a, b) =>
                          a.screens - b.screens ||
                          a.total_cents - b.total_cents ||
                          a.id - b.id,
                      )}
                  />
                )}
              </div>
            );
          })}
          <p className="muted" style={{ fontSize: "0.85rem" }}>
            Ces informations sont strictement personnelles. Ne les communiquez à
            personne.
          </p>
        </>
      )}
    </>
  );

  const ordersPanel =
    visibleOrders.length > 0 ? (
      <div className="order-track">
        {visibleOrders.map((o: Order) => {
          const s = ORDER_STATUS[o.status] ?? ORDER_STATUS.cancelled;
          return (
            <div className={`order-track-card dot-${s.dot}`} key={o.id}>
              <div className="order-track-main">
                <strong>{o.title}</strong>
                <span className="muted">
                  {formatPrice(o.price_cents)} · commandé le{" "}
                  {formatDate(o.created_at)}
                </span>
                {o.status === "pending" && (
                  <span className="order-track-reason">
                    Paiement confirmé — notre équipe finalise l&apos;activation,
                    vous recevrez un e-mail dès qu&apos;elle est prête.
                  </span>
                )}
                {o.status === "awaiting_payment" && o.payment_provider === "bitcoin" && (
                  <span className="order-track-reason">
                    {o.btc_txid
                      ? "Paiement Bitcoin détecté — en attente de confirmation sur la blockchain, activation automatique."
                      : "Paiement en Bitcoin — en attente de votre transaction."}
                  </span>
                )}
                {o.status === "rejected" && o.admin_note && (
                  <span className="order-track-reason">
                    Motif : {o.admin_note}
                  </span>
                )}
              </div>
              <div className="order-track-side">
                <span className={`badge ${s.cls}`}>{s.label}</span>
                {o.status === "awaiting_payment" && (
                  <form action={resumeOrderPaymentAction} className="inline-form">
                    <input type="hidden" name="order_id" value={o.id} />
                    <SubmitButton
                      className="btn btn-primary btn-sm"
                      pendingLabel="Redirection…"
                    >
                      {o.btc_txid ? "Suivre le paiement" : "Payer maintenant"}
                    </SubmitButton>
                  </form>
                )}
                {o.status === "awaiting_payment" && !o.btc_txid && (
                  <form action={cancelOrderAction} className="inline-form">
                    <input type="hidden" name="order_id" value={o.id} />
                    <ConfirmSubmit
                      className="btn btn-ghost btn-sm"
                      confirm="Annuler cette commande ?"
                    >
                      Annuler
                    </ConfirmSubmit>
                  </form>
                )}
              </div>
            </div>
          );
        })}
      </div>
    ) : (
      <div className="empty-state">
        <p>Aucune commande en cours.</p>
        <p style={{ marginTop: 8 }}>
          <Link href="/commander" style={{ color: "var(--text)" }}>
            Voir les offres
          </Link>
        </p>
      </div>
    );

  const referralPanel = (
    <>
      <div className="empty-state" style={{ textAlign: "left" }}>
        <p>
          Offrez {formatPrice(REFERRAL_REWARD_CENTS)} à un ami : dès sa
          première commande payée, vous recevez {formatPrice(REFERRAL_REWARD_CENTS)}{" "}
          de crédit, déduits automatiquement de votre prochaine commande.
        </p>
      </div>

      {referral && (
        <div className="grid-2" style={{ marginTop: 16 }}>
          <div className="panel">
            <h3 style={{ marginTop: 0 }}>Votre lien de parrainage</h3>
            <div className="cred-list">
              <div className="cred-row">
                <span className="k">Code</span>
                <span className="v">{referral.code}</span>
                <CopyButton value={referral.code} />
              </div>
              <div className="cred-row">
                <span className="k">Lien</span>
                <span className="v" style={{ fontSize: "0.8rem" }}>
                  {referralLink}
                </span>
                <CopyButton value={referralLink} />
              </div>
            </div>
          </div>

          <div className="panel">
            <h3 style={{ marginTop: 0 }}>Votre crédit</h3>
            <div className="order-recap-price" style={{ padding: 0 }}>
              <strong>{formatPrice(referral.balance_cents)}</strong>
            </div>
            <p className="muted" style={{ fontSize: "0.85rem", marginTop: 6 }}>
              Appliqué automatiquement à votre prochaine commande (1 €
              minimum reste toujours à régler par carte).
            </p>
          </div>
        </div>
      )}

      {referralRewards.length > 0 && (
        <div style={{ marginTop: 20 }}>
          <h3>Historique</h3>
          <div className="order-track">
            {referralRewards.map((r) => (
              <div className="order-track-card dot-success" key={r.id}>
                <div className="order-track-main">
                  <strong>{r.referred_name}</strong>
                  <span className="muted">
                    Premier abonnement payé · {formatDate(r.created_at)}
                  </span>
                </div>
                <div className="order-track-side">
                  <span className="badge badge-active">
                    +{formatPrice(r.cents)}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </>
  );

  const newsletterOptIn = await marketingOptIn(user.id);
  const telegramLinked = Boolean(
    ((await sql`SELECT telegram_chat_id FROM users WHERE id = ${user.id}`) as unknown as {
      telegram_chat_id: string | null;
    }[])[0]?.telegram_chat_id,
  );
  const accountPanel = (
    <>
      <div className="grid-2">
        <NameForm currentName={user.name} email={user.email} />
        <PasswordForm />
      </div>
      <div style={{ marginTop: 20 }}>
        <NewsletterCard optedIn={newsletterOptIn} />
      </div>
      <div style={{ marginTop: 20 }}>
        <TelegramCard linked={telegramLinked} />
      </div>
      <div style={{ marginTop: 20 }}>
        <DiscordLinkCard discordId={discordId} status={discordStatus} />
      </div>
    </>
  );

  // Calendrier de l'avent : visible pendant l'ouverture des cases puis jusqu'à
  // la fin de validité des bons ; l'admin le voit toute
  // l'année pour préparer / tester.
  // Mode test admin : ?avent_jour=N simule le jour d'ouverture de la case N.
  const adventTestDay =
    user.role === "admin" && typeof params.avent_jour === "string"
      ? adventTestToday(Number(params.avent_jour))
      : null;
  const advent = adventTestDay ?? adventToday();
  const showAdvent =
    advent.phase === "active" || advent.phase === "ended" || user.role === "admin";

  const tabs: ProfilTab[] = [
    { id: "abonnements", label: "Mes abonnements", content: subsPanel },
    ...(showAdvent
      ? [
          {
            id: "avent",
            label: "🎄 Calendrier de l'avent",
            content: (
              <AdventPanel
                userId={user.id}
                isAdmin={user.role === "admin"}
                today={advent}
                testDay={adventTestDay?.day}
              />
            ),
          },
        ]
      : []),
    {
      id: "commandes",
      label: "Mes commandes",
      badge: pendingCount || undefined,
      content: ordersPanel,
    },
    { id: "parrainage", label: "Parrainage", content: referralPanel },
    // Visible par les clients à partir du lancement ; l'admin le voit avant
    // pour vérifier.
    ...(contestPhase() === "active" ||
    contestPhase() === "ended" ||
    (user.role === "admin" && contestPhase() === "upcoming")
      ? [
          {
            id: "concours",
            label: "Concours",
            content: <ContestPanel userId={user.id} origin={origin} />,
          },
        ]
      : []),
    { id: "compte", label: "Paramètres du compte", content: accountPanel },
  ];

  return (
    <section style={{ paddingTop: 60 }}>
      <div className="container" style={{ maxWidth: 900 }}>
        {bienvenue && (
          <div className="flash flash-success" style={{ marginBottom: 20 }}>
            Bienvenue sur NexoraTV, votre compte a été créé.
          </div>
        )}
        {commande && (
          <div className="flash flash-success" style={{ marginBottom: 20 }}>
            Paiement reçu, merci ! Votre abonnement est activé automatiquement
            — vous recevrez un e-mail dès qu&apos;il est prêt.
          </div>
        )}

        {/* ---------- Tableau de bord ---------- */}
        <div className="dash reveal">
          <div className="dash-hello">
            <div className="profile-avatar">{initials(user.name)}</div>
            <div>
              <h1>Bonjour {user.name.split(" ")[0]} 👋</h1>
              <div className="meta">
                {user.email} · membre depuis {formatDate(user.created_at)}
                {user.role === "admin" && <span className="badge badge-admin" style={{ marginLeft: 8 }}>Admin</span>}
              </div>
            </div>
            <div className="dash-hello-cta">
              {user.role === "admin" && (
                <Link href="/admin" className="btn btn-ghost btn-sm">Espace admin</Link>
              )}
              <Link href="/commander" className="btn btn-primary btn-sm">Commander</Link>
            </div>
          </div>

          <div className="dash-tiles">
            <div className={`dash-tile is-main${mainLeft != null && mainLeft <= 7 ? " is-soon" : ""}`}>
              {mainSub ? (
                <>
                  <span className="dash-k">Mon abonnement · {mainSub.label}</span>
                  <strong className="dash-v">
                    {mainLeft == null ? "Illimité" : mainLeft <= 0 ? "Expire aujourd'hui" : `${mainLeft} jour${mainLeft > 1 ? "s" : ""}`}
                  </strong>
                  <span className="dash-s">
                    {mainSub.expires_at ? `restant${mainLeft != null && mainLeft > 1 ? "s" : ""} · jusqu'au ${formatDate(mainSub.expires_at)}` : "sans date d'expiration"}
                  </span>
                  {!isTrialSub(mainSub) && mainSub.provider === "goldenott" && mainSub.provider_ref && (
                    <a href={`#renew-${mainSub.id}`} className="dash-link">Prolonger →</a>
                  )}
                </>
              ) : (
                <>
                  <span className="dash-k">Mon abonnement</span>
                  <strong className="dash-v">Aucun actif</strong>
                  <span className="dash-s">Essai gratuit 24 h ou formule complète</span>
                  <Link href="/commander" className="dash-link">Voir les offres →</Link>
                </>
              )}
            </div>
            <div className="dash-tile">
              <span className="dash-k">Abonnements actifs</span>
              <strong className="dash-v">{activeSubs.length}</strong>
              <span className="dash-s">{subs.length - activeSubs.length > 0 ? `${subs.length - activeSubs.length} expiré(s)` : "tout est à jour"}</span>
            </div>
            <div className="dash-tile">
              <span className="dash-k">Crédit parrainage</span>
              <strong className="dash-v">{formatPrice(referral?.balance_cents ?? 0)}</strong>
              <span className="dash-s">déduit de votre prochaine commande</span>
            </div>
            <div className="dash-tile">
              <span className="dash-k">Bons cadeaux</span>
              <strong className="dash-v">{usableVouchers.length}</strong>
              <span className="dash-s">{usableVouchers.length ? "utilisables à la commande" : "aucun pour le moment"}</span>
            </div>
          </div>

          <div className="dash-quick">
            <Link href="/tuto">📲 Installer sur un appareil</Link>
            {mainSub && !isTrialSub(mainSub) && mainSub.provider === "goldenott" && mainSub.provider_ref && mainSub.package_id && (mainSub.provider_kind ?? "line") !== "code" && (
              <Link href={`/profil/bouquets/${mainSub.id}`}>🎛 Modifier mes bouquets</Link>
            )}
            <Link href="/profil?onglet=parrainage">🤝 Parrainer un ami</Link>
            <Link href="/?chat=1">💬 Contacter le support</Link>
            <a href={TELEGRAM_INVITE_URL} target="_blank" rel="noopener noreferrer">✈️ Telegram</a>
            <a href={DISCORD_INVITE_URL} target="_blank" rel="noopener noreferrer">🎮 Discord</a>
          </div>

          {!newsletterOptIn && <NewsletterInvite />}
        </div>

        <ProfilTabs
          tabs={tabs}
          initial={
            commande
              ? subs.length > 0
                ? "abonnements"
                : "commandes"
              : tabParam
          }
        />
      </div>
    </section>
  );
}
