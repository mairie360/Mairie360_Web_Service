# Section paramètres (`/parametres`)

Notes fonctionnelles des paramètres, reprises du front paramètres. Dans le front unique :

- la section est servie sur `/parametres` (un onglet est `/parametres?tab=<onglet>`), dans la coque commune : elle lui
  transmet le compte du profil et sa déconnexion, et ne rend aucune coque ;
- le menu du compte et « Paramètres » de chaque section ouvrent cette route, et un ancien favori `/profile` y est
  redirigé ;
- la recherche de l'en-tête est celle de la coque commune (`GET /search` sur la même origine) ;
- toutes les opérations passent par le proxy de contrat partagé du BFF unique ; `GET /api/auth/role` lit `GET /me` du BFF
  unique et ne transmet au navigateur que l'indicateur administrateur. Login ne relaie aucune lecture de BFF.

Là où cette note dit « BFF_Settings » ou `SETTINGS_FRONT_URL`, lire le BFF unique et `MAIRIE360_FRONT_URL`.

## Lectures bootstrap cohérentes — MAIR-456

Le front vérifie le profil consommé, le tableau de sessions, leurs types et la
disponibilité déclarée avant de remplacer les données confirmées. Une lecture
réussie mais malformée affiche une reprise lisible, jamais une erreur JavaScript
brute ni une fausse liste vide. Au chargement initial, les données restent
indisponibles ; en actualisation, identité confirmée, champs propres, dernières
saisies, onglet et erreurs indépendantes de sauvegarde/déconnexion sont conservés.
Un GET valide volontaire fusionne contre la référence confirmée inchangée,
sans rejouer une sauvegarde. Téléphone/révocation optionnels et repli des dates
textuelles invalides gardent leur sémantique actuelle. Routes, droits et API/BFF
restent inchangés.

## Reconnexion — MAIR-405

Un visiteur sans cookie ou avec une session expirée rejoint le Login configuré
avant l’affichage de Settings. Un401 pendant une lecture/enregistrement délègue
une seule fois au flux Login de déconnexion/reconnexion ; l’écriture refusée
n’est jamais rejouée automatiquement. Un403 ou une panne du service conserve le
brouillon et la reprise habituelle. Aucun succès par stockage local ni session
fictive n’est ajouté. Sans configuration Login valide, un état d’indisponibilité
contrôlé apparaît. Ce contrôle frontend ne certifie ni authenticité du jeton,
révocation serveur ni permissions déployées.

[Documentation technique](technical.md) · [English](../en/module.md) · [README](../../README.md)

Permettre à l’utilisateur de modifier ses coordonnées et de consulter ses sessions. L’interface affiche explicitement les réglages qui ne sont pas encore disponibles.

## Public et utilité

Les utilisateurs gérant leur profil personnel.

Domaine fonctionnel: Paramètres personnels.

## Fonctions disponibles

