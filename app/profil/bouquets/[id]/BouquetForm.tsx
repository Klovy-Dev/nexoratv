"use client";

import { useActionState } from "react";
import Link from "next/link";
import { updateMyBouquetsAction } from "@/actions/bouquet-actions";
import ContentPicker from "@/components/ContentPicker";
import FormErrors from "@/components/FormErrors";
import SubmitButton from "@/components/SubmitButton";
import type { PackageBouquets } from "@/lib/goldenott";

export default function BouquetForm({
  subId,
  catalog,
  initialIds,
}: {
  subId: number;
  catalog: PackageBouquets;
  initialIds: number[] | null;
}) {
  const [state, action] = useActionState(updateMyBouquetsAction, {});

  if (state.ok) {
    return (
      <div className="panel" style={{ textAlign: "center" }}>
        <h2>{state.manual ? "Demande transmise ✓" : "Bouquets mis à jour ✓"}</h2>
        <p className="muted" style={{ margin: "8px 0 20px" }}>
          {state.manual
            ? "Notre équipe applique votre nouvelle sélection à votre ligne au plus vite ; vous serez prévenu dans le chat."
            : "Votre nouvelle sélection est active. Dans votre application, rechargez la playlist (ou redémarrez l'appli) pour la voir."}
        </p>
        <Link href="/profil" className="btn btn-primary">Retour à mon espace</Link>
      </div>
    );
  }

  return (
    <form action={action} className="panel">
      <FormErrors state={state} />
      <input type="hidden" name="sub_id" value={subId} />
      <ContentPicker catalog={catalog} initialIds={initialIds} />
      <SubmitButton className="btn btn-primary btn-block btn-lg" pendingLabel="Enregistrement…">
        Enregistrer mes bouquets
      </SubmitButton>
    </form>
  );
}
