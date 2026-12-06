import Link from "next/link";
import type { Metadata } from "next";
import { requireAdmin } from "@/lib/auth";
import {
  ADVENT,
  adventAdminStats,
  adventBoxDates,
  adventSeasonLabels,
  adventVouchersUntil,
  adventDays,
  adventToday,
} from "@/lib/advent";
import { listOffers } from "@/lib/data";
import { loadGoldenottCatalog } from "@/lib/goldenott-catalog";
import { allVouchers, creditUnitCostCents, voucherMargins } from "@/lib/vouchers";
import { describeVoucher, monthsLabel } from "@/lib/voucher-format";
import { formatDate, formatDateTime, formatPrice } from "@/lib/validation";
import {
  markVoucherBonusDoneAction,
  resetAdventDayAction,
  retryVoucherBonusAction,
} from "@/actions/advent-actions";
import ConfirmSubmit from "@/components/ConfirmSubmit";
import SubmitButton from "@/components/SubmitButton";
import AdventDayForm from "./AdventDayForm";

export const metadata: Metadata = { title: "Calendrier de l'avent — Administration" };
export const dynamic = "force-dynamic";

const PHASE_LABEL = {
  upcoming: "Pas encore commencé",
  active: "En cours",
  ended: "Terminé",
  off: "Hors saison",
} as const;

const STATUS = {
  available: { cls: "badge-active", label: "Disponible" },
  reserved: { cls: "badge-suspended", label: "Commande en cours" },
  used: { cls: "", label: "Utilisé" },
  expired: { cls: "badge-expired", label: "Expiré" },
} as const;

