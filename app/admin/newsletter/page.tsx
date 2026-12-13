import Link from "next/link";
import type { Metadata } from "next";
import { requireAdmin } from "@/lib/auth";
import {
  AUDIENCES,
  IS_DEV_SITE,
  audienceCounts,
  campaignById,
  listCampaigns,
  recipients,
  renderCampaign,
  subscriberStats,
  type Audience,
} from "@/lib/newsletter";
import { formatDate } from "@/lib/validation";
import ConfirmSubmit from "@/components/ConfirmSubmit";
import {
  deleteCampaignAction,
  duplicateCampaignAction,
  sendCampaignAction,
  sendTestAction,
} from "@/actions/newsletter-actions";
import CampaignForm from "./CampaignForm";

export const metadata: Metadata = { title: "Newsletter — Administration" };
export const dynamic = "force-dynamic";
// Envoi par lots dans l'action : laisse le temps de traiter plusieurs lots.
export const maxDuration = 60;

const STATUS_FR = { draft: "Brouillon", sending: "Envoi en cours", sent: "Envoyée" } as const;

const FLASH: Record<string, string> = {
  saved: "Brouillon enregistré.",
  test: "E-mail de test envoyé à votre adresse.",
  "test-erreur": "L'e-mail de test n'a pas pu partir (voir les journaux).",
  supprime: "Brouillon supprimé.",
  copie: "Campagne dupliquée : modifiez-la puis envoyez-la.",
  "envoi-erreur": "L'envoi a échoué (voir les journaux). Vous pouvez relancer : personne ne recevra l'e-mail deux fois.",
};

