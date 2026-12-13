"use client";

import { useActionState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { confirmEmailCodeAction, sendEmailCodeAction } from "@/actions/trial-actions";
import FormErrors from "@/components/FormErrors";
import SubmitButton from "@/components/SubmitButton";
import type { FormState } from "@/lib/types";

const initial: FormState = {};

/** Confirmation de l'adresse e-mail par code, exigée avant l'essai gratuit. */
export default function TrialEmailVerify({ email, back }: { email: string; back: string }) {
  const router = useRouter();
  const [sent, sendAction] = useActionState(sendEmailCodeAction, initial);
  const [checked, checkAction] = useActionState(confirmEmailCodeAction, initial);

  useEffect(() => {
    if (checked.ok) router.refresh();
  }, [checked.ok, router]);

  return (
    <div className="panel order-form">
      <h2>Confirmez votre adresse e-mail</h2>
      <p className="hint" style={{ marginBottom: 16 }}>
        Pour activer l&apos;essai gratuit, nous envoyons un code à 6 chiffres à{" "}
        <strong>{email}</strong>.
      </p>

      <form action={sendAction} style={{ marginBottom: 18 }}>
        <FormErrors state={sent} />
        {sent.ok && (
          <div className="flash flash-success" style={{ marginBottom: 12 }}>
            Code envoyé. Pensez à regarder dans les spams.
          </div>
        )}
        <SubmitButton
          className={sent.ok ? "btn btn-ghost btn-block" : "btn btn-primary btn-block"}
          pendingLabel="Envoi…"
        >
          {sent.ok ? "Renvoyer un code" : "Recevoir mon code"}
        </SubmitButton>
      </form>

      {(sent.ok || sent.fieldErrors?.length) && (
        <form action={checkAction}>
          <FormErrors state={checked} />
          <input type="hidden" name="back" value={back} />
          <div className="form-group">
            <label htmlFor="trial-code">Code reçu par e-mail</label>
            <input
              id="trial-code"
              name="code"
              className="input"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={7}
              placeholder="123456"
              required
              style={{ fontSize: 22, letterSpacing: 6, textAlign: "center" }}
            />
          </div>
          <SubmitButton className="btn btn-primary btn-block" pendingLabel="Vérification…">
            Valider
          </SubmitButton>
        </form>
      )}
    </div>
  );
}