- Formulaire de prénom, nom, e-mail et téléphone. Les champs portent les contraintes du contrat publié (noms de 64 caractères maximum sans `<` ni `>`, e-mail de 320 maximum, téléphone de 32 caractères maximum composé de chiffres, espaces, `.`, `-`, `(`, `)` et d’un `+` initial facultatif), avec un texte d’aide.
- Le changement d’adresse e-mail demande le mot de passe actuel (MAIR-511) : le champ n’apparaît que tant que l’adresse saisie diffère de l’adresse confirmée (comparaison sans espaces ni casse), est envoyé une fois comme `current_password`, n’est jamais conservé avec le profil et est vidé au retour à l’adresse initiale ou après une sauvegarde confirmée. Sans lui, la sauvegarde est refusée localement, sans appel réseau. Un refus du BFF est expliqué en français : une ligne par détail de validation libellée par son champ, un mot de passe actuel incorrect (403) et une adresse déjà utilisée (409) ont leur propre message.
- Une nouvelle adresse e-mail est demandée, pas enregistrée (MAIR-1512) : l’API envoie un lien à cette adresse et le compte garde son adresse actuelle tant que ce lien n’est pas utilisé. Après une telle sauvegarde, le toast « Confirmez votre nouvelle adresse e-mail » indique qu’un lien valable une heure a été envoyé à la nouvelle adresse, que l’adresse actuelle reste active jusque-là et, si d’autres modifications ont été envoyées, qu’elles sont enregistrées ; il reste affiché jusqu’à sa fermeture, la sauvegarde suivante ou une lecture qui renvoie une autre adresse (lien utilisé dans un autre onglet, autre compte). Tant que le BFF renvoie `pending_email`, l’aide « En attente de confirmation : <adresse> » décrit le champ E-mail, aussi après un rechargement ; la lecture qui suit l’utilisation ou l’expiration du lien la retire. Saisir à nouveau l’adresse envoie un nouveau lien. Il n’y a pas d’action d’annulation : le BFF ne transmet pas l’adresse actuelle, qui est la façon dont l’API annule une demande.
- La sidebar Settings retrouve les liens de 44px et l’ombre latérale de la référence. Son empilement mobile reste sous le bouton Fermer du tiroir publié. Le profil court conforme au contrat conserve sa largeur naturelle : aucun champ non pris en charge n’est copié pour forcer une scrollbar ou une équivalence visuelle.
- La navigation commune et la page reprennent l’échelle racine de 17px et la police système du prototype. La navigation conserve les tailles standard des petits textes de la référence ; les labels agrandis du panneau Settings existant restent limités à ce panneau. Le header partagé conserve sa hauteur en rem (68px avec ce réglage par défaut), sans hauteur fixe imposée. Il s’agit uniquement de présentation : les préférences sauvegardées de police, thème et densité restent indisponibles.
- Onglets à icônes alignés sur le prototype (deux colonnes mobile, trois intermédiaires, six desktop), onglet sélectionné en pastille pleine dans une barre fixe (`Tabs` `variant="pill"` de la lib, MAIR-1258). Flèches, Home et End conservent la sélection et le focus ; les icônes décoratives ne changent pas les noms accessibles. Aucun champ fictif du profil de démonstration n’est ajouté.
- Confirmation de sauvegarde à partir du profil relu par le BFF.
- Une seule sauvegarde du profil à la fois : les quatre champs et le bouton sont verrouillés pendant l’attente, même après changement d’onglet. Un refus conserve le brouillon et permet de réessayer ; un succès affiche le profil renvoyé et libère les champs pour une nouvelle modification.
- Une réponse de sauvegarde réussie mais inexploitable ne confirme rien : le brouillon et l’identité confirmée restent intacts. La reprise explicite du bootstrap conserve les champs modifiés et l’erreur de sauvegarde indépendante, adopte les champs reçus non modifiés et ne répète jamais le PATCH. Seule une réponse de sauvegarde validée avance la référence confirmée utilisée par les lectures suivantes.
- Coque V2 (MAIR-851) : `AccessibleShell` de la lib 2.x, titre « Paramètres » avec la date du jour, six onglets dans l’ordre de la maquette (Profil, Sécurité, Sessions, Notifications, Apparence, Général) ; un ancien lien `?tab=system` ou `system-assistance` ouvre Profil. L’interface reste toujours en clair, quel que soit le thème enregistré. Avant tout profil confirmé, la page affiche le panneau de chargement, puis « Profil temporairement indisponible » avec « Réessayer » (la cause amont n’est jamais affichée). Les confirmations sont des toasts de la lib en haut à droite (5 s pour un succès sauf le changement d’e-mail de MAIR-1512, fermables, Échap).
- Photo, service, fonction et bio (Figma « P3 · Changer la photo de profil ») : le champ « Photo de profil » (`ProfilePhotoField` de la lib) accepte un JPG ou un PNG de 2 Mo au plus (« Formats acceptés : JPG, PNG. Taille max : 2 Mo. »), recadré sur son carré central et compressé dans le navigateur en WebP 256 × 256 de 100 Ko au plus, puis envoyé par « Enregistrer » après les autres champs (`PUT` / `DELETE /settings/profile/photo`) ; « Retirer » la supprime. « Service » est en lecture seule (« Défini par l’administration. »), « Fonction » tient sur une ligne de 100 caractères, « Bio » sur 1000 caractères ; une valeur vide les retire.
- Onglet Profil V2 (MAIR-864) : une seule carte « Informations personnelles » (Prénom / Nom, E-mail / Téléphone), le mot de passe actuel quand l’e-mail change, « N champs modifiés. » avec Annuler (restaure les valeurs enregistrées) et Enregistrer. Les erreurs s’affichent sous le champ concerné (« Le prénom est obligatoire. », « Adresse invalide (ex. prenom.nom@mairie.fr). », « Saisissez un numéro au format 06 12 34 56 78. », refus du BFF champ par champ) avec le toast « Profil non enregistré », et le focus va au premier champ en erreur ; un autre refus donne le toast « Enregistrement impossible », la saisie est conservée. Photo, service, fonction et bio attendent leur contrat (MAIR-354, MAIR-443).
- Onglet Sécurité (MAIR-876) : mot de passe, puis « Double authentification » (MAIR-807 : état Activée / Désactivée et codes de secours restants ; activation par QR code et clé à recopier puis premier code, dix codes de secours affichés une seule fois avec copie et téléchargement et case « J’ai enregistré mes codes » obligatoire ; régénération des codes avec un code de l’application ; désactivation avec mot de passe et code ; « Votre mairie impose la double authentification. » quand Core refuse la désactivation) et « Passkeys » (MAIR-811 : liste avec gestionnaire et dates, création nommée par le navigateur après saisie du mot de passe actuel, ou d’un code de double authentification si l’agent en a une (une preuve fausse est redemandée, la session seule n’ajoute jamais de passkey), suppression après confirmation ; refus de la mairie et navigateur sans WebAuthn indiqués).
- Liste de sessions dans son propre onglet Sessions avec état d’indisponibilité distinct. MAIR-1258 : chaque session est nommée « navigateur · système » d’après son user-agent (`sessionDeviceLabel`, `describeUserAgent` de la lib ; un texte que la lib ne sait pas lire reste tel quel), avec son identifiant dessous, dans le tableau, la confirmation et le message de déconnexion.