export default async function AdminAdventPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireAdmin();
  const params = await searchParams;
  const today = adventToday();
  const asked = Number(params.annee);
  const year =
    Number.isInteger(asked) && asked >= 2024 && asked <= 2100 ? asked : today.year;
  const isCurrentYear = year === today.year;
  const boxDates = adventBoxDates(year);
  const labels = adventSeasonLabels(year);

  const [days, stats, offers, catalog, unitCost, vouchers] = await Promise.all([
    adventDays(year),
    adventAdminStats(year),
    listOffers(true),
    loadGoldenottCatalog(),
    creditUnitCostCents(),
    allVouchers("advent"),
  ]);

  const analysed = days.map((d) => {
    const margins = voucherMargins(d, offers, catalog, unitCost);
    const known = margins.filter((m) => m.marginCents != null);
    const worst = known[0] ?? null; // trié de la pire à la meilleure marge
    return { ...d, margins, worst, impossible: margins.some((m) => m.bonusImpossible) };
  });
  const losing = analysed.filter((d) => d.worst && d.worst.marginCents! < 0).length;
  const unusable = analysed.filter((d) => d.margins.length === 0).length;
  const pendingBonus = vouchers.filter(
    (v) => v.status === "used" && v.kind === "bonus" && v.bonusAppliedMonths < v.bonusMonths,
  );
  const configured = days.filter((d) => d.configured).length;

  return (
    <section>
      <div className="container">
        <div className="panel">
          <h2>
            Calendrier de l&apos;avent {year}{" "}
            {isCurrentYear && (
              <span className={`badge ${today.phase === "active" ? "badge-active" : ""}`}>
                {PHASE_LABEL[today.phase]}
              </span>
            )}
          </h2>
          <p className="muted">
            Du {boxDates[0]} au {boxDates[ADVENT.lastDay - 1]} (une case par jour ;
            dates réglables dans <code>ADVENT.seasons</code>,{" "}
            <code>lib/advent.ts</code>), chaque client ayant un abonnement
            actif (payant, non suspendu, non expiré — essais exclus) ouvre une case
            par jour dans l&apos;onglet « Calendrier de l&apos;avent » de son{" "}
            <Link href="/profil?onglet=avent">profil</Link> et reçoit un{" "}
            <strong>bon cadeau nominatif</strong>, valable jusqu&apos;au{" "}
            {formatDate(adventVouchersUntil(year))}.{" "}
            {ADVENT.allowCatchUp
              ? `Les cases déjà sorties restent ouvrables jusqu'au ${labels.openUntil}.`
              : "Seule la case du jour peut être ouverte."}
          </p>
          <ul className="muted" style={{ margin: "10px 0 0 20px" }}>
            <li>
              <strong>Aucun cadeau sans achat :</strong> chaque bon ne s&apos;utilise
              que sur une commande payante (nouvel abonnement ou prolongation)
              d&apos;une durée minimale. Un seul bon par commande.
            </li>
            <li>
              <strong>Mois offerts :</strong> le client paie son abonnement plein tarif,
              puis les mois offerts sont ajoutés automatiquement sur GoldenOTT après
              l&apos;activation (forfaits les moins chers en crédits).
            </li>
            <li>
              <strong>Remises :</strong> déduites du prix ; au moins 1 € reste
              toujours à payer.
            </li>
          </ul>
          <p style={{ marginTop: 12, display: "flex", gap: 8, flexWrap: "wrap" }}>
            <Link href="/profil?onglet=avent" className="btn btn-ghost btn-sm">
              Voir comme un client
            </Link>
            {isCurrentYear ? (
              <Link href={`/admin/avent?annee=${today.year + 1}`} className="btn btn-ghost btn-sm">
                Préparer {today.year + 1}
              </Link>
            ) : (
              <Link href="/admin/avent" className="btn btn-ghost btn-sm">
                Revenir à {today.year}
              </Link>
            )}
          </p>
        </div>

        {catalog.error && (
          <p className="flash flash-error" style={{ marginBottom: 20 }}>
            GoldenOTT injoignable ({catalog.error}) : marges non calculables, et les
            mois offerts ne pourront pas être ajoutés automatiquement.
          </p>
        )}
        {unitCost == null && (
          <p className="flash flash-error" style={{ marginBottom: 20 }}>
            Aucun achat de crédits saisi : impossible de calculer la marge des bons.
            Renseignez vos achats dans{" "}
            <Link href="/admin/comptabilite/credits">Comptabilité → Achats de crédits</Link>.
          </p>
        )}
        {losing > 0 && (
          <p className="flash flash-error" style={{ marginBottom: 20 }}>
            ⚠️ {losing} case{losing > 1 ? "s" : ""} vous ferai{losing > 1 ? "ent" : "t"}{" "}
            perdre de l&apos;argent sur au moins une offre (marge en rouge ci-dessous).
            Modifiez-la{losing > 1 ? "s" : ""} avant que les clients ne l&apos;ouvrent.
          </p>
        )}
        {unusable > 0 && !catalog.error && (
          <p className="flash flash-error" style={{ marginBottom: 20 }}>
            {unusable} case{unusable > 1 ? "s" : ""} ne s&apos;applique
            {unusable > 1 ? "nt" : ""} à aucune de vos offres actuelles (durée
            minimale trop longue ou mois offerts impossibles à ajouter).
          </p>
        )}
        {pendingBonus.length > 0 && (
          <p className="flash flash-error" style={{ marginBottom: 20 }}>
            🎁 {pendingBonus.length} bon{pendingBonus.length > 1 ? "s" : ""} « mois
            offerts » à finaliser : voir « Bons cadeaux des clients » plus bas.
          </p>
        )}

        <div className="stat-row">
          <div className="stat">
            <strong>{stats.eligibleUsers}</strong>
            <span>Clients éligibles (abonnement actif)</span>
          </div>
          <div className="stat">
            <strong>{stats.participants}</strong>
            <span>Clients ayant ouvert au moins une case</span>
          </div>
          <div className="stat">
            <strong>{stats.totalOpenings}</strong>
            <span>Bons distribués</span>
          </div>
          <div className="stat">
            <strong>{stats.vouchersUsed}</strong>
            <span>Bons utilisés (commandes payées)</span>
          </div>
        </div>

        <div className="panel">
          <h2>
            Les 24 bons cadeaux ({configured} modifié{configured > 1 ? "s" : ""}, les
            autres suivent le plan recommandé)
          </h2>
          <p className="muted" style={{ marginBottom: 16 }}>
            Marge = ce que le client paie − coût des crédits GoldenOTT (forfait acheté
            + mois offerts), au coût moyen de vos achats de crédits
            {unitCost != null ? ` (${formatPrice(Math.round(unitCost))} le crédit)` : ""},
            pour 1 écran. On affiche le pire cas parmi les offres concernées. Un bon
            modifié ne change rien pour les clients qui l&apos;ont déjà reçu.
          </p>
          <div className="contest-admin-list">
            {analysed.map((d) => {
              const s = stats.perDay.get(d.day);
              const isToday = isCurrentYear && today.phase === "active" && today.day === d.day;
              const bad = d.worst != null && d.worst.marginCents! < 0;
              return (
                <details key={d.day} className="contest-admin-row" open={isToday || bad}>
                  <summary>
                    <span className="contest-rank">{d.day}</span>
                    <span className="contest-who">
                      <strong>{d.title}</strong>
                      <span className="muted">
                        {boxDates[d.day - 1]} · {describeVoucher(d)}
                      </span>
                    </span>
                    {isToday && <span className="badge badge-active">Aujourd&apos;hui</span>}
                    {d.configured && <span className="badge">Modifié</span>}
                    <span className="contest-score">
                      {d.worst ? (
                        <span className={bad ? "margin-bad" : "margin-ok"}>
                          marge mini {formatPrice(d.worst.marginCents!)}
                        </span>
                      ) : d.margins.length === 0 ? (
                        <span className="margin-bad">aucune offre concernée</span>
                      ) : (
                        <span className="muted">marge inconnue</span>
                      )}
                      <span className="muted">
                        {" "}
                        · {s?.openings ?? 0} ouvert{(s?.openings ?? 0) > 1 ? "s" : ""} ·{" "}
                        {s?.used ?? 0} utilisé{(s?.used ?? 0) > 1 ? "s" : ""}
                      </span>
                    </span>
                  </summary>

                  {d.margins.length > 0 && (
                    <div className="table-wrap" style={{ marginBottom: 16 }}>
                      <table className="data">
                        <thead>
                          <tr>
                            <th>Offre concernée</th>
                            <th>Le client paie</th>
                            <th>Il obtient</th>
                            <th>Coût crédits</th>
                            <th>Votre marge</th>
                          </tr>
                        </thead>
                        <tbody>
                          {d.margins.map((m) => (
                            <tr key={m.offerId}>
                              <td>{m.title}</td>
                              <td>{formatPrice(m.paidCents)}</td>
                              <td>
                                {monthsLabel(m.months + (d.kind === "bonus" ? d.bonusMonths : 0))}
                                {m.bonusImpossible && (
                                  <div className="margin-bad" style={{ fontSize: "0.8rem" }}>
                                    Aucun forfait GoldenOTT pour offrir {monthsLabel(d.bonusMonths)}
                                  </div>
                                )}
                              </td>
                              <td>{m.costCents != null ? formatPrice(m.costCents) : "?"}</td>
                              <td>
                                {m.marginCents != null ? (
                                  <span className={m.marginCents < 0 ? "margin-bad" : "margin-ok"}>
                                    {formatPrice(m.marginCents)}
                                  </span>
                                ) : (
                                  "?"
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}

                  <AdventDayForm year={year} day={d} />
                  {d.configured && (
                    <form action={resetAdventDayAction} style={{ marginTop: 10 }}>
                      <input type="hidden" name="year" value={year} />
                      <input type="hidden" name="day" value={d.day} />
                      <ConfirmSubmit
                        className="btn btn-ghost btn-sm"
                        confirm={`Remettre la case ${d.day} sur le plan recommandé ?`}
                      >
                        Revenir au plan recommandé
                      </ConfirmSubmit>
                    </form>
                  )}
                </details>
              );
            })}
          </div>
        </div>

        <div className="panel">
          <h2>Bons cadeaux des clients ({vouchers.length})</h2>
          {vouchers.length === 0 ? (
            <p className="muted">Aucun bon distribué pour le moment.</p>
          ) : (
            <div className="table-wrap">
              <table className="data">
                <thead>
                  <tr>
                    <th>Client</th><th>Bon</th><th>Statut</th><th>Commande / suivi</th>
                  </tr>
                </thead>
                <tbody>
                  {vouchers.map((v) => {
                    const bonusPending =
                      v.status === "used" && v.kind === "bonus" && v.bonusAppliedMonths < v.bonusMonths;
                    return (
                      <tr key={v.id}>
                        <td>
                          <Link href={`/admin?user=${v.userId}`}>{v.userName}</Link>
                          <div className="muted" style={{ fontSize: "0.8rem" }}>{v.userEmail}</div>
                        </td>
                        <td>
                          {describeVoucher(v)}
                          <div className="muted" style={{ fontSize: "0.8rem" }}>
                            {v.code} · reçu le {formatDateTime(v.createdAt)}
                          </div>
                        </td>
                        <td>
                          <span className={`badge ${STATUS[v.status].cls}`}>
                            {STATUS[v.status].label}
                          </span>
                        </td>
                        <td>
                          {v.orderTitle ?? "—"}
                          {v.usedAt && (
                            <div className="muted" style={{ fontSize: "0.8rem" }}>
                              utilisé le {formatDateTime(v.usedAt)}
                            </div>
                          )}
                          {v.note && (
                            <div
                              className={bonusPending ? "margin-bad" : "muted"}
                              style={{ fontSize: "0.8rem" }}
                            >
                              {v.note}
                            </div>
                          )}
                          {bonusPending && (
                            <div className="table-actions" style={{ marginTop: 6 }}>
                              <form action={retryVoucherBonusAction}>
                                <input type="hidden" name="voucher_id" value={v.id} />
                                <SubmitButton className="btn btn-primary btn-sm" pendingLabel="…">
                                  Réessayer l&apos;ajout
                                </SubmitButton>
                              </form>
                              <form action={markVoucherBonusDoneAction}>
                                <input type="hidden" name="voucher_id" value={v.id} />
                                <ConfirmSubmit
                                  className="btn btn-ghost btn-sm"
                                  confirm="Confirmer que les mois offerts ont été ajoutés à la main sur GoldenOTT ?"
                                >
                                  Ajouté à la main
                                </ConfirmSubmit>
                              </form>
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
