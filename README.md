# Carte des pensions et repères

Une page web à ouvrir sur Android (ou sur un PC). Elle affiche les pensions recensées sur une vraie carte, avec la note d'Élodie, des filtres et vos propres repères. Les notes et les repères sont partagés entre vos téléphones grâce à Supabase.

Il faut compter environ 15 minutes, une seule fois, de préférence depuis un PC.

## 1. Supabase : créer les tables

1. Dans ton projet Supabase (un projet gratuit dédié est le plus simple), ouvre **SQL Editor**.
2. Colle tout le contenu de `supabase.sql`, puis clique sur **Run**. Le message doit être « Success ».
   Pour les photos, recommence avec `supabase-photos.sql` (nouvelle requête, coller, **Run**). Ce second script crée l'espace de stockage des photos et peut être relancé sans risque.
3. Récupère deux valeurs :
   - l'adresse du projet (`https://xxxx.supabase.co`), dans **Project Settings > Data API** (ou via le bouton **Connect**) ;
   - la clé publique, dans **Settings > API Keys**, onglet **Publishable and secret API keys** : la **publishable key** (`sb_publishable_…`). Prends celle-ci plutôt que l'ancienne clé `anon` (`eyJ…`), que Supabase supprime d'ici fin 2026. La page accepte les deux.

Ne colle jamais la clé `service_role` ni la clé `secret` dans la page.

## 2. GitHub Pages : mettre la page en ligne

1. Sur GitHub, crée un nouveau dépôt **public** (par exemple `carte-pensions`). Les comptes gratuits ne peuvent publier une page qu'à partir d'un dépôt public.
2. Dans le dépôt, clique sur **Add file > Upload files** et glisse **tout le contenu** du dossier : `index.html`, `app.js`, `config.js`, `manifest.webmanifest`, `supabase.sql`, `supabase-photos.sql`, `supabase-contact.sql`, `README.md` et les dossiers `data` et `icons`. Puis clique sur **Commit changes**.
3. Ouvre `config.js` dans GitHub, clique sur le crayon, colle l'adresse et la clé entre les guillemets, puis **Commit changes** :

   ```js
   window.CARTE_CONFIG = {
     supabaseUrl: "https://xxxx.supabase.co",
     supabaseAnonKey: "sb_publishable_xxxx",
   };
   ```

4. Va dans **Settings > Pages**. Sous _Build and deployment_, choisis **Deploy from a branch**, puis la branche `main` et le dossier `/ (root)`. Clique sur **Save**.
5. Une ou deux minutes plus tard, la page est disponible à l'adresse `https://TON-PSEUDO.github.io/carte-pensions/`.

En haut de la page, un point vert accompagné de « Partagé » confirme que Supabase répond. Si c'est écrit « Mode local », `config.js` est vide ou mal rempli.

## 3. Sur le téléphone d'Élodie

Ouvre le lien dans Chrome, puis **menu ⋮ > Ajouter à l'écran d'accueil**. La carte s'ouvre ensuite comme une appli.

- **Toucher un point** ouvre la fiche : coordonnées, tarifs, sources, itinéraire, note sur 5, statut, foin et ânes vérifiés par téléphone, commentaire.
- **Filtres** : par région, département, zone, note minimale, statut, pension confirmée, box + paddock, ânes, foin.
- **Ajouter**, ou un **appui long** sur la carte : place un repère (logement, travail, terrain, pension trouvée par vous, autre).
- **Photos** : sur chaque fiche de pension ou de repère, « Ajouter des photos » ouvre la galerie ou l'appareil photo (plusieurs à la fois). Toucher une vignette l'agrandit : glisser pour passer à la suivante, « Légende » pour l'annoter, « Supprimer » pour l'effacer pour vous deux.
- **Le bouton en haut à droite de la carte** change le fond : carte simple, plan IGN avec les lieux-dits, photo aérienne ou relief.
- **⋯** : état de la synchronisation, export et import d'un fichier de sauvegarde, légende.

Sans réseau, les modifications restent sur le téléphone et partent dès que la connexion revient. Les photos, elles, demandent une connexion au moment de l'envoi.

## Vérifier les pensions par SMS, email ou message

À lancer une fois dans Supabase (SQL Editor > Run) : `supabase-contact.sql`. Il ajoute le champ « Contacts trouvés ». Sans lui, ce champ reste seulement sur le téléphone où il a été rempli. Le reste marche quand même.

- **Retrouver une fiche à partir d'une réponse** : copie le numéro, l'email ou le nom de l'expéditeur, puis colle-le dans la barre de recherche. Les numéros sont reconnus quelle que soit leur écriture (`06 12…`, `+33 6…`, `06.12…`, même partiellement). La recherche regarde aussi le champ « Contacts trouvés » et les commentaires.
- **Contacts trouvés** : quand tu trouves un numéro, un email ou une page Facebook pour une pension (par exemple avec « Chercher le numéro »), note-le dans ce champ de la fiche. La recherche retrouvera la fiche quand la réponse arrivera, et le bouton « Appeler » utilise ce numéro.
- **Coller une réponse reçue** : ce bouton de la fiche ajoute le texte à la fin du commentaire, avec la date et le canal (SMS, email, Facebook…). Une fiche « À contacter » passe en « Contactée ».
- **Copier** : à côté du téléphone, de l'email et des contacts trouvés, « copier » met l'information dans le presse-papiers.
- **Liste** : le champ de recherche de la liste accepte aussi un numéro ou un email.

