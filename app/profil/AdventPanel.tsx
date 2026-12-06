import Link from "next/link";
import {
  ADVENT,
  adventBoxDates,
  adventSeasonLabels,
  adventOpeningsForUser,
  hasActiveSubscription,
  type AdventToday,
} from "@/lib/advent";
import { vouchersForUser } from "@/lib/vouchers";
import { describeVoucher } from "@/lib/voucher-format";
import { formatDate } from "@/lib/validation";
import CopyButton from "@/components/CopyButton";
import AdventCalendar from "./AdventCalendar";
import { resetAdventTestAction } from "@/actions/advent-actions";
import ConfirmSubmit from "@/components/ConfirmSubmit";

const STATUS = {
  available: { cls: "badge-active", label: "À utiliser" },
  reserved: { cls: "badge-suspended", label: "Commande en cours" },
  used: { cls: "", label: "Utilisé" },
  expired: { cls: "badge-expired", label: "Expiré" },
} as const;

/** Onglet « Calendrier de l'avent » du profil. */
export default async function AdventPanel({
  userId,
  isAdmin,
  today,
  testDay,
}: {
  userId: number;
  isAdmin: boolean;
  today: AdventToday;
  /** mode test admin : case du jour simulée */
  testDay?: number;
}) {
  const [eligible, opened, vouchers] = await Promise.all([
    hasActiveSubscription(userId),
    adventOpeningsForUser(userId, today.year),
    vouchersForUser(userId),
  ]);
  const canOpen = eligible || isAdmin;
  const active = today.phase === "active";
  const available = vouchers.filter((v) => v.status === "available").length;
  const boxDates = adventBoxDates(today.year);
  const labels = adventSeasonLabels(today.year);

  return (
    <div className="advent">
      <div className="advent-hero">
        <h2>Calendrier de l&apos;avent {today.year}</h2>
        <p>
          Du {boxDates[0]} au {boxDates[ADVENT.lastDay - 1]}, une nouvelle case
          chaque jour, et dans chaque case un bon cadeau : des mois offerts ou une
          remise sur votre prochain abonnement. Case 24, le gros cadeau : 1 an
          offert pour 1 an acheté ! Vos bons sont valables jusqu&apos;au{" "}
          {labels.vouchersUntil}.
          {active &&
            (ADVENT.allowCatchUp
              ? ` Vous avez manqué un jour ? Les cases déjà sorties restent ouvrables jusqu'au ${labels.openUntil}.`
              : " Attention : seule la case du jour peut être ouverte.")}
        </p>
        {opened.length > 0 && (
          <p className="advent-hero-stats">
            {opened.length} case{opened.length > 1 ? "s" : ""} ouverte
            {opened.length > 1 ? "s" : ""} · {available} bon{available > 1 ? "s" : ""} à
            utiliser
          </p>
        )}
      </div>

      {isAdmin && (
        <div className="advent-test">
          <strong>🧪 Mode test admin</strong>
          <span className="muted">
            {testDay
              ? `Simulation du ${boxDates[testDay - 1]} (case ${testDay}) : le calendrier se comporte comme ce jour-là.`
              : "Simulez un jour du calendrier pour tester l'ouverture des cases."}{" "}
            Les bons reçus sont de vrais bons, à votre nom.
          </span>
          <form method="get" action="/profil" className="advent-test-row">
            <input type="hidden" name="onglet" value="avent" />
            <select
              name="avent_jour"
              className="select"
              defaultValue={testDay ?? (today.phase === "active" ? Math.min(today.day, ADVENT.lastDay) : 1)}
              aria-label="Jour simulé"
            >
              {Array.from({ length: ADVENT.lastDay }, (_, i) => (
                <option key={i + 1} value={i + 1}>
                  Case {i + 1} — {boxDates[i]}
                </option>
              ))}
            </select>
            <button type="submit" className="btn btn-primary btn-sm">
              Simuler ce jour
            </button>
            {testDay && (
              <Link href="/profil?onglet=avent" className="btn btn-ghost btn-sm">
                Revenir à aujourd&apos;hui
              </Link>
            )}
          </form>
          {opened.length > 0 && (
            <form action={resetAdventTestAction}>
              <ConfirmSubmit
                className="btn btn-ghost btn-sm"
                confirm="Refermer toutes vos cases et supprimer vos bons de test non utilisés ?"
              >
                Réinitialiser mes cases ({opened.length})
              </ConfirmSubmit>
            </form>
          )}
        </div>
      )}

      {!eligible && !isAdmin && (
        <div className="flash" style={{ margin: "16px 0" }}>
          Le calendrier est réservé aux clients ayant un abonnement actif.{" "}
          <Link href="/commander" style={{ color: "var(--text)", fontWeight: 700 }}>
            Choisir une formule
          </Link>{" "}
          pour ouvrir les cases.
        </div>
      )}

      {today.phase === "upcoming" && (
        <p className="muted" style={{ margin: "16px 0" }}>
          Rendez-vous le {boxDates[0]} pour ouvrir la première case !
        </p>
      )}
      {today.phase === "ended" && (
        <p className="muted" style={{ margin: "16px 0" }}>
          Le calendrier est terminé pour cette année. Joyeuses fêtes ! Vos bons
          restent utilisables jusqu&apos;à leur date de validité.
        </p>
      )}

      <AdventCalendar
        todayDay={today.day}
        boxDates={boxDates}
        active={active}
        allowCatchUp={ADVENT.allowCatchUp}
        canOpen={canOpen}
        opened={opened}
        testDay={testDay}
      />

      <div style={{ marginTop: 28 }}>
        <h3>Mes bons cadeaux</h3>
        {vouchers.length === 0 ? (
          <p className="muted">Ouvrez une case pour recevoir votre premier bon cadeau.</p>
        ) : (
          <>
            <p className="muted" style={{ fontSize: "0.85rem", margin: "4px 0 12px" }}>
              Choisissez un bon au moment de{" "}
              <Link href="/commander" style={{ color: "var(--text)" }}>
                commander
              </Link>{" "}
              ou de prolonger un abonnement (onglet « Mes abonnements »). Un bon par
              commande. Les mois offerts s&apos;ajoutent automatiquement dès que
              l&apos;abonnement est activé.
            </p>
            <div className="order-track">
              {vouchers.map((v) => (
                <div
                  key={v.id}
                  className={`order-track-card dot-${v.status === "available" ? "success" : v.status === "reserved" ? "warning" : "muted"}`}
                >
                  <div className="order-track-main">
                    <strong>{describeVoucher(v)}</strong>
                    <span className="muted">
                      Code {v.code} · valable jusqu&apos;au {formatDate(v.expiresOn)}
                    </span>
                    {v.status === "used" && v.kind === "bonus" && (
                      <span className="order-track-reason">
                        {v.bonusAppliedMonths >= v.bonusMonths
                          ? v.note
                          : "Mois offerts en cours d'ajout par notre équipe."}
                      </span>
                    )}
                  </div>
                  <div className="order-track-side">
                    <span className={`badge ${STATUS[v.status].cls}`}>
                      {STATUS[v.status].label}
                    </span>
                    {v.status === "available" && <CopyButton value={v.code} />}
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
