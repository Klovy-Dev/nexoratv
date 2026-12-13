import { linkTelegramAction, unlinkTelegramAction } from "@/actions/telegram-actions";
import SubmitButton from "@/components/SubmitButton";

/** Liaison du compte au bot Telegram NexoraTV (profil → Paramètres du compte). */
export default function TelegramCard({ linked }: { linked: boolean }) {
  return (
    <div className="panel" style={{ display: "flex", gap: 16, alignItems: "center", justifyContent: "space-between", flexWrap: "wrap" }}>
      <div style={{ flex: "1 1 280px" }}>
        <h2 style={{ fontSize: "1.15rem", marginBottom: 6 }}>✈️ Notifications Telegram</h2>
        <p className="muted" style={{ fontSize: "0.9rem" }}>
          {linked
            ? "Votre compte est relié : confirmations de commande, rappels avant l'échéance et réponses du support arrivent sur Telegram."
            : "Recevez sur Telegram la confirmation de vos commandes, un rappel avant la fin de votre abonnement et les réponses du support."}
        </p>
      </div>
      <form action={linked ? unlinkTelegramAction : linkTelegramAction}>
        <SubmitButton className={linked ? "btn btn-ghost" : "btn btn-primary"} pendingLabel="Un instant…">
          {linked ? "Détacher Telegram" : "Relier mon Telegram"}
        </SubmitButton>
      </form>
    </div>
  );
}
