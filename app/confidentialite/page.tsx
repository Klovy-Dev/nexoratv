import type { Metadata } from "next";
import Link from "next/link";
import LegalShell from "@/components/LegalShell";

export const metadata: Metadata = { title: "Politique de confidentialité" };

export default function ConfidentialitePage() {
  return (
    <LegalShell eyebrow="Vos données" title="Politique de confidentialité">
      <p>
        Cette politique explique quelles données personnelles NexoraTV collecte,
        pourquoi, combien de temps elles sont conservées, à qui elles sont
        transmises et quels sont vos droits.
      </p>

      <h2>1. Responsable du traitement</h2>
      <p>
        Le responsable du traitement est l&apos;éditeur du site indiqué dans les{" "}
        <Link href="/mentions-legales">mentions légales</Link>.
      </p>

      <h2>2. Données collectées</h2>
      <ul>
        <li>
          <strong>Compte</strong> : nom, adresse e-mail, mot de passe (stocké
          sous forme de hachage bcrypt, jamais en clair), date de confirmation de
          l&apos;adresse e-mail.
        </li>
        <li>
          <strong>Abonnement et commandes</strong> : formule, durée, nombre
          d&apos;écrans, bouquets choisis et leur ordre, adresse MAC (boîtiers
          MAG), historique des commandes et moyen de paiement utilisé.
          Identifiants techniques de l&apos;abonnement (URL de serveur, nom
          d&apos;utilisateur, mot de passe d&apos;abonnement chiffré au repos en
          AES-256-GCM).
        </li>
        <li>
          <strong>Paiement</strong> : les données de carte bancaire sont saisies
          directement chez Stripe ou PayPal et ne transitent jamais par nos
          serveurs. Nous conservons uniquement les références de transaction
          (et, pour le Bitcoin, la référence de la transaction sur la blockchain).
        </li>
        <li>
          <strong>Connexion et sécurité</strong> : adresse IP et horodatage des
          tentatives de connexion (limitation des attaques par force brute).
        </li>
        <li>
          <strong>Prévention des abus de l&apos;essai gratuit</strong> : pour
          n&apos;accorder l&apos;essai qu&apos;une fois par personne, nous
          enregistrons, au moment où l&apos;essai est accordé :
          <ul>
            <li>l&apos;adresse IP utilisée ;</li>
            <li>
              votre adresse e-mail sous forme normalisée (sans les variantes
              « +alias » ni les points Gmail) ;
            </li>
            <li>
              un identifiant aléatoire conservé dans votre navigateur (stockage
              local et cookie <code>nx_did</code>) ;
            </li>
            <li>
              une <strong>empreinte technique du navigateur</strong> : valeur
              chiffrée (hachage SHA-256), non réversible, calculée à partir de
              caractéristiques de l&apos;appareil (rendu graphique, taille
              d&apos;écran, fuseau horaire, langues, matériel).
            </li>
          </ul>
          Lors d&apos;une demande d&apos;essai, votre adresse IP est également
          vérifiée auprès du service proxycheck.io pour détecter
          l&apos;utilisation d&apos;un VPN, d&apos;un proxy ou de Tor.
        </li>
        <li>
          <strong>Chat de support</strong> : messages échangés avec notre équipe,
          ainsi que le nom et l&apos;adresse e-mail que vous indiquez si vous
          n&apos;êtes pas connecté (un cookie <code>nx_chat</code> permet alors de
          retrouver votre conversation). Les messages du formulaire de contact
          sont également conservés.
        </li>
        <li>
          <strong>Newsletter</strong> : votre choix de recevoir ou non nos offres
          par e-mail et la date de ce choix. Vous ne recevez nos e-mails
          promotionnels que si vous les avez acceptés.
        </li>
        <li>
          <strong>Telegram</strong> : si vous reliez votre compte à notre bot
          Telegram, nous conservons l&apos;identifiant de votre conversation
          Telegram, ainsi que les messages que vous adressez au bot. Si vous
          écrivez au bot sans relier de compte, nous conservons votre identifiant
          Telegram et le nom affiché sur votre profil Telegram pour pouvoir vous
          répondre.
        </li>
        <li>
          <strong>Mesure d&apos;audience</strong> : pages consultées et heure de
          visite, associées à un identifiant anonyme calculé à partir de
          l&apos;adresse IP et du navigateur, renouvelé chaque jour et non
          réversible. L&apos;adresse IP n&apos;est pas conservée.
        </li>
      </ul>

      <h2>3. Finalités et bases légales</h2>
      <ul>
        <li>Création et gestion du compte — exécution du contrat.</li>
        <li>
          Traitement des commandes, activation et renouvellement des abonnements,
          application des bouquets choisis — exécution du contrat.
        </li>
        <li>
          E-mails et messages liés à votre compte (confirmation de commande,
          rappels d&apos;échéance, code de confirmation) — exécution du contrat.
        </li>
        <li>
          Sécurité du service et prévention de la fraude, dont la limitation de
          l&apos;essai gratuit à une fois par personne et par appareil et la
          détection des VPN — intérêt légitime.
        </li>
        <li>Réponse aux demandes de support (chat, contact, Telegram) — intérêt légitime.</li>
        <li>Envoi de la newsletter et des offres promotionnelles — consentement, retirable à tout moment.</li>
        <li>Statistiques de fréquentation du site — intérêt légitime.</li>
        <li>Obligations légales et comptables — obligation légale.</li>
      </ul>

      <h2>4. Durée de conservation</h2>
      <ul>
        <li>Données de compte : durée de vie du compte, puis suppression sous 12 mois.</li>
        <li>Commandes et factures : 10 ans (obligation comptable).</li>
        <li>Journaux de connexion : 12 mois maximum.</li>
        <li>
          Données anti-abus de l&apos;essai (IP, e-mail normalisé, identifiant et
          empreinte d&apos;appareil) : 3 ans à compter de l&apos;essai accordé.
        </li>
        <li>Messages du chat, du contact et du bot Telegram : 24 mois maximum.</li>
        <li>Consentement à la newsletter : jusqu&apos;à votre désinscription.</li>
        <li>Statistiques de fréquentation : 6 mois maximum.</li>
      </ul>

      <h2>5. Destinataires et sous-traitants</h2>
      <p>
        Vos données sont traitées par l&apos;éditeur et par des prestataires
        techniques, uniquement pour les besoins décrits ci-dessus. Elles ne sont
        ni vendues ni louées.
      </p>
      <ul>
        <li><strong>Vercel</strong> : hébergement du site.</li>
        <li><strong>Neon</strong> : hébergement de la base de données PostgreSQL.</li>
        <li><strong>Stripe</strong> et <strong>PayPal</strong> : paiement en ligne.</li>
        <li><strong>Resend</strong> : envoi des e-mails (compte, commandes, newsletter).</li>
        <li><strong>GoldenOTT</strong> : fournisseur technique qui crée et gère les lignes d&apos;abonnement.</li>
        <li><strong>proxycheck.io</strong> : vérification de l&apos;adresse IP (VPN, proxy) lors d&apos;une demande d&apos;essai.</li>
        <li>
          <strong>Telegram</strong> et <strong>Discord</strong> : messageries
          utilisées pour vos échanges avec le bot NexoraTV et pour les
          notifications internes de l&apos;équipe (nom, adresse e-mail, contenu
          de la commande ou du message).
        </li>
      </ul>
      <p>
        Certains de ces prestataires peuvent traiter des données hors de
        l&apos;Union européenne ; ces transferts sont encadrés par les garanties
        prévues par le RGPD (clauses contractuelles types de la Commission
        européenne).
      </p>

      <h2>6. Sécurité</h2>
      <p>
        Hachage des mots de passe (bcrypt), chiffrement authentifié des
        identifiants d&apos;abonnement (AES-256-GCM), sessions signées et
        cookies <code>HttpOnly</code>/<code>SameSite</code>, limitation des
        tentatives de connexion et des envois de messages, requêtes SQL
        paramétrées, en-têtes de sécurité HTTP et Content-Security-Policy.
      </p>

      <h2>7. Vos droits</h2>
      <p>
        Conformément au RGPD, vous disposez d&apos;un droit d&apos;accès, de
        rectification, d&apos;effacement, de limitation, d&apos;opposition et de
        portabilité, ainsi que du droit de retirer votre consentement à tout
        moment. Pour les exercer, écrivez-nous via la page{" "}
        <Link href="/contact">Contact</Link>. Vous pouvez aussi saisir la CNIL
        (cnil.fr).
      </p>
      <ul>
        <li>
          <strong>Newsletter</strong> : désinscription en un clic depuis chaque
          e-mail, ou depuis votre espace client (Paramètres du compte).
        </li>
        <li>
          <strong>Telegram</strong> : détachez votre compte depuis votre espace
          client ou en envoyant <code>/delier</code> au bot.
        </li>
      </ul>

      <h2>8. Cookies et stockage local</h2>
      <p>
        Voir la page <Link href="/cookies">Cookies</Link>.
      </p>
    </LegalShell>
  );
}
