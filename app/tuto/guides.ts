/**
 * Guides d'installation par appareil et par application (page /tuto).
 *
 * Dans les textes, les jetons {server} {user} {pass} {m3u} {portal} {mac}
 * sont remplacés par les identifiants du client connecté (bouton Copier),
 * ou par une étiquette « votre … » s'il n'est pas connecté.
 */

export type CredKey = "server" | "user" | "pass" | "m3u" | "portal" | "mac";

export interface Step {
  title: string;
  text: string;
  tip?: string;
}

export interface AppGuide {
  id: string;
  name: string;
  /** pastille sous le nom : « Recommandée », « Gratuite »… */
  tag?: string;
  summary: string;
  /** informations à préparer avant de commencer */
  needs: CredKey[];
  steps: Step[];
}

export interface Device {
  id: string;
  name: string;
  icon: string;
  hint: string;
  apps: AppGuide[];
}

/* ---------- Briques réutilisées ---------- */

const DOWNLOADER_CODE = "5141629";

const IBO_GOLD_LOGIN: Step[] = [
  {
    title: "Ouvrez IBO Gold",
    text: "Lancez l'application. Trois serveurs NexoraTV sont déjà préconfigurés : sélectionnez-en un, puis choisissez « Edit ».",
    tip: "Si un serveur fonctionne mal un jour, revenez ici et essayez-en un autre : vos identifiants restent les mêmes.",
  },
  {
    title: "Entrez vos identifiants",
    text: "Nom d'utilisateur : {user} — Mot de passe : {pass}. Validez.",
  },
  {
    title: "Profitez !",
    text: "La liste des chaînes, films et séries se charge automatiquement. Le premier chargement peut prendre une minute.",
  },
];

const XTREAM_GENERIC = (where: string): AppGuide => ({
  id: "autre",
  name: "Autre appli Xtream Codes",
  tag: "Toutes les applis",
  summary:
    "Votre abonnement fonctionne avec n'importe quelle application compatible « Xtream Codes » (IPTV Smarters, TiviMate, iMPlayer, XCIPTV, OTT Navigator…).",
  needs: ["server", "user", "pass"],
  steps: [
    {
      title: "Installez l'application de votre choix",
      text: `Depuis ${where}, installez une application IPTV compatible « Xtream Codes ».`,
    },
    {
      title: "Choisissez la connexion « Xtream Codes »",
      text: "Dans l'appli, ajoutez une playlist ou un utilisateur et choisissez « Xtream Codes API » (parfois « Xtream », « XC » ou « Login with Xtream Codes »).",
      tip: "Évitez l'option « M3U » quand « Xtream Codes » existe : le guide TV, les films et les séries sont mieux pris en charge.",
    },
    {
      title: "Remplissez les champs",
      text: "Nom : NexoraTV (au choix) — Serveur / URL : {server} — Utilisateur : {user} — Mot de passe : {pass}.",
      tip: "L'adresse du serveur doit commencer par http:// et ne contient ni espace ni « / » à la fin.",
    },
    {
      title: "Validez et patientez",
      text: "L'appli télécharge la liste des chaînes et le guide TV. Si elle propose une seule playlist « M3U », utilisez plutôt votre lien M3U : {m3u}",
    },
  ],
});

/* ---------- Appareils ---------- */

