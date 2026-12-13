"use client";

import { useActionState, useMemo, useState } from "react";
import { createOrderAction } from "@/actions/order-actions";
import FormErrors from "@/components/FormErrors";
import SubmitButton from "@/components/SubmitButton";
import { formatPrice } from "@/lib/validation";
import { offerPriceCents, type FormState } from "@/lib/types";
import { LockIcon } from "@/components/icons";
import VoucherPicker from "@/components/VoucherPicker";
import DeviceFields from "@/components/DeviceFields";
import ContentPicker from "@/components/ContentPicker";
import type { PackageBouquets } from "@/lib/goldenott";
import { voucherDiscountCents, type UsableVoucher } from "@/lib/voucher-format";

const initial: FormState = {};

export interface OrderStepOffer {
  id: number;
  title: string;
  kind: "line" | "mag" | "code";
  price_cents: number;
  included_screens: number;
  allow_screens: boolean;
  extra_screen_cents: number;
  extra_screen_cents_2: number | null;
  extra_screen_cents_3: number | null;
  extra_screen_cents_4: number | null;
  max_screens: number;
  is_adult: boolean;
}

export default function OrderPageForm({
  offer,
  paypalEnabled,
  bitcoinEnabled,
  vouchers = [],
  bouquets = null,
}: {
  offer: OrderStepOffer;
  paypalEnabled: boolean;
  bitcoinEnabled: boolean;
  /** bouquets du forfait à cocher / ordonner (hors essai) ; null = menu masqué */
  bouquets?: PackageBouquets | null;
  /** bons cadeaux du client applicables à cette offre */
  vouchers?: UsableVoucher[];
}) {
  const [state, action] = useActionState(createOrderAction, initial);
  const [screens, setScreens] = useState<number>(offer.included_screens || 1);
  const [paymentMethod, setPaymentMethod] = useState<"stripe" | "paypal" | "bitcoin">("stripe");

  const showScreens = offer.kind === "line" && offer.allow_screens;
  const [voucherId, setVoucherId] = useState<number>(vouchers[0]?.id ?? 0);
  const listPrice = useMemo(
    () => offerPriceCents(offer, showScreens ? screens : offer.included_screens),
    [offer, screens, showScreens],
  );
  const voucher = vouchers.find((v) => v.id === voucherId);
  const discount = voucher ? voucherDiscountCents(voucher, listPrice) : 0;
  const total = listPrice - discount;

  const screenChoices: number[] = [];
  for (let n = offer.included_screens || 1; n <= (offer.max_screens || 5); n++) {
    screenChoices.push(n);
  }

  const isFree = total <= 0;
  // Essai 24 h : pas de menu de langues (seulement « français uniquement »).
  const isTrialOffer = offer.price_cents === 0;
  const showPicker = !isTrialOffer && Boolean(bouquets);

  return (
    <form action={action} className="panel order-form">
      <h2>Votre commande</h2>
      <FormErrors state={state} />
      <input type="hidden" name="offer_id" value={offer.id} />
      {isFree && <DeviceFields />}

      <div className="order-options">
        {/* Avec le choix des bouquets, l'adulte se coche dans « Vos bouquets ». */}
        {showPicker ? (
          <div className="order-info">
            <span aria-hidden="true">🔞</span>
            <p>
              <strong>Chaînes adultes</strong>
              Les bouquets adultes (18+) sont décochés par défaut. Pour les
              ajouter, cochez-les dans « Vos bouquets » ci-dessous.
            </p>
          </div>
        ) : offer.is_adult ? (
          <label className="order-option">
            <input type="checkbox" name="no_adult" />
            <span>
              <strong>Exclure les chaînes adultes</strong>
              <small>
                Les bouquets adultes (18+) sont inclus par défaut — cochez
                pour un abonnement sans contenu adulte.
              </small>
            </span>
          </label>
        ) : (
          <label className="order-option">
            <input type="checkbox" name="want_adult" />
            <span>
              <strong>Inclure les chaînes adultes</strong>
              <small>Bouquets réservés aux adultes (18+).</small>
            </span>
          </label>
        )}
        {isTrialOffer && (
          <label className="order-option">
            <input type="checkbox" name="want_french" />
            <span>
              <strong>Uniquement le contenu français</strong>
              <small>
                Seulement les chaînes, films et séries en français.
              </small>
            </span>
          </label>
        )}
      </div>

      {showPicker && bouquets && <ContentPicker catalog={bouquets} />}

      {showScreens && (
        <div className="form-group">
          <label htmlFor="order-screens">Nombre d&apos;écrans simultanés</label>
          <select
            id="order-screens"
            name="screens"
            className="select"
            value={screens}
            onChange={(e) => setScreens(Number(e.target.value))}
          >
            {screenChoices.map((n) => (
              <option key={n} value={n}>
                {n} écran{n > 1 ? "s" : ""}
                {n > (offer.included_screens || 1)
                  ? ` — +${formatPrice(offerPriceCents(offer, n) - offerPriceCents(offer, offer.included_screens || 1))}`
                  : " — inclus"}
              </option>
            ))}
          </select>
          <p className="hint">
            Tarif dégressif par écran au-delà de {offer.included_screens} — à
            partir de {formatPrice(offer.extra_screen_cents)}.
          </p>
        </div>
      )}

      {offer.kind === "mag" && (
        <div className="form-group">
          <label htmlFor="order-mac">Adresse MAC de votre boîtier</label>
          <input
            id="order-mac"
            name="mac"
            className="input"
            placeholder="00:1A:79:XX:XX:XX"
            autoComplete="off"
          />
          <p className="hint">
            Dans les réglages réseau de votre boîtier MAG / Stalker.
          </p>
        </div>
      )}

      <div className="form-group">
        <label htmlFor="order-note">Message pour l&apos;équipe (optionnel)</label>
        <textarea
          id="order-note"
          name="customer_note"
          className="textarea"
          maxLength={500}
          placeholder="Une précision, une question…"
        />
      </div>

      {!isFree && (
        <VoucherPicker
          id="order-voucher"
          vouchers={vouchers}
          value={voucherId}
          onChange={setVoucherId}
        />
      )}

      {(paypalEnabled || bitcoinEnabled) && !isFree && (
        <div className="form-group">
          <label>Moyen de paiement</label>
          <div className="order-options">
            <label className="order-option">
              <input
                type="radio"
                name="payment_method"
                value="stripe"
                checked={paymentMethod === "stripe"}
                onChange={() => setPaymentMethod("stripe")}
              />
              <span>
                <strong>Carte bancaire</strong>
                <small>Visa, Mastercard… via Stripe.</small>
              </span>
            </label>
            {paypalEnabled && (
              <label className="order-option">
                <input
                  type="radio"
                  name="payment_method"
                  value="paypal"
                  checked={paymentMethod === "paypal"}
                  onChange={() => setPaymentMethod("paypal")}
                />
                <span>
                  <strong>PayPal</strong>
                  <small>Compte PayPal ou carte via PayPal.</small>
                </span>
              </label>
            )}
            {bitcoinEnabled && (
              <label className="order-option">
                <input
                  type="radio"
                  name="payment_method"
                  value="bitcoin"
                  checked={paymentMethod === "bitcoin"}
                  onChange={() => setPaymentMethod("bitcoin")}
                />
                <span>
                  <strong>Bitcoin</strong>
                  <small>Depuis votre portefeuille BTC, activation après 1 confirmation.</small>
                </span>
              </label>
            )}
          </div>
        </div>
      )}

      {discount > 0 && (
        <div className="order-total order-total-sub">
          <span>Bon cadeau {voucher?.code}</span>
          <span>-{formatPrice(discount)}</span>
        </div>
      )}
      {voucher?.kind === "bonus" && (
        <div className="order-total order-total-sub">
          <span>Bon cadeau {voucher.code}</span>
          <span>+{voucher.bonusMonths} mois offerts</span>
        </div>
      )}
      <div className="order-total">
        <span>Total à régler</span>
        <strong>{formatPrice(total)}</strong>
      </div>

      {isFree ? (
        <>
          <SubmitButton
            className="btn btn-primary btn-block"
            pendingLabel="Activation en cours…"
          >
            Activer mon essai gratuit
          </SubmitButton>
          <p className="hint" style={{ textAlign: "center", marginTop: 8 }}>
            ✅ Aucun paiement requis — votre accès est activé immédiatement.
          </p>
        </>
      ) : (
        <>
          <SubmitButton
            className="btn btn-primary btn-block"
            pendingLabel={
              paymentMethod === "paypal"
                ? "Redirection vers PayPal…"
                : paymentMethod === "bitcoin"
                  ? "Calcul du montant en BTC…"
                  : "Redirection vers Stripe…"
            }
          >
            Payer {formatPrice(total)}{" "}
            {paymentMethod === "paypal"
              ? "avec PayPal"
              : paymentMethod === "bitcoin"
                ? "en Bitcoin"
                : "avec Stripe"}
          </SubmitButton>
          <p
            className="hint"
            style={{ textAlign: "center", marginTop: 8, display: "flex", alignItems: "center", justifyContent: "center", gap: 6 }}
          >
            <LockIcon size={14} />{" "}
            {paymentMethod === "bitcoin"
              ? "Paiement direct en Bitcoin, sans intermédiaire."
              : `Paiement sécurisé, traité par ${paymentMethod === "paypal" ? "PayPal" : "Stripe"}.`}
          </p>
        </>
      )}
    </form>
  );
}
