"use client";

import { useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { openAdventDayAction } from "@/actions/advent-actions";
import CopyButton from "@/components/CopyButton";
import { formatDate } from "@/lib/validation";

export interface AdventOpenedCase {
  day: number;
  message: string;
  voucher: {
    code: string;
    title: string;
    description: string;
    expiresOn: string;
    status: "available" | "reserved" | "used" | "expired";
  } | null;
}

/** Ordre d'affichage mélangé (fixe), comme un vrai calendrier de l'avent. */
const LAYOUT = [
  7, 19, 3, 14, 22, 1, 11, 17, 5, 24, 9, 13, 20, 2, 16, 8, 23, 12, 4, 18, 10, 21, 6, 15,
];

const STATUS_LABEL = {
  available: "À utiliser",
  reserved: "Commande en cours",
  used: "Utilisé",
  expired: "Expiré",
} as const;

export default function AdventCalendar({
  todayDay,
  boxDates,
  active,
  allowCatchUp,
  canOpen,
  opened: initialOpened,
  testDay,
}: {
  /** case du jour (0 = pas encore commencé, 25 = terminé) */
  todayDay: number;
  /** date d'ouverture de chaque case, ex. « 7 décembre » */
  boxDates: string[];
  /** pendant les 24 jours d'ouverture */
  active: boolean;
  allowCatchUp: boolean;
  /** abonnement actif (ou admin) */
  canOpen: boolean;
  opened: AdventOpenedCase[];
  /** mode test admin : case du jour simulée */
  testDay?: number;
}) {
  const router = useRouter();
  const [opened, setOpened] = useState(
    () => new Map(initialOpened.map((o) => [o.day, o])),
  );
  const [shown, setShown] = useState<{ item: AdventOpenedCase; fresh: boolean } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busyDay, setBusyDay] = useState<number | null>(null);
  const [, startTransition] = useTransition();

  // Cases réinitialisées côté serveur (mode test admin) : on repart de zéro.
  useEffect(() => {
    setOpened((prev) =>
      initialOpened.length < prev.size
        ? new Map(initialOpened.map((o) => [o.day, o]))
        : prev,
    );
  }, [initialOpened]);

  useEffect(() => {
    if (!shown) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setShown(null);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [shown]);

  const openable = (day: number) =>
    canOpen &&
    active &&
    day <= todayDay &&
    (allowCatchUp || day === todayDay) &&
    !opened.has(day);

  const onClick = (day: number) => {
    setError(null);
    const already = opened.get(day);
    if (already) {
      setShown({ item: already, fresh: false });
      return;
    }
    if (!openable(day) || busyDay !== null) return;

    setBusyDay(day);
    startTransition(async () => {
      try {
        const res = await openAdventDayAction(day, testDay);
        if (!res.ok) {
          setError(res.error);
          return;
        }
        const item = res.opening;
        setOpened((prev) => new Map(prev).set(item.day, item));
        setShown({ item, fresh: true });
        // Met à jour la liste « Mes bons cadeaux » sous le calendrier.
        router.refresh();
      } catch {
        setError("Impossible d'ouvrir la case pour le moment, réessayez.");
      } finally {
        setBusyDay(null);
      }
    });
  };

  const v = shown?.item.voucher;

  return (
    <>
      {error && (
        <div className="flash flash-error" style={{ marginBottom: 16 }} role="alert">
          {error}
        </div>
      )}

      <div className="advent-grid">
        {LAYOUT.map((day) => {
          const item = opened.get(day);
          const isOpenable = openable(day);
          const isToday = active && day === todayDay;
          const future = day > todayDay;
          const state = item ? "opened" : isOpenable ? "ready" : future ? "locked" : "missed";
          const label = item
            ? `Case ${day} ouverte : ${item.voucher?.title ?? ""}`
            : isOpenable
              ? `Ouvrir la case ${day}`
              : future
                ? `Case ${day}, s'ouvre le ${boxDates[day - 1]}`
                : `Case ${day}`;

          return (
            <button
              key={day}
              type="button"
              className={`advent-case advent-${state}${isToday ? " advent-today" : ""}`}
              onClick={() => onClick(day)}
              disabled={state === "locked" || state === "missed" || busyDay === day}
              aria-label={label}
              title={label}
            >
              <span className="advent-num">{day}</span>
              {state === "opened" && (
                <span className="advent-sub">{item?.voucher?.title ?? "Ouverte"}</span>
              )}
              {state === "ready" && (
                <span className="advent-sub">{busyDay === day ? "…" : "Ouvrir"}</span>
              )}
              {state === "locked" && <span className="advent-sub">🔒</span>}
            </button>
          );
        })}
      </div>

      {shown && (
        <div className="advent-modal-backdrop" onClick={() => setShown(null)}>
          <div
            className={`advent-modal${shown.fresh ? " fresh" : ""}`}
            role="dialog"
            aria-modal="true"
            aria-labelledby="advent-modal-title"
            onClick={(e) => e.stopPropagation()}
          >
            <span className="advent-modal-day">
              Case {shown.item.day} · {boxDates[shown.item.day - 1]}
            </span>
            <h3 id="advent-modal-title">{v?.title ?? "Joyeuses fêtes !"}</h3>
            <p className="advent-modal-msg">{shown.item.message}</p>
            {v && (
              <div className="advent-voucher">
                <span className="advent-voucher-label">Bon cadeau</span>
                <strong>{v.description}</strong>
                <div className="advent-voucher-code">
                  <code>{v.code}</code>
                  <CopyButton value={v.code} />
                </div>
                <span className="advent-voucher-meta">
                  {STATUS_LABEL[v.status]} · valable jusqu&apos;au {formatDate(v.expiresOn)}
                </span>
              </div>
            )}
            <p className="hint" style={{ marginBottom: 16 }}>
              Il est déjà enregistré sur votre compte : choisissez-le simplement au
              moment de commander ou de prolonger un abonnement.
            </p>
            <div style={{ display: "flex", gap: 10, justifyContent: "center", flexWrap: "wrap" }}>
              {v?.status === "available" && (
                <Link href="/commander" className="btn btn-primary">
                  En profiter
                </Link>
              )}
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => setShown(null)}
                autoFocus
              >
                Fermer
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