export const DEVICES: Device[] = [
  {
    id: "firetv",
    name: "Fire TV Stick",
    icon: "🔥",
    hint: "Amazon Fire TV Stick, Fire TV Cube",
    apps: [
      {
        id: "ibogold",
        name: "IBO Gold",
        tag: "Recommandée",
        summary: "Notre application conseillée : serveurs NexoraTV préconfigurés, il suffit de saisir vos identifiants.",
        needs: ["user", "pass"],
        steps: [
          {
            title: "Installez Downloader",
            text: "Sur l'écran d'accueil, ouvrez la recherche, tapez « Downloader » et installez l'application (icône orange).",
          },
          {
            title: "Autorisez Downloader à installer des applis",
            text: "Paramètres → Ma Fire TV → Options pour les développeurs → Installer des applis inconnues → activez « Downloader ».",
            tip: "« Options pour les développeurs » n'apparaît pas ? Allez dans Paramètres → Ma Fire TV → À propos et cliquez 7 fois sur le nom de votre Fire TV Stick.",
          },
          {
            title: "Téléchargez IBO Gold",
            text: `Ouvrez Downloader, cliquez dans la barre d'adresse et tapez le code [[${DOWNLOADER_CODE}]], puis « Go ». Attendez la fin du téléchargement et choisissez « Installer ».`,
            tip: "Une fois installé, Downloader propose de supprimer le fichier d'installation : vous pouvez accepter pour libérer de la place.",
          },
          ...IBO_GOLD_LOGIN,
        ],
      },
      XTREAM_GENERIC("le magasin d'applications Amazon ou Downloader"),
    ],
  },
  {
    id: "androidtv",
    name: "Android TV / Box",
    icon: "📦",
    hint: "Box Android, Google TV, Nvidia Shield, TV Android (Sony, Philips, TCL…)",
    apps: [
      {
        id: "ibogold",
        name: "IBO Gold",
        tag: "Recommandée",
        summary: "Notre application conseillée : serveurs NexoraTV préconfigurés, il suffit de saisir vos identifiants.",
        needs: ["user", "pass"],
        steps: [
          {
            title: "Installez Downloader",
            text: "Ouvrez le Google Play Store, recherchez « Downloader » (by AFTVnews) et installez-le.",
          },
          {
            title: "Autorisez Downloader à installer des applis",
            text: "Paramètres → Applications → Sécurité et restrictions → Sources inconnues → activez « Downloader ». Le chemin varie un peu selon le modèle : cherchez « Sources inconnues » ou « Installer des applis inconnues ».",
          },
          {
            title: "Téléchargez IBO Gold",
            text: `Ouvrez Downloader, tapez le code [[${DOWNLOADER_CODE}]] dans la barre d'adresse puis « Go ». Une fois le téléchargement terminé, choisissez « Installer ».`,
          },
          ...IBO_GOLD_LOGIN,
        ],
      },
      {
        id: "tivimate",
        name: "TiviMate",
        tag: "Guide TV au top",
        summary: "Une interface très proche d'une vraie box TV, avec un excellent guide des programmes. Disponible sur le Play Store.",
        needs: ["server", "user", "pass"],
        steps: [
          {
            title: "Installez TiviMate",
            text: "Ouvrez le Google Play Store, recherchez « TiviMate IPTV Player » et installez-le.",
          },
          {
            title: "Ajoutez une playlist",
            text: "Au premier lancement, choisissez « Ajouter une playlist » puis « Xtream Codes ».",
          },
          {
            title: "Remplissez les champs",
            text: "Adresse du serveur : {server} — Nom d'utilisateur : {user} — Mot de passe : {pass}. Cliquez sur « Suivant ».",
          },
          {
            title: "Terminez",
            text: "TiviMate affiche le nombre de chaînes, films et séries trouvés. Donnez un nom à la playlist (NexoraTV) et cliquez sur « Terminé ».",
            tip: "Certaines fonctions (enregistrement, plusieurs playlists) demandent l'abonnement Premium de TiviMate, vendu par l'éditeur de l'appli et non par NexoraTV.",
          },
        ],
      },
      XTREAM_GENERIC("le Google Play Store"),
    ],
  },
  {
    id: "smarttv",
    name: "Smart TV Samsung / LG",
    icon: "📺",
    hint: "Samsung (Tizen), LG (webOS)",
    apps: [
      {
        id: "iboplayer",
        name: "IBO Player Pro",
        tag: "Recommandée",
        summary: "Disponible dans les magasins Samsung et LG. La playlist s'ajoute depuis le site de l'éditeur avec votre lien M3U.",
        needs: ["m3u"],
        steps: [
          {
            title: "Installez IBO Player Pro",
            text: "Sur votre TV, ouvrez le magasin d'applications (Samsung Apps ou LG Content Store), recherchez « IBO Player Pro » et installez-la.",
          },
          {
            title: "Notez les codes de votre TV",
            text: "Ouvrez l'appli : elle affiche une « Mac Address » et une « Device Key ». Notez-les ou prenez-les en photo.",
          },
          {
            title: "Ajoutez votre playlist depuis un téléphone ou un PC",
            text: "Allez sur le site officiel d'IBO Player (iboplayer.com), rubrique « Manage playlists » / « Login », et connectez-vous avec la Mac Address et la Device Key de votre TV.",
          },
          {
            title: "Collez votre lien M3U",
            text: "Choisissez « Add playlist », donnez-lui un nom (NexoraTV) et collez votre lien M3U : {m3u}. Enregistrez.",
          },
          {
            title: "Relancez l'appli sur la TV",
            text: "Fermez puis rouvrez IBO Player Pro : votre playlist NexoraTV apparaît et se charge.",
            tip: "IBO Player Pro propose une période d'essai puis une activation payante, vendue par l'éditeur de l'appli et non par NexoraTV. Pour éviter ce coût, un Fire TV Stick branché sur la TV fonctionne avec IBO Gold.",
          },
        ],
      },
      XTREAM_GENERIC("le magasin d'applications de votre TV"),
    ],
  },
  {
    id: "android",
    name: "Téléphone Android",
    icon: "🤖",
    hint: "Smartphones et tablettes Android",
    apps: [
      {
        id: "ibogold",
        name: "IBO Gold",
        tag: "Recommandée",
        summary: "La même application que sur TV, avec les serveurs NexoraTV préconfigurés.",
        needs: ["user", "pass"],
        steps: [
          {
            title: "Installez Downloader",
            text: "Ouvrez le Google Play Store, recherchez « Downloader » (by AFTVnews) et installez-le.",
          },
          {
            title: "Téléchargez IBO Gold",
            text: `Ouvrez Downloader, tapez le code [[${DOWNLOADER_CODE}]] puis « Go ». À la fin du téléchargement, touchez « Installer ».`,
            tip: "Android demande d'autoriser l'installation depuis Downloader : touchez « Paramètres », activez « Autoriser cette source », puis revenez en arrière.",
          },
          ...IBO_GOLD_LOGIN,
        ],
      },
      {
        id: "smarters",
        name: "IPTV Smarters Pro",
        tag: "Gratuite",
        summary: "Une application gratuite et simple, disponible sur le Play Store.",
        needs: ["server", "user", "pass"],
        steps: [
          {
            title: "Installez IPTV Smarters Pro",
            text: "Ouvrez le Google Play Store, recherchez « IPTV Smarters Pro » et installez-la.",
          },
          {
            title: "Choisissez « Login with Xtream Codes API »",
            text: "Au premier lancement, acceptez les conditions puis choisissez « Login with Xtream Codes API ».",
          },
          {
            title: "Remplissez les champs",
            text: "Any name : NexoraTV — Username : {user} — Password : {pass} — URL : {server}. Touchez « Add user ».",
          },
          {
            title: "Profitez !",
            text: "Sélectionnez l'utilisateur NexoraTV : Live TV, Movies et Series se chargent.",
          },
        ],
      },
      XTREAM_GENERIC("le Google Play Store"),
    ],
  },
  {
    id: "ios",
    name: "iPhone / iPad",
    icon: "📱",
    hint: "iOS et iPadOS",
    apps: [
      {
        id: "smarters-lite",
        name: "Smarters Player Lite",
        tag: "Recommandée",
        summary: "La version App Store d'IPTV Smarters, gratuite.",
        needs: ["server", "user", "pass"],
        steps: [
          {
            title: "Installez Smarters Player Lite",
            text: "Ouvrez l'App Store, recherchez « Smarters Player Lite » et installez-la.",
          },
          {
            title: "Choisissez « Login with Xtream Codes API »",
            text: "Ouvrez l'appli, acceptez les conditions puis choisissez la connexion Xtream Codes.",
          },
          {
            title: "Remplissez les champs",
            text: "Any name : NexoraTV — Username : {user} — Password : {pass} — URL : {server}. Touchez « Add user ».",
          },
          {
            title: "Profitez !",
            text: "Touchez l'utilisateur NexoraTV pour ouvrir le direct, les films et les séries.",
          },
        ],
      },
      XTREAM_GENERIC("l'App Store"),
    ],
  },
  {
    id: "appletv",
    name: "Apple TV",
    icon: "🍎",
    hint: "Apple TV HD et 4K (tvOS)",
    apps: [
      {
        id: "smarters-lite",
        name: "Smarters Player Lite",
        tag: "Recommandée",
        summary: "Disponible sur l'App Store de l'Apple TV, connexion Xtream Codes.",
        needs: ["server", "user", "pass"],
        steps: [
          {
            title: "Installez Smarters Player Lite",
            text: "Sur l'Apple TV, ouvrez l'App Store, recherchez « Smarters Player Lite » et installez-la.",
          },
          {
            title: "Connexion Xtream Codes",
            text: "Ouvrez l'appli et choisissez « Login with Xtream Codes API ».",
          },
          {
            title: "Remplissez les champs",
            text: "Any name : NexoraTV — Username : {user} — Password : {pass} — URL : {server}.",
            tip: "Astuce : la saisie à la télécommande est plus rapide avec le clavier de l'iPhone (notification « Saisie Apple TV »).",
          },
          {
            title: "Profitez !",
            text: "Sélectionnez l'utilisateur NexoraTV : vos chaînes et la VOD se chargent.",
          },
        ],
      },
      XTREAM_GENERIC("l'App Store de l'Apple TV"),
    ],
  },
  {
    id: "windows",
    name: "PC Windows",
    icon: "💻",
    hint: "Windows 10 et 11",
    apps: [
      {
        id: "smarters-win",
        name: "IPTV Smarters Pro",
        tag: "Recommandée",
        summary: "La version Windows d'IPTV Smarters : direct, films, séries et guide TV.",
        needs: ["server", "user", "pass"],
        steps: [
          {
            title: "Téléchargez IPTV Smarters Pro",
            text: "Sur le site officiel d'IPTV Smarters (iptvsmarters.com), rubrique « Downloads », téléchargez la version Windows et installez-la.",
          },
          {
            title: "Connexion Xtream Codes",
            text: "Ouvrez l'appli et choisissez « Login with Xtream Codes API ».",
          },
          {
            title: "Remplissez les champs",
            text: "Any name : NexoraTV — Username : {user} — Password : {pass} — URL : {server}. Cliquez sur « Add user ».",
          },
          {
            title: "Profitez !",
            text: "Double-cliquez sur l'utilisateur NexoraTV pour ouvrir vos chaînes.",
          },
        ],
      },
      {
        id: "vlc",
        name: "VLC",
        tag: "Sans inscription",
        summary: "Le lecteur gratuit bien connu : idéal pour regarder rapidement une chaîne, sans guide TV.",
        needs: ["m3u"],
        steps: [
          {
            title: "Installez VLC",
            text: "Téléchargez VLC media player sur videolan.org et installez-le.",
          },
          {
            title: "Ouvrez votre lien M3U",
            text: "Dans VLC : Média → Ouvrir un flux réseau (Ctrl + N), collez votre lien M3U : {m3u}, puis « Lire ».",
          },
          {
            title: "Affichez la liste des chaînes",
            text: "Menu Vue → Playlist (Ctrl + L) : toutes les chaînes apparaissent, double-cliquez pour zapper.",
            tip: "Le chargement de la liste peut prendre une minute, elle contient des milliers d'entrées.",
          },
        ],
      },
      XTREAM_GENERIC("le Microsoft Store ou le site de l'éditeur"),
    ],
  },
  {
    id: "mac",
    name: "Mac",
    icon: "🖥️",
    hint: "macOS",
    apps: [
      {
        id: "vlc",
        name: "VLC",
        tag: "Gratuite",
        summary: "Le lecteur gratuit bien connu, lit directement votre lien M3U.",
        needs: ["m3u"],
        steps: [
          {
            title: "Installez VLC",
            text: "Téléchargez VLC media player pour macOS sur videolan.org et glissez-le dans Applications.",
          },
          {
            title: "Ouvrez votre lien M3U",
            text: "Dans VLC : Fichier → Ouvrir le réseau (⌘ + N), collez votre lien M3U : {m3u}, puis « Ouvrir ».",
          },
          {
            title: "Affichez la liste des chaînes",
            text: "Menu Fenêtre → Playlist (⌘ + ⇧ + P) pour voir toutes les chaînes et zapper.",
          },
        ],
      },
      XTREAM_GENERIC("le Mac App Store"),
    ],
  },
  {
    id: "mag",
    name: "Boîtier MAG",
    icon: "🛰️",
    hint: "MAG 322, 324, 420, 520… (abonnement « Boîtier MAG »)",
    apps: [
      {
        id: "portal",
        name: "Portail MAG",
        tag: "Abonnement MAG",
        summary: "Le boîtier se connecte par son adresse MAC, déjà enregistrée lors de votre commande : il suffit d'ajouter l'adresse du portail.",
        needs: ["portal", "mac"],
        steps: [
          {
            title: "Vérifiez l'adresse MAC",
            text: "L'adresse MAC est inscrite sous le boîtier (00:1A:79:…). Elle doit être exactement celle de votre abonnement : {mac}.",
          },
          {
            title: "Ouvrez les réglages",
            text: "Allumez le boîtier. Pendant le chargement, appuyez sur « SET » (ou Menu) de la télécommande, puis Paramètres système → Serveurs → Portails.",
          },
          {
            title: "Ajoutez le portail",
            text: "Nom du portail 1 : NexoraTV — URL du portail 1 : {portal}. Validez avec OK.",
          },
          {
            title: "Redémarrez",
            text: "Revenez en arrière, choisissez « Redémarrer le portail » (ou débranchez le boîtier quelques secondes). Le portail NexoraTV se charge.",
          },
        ],
      },
    ],
  },
];