export default async function NewsletterAdminPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const admin = await requireAdmin();
  const sp = await searchParams;
  const editId = typeof sp.edit === "string" ? Number(sp.edit) : null;
  const ok = typeof sp.ok === "string" ? sp.ok : null;

  const [campaigns, counts, stats, editing] = await Promise.all([
    listCampaigns(),
    audienceCounts(),
    subscriberStats(),
    editId ? campaignById(editId) : Promise.resolve(null),
  ]);

  const audiences = (Object.keys(AUDIENCES) as Audience[]).map(
    (a) => [a, AUDIENCES[a], counts[a]] as [string, string, number],
  );
  const pending = editing ? (await recipients(editing.audience, editing.id)).length : 0;
  const preview = editing
    ? (await renderCampaign(editing, { id: admin.id, name: admin.name, email: admin.email })).html
    : null;

  return (
    <section>
      <div className="container">
        {IS_DEV_SITE && (
          <div className="flash flash-info" style={{ marginBottom: 20 }}>
            Site de dev : les envois ne partent qu&apos;aux comptes <strong>admin</strong>{" "}
            inscrits à la newsletter (la base contient de vrais clients).
          </div>
        )}
        {ok && FLASH[ok] && (
          <div className={`flash ${ok.includes("erreur") ? "flash-error" : "flash-success"}`} style={{ marginBottom: 20 }}>
            {FLASH[ok]}
          </div>
        )}
        {ok === "envoye" && (
          <div className="flash flash-success" style={{ marginBottom: 20 }}>
            Campagne envoyée à {sp.n} personne{Number(sp.n) > 1 ? "s" : ""}.
          </div>
        )}
        {ok === "partiel" && (
          <div className="flash flash-info" style={{ marginBottom: 20 }}>
            {sp.n} e-mails envoyés, {sp.r} restants : cliquez sur « Reprendre l&apos;envoi ».
          </div>
        )}

        <p className="lead" style={{ marginBottom: 20 }}>
          <strong>{stats.optedIn}</strong> client{stats.optedIn > 1 ? "s" : ""} sur {stats.total} ont
          accepté de recevoir nos offres. Les autres ne reçoivent jamais de newsletter (RGPD) :
          ils peuvent s&apos;inscrire depuis leur espace client ou à l&apos;inscription.
        </p>

        <div className="grid-2" style={{ alignItems: "start" }}>
          <div>
            {editing && editing.status !== "draft" ? (
              <div className="panel">
                <h2>{editing.subject}</h2>
                <p className="muted">
                  {STATUS_FR[editing.status]} · {editing.sent_count} envoi
                  {editing.sent_count > 1 ? "s" : ""} · {AUDIENCES[editing.audience]}
                  {editing.sent_at && ` · le ${formatDate(editing.sent_at)}`}
                </p>
                {editing.status === "sending" && pending > 0 && (
                  <form action={sendCampaignAction} style={{ marginTop: 16 }}>
                    <input type="hidden" name="id" value={editing.id} />
                    <ConfirmSubmit className="btn btn-primary" confirm={`Reprendre l'envoi vers ${pending} personne(s) ?`}>
                      Reprendre l&apos;envoi ({pending})
                    </ConfirmSubmit>
                  </form>
                )}
                <form action={duplicateCampaignAction} style={{ marginTop: 12 }}>
                  <input type="hidden" name="id" value={editing.id} />
                  <button type="submit" className="btn btn-ghost">Dupliquer pour une nouvelle campagne</button>
                </form>
              </div>
            ) : (
              <CampaignForm
                key={editing?.id ?? "new"}
                draft={editing}
                audiences={audiences}
              />
            )}

            {editing && editing.status === "draft" && (
              <div className="panel">
                <h2>Envoyer</h2>
                <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
                  <form action={sendTestAction}>
                    <input type="hidden" name="id" value={editing.id} />
                    <button type="submit" className="btn btn-ghost">
                      M&apos;envoyer un test ({admin.email})
                    </button>
                  </form>
                  <form action={sendCampaignAction}>
                    <input type="hidden" name="id" value={editing.id} />
                    <ConfirmSubmit
                      className="btn btn-primary"
                      confirm={`Envoyer « ${editing.subject} » à ${pending} personne(s) ? Cette action est définitive.`}
                    >
                      Envoyer à {pending} personne{pending > 1 ? "s" : ""}
                    </ConfirmSubmit>
                  </form>
                  <form action={deleteCampaignAction}>
                    <input type="hidden" name="id" value={editing.id} />
                    <ConfirmSubmit className="btn btn-danger" confirm="Supprimer ce brouillon ?">
                      Supprimer
                    </ConfirmSubmit>
                  </form>
                </div>
                <p className="hint" style={{ marginTop: 10 }}>
                  Enregistrez vos modifications avant d&apos;envoyer. Chaque e-mail contient un lien de
                  désinscription.
                </p>
              </div>
            )}
          </div>

          <div>
            {preview ? (
              <div className="panel">
                <h2>Aperçu</h2>
                <iframe
                  title="Aperçu de l'e-mail"
                  srcDoc={preview}
                  sandbox=""
                  style={{ width: "100%", height: 640, border: 0, borderRadius: 12, background: "#05060a" }}
                />
              </div>
            ) : (
              <div className="panel">
                <h2>Campagnes</h2>
                <p className="muted">Créez une campagne à gauche : l&apos;aperçu s&apos;affichera ici.</p>
              </div>
            )}
          </div>
        </div>

        <div className="panel">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
            <h2 style={{ margin: 0 }}>Campagnes ({campaigns.length})</h2>
            {editing && (
              <Link href="/admin/newsletter" className="btn btn-ghost btn-sm">
                + Nouvelle campagne
              </Link>
            )}
          </div>
          {campaigns.length === 0 ? (
            <p className="muted" style={{ marginTop: 12 }}>Aucune campagne pour le moment.</p>
          ) : (
            <div className="table-wrap" style={{ marginTop: 12 }}>
              <table className="data">
                <thead>
                  <tr>
                    <th>Objet</th>
                    <th>Destinataires</th>
                    <th>Statut</th>
                    <th>Envois</th>
                    <th>Date</th>
                  </tr>
                </thead>
                <tbody>
                  {campaigns.map((c) => (
                    <tr key={c.id}>
                      <td>
                        <Link href={`/admin/newsletter?edit=${c.id}`}>{c.subject}</Link>
                      </td>
                      <td>{AUDIENCES[c.audience] ?? c.audience}</td>
                      <td>{STATUS_FR[c.status]}</td>
                      <td>{c.sent_count}</td>
                      <td>{formatDate(c.sent_at ?? c.created_at)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
