import type { Metadata } from "next";
import Link from "next/link";
import LegalShell from "@/components/LegalShell";

export const metadata: Metadata = { title: "Cookies" };

const COOKIES: [string, string, string, string][] = [
  ["nexoratv_session", "Maintien de la session de connexion (jeton signé)", "7 jours", "Strictement nécessaire"],
  [
    "nx_did",
    "Identifiant aléatoire de l'appareil, utilisé uniquement pour limiter l'essai gratuit à une fois par appareil (prévention de la fraude)",
    "2 ans",
    "Sécurité / anti-fraude",
  ],
  [
    "nx_chat",
    "Retrouver votre conversation avec le support quand vous n'êtes pas connecté",
    "1 an",
    "Strictement nécessaire (créé seulement si vous écrivez au support)",
  ],
];

const STORAGE: [string, string][] = [
  ["nx_did", "Copie de l'identifiant d'appareil ci-dessus (même finalité)."],
  ["nx_admin_nav_closed", "Préférence d'affichage du menu de l'espace d'administration (administrateurs uniquement)."],
  ["nx_nl_invite_hidden", "Mémorise que vous avez masqué l'invitation à la newsletter dans votre espace client."],
];

export default function CookiesPage() {
  return (
    <LegalShell eyebrow="Traceurs" title="Gestion des cookies">
      <h2>1. Qu&apos;est-ce qu&apos;un cookie ?</h2>
      <p>
        Un cookie est un petit fichier déposé sur votre appareil lors de la
        visite d&apos;un site. Le « stockage local » du navigateur fonctionne de
        façon similaire. Ils permettent notamment de maintenir votre session
        ouverte pendant votre navigation.
      </p>

      <h2>2. Cookies utilisés par NexoraTV</h2>
      <div className="table-wrap" style={{ marginTop: 14 }}>
        <table className="data" style={{ minWidth: "auto" }}>
          <thead>
            <tr>
              <th>Nom</th>
              <th>Finalité</th>
              <th>Durée</th>
              <th>Type</th>
            </tr>
          </thead>
          <tbody>
            {COOKIES.map(([name, purpose, duration, type]) => (
              <tr key={name}>
                <td><code>{name}</code></td>
                <td>{purpose}</td>
                <td>{duration}</td>
                <td>{type}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <h2>3. Stockage local du navigateur</h2>
      <ul>
        {STORAGE.map(([name, purpose]) => (
          <li key={name}>
            <code>{name}</code> : {purpose}
          </li>
        ))}
      </ul>
      <p>
        Lors d&apos;une demande d&apos;essai gratuit, une empreinte technique du
        navigateur est également calculée (sans cookie) ; voir la{" "}
        <Link href="/confidentialite">politique de confidentialité</Link>.
      </p>

      <h2>4. Cookies tiers</h2>
      <p>
        Le site n&apos;utilise ni cookies publicitaires ni outils de suivi tiers.
        Les polices de caractères sont hébergées sur nos propres serveurs : aucune
        requête n&apos;est faite à un service de polices externe. Les paiements
        par carte ou PayPal se déroulent sur les pages de Stripe ou de PayPal, qui
        appliquent leur propre politique de cookies.
      </p>

      <h2>5. Votre consentement</h2>
      <p>
        Les traceurs utilisés sont strictement nécessaires au fonctionnement du
        service ou à sa sécurité (prévention de la fraude) : conformément à la
        réglementation, ils ne nécessitent pas de consentement préalable. Aucun
        traceur n&apos;est utilisé à des fins publicitaires ou de profilage.
      </p>

      <h2>6. Comment les gérer ?</h2>
      <p>
        Vous pouvez configurer votre navigateur pour bloquer ou supprimer les
        cookies et le stockage local. Le blocage du cookie de session vous
        empêchera toutefois de rester connecté, et l&apos;essai gratuit pourra
        alors être refusé faute de pouvoir vérifier l&apos;appareil.
      </p>

      <p style={{ marginTop: 20 }}>
        Voir aussi la{" "}
        <Link href="/confidentialite">politique de confidentialité</Link>.
      </p>
    </LegalShell>
  );
}
