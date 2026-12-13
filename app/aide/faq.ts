/** Contenu du centre d'aide (/aide). Réponses en texte simple ; les liens sont ajoutés via `link`. */

export interface FaqItem {
  q: string;
  a: string;
  link?: { href: string; label: string };
}

export interface FaqTopic {
  id: string;
  icon: string;
  title: string;
  items: FaqItem[];
}

export const FAQ: FaqTopic[] = [
  {
    id: "commencer",
    icon: "🚀",
    title: "Bien commencer",
    items: [
      {
        q: "Comment fonctionne l'essai gratuit 24 h ?",
        a: "Créez votre compte, confirmez votre adresse e-mail avec le code reçu, puis activez l'essai depuis la page Offres. Vos accès arrivent immédiatement. L'essai est proposé une seule fois par personne et par appareil, et ne fonctionne pas derrière un VPN.",
        link: { href: "/commander", label: "Voir l'essai et les offres" },
      },
      {
        q: "Quelle offre choisir ?",
        a: "Toutes les offres incluent les chaînes, films, séries et le replay. Seuls changent la durée et le nombre d'écrans simultanés. Plus la durée est longue, plus le prix par mois baisse. Pour regarder sur plusieurs écrans en même temps, choisissez une formule multi-écrans.",
        link: { href: "/commander", label: "Comparer les offres" },
      },
      {
        q: "Combien de temps pour recevoir mes accès ?",
        a: "L'activation est automatique : dès le paiement confirmé, vos identifiants apparaissent dans votre espace client et vous sont envoyés par e-mail. Si une activation demande une vérification, notre équipe s'en occupe et vous prévient par e-mail.",
      },
      {
        q: "Puis-je choisir les chaînes que je reçois ?",
        a: "Oui. Lors de la commande, cochez les bouquets (pays, sport, films, séries…) que vous voulez et rangez-les dans l'ordre de votre choix. Vous pouvez modifier cette sélection plus tard depuis votre espace client.",
      },
    ],
  },
  {
    id: "installation",
    icon: "📲",
    title: "Installation",
    items: [
      {
        q: "Sur quels appareils puis-je regarder ?",
        a: "Fire TV Stick, Android TV et box Android, Smart TV Samsung et LG, téléphones et tablettes Android, iPhone, iPad, Apple TV, PC Windows, Mac et boîtiers MAG.",
        link: { href: "/tuto", label: "Ouvrir le guide d'installation" },
      },
      {
        q: "Quelle application utiliser ?",
        a: "Sur Fire TV et Android, nous conseillons IBO Gold (code Downloader 5141629), avec nos serveurs déjà configurés. Votre abonnement fonctionne aussi avec toute application compatible « Xtream Codes » (IPTV Smarters, TiviMate…).",
        link: { href: "/tuto", label: "Guides pas à pas" },
      },
      {
        q: "Où trouver mes identifiants ?",
        a: "Dans votre espace client, onglet « Mes abonnements » : serveur, utilisateur, mot de passe et lien M3U, avec un bouton Copier et un QR code. Dans le guide d'installation, ils sont déjà intégrés aux étapes quand vous êtes connecté.",
        link: { href: "/profil", label: "Mon espace client" },
      },
    ],
  },
  {
    id: "depannage",
    icon: "🛠️",
    title: "Problèmes et dépannage",
    items: [
      {
        q: "« Identifiants incorrects » ou « utilisateur invalide »",
        a: "Copiez-collez vos identifiants depuis votre espace client (attention aux espaces et aux majuscules). Vérifiez aussi que votre abonnement n'a pas expiré.",
      },
      {
        q: "L'image se fige ou coupe",
        a: "Préférez un câble Ethernet ou un Wi-Fi 5 GHz, redémarrez votre box internet et votre appareil. Sur IBO Gold, essayez un autre des 3 serveurs. Si votre fournisseur internet bloque l'IPTV, un VPN peut aider (sauf pendant l'essai gratuit).",
      },
      {
        q: "Une chaîne reste noire",
        a: "Essayez une autre version de la chaîne (FHD, HD, SD) ou revenez-y quelques minutes plus tard. Si le problème persiste, signalez-nous le nom exact de la chaîne dans le chat.",
      },
      {
        q: "« Nombre maximal de connexions atteint »",
        a: "Votre abonnement est limité au nombre d'écrans choisi à la commande. Fermez l'application sur les autres appareils, ou passez à une formule multi-écrans.",
      },
      {
        q: "Le guide TV (EPG) est vide",
        a: "Dans les paramètres de l'application, lancez « Mettre à jour l'EPG » ou rechargez la playlist, puis patientez quelques minutes.",
      },
    ],
  },
  {
    id: "compte",
    icon: "👤",
    title: "Mon compte et mon abonnement",
    items: [
      {
        q: "Comment prolonger mon abonnement ?",
        a: "Dans votre espace client, sur la carte de l'abonnement, choisissez « Prolonger » : la durée est ajoutée à votre abonnement actuel, avec les mêmes identifiants. Un essai gratuit ne se prolonge pas : il faut commander une offre.",
        link: { href: "/profil", label: "Prolonger mon abonnement" },
      },
      {
        q: "Comment modifier mes bouquets ?",
        a: "Dans votre espace client, bouton « Mes bouquets » sur votre abonnement : cochez, décochez et réordonnez vos bouquets, puis enregistrez. Rechargez ensuite la playlist dans votre application.",
      },
      {
        q: "Je reçois un rappel avant la fin de mon abonnement ?",
        a: "Oui : un e-mail 5 jours puis 1 jour avant l'échéance. Si vous avez relié votre compte au bot Telegram NexoraTV, vous le recevez aussi sur Telegram.",
      },
      {
        q: "J'ai oublié mon mot de passe",
        a: "Sur la page de connexion, cliquez sur « Mot de passe oublié » : vous recevez un lien de réinitialisation valable 30 minutes.",
        link: { href: "/mot-de-passe-oublie", label: "Réinitialiser mon mot de passe" },
      },
      {
        q: "Comment recevoir (ou ne plus recevoir) les promos ?",
        a: "Dans votre espace client, onglet « Paramètres du compte » : inscrivez-vous ou désinscrivez-vous de la newsletter. Chaque e-mail promotionnel contient aussi un lien de désinscription en un clic.",
      },
      {
        q: "Comment relier mon compte à Telegram ?",
        a: "Dans votre espace client, onglet « Paramètres du compte », bouton « Relier mon Telegram » : le bot NexoraTV s'ouvre et votre compte est relié. Vous y recevez vos confirmations, rappels et réponses du support.",
      },
    ],
  },
  {
    id: "paiement",
    icon: "💳",
    title: "Paiement et remboursement",
    items: [
      {
        q: "Quels moyens de paiement acceptez-vous ?",
        a: "Carte bancaire (paiement sécurisé par Stripe), PayPal et Bitcoin. Nous ne stockons jamais vos données de carte.",
      },
      {
        q: "Comment fonctionne le paiement en Bitcoin ?",
        a: "Un montant exact en BTC et une adresse vous sont indiqués. Envoyez exactement ce montant : la commande est activée après 1 confirmation sur la blockchain.",
      },
      {
        q: "Puis-je être remboursé ?",
        a: "Si une commande payée ne peut pas être activée, elle est remboursée automatiquement (carte et PayPal). Pour un paiement en Bitcoin, nous vous demandons votre adresse de remboursement. Pour toute autre demande, contactez-nous.",
      },
    ],
  },
  {
    id: "parrainage",
    icon: "🎁",
    title: "Parrainage et bons cadeaux",
    items: [
      {
        q: "Comment fonctionne le parrainage ?",
        a: "Partagez votre lien de parrainage (espace client, onglet Parrainage). Quand un ami crée son compte avec ce lien et paie un premier abonnement d'au moins 1 an, vous recevez 5 € de crédit, déduit automatiquement de votre prochaine commande.",
        link: { href: "/profil?onglet=parrainage", label: "Mon lien de parrainage" },
      },
      {
        q: "Comment utiliser un bon cadeau ?",
        a: "Vos bons utilisables apparaissent automatiquement au moment de la commande ou de la prolongation : choisissez-le dans la liste, la remise ou les mois offerts sont appliqués.",
      },
    ],
  },
];
