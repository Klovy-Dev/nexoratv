import Link from "next/link";
import type { Metadata } from "next";
import { requireAdmin } from "@/lib/auth";
import { listThreads, threadById } from "@/lib/support";
import ThreadPanel from "./ThreadPanel";
import AutoRefresh from "@/components/AutoRefresh";

export const metadata: Metadata = { title: "Support — Administration" };
export const dynamic = "force-dynamic";

const FILTERS = [
  ["open", "En cours"],
  ["closed", "Terminées"],
  ["all", "Toutes"],
] as const;

function ago(iso: string): string {
  const min = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (min < 1) return "à l'instant";
  if (min < 60) return `il y a ${min} min`;
  const h = Math.round(min / 60);
  if (h < 24) return `il y a ${h} h`;
  return new Date(iso).toLocaleDateString("fr-FR");
}

export default async function SupportAdminPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireAdmin();
  const sp = await searchParams;
  const filter = (["open", "closed", "all"] as const).find((f) => f === sp.filtre) ?? "open";
  const id = typeof sp.id === "string" ? Number(sp.id) : null;

  const [threads, current] = await Promise.all([
    listThreads(filter),
    id ? threadById(id) : Promise.resolve(null),
  ]);
  const q = (extra: Record<string, string | number>) =>
    `/admin/support?${new URLSearchParams({ filtre: filter, ...Object.fromEntries(Object.entries(extra).map(([k, v]) => [k, String(v)])) })}`;

  return (
    <section>
      <div className="container">
        <AutoRefresh seconds={15} />
        <div className="admin-tabs">
          {FILTERS.map(([f, label]) => (
            <Link key={f} href={`/admin/support?filtre=${f}`} className={f === filter ? "active" : ""}>
              {label}
            </Link>
          ))}
        </div>

        <div className={`sp-layout${current ? " has-thread" : ""}`}>
          <div className="panel sp-inbox">
            <h2>Conversations ({threads.length})</h2>
            {threads.length === 0 ? (
              <p className="muted">Aucune conversation {filter === "open" ? "en cours" : ""}.</p>
            ) : (
              <ul>
                {threads.map((t) => (
                  <li key={t.id}>
                    <Link href={q({ id: t.id })} className={`sp-item${t.id === current?.id ? " is-current" : ""}${t.unread_admin > 0 ? " is-unread" : ""}`}>
                      <span className="sp-avatar">{(t.name || "?").slice(0, 1).toUpperCase()}</span>
                      <span className="sp-item-main">
                        <strong>
                          {t.name || "Visiteur"}
                          {t.user_id ? <em className="sp-tag">client</em> : <em className="sp-tag is-visitor">visiteur</em>}
                        </strong>
                        <small>
                          {t.last_sender === "admin" ? "Vous : " : ""}
                          {t.last_body}
                        </small>
                      </span>
                      <span className="sp-item-side">
                        <time>{ago(t.last_message_at)}</time>
                        {t.unread_admin > 0 && <b>{t.unread_admin}</b>}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {current ? (
            <div className="panel sp-current">
              <div className="sp-current-head">
                <Link href={q({})} className="sp-back">← Conversations</Link>
                <div>
                  <h2>{current.name || "Visiteur"}</h2>
                  <p className="muted">
                    {current.email}
                    {current.user_id && (
                      <>
                        {" · "}
                        <Link href={`/admin?user=${current.user_id}`}>fiche client</Link>
                      </>
                    )}
                  </p>
                </div>
              </div>
              <ThreadPanel key={current.id} threadId={current.id} initialStatus={current.status} />
            </div>
          ) : (
            <div className="panel sp-empty">
              <p className="muted">Sélectionnez une conversation pour la lire et répondre.</p>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
