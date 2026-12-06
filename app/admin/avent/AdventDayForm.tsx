"use client";

import { useActionState, useState } from "react";
import { saveAdventDayAction } from "@/actions/advent-actions";
import FormErrors from "@/components/FormErrors";
import SubmitButton from "@/components/SubmitButton";
import { describeVoucher, type VoucherKind } from "@/lib/voucher-format";
import type { FormState } from "@/lib/types";

const initial: FormState = {};

export interface AdventDayFormValue {
  day: number;
  title: string;
  message: string;
  kind: VoucherKind;
  minMonths: number;
  bonusMonths: number;
  percent: number;
  amountCents: number;
}

export default function AdventDayForm({
  year,
  day: d,
}: {
  year: number;
  day: AdventDayFormValue;
}) {
  const [state, action] = useActionState(saveAdventDayAction, initial);
  const [kind, setKind] = useState<VoucherKind>(d.kind);
  const [minMonths, setMinMonths] = useState(d.minMonths);
  const [bonusMonths, setBonusMonths] = useState(d.bonusMonths || 2);
  const [percent, setPercent] = useState(d.percent || 10);
  const [amount, setAmount] = useState(d.amountCents ? d.amountCents / 100 : 5);
  const id = `advent-${d.day}`;

  const preview = describeVoucher({
    kind,
    minMonths: minMonths || 1,
    bonusMonths: bonusMonths || 0,
    percent: percent || 0,
    amountCents: Math.round((amount || 0) * 100),
  });

  return (
    <form action={action}>
      <FormErrors state={state} />
      {state.ok && (
        <div className="flash flash-success" style={{ marginBottom: 12 }}>
          Case {d.day} enregistrée — la marge ci-dessus est recalculée.
        </div>
      )}
      <input type="hidden" name="year" value={year} />
      <input type="hidden" name="day" value={d.day} />

      <div className="grid-2">
        <div className="form-group">
          <label htmlFor={`${id}-kind`}>Type de bon</label>
          <select
            id={`${id}-kind`}
            name="kind"
            className="select"
            value={kind}
            onChange={(e) => setKind(e.target.value as VoucherKind)}
          >
            <option value="bonus">Mois offerts pour un achat</option>
            <option value="percent">Réduction en %</option>
            <option value="amount">Réduction en €</option>
          </select>
        </div>
        <div className="form-group">
          <label htmlFor={`${id}-min`}>Abonnement acheté (minimum)</label>
          <select
            id={`${id}-min`}
            name="min_months"
            className="select"
            value={minMonths}
            onChange={(e) => setMinMonths(Number(e.target.value))}
          >
            {[1, 3, 6, 12, 24].map((m) => (
              <option key={m} value={m}>
                {m === 1 ? "N'importe quelle durée" : m === 12 ? "1 an ou plus" : m === 24 ? "2 ans ou plus" : `${m} mois ou plus`}
              </option>
            ))}
          </select>
        </div>
      </div>

      {kind === "bonus" && (
        <div className="form-group">
          <label htmlFor={`${id}-bonus`}>Mois offerts</label>
          <input
            id={`${id}-bonus`}
            name="bonus_months"
            className="input"
            type="number"
            min={1}
            max={24}
            value={bonusMonths}
            onChange={(e) => setBonusMonths(Number(e.target.value))}
            style={{ maxWidth: 160 }}
          />
          <p className="hint">12 = 1 an. Ajoutés automatiquement après le paiement.</p>
        </div>
      )}
      {kind === "percent" && (
        <div className="form-group">
          <label htmlFor={`${id}-percent`}>Réduction (%)</label>
          <input
            id={`${id}-percent`}
            name="percent"
            className="input"
            type="number"
            min={1}
            max={50}
            value={percent}
            onChange={(e) => setPercent(Number(e.target.value))}
            style={{ maxWidth: 160 }}
          />
        </div>
      )}
      {kind === "amount" && (
        <div className="form-group">
          <label htmlFor={`${id}-amount`}>Réduction (€)</label>
          <input
            id={`${id}-amount`}
            name="amount"
            className="input"
            type="number"
            min={1}
            max={50}
            step="0.5"
            value={amount}
            onChange={(e) => setAmount(Number(e.target.value))}
            style={{ maxWidth: 160 }}
          />
        </div>
      )}

      <p className="hint" style={{ marginBottom: 14 }}>
        Le client verra : <strong>{preview}</strong>
      </p>

      <div className="form-group">
        <label htmlFor={`${id}-title`}>Titre de la case</label>
        <input
          id={`${id}-title`}
          name="title"
          className="input"
          defaultValue={d.title}
          maxLength={80}
          required
        />
      </div>
      <div className="form-group">
        <label htmlFor={`${id}-message`}>Message</label>
        <textarea
          id={`${id}-message`}
          name="message"
          className="input textarea"
          rows={2}
          defaultValue={d.message}
          maxLength={1000}
          required
        />
      </div>
      <SubmitButton className="btn btn-primary btn-sm" pendingLabel="Enregistrement…">
        Enregistrer la case {d.day}
      </SubmitButton>
    </form>
  );
}