export const TROUBLESHOOTING: [string, string][] = [
  [
    "« Identifiants incorrects » ou « Utilisateur invalide »",
    "Copiez-collez vos identifiants depuis cette page ou votre espace client : attention aux espaces en trop et aux majuscules. Vérifiez aussi que votre abonnement n'a pas expiré (date visible dans votre espace).",
  ],
  [
    "L'image se fige ou coupe",
    "Privilégiez un câble Ethernet ou un Wi-Fi 5 GHz, redémarrez votre box internet et votre appareil. Sur IBO Gold, essayez un autre des 3 serveurs. Si votre fournisseur internet bloque l'IPTV, un VPN peut aider.",
  ],
  [
    "Une chaîne reste noire",
    "Essayez une autre version de la chaîne (FHD, HD, SD) ou revenez-y quelques minutes plus tard. Si le problème persiste, signalez-nous le nom exact de la chaîne.",
  ],
  [
    "« Nombre maximal de connexions atteint »",
    "Votre abonnement est limité au nombre d'écrans choisi à la commande. Fermez l'appli sur les autres appareils, ou ajoutez des écrans en passant à une formule multi-écrans.",
  ],
  [
    "Le guide TV (EPG) est vide",
    "Dans les paramètres de l'appli, lancez « Mettre à jour l'EPG » ou rechargez la playlist, puis patientez quelques minutes.",
  ],
];