## Parcours type

1. Charger `/settings/bootstrap`.
2. Modifier les coordonnées et transmettre `/settings/profile`.
3. Afficher le profil relu depuis Core et consulter les sessions disponibles.

## Place dans Mairie360

Dépôts associés: [BFF_Settings](https://github.com/mairie360/BFF_Settings).

Ce dépôt contient l’interface navigateur et ses adaptateurs Next.js. Le BFF associé fournit les données métier et coordonne leurs sources.

## Données et état actuel

Le profil vient de Core `/api/v1/user/me/`; les sessions viennent de `/api/v1/sessions/`. Les champs sont `first_name`, `last_name`, `email` et `phone`. Le schéma des sessions ne conserve que les informations affichables et retire les champs internes. Aucune préférence n’est stockée localement par le BFF.

## Périmètre et limites

Notifications, Apparence et Général (MAIR-902, MAIR-912, MAIR-921) utilisent les trois opérations PATCH publiées. Un interrupteur, une liste (police, densité) ou le curseur de taille du texte (14 à 24 px, envoyé au relâchement) enregistre tout de suite et confirme par un toast ; un refus remet la valeur confirmée et affiche « Enregistrement impossible. ». « Langue et région » (langue, fuseau horaire, format des dates) est un formulaire avec Annuler / Enregistrer et le nombre de champs modifiés ; la page d’accueil, dans la carte « Préférences », s’enregistre tout de suite comme un interrupteur. `null` vaut la valeur par défaut du compte. Une section indisponible affiche « Préférences indisponibles » avec « Réessayer » et verrouille ses contrôles, comme pendant une lecture au premier plan. L’onglet Système a été retiré (MAIR-851) : les mises à jour de l’instance sont gérées dans Administration. Les adaptateurs de préférences ne garantissent pas que les routes correspondantes soient déployées dans Core.


## Pour développer ou exploiter ce module

Le candidat composé reprise/confirmation du profil consomme UI0.6.10 publié.
La recette native réelle390x844 conserve les champs modifiés et l'erreur pendant
la reprise GET seule ; seul un profil retourné utilisable confirme la sauvegarde.
Les lectures suivantes actualisent les champs non modifiés par rapport à cette
confirmation sans perdre un nouveau brouillon. Le redémarrage du serveur jetable
et les réponses invalides/refusées déclarées ne prouvent pas la persistance
déployée. 150tests Node et41composants, types/contrat/lint/build passent localement ;
vraie CI requise, intégration et livraison locale exacte restent distinctes.

Le [guide technique](technical.md) détaille architecture, configuration, routes, session, persistance, tests et CI/CD. Il décrit les sources de vérité et les étapes de synchronisation des contrats avec les dépôts associés.


Accessibilité (MAIR-482)

Les régions de statut restent montées vides avant les annonces ; la confirmation de sauvegarde ne suit que la réponse serveur. Le chargement visible conserve son texte et une région persistante annonce la lecture.


## Direction visuelle commune — MAIR-547

DA claire option 1 : tokens et police communs, navigation accessible et contenu métier conservé. Voir la [recette visuelle](../qa/design-qa.md) pour les preuves, vérifications et limites RGAA.

### Sessions, mot de passe et alertes (MAIR-892, MAIR-876)

- Sessions : « Sessions actives » signale cet appareil (« Cet appareil », jamais déconnectable). Toute autre session active se ferme après une confirmation ; « Déconnecter les autres appareils » les ferme toutes sauf celle-ci et indique combien. « Historique des connexions » liste les sessions terminées ou expirées. Une session déjà terminée (404) ou la session de la page (409) est expliquée en français.
- Sécurité : le mot de passe se change par BFF_Settings (8 à 255 caractères, différent de l’actuel) ; un mot de passe actuel faux, trop de tentatives ou un nouveau mot de passe refusé sont expliqués en français ; un mot de passe déjà utilisé (409, l’actuel ou l’un des cinq derniers, MAIR-1421) affiche « Ce mot de passe a déjà été utilisé, choisissez-en un nouveau. » et la saisie est conservée ; Core ferme les autres sessions. « Alertes de connexion » envoie un e-mail à chaque nouvelle connexion.
- Notifications ajoute « Mises à jour de la plateforme » ; Général ajoute « Sauvegarde automatique des brouillons » (activée par défaut).

### Mise en page V2.1 (MAIR-1125)

- Un bandeau d’en-tête présente l’agent (nom, « Paramètres du compte », puis « fonction · service · e-mail », « Agent » sans fonction, et la photo enregistrée) sur tous les onglets et montre trois tuiles qui ouvrent leur onglet : double authentification (Activée / Désactivée), sessions actives, notifications activées. Elles suivent chaque changement.
- Le champ de recherche de l’en-tête commun cherche dans tous les modules (agents, projets et tâches, événements, conversations et messages, formations) via `GET /search` de BFF_Settings dès 2 caractères. Les résultats sont groupés par module et chacun ouvre son module (projet, tâche, événement, conversation, formation) par le lien que la bibliothèque construit à partir des URL des autres fronts ; un module qui ne répond pas est nommé, et une recherche refusée affiche « La recherche est indisponible pour le moment. ». Settings n’est pas lui-même cherché : rien n’est à ouvrir sur cette page.
- Les onglets forment une barre flottante dont l’onglet actif est une pastille glissante (`Tabs` de la lib, `variant="pill"`), collée en haut de la page ; chaque panneau a son icône ; la barre « Annuler / Enregistrer » de Profil et de « Langue et région » reste visible.
- Mise en page du profil de l’artefact : deux colonnes à partir de 1180 px, la carte « Photo de profil » (champ photo, formats acceptés, « Aperçu dans l’annuaire » avec l’avatar, le nom et « fonction · service » qui suivent la saisie) à côté de « Informations personnelles » (champs sur trois colonnes, « * » sur les champs obligatoires, plus d’aide sous les champs sauf le compteur de la bio « 1000 caractères maximum (n / 1000). »). Qui voit ces informations est dit une fois, par la description de la carte. La barre d’enregistrement reste collée un peu au-dessus du bas, ressort dès qu’un champ change, et la page garde de la place sous elle pour ne jamais masquer le champ en cours de saisie. L’en-tête de la coque affiche la fonction (« Agent » sans fonction) sous le nom (lib 2.8.0).

- Sessions V2.1 (MAIR-1126) : quatre cartes au-dessus des listes (« Connexions actives », autres appareils connectés, « Historique des sessions », localisation de cet appareil : « Non disponible », le BFF ne la fournit pas encore), et un clic sur une session ouvre son détail dans une fenêtre centrée, avec « Déconnecter cette session » pour une autre session active (confirmation au-dessus de la fenêtre).

- Cartes de réglage et score de protection (MAIR-1127) : chaque interrupteur montre son icône (les types de notification dans la couleur de leur module). L’onglet Sécurité commence par « Protection du compte » : un score sur trois (double authentification, alertes de connexion, au plus trois sessions actives) avec « Bien protégé », « Correct » ou « À renforcer », puis les appareils connectés et « Gérer », qui ouvre Sessions.
- Disposition de l’artefact (MAIR-1258, lib 2.9.0) : Sécurité passe sur deux colonnes à partir de 1180 px, le formulaire de mot de passe à côté de « Protection du compte », la double authentification, les alertes de connexion et les passkeys dessous. Sessions est un seul panneau « Sessions » (« Appareils connectés à votre compte. Si vous ne reconnaissez pas une session, déconnectez-la puis changez votre mot de passe. ») avec un sélecteur « Actives (n) » / « Historique (n) » (`SegmentedControl` de la lib, n = les lignes de cette liste, sans nombre quand elle est illisible) ; le tableau de l’historique s’appelle « Historique des sessions ». Les indicateurs gardent « Connexions actives » / « Historique des sessions » (un libellé commençant par « sessions » déclenche la règle ZAP 10031).
- Lora (MAIR-1128) : « Police de caractères » propose Police système, Geist, Atkinson Hyperlegible et Lora. Les quatre polices sont nommées par lib-components 2.3.1, un choix s’affiche donc de la même façon dans tous les fronts ; Atkinson Hyperlegible et Lora sont chargées par la page.
- Alignement sur l’artefact (MAIR-1384) : la section n’impose plus aucune taille, graisse ni hauteur de ligne de texte (les anciennes surcharges à 17 px et 25 px contredisaient l’échelle de la lib) ; la page garde les marges de l’artefact (20 px 32 px 40 px) et chaque onglet empile ses cartes avec l’écart `space-l`. Profil : les champs gardent un écart de 12 px × 16 px et un numéro national s’affiche « 06 12 34 56 78 ». Sécurité : « Mot de passe » (« Utilisez au moins 12 caractères. », 12 caractères comme la politique de Core, nouveau mot de passe à côté de sa confirmation, « N champs modifiés. », Annuler / Enregistrer) à côté de « Protection du compte », qui réunit le score, « Double authentification », « Alertes de connexion » (« Un e-mail à chaque nouvelle connexion. ») et les appareils connectés en lignes ; « Passkeys » dessous, sur toute la largeur. Notifications : « Canaux » et « Types de notifications » avec les descriptions de l’artefact (« Mises à jour système »). Apparence : une carte « Affichage » (« Taille de police » avec son échelle Petit / Normal / Grand, listes « Police » et « Densité »). Général : « Langue et région » (« Format de date », fuseaux affichés « Europe/Paris (UTC+01:00) ») puis « Préférences » (« Page d’accueil », « Sauvegarde automatique »). Laissés de côté : la carte « Aperçu en direct » et un format de date « 1 novembre 2026 » (aucune valeur du contrat), la localisation d’une session (aucun champ).
- Notifications V2 (MAIR-1399) : « Formations obligatoires » rejoint les types de notifications (rappels des formations obligatoires, à la couleur du module e-learning), et « Canaux » ajoute « Fréquence des e-mails » : « À chaque notification » (par défaut), « Récapitulatif toutes les heures » ou « Récapitulatif quotidien » (un récapitulatif des notifications encore non lues). Le choix s’enregistre tout de suite comme un interrupteur et reste verrouillé tant que « Notifications par e-mail » est coupé. Les notifications elles-mêmes sont dans la cloche de l’en-tête de chaque écran (voir `docs/fr/technical.md`).