## Recherche et itinéraires

- La barre en haut de la carte cherche une pension ou un repère par son nom, ou n'importe quelle adresse, commune ou lieu-dit (service de l'IGN). Une adresse trouvée peut devenir un repère, une destination ou le point de départ.
- Le bouton « Itinéraire » d'une fiche trace le trajet sur la carte, en voiture ou à pied, avec la distance et la durée. Le départ peut être « Ma position », un repère (le logement, le travail…) ou une adresse.
- Le point de départ choisi est mémorisé sur le téléphone : chaque fiche de pension affiche alors le temps de trajet depuis ce point.
- Les durées sont calculées par l'IGN sans tenir compte des bouchons. « Ouvrir dans Google Maps » lance la navigation GPS.

## Entreprises du dossier emploi et zones de trajet

- Les 5 premières entreprises du dossier emploi (secteur Chanoz-Châtenay) sont sur la carte avec un pictogramme d'usine et leur rang. Elles viennent du fichier `data/entreprises.json`, séparé des pensions : ce fichier ne touche ni aux notes, ni aux repères, ni aux photos.
- Toucher une usine ouvre sa fiche et colore la zone d'où l'on rejoint l'usine en 45 minutes de voiture (30 ou 60 minutes au choix). La fiche liste les pensions et les repères situés dans la zone. La pastille en haut de la carte garde la zone affichée ; la croix la masque.
- « Comparer les 5 zones » superpose les zones des cinq usines : plus la couleur est foncée, plus on est à portée de plusieurs usines. Les pensions sont classées par nombre d'usines à portée.
- « Départ des trajets » sur une fiche d'usine : chaque fiche de pension affiche ensuite le temps de route depuis cette usine.
- Les zones sont calculées par l'IGN (Géoplateforme) avec un trafic fluide, sans les bouchons. Les salaires, recrutements et communes conseillées viennent du dossier et n'ont pas été revérifiés ; les adresses et standards ont été contrôlés (voir « Vérification » sur chaque fiche).

## Photos : à savoir

- Chaque photo est réduite sur le téléphone avant l'envoi (environ 1 600 pixels, quelques centaines de Ko), avec une vignette légère pour les fiches. L'offre gratuite de Supabase (1 Go de fichiers, 5 Go consultés par mois) suffit ainsi pour plusieurs milliers de photos.
- Les photos sont lisibles par toute personne qui connaît leur adresse web : à réserver aux façades, écuries, prés. Pas de papiers ni de photos de personnes.
- Les photos au format HEIC ne sont pas lues : si un téléphone en produit, régler l'appareil photo en JPEG.
- Supprimer un repère supprime aussi ses photos.
- Le fichier de sauvegarde contient la liste des photos (liens et légendes), pas les images elles-mêmes.

## D'où viennent les pensions

**Zones frontalières de la Suisse romande** (ajoutées le 15 décembre 2026) : Genevois et vallée de l'Arve, Annecy et Mont-Blanc, Chablais, Pays de Gex, Haut-Jura et lacs, Doubs le long de la frontière, Territoire de Belfort. Règle retenue : la commune est à 30 km au plus de la frontière suisse à vol d'oiseau ; la distance est indiquée sur chaque fiche. Dans les filtres, « Toutes les zones frontalières (Suisse) » les sélectionne d'un coup.

`data/pensions.json` contient 346 pensions réparties sur toutes les zones ciblées (vérifiées le 2 décembre 2026, zones frontalières ajoutées le 15 décembre 2026). Sources :

- l'annuaire pension-chevaux.com (formules et tarifs déclarés par les pensions elles-mêmes, parfois depuis plusieurs années) ;
- PagesJaunes, catégorie « pensions pour chevaux », département par département ;
- les fiches des offices de tourisme (Alpes Isère, Auvergne-Rhône-Alpes, Ain, Haute-Loire, Cantal, Thonon, Occitanie, Aveyron) ;
- quelques annonces (Equirodi, Siteducheval) et le répertoire SIRENE.

Beaucoup de fiches PagesJaunes disent seulement « pension pour chevaux » sans détail ni numéro : elles sont marquées « pension à confirmer ». Le bouton « Chercher le numéro » lance une recherche web sur le nom et la commune. Les filtres « Pension confirmée » et « Box + paddock confirmé » permettent de n'afficher que le plus solide. Chaque fiche affiche ses sources.

## Bon à savoir

- Le dépôt étant public, la clé publique est visible. Elle ne donne accès qu'aux deux tables de la carte, mais quelqu'un qui trouverait le lien pourrait modifier les notes. Exporte une sauvegarde de temps en temps (menu ⋯).
- Les pensions dont on n'a que la commune sont placées au centre du village, avec un rond en pointillés. Au premier chargement, la page tente de trouver l'adresse exacte avec le service d'adresses de l'IGN. Si c'est encore faux, utilise « Déplacer le point » dans la fiche.
- Pour ajouter les pensions des autres zones, il suffit de remplacer `data/pensions.json` dans GitHub. Les notes déjà saisies sont conservées.
