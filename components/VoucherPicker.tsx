"use client";

import { describeVoucher, type UsableVoucher } from "@/lib/voucher-format";
import { formatDate } from "@/lib/validation";

/**
 * Choix d'un bon cadeau dans un formulaire de commande (champ `voucher_id`).
 * `vouchers` = bons du client applicables à l'offre affichée.
 */
export default function VoucherPicker({
  id,
  vouchers,
  value,
  onChange,
}: {
  id: string;
  vouchers: UsableVoucher[];
  value: number;
  onChange: (id: number) => void;
}) {
  if (vouchers.length === 0) return null;
  const selected = vouchers.find((v) => v.id === value);

  return (
    <div className="form-group voucher-picker">
      <label htmlFor={id}>🎁 Bon cadeau</label>
      <select
        id={id}
        name="voucher_id"
        className="select"
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
      >
        <option value={0}>Ne pas utiliser de bon</option>
        {vouchers.map((v) => (
          <option key={v.id} value={v.id}>
            {describeVoucher(v)} ({v.code})
          </option>
        ))}
      </select>
      <p className="hint">
        {selected
          ? selected.kind === "bonus"
            ? `Les ${selected.bonusMonths} mois offerts s'ajoutent automatiquement dès l'activation. Bon valable jusqu'au ${formatDate(selected.expiresOn)}.`
            : `Remise déduite du total ci-dessous. Bon valable jusqu'au ${formatDate(selected.expiresOn)}.`
          : `Vous avez ${vouchers.length} bon${vouchers.length > 1 ? "s" : ""} cadeau utilisable${vouchers.length > 1 ? "s" : ""} sur cette offre.`}
      </p>
    </div>
  );
}
