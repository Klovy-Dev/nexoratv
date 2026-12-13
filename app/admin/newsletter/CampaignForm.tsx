"use client";

import { useActionState } from "react";
import { saveCampaignAction } from "@/actions/newsletter-actions";
import FormErrors from "@/components/FormErrors";
import SubmitButton from "@/components/SubmitButton";
import type { FormState } from "@/lib/types";

const initial: FormState = {};

export interface CampaignDraft {
  id: number;
  subject: string;
  preheader: string;
  title: string;
  body: string;
  cta_label: string;
  cta_url: string;
  audience: string;
}

export default function CampaignForm({
  draft,
  audiences,
}: {
  draft: CampaignDraft | null;
  /** [id, libellé, nombre de destinataires] */
  audiences: [string, string, number][];
}) {
  const [state, action] = useActionState(saveCampaignAction, initial);
  const d = draft;

  return (
    <form action={action} className="panel">
      <h2>{d ? "Modifier la campagne" : "Nouvelle campagne"}</h2>
      <FormErrors state={state} />
      {d && <input type="hidden" name="id" value={d.id} />}

      <div className="form-group">
        <label htmlFor="nl-subject">Objet de l&apos;e-mail *</label>
        <input id="nl-subject" name="subject" className="input" maxLength={200} required
          defaultValue={d?.subject} placeholder="🔥 -30 % sur l'abonnement 1 an, ce week-end seulement" />
      </div>
      <div className="form-group">
        <label htmlFor="nl-pre">Texte d&apos;aperçu</label>
        <input id="nl-pre" name="preheader" className="input" maxLength={200}
          defaultValue={d?.preheader} placeholder="Affiché à côté de l'objet dans la boîte de réception" />
      </div>
      <div className="form-group">
        <label htmlFor="nl-title">Titre dans l&apos;e-mail</label>
        <input id="nl-title" name="title" className="input" maxLength={200}
          defaultValue={d?.title} placeholder="Par défaut : l'objet" />
      </div>
      <div className="form-group">
        <label htmlFor="nl-body">Texte *</label>
        <textarea id="nl-body" name="body" className="textarea" rows={10} required
          defaultValue={d?.body}
          placeholder={"Bonjour {prenom},\n\nCe week-end seulement, profitez de **-30 %** sur l'offre Infinity.\n\n- Toutes les chaînes\n- Films et séries\n- Activation immédiate"} />
        <p className="hint">
          Paragraphes séparés par une ligne vide · <strong>**gras**</strong> · _italique_ ·
          listes avec « - » ou « 1. » · <code>{"{prenom}"}</code> et <code>{"{nom}"}</code> sont
          remplacés par ceux du client.
        </p>
      </div>
      <div className="grid-2">
        <div className="form-group">
          <label htmlFor="nl-cta">Bouton (texte)</label>
          <input id="nl-cta" name="cta_label" className="input" maxLength={60}
            defaultValue={d?.cta_label} placeholder="J'en profite" />
        </div>
        <div className="form-group">
          <label htmlFor="nl-url">Bouton (lien)</label>
          <input id="nl-url" name="cta_url" className="input" maxLength={500}
            defaultValue={d?.cta_url} placeholder="https://nexoratv.fr/commander" />
        </div>
      </div>
      <div className="form-group">
        <label htmlFor="nl-aud">Destinataires</label>
        <select id="nl-aud" name="audience" className="select" defaultValue={d?.audience ?? "all"}>
          {audiences.map(([id, label, n]) => (
            <option key={id} value={id}>
              {label} — {n} personne{n > 1 ? "s" : ""}
            </option>
          ))}
        </select>
        <p className="hint">Uniquement les clients qui ont accepté de recevoir nos offres.</p>
      </div>
      <SubmitButton className="btn btn-primary" pendingLabel="Enregistrement…">
        Enregistrer le brouillon
      </SubmitButton>
    </form>
  );
}
