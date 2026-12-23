# Section administration (`/administration`)

Notes fonctionnelles de l'administration, reprises du front administration. Dans le front unique :

- la console est servie sur `/administration` (un onglet est `/administration?tab=<onglet>`), dans la coque commune :
  la section lui transmet le compte de la session, sa déconnexion, les modules ouverts par le rôle et la recherche
  d'agents du champ de l'en-tête (« Rechercher un agent… »), et ne rend aucune coque ;
- l'administration est réservée aux administrateurs : tout autre compte confirmé est renvoyé vers le tableau de bord
  (`/`), par la page serveur puis par la page cliente, et la navigation ne propose pas l'entrée ;
- « Choisir un groupe » d'un projet sans groupe ouvre `/projets?project=<id>` sur la même origine ;
- toutes les opérations passent par le proxy de contrat partagé du BFF unique ; les routes de session
  (`/api/user/me`…) sont les routes partagées.

Là où cette note dit « BFF User » ou `ADMINISTRATION_FRONT_URL`, lire le BFF unique et `MAIRIE360_FRONT_URL`.

## Administration V2 — MAIR-824

La console suit la maquette V2 (Figma Administrator_Web_Service, epic MAIR-824) sur
`@mairie360/lib-components` 2.9.0. Trois onglets, chacun avec son compteur : Utilisateurs, Rôles et
Groupes ; l’onglet Sessions disparaît, les sessions d’un compte sont dans sa fiche, et les onglets Services
et Sécurité sont retirés de la console (le service d’un agent se choisit toujours dans la modale de
l’utilisateur).

- **Compteurs** : « Utilisateurs » avec « ↗ N actifs » (lecture d’une ligne des comptes actifs, faite aussi
  par le rendu serveur ; MAIR-1421 : les deux comptent les comptes de la recherche de la liste, hors filtres
  d’état et de rôle ; MAIR-1515 : une recherche changée sous un filtre est comptée par une lecture d’une ligne, « — »
  en attendant), « Rôles » avec « Modèles d’accès », « Groupes » avec « Équipes de la mairie »
  (BFF User ne donne pas le nombre de membres par groupe : le nombre d’affectations de la maquette n’est
  pas affiché).
- **Recherche de l’en-tête** « Rechercher un agent… » : BFF User ne sert pas de `/search` global, le champ
  de l’en-tête partagé cherche donc les agents : la saisie ouvre l’onglet Utilisateurs sur cette
  recherche (page 1).
- **Utilisateurs** : recherche « Nom, e-mail ou service » (Core API compare aussi le nom du service), puis
  les filtres « Rôle : tous » et « Statut : tous » (Actif, Invité, Inactif, Suspendu), tri par nom,
  6 lignes par page. La liste est dans un cadre bordé, sans panneau titré ; colonnes Utilisateur, Rôle
  (étiquettes arrondies, le rôle administrateur en violet), Statut, Service, Dernière connexion (« En ligne · N sessions »
  ou la dernière connexion) et Actions : modifier, suspendre / réactiver, supprimer. Les avatars à
  initiales (40 px) prennent une couleur dérivée du nom (lib 2.8.0), l’e-mail suit une icône d’enveloppe et les filtres n’ont pas d’entonnoir (lib 2.9.0). Un administrateur ne peut ni suspendre ni
  supprimer son propre compte. Un clic sur la ligne ouvre la fiche (identité, service, rôle, état,
  sessions ouvertes et des 30 derniers jours, déconnexion d’une session ou de toutes après
  confirmation).
- **Suspension** (MAIR-904) : confirmée d’abord, elle ferme toutes les sessions du compte et
  refuse sa connexion jusqu’à « Réactiver » ; rôles, groupes et seconds facteurs sont conservés.
- **Rôles** : tableau, création et modification dans une modale, avec les « Modules accessibles » du rôle
  (MAIR-916 ; le rôle Admin garde toujours Administration) ; la suppression d’un rôle système
  est refusée, un rôle encore attribué prévient avec le nombre de comptes, les autres demandent une
  confirmation.
- **Groupes** : création dans une modale avec une couleur de la palette de la charte, chaque carte affiche
  sa couleur et son nombre de projets (MAIR-923), le groupe s’ouvre dans un panneau latéral (membres,
  propriétaire, suppression) ; « Projets sans groupe » liste les projets de BFF_Project sans groupe.
- L’ancien lien `?tab=services` ouvre l’onglet Utilisateurs ; `?tab=security` ouvre de nouveau l’onglet
  Sécurité (MAIR-1383, le paramètre `journal` de l’e-mail d’alerte est ignoré).
- « Actualiser » relit les rôles, les groupes et la page d’utilisateurs affichée ; une lecture
  refusée garde les dernières lignes confirmées et le signale.

## Alignement sur l’artefact — MAIR-1383

La console suit l’artefact validé « Front unique Mairie360 » (epic MAIR-1376) :

- **Quatre onglets** : Utilisateurs, Rôles, Groupes et **Sécurité** (`?tab=security`). Les compteurs sont
  des cartes simples (taille l, sans état sélectionné) ; un clic ouvre toujours leur onglet.
- **Sécurité** (seulement ce que sert le BFF) : « Double authentification » (`GET` / `PUT
  /admin/two-factor-policy` : obligation, confirmée avant activation ; Passkey et application
  d’authentification, au moins une conservée ; codes de secours ; « Dernière modification » d’après
  `updated_at`), « Double authentification des agents » (les comptes actifs avec leur méthode et leur
  dernière vérification, lus avec la liste des utilisateurs ; « Réinitialiser » appelle `DELETE
  /admin/users/{id}/2fa` après confirmation, jamais pour son propre compte ni pour une passkey seule) et
  « Alertes de sécurité récentes » (`GET /admin/security-alerts`, « Voir le journal » ouvre `GET
  /admin/users/{id}/connection-logs` dans un tiroir). Écartés de l’artefact : les méthodes SMS / e-mail,
  l’historique de la politique, l’e-mail de l’agent d’une alerte (aucune route ne les sert).
- **Utilisateurs** : une lecture refusée sans lignes affiche « Impossible de charger les utilisateurs » avec
  « Réessayer » et masque la recherche et les filtres ; une recherche sans résultat affiche « Aucun
  utilisateur ne correspond » et « Réinitialiser les filtres » ; la croix du champ vide la recherche.
- **Nouvel utilisateur** (560 px) : Prénom / Nom côte à côte, e-mail avec son aide, Service et Rôle côte à
  côte (le rôle est obligatoire quand des rôles existent), mot de passe temporaire ; pas de téléphone à la création
  (modifiable dans la fiche). MAIR-1506 : le rôle part avec le compte dans l’unique `POST /admin/users` (`role_id`),
  puis le service est rattaché. Un rôle que le BFF n’a pas pu attribuer (`role_assigned: false`) ou un service refusé
  ferme le formulaire et affiche « Compte créé, à compléter » : le compte existe, « Modifier » le complète. Le
  formulaire s’ouvre toujours vide. Un 409 à la création dit que l’adresse e-mail est déjà utilisée ; les autres conflits
  gardent le message générique.
- **Rôles** : colonnes Nom (étiquette, l’administrateur en violet), Description, Membres (une lecture d’une
  ligne par rôle), Actions ; « Nouveau rôle » en bouton contour. Un clic sur un rôle ouvre « Rôle « <nom> » »
  (MAIR-1262, `Modal` taille `xl`, deux colonnes) : nom, description et modules à gauche, « Membres » à droite
  (nombre de comptes, puis initiales, nom, service, e-mail et statut des 20 premiers titulaires, lus par
  `GET /admin/users?role_id=`), et « Voir dans l’onglet Utilisateurs », qui ferme la fenêtre et ouvre l’onglet
  Utilisateurs filtré sur ce seul rôle. Un nouveau rôle ou un rôle sans titulaire affiche un message à la place
  de la liste.
- **Groupes** : cartes en grille de colonnes de 280 px : repère de couleur, nom, nombre de membres et
  avatars (une lecture des membres par groupe), description, « N projets rattachés », « Gérer les membres »
  et « Modifier » (qui ouvrent tous deux le tiroir) ; « Projets sans groupe » porte son compteur en pastille.

La navigation partagée n’affiche que les modules ouverts par le rôle de la session (`modules` de `/me` ;
tous les modules tant que le BFF ne les envoie pas). Le nom de la commune de l’en-tête vient de
`COMMUNE_NAME` (masqué s’il n’est pas défini).


## Une liste inconnue n’est pas vide — MAIR-470

Rôles, groupes, sessions actives et historique restent inconnus jusqu’à leur
première lecture réussie. Les compteurs affichent un tiret ; les panneaux
distinguent attente et indisponibilité, avec les commandes de reprise GET
existantes. Seule une réponse vide valide affiche zéro et le message de liste
vide. Un refus ultérieur conserve les dernières listes reçues et les brouillons.
Ce contrôle d’affichage ne certifie ni droits ni persistance déployés.

## Contraintes de texte du contrat BFF — MAIR-514

Les formulaires utilisateur, rôle et groupe portent les règles du contrat publié : noms de
64 caractères au plus sans `<` ni `>`, e-mail de 320 au plus, téléphone de 32 caractères au
plus composé de chiffres, espaces, `.`, `-`, `(`, `)` et d’un `+` initial facultatif, mot de
passe temporaire d’un nouveau compte de 12 à 255 caractères (un administrateur ne change
jamais le mot de passe d’un compte existant : l’agent passe par « Mot de passe oublié »), descriptions de 2 000 au plus. Le navigateur refuse une valeur
invalide avec une aide en français avant toute requête. Le téléphone part sous la forme lue par Core (MAIR-1421) :
un numéro français avec `FR` et ses chiffres, un numéro international avec son `+` ; toute autre valeur est refusée
sur le téléphone avant la requête, et un 400 dont le message nomme un champ (« Invalid `phone_number` ») est signalé
sur ce champ, jamais sur le mot de passe. Un 400 qui arriverait malgré tout
avec le détail des champs est expliqué champ par champ (« Prénom : ne doit pas contenir les
caractères < ou > ») au lieu du message générique.

## Sessions d’un compte — MAIR-894 (remplace MAIR-406)

L’onglet Sessions en lecture de MAIR-406 disparaît : les sessions d’un compte se lisent dans sa
fiche (`GET /admin/users/{userId}/sessions`) et un administrateur peut déconnecter une session ou
toutes après confirmation (`DELETE /admin/users/{userId}/sessions[/{sessionId}]`).

## Panneaux Administration indépendants — MAIR-406

Utilisateurs, rôles et groupes conservent leurs formulaires ; les sessions gardent leurs listes,
confirmations, erreurs et relectures. Chaque panneau est un composant top-level
stable dans `src/components/administration/` ; la console garde l'orchestration.
Les contrôles et la confirmation partagés n'accèdent pas aux données métier.
Actualiser la console conserve le brouillon du panneau actif ou la vue historique
des sessions ; changer d'onglet garde le montage/démontage existant.
L'issue #146 suit cette tranche de conception, sans certifier commandes par token,
droits déployés, authentification réelle ou intégration dans main.

## Reprendre le document protégé après une redirection de données — MAIR-406

Une redirection opaque pendant une requête de données recharge une seule fois
la page protégée courante. Son middleware existant ouvre Login avec le chemin
et la query de cette page, pas ceux d'un endpoint. Ne pas assimiler ce cas à une
panne générique, déduire une destination d'une erreur réseau ou répéter une
écriture. Les erreurs ordinaires 401/403/503 et les requêtes annulées restent
distinctes. La destination Login de recette jetable ne constitue pas une vraie
authentification ; aucun API/BFF ni politique d'authentification modifié.

## Console réservée au profil résolu — MAIR-406

Le hook de session existant doit résoudre un profil Admin avant que la page monte
la console et lance les lectures Administration. L'attente affiche un statut ;
Responsable, Maire, User et Guest gardent l'AppShell mais voient un message d'accès
réservé, sans tableaux ni actions d'administration. Une erreur de profil donne
un état indisponible distinct, avec reprise par rechargement du document ; le
parcours de déconnexion sur 401 est conservé. Le README du prototype réserve cet
accès, mais sa page montait également la console sans condition : ne pas recopier
ce défaut. Ce contrôle d'affichage ne remplace pas l'autorisation serveur. Les
commandes de session par token et les autres critères de l'audit restent
distincts ; la reprise de navigation est qualifiée ci-dessus, sans intégration
revendiquée. Aucun API/BFF, helper d'authentification, contrat ou donnée de
démonstration modifié.

## Session des requêtes de données — MAIR-406

Les anciens jetons du stockage navigateur ne remplacent plus le cookie utilisé
par le proxy frontend existant. Une requête ne lit, ne migre ni n'efface ce
stockage ; les headers explicites et le nettoyage de déconnexion restent
inchangés. Ce correctif client ne certifie ni droits administrateur, ni révocation
serveur, ni remplacement des commandes de session par identifiant. Ces autres
sujets d'audit restent ouverts. Aucun API/BFF ni donnée de démonstration modifié.

## Sidebar mesurée de référence — MAIR-180 / issue141

Le CSS consommateur rétablit des cibles de navigation de 44px minimum et l'ombre
de référence. Sur mobile, le bouton Fermer publié reste au-dessus de la sidebar ;
clic, clavier et Échap conservent le retour de focus. Le repère rouge Administration
et le masquage selon les droits ne changent pas. La comparaison desktop/mobile
couvre recherche/fiche utilisateur, rôles, groupe/membres et sessions/historique
sans écrire de données réelles. Les fixtures ne certifient ni droits déployés,
réinitialisation de mot de passe, révocation ni persistance durable. La version
fictive du footer et les préférences/notifications du prototype ne sont pas copiées.

## Navigation des modules actifs

L'`AppShell` partagé gère désormais les menus ordinateur et mobile. Il affiche
les destinations actives configurées, sans les modules archivés E-mails et
Fichiers, tout en conservant la visibilité administrateur et Paramètres. Les
pièces jointes et documents métier des modules actifs ne sont pas supprimés.

## Un seul espace compte

Le profil s'ouvre dans **Paramètres (Settings)**. Il n'existe plus de page profil
locale ; le middleware du front redirige les anciens liens `/profile` et leurs
sous-chemins authentifiés vers Settings. Sans configuration valide, il répond
avec une indisponibilité sans cache. Aucune identité de démonstration ni fausse
sauvegarde n'est affichée.

[Documentation technique](technical.md) · [English](../en/module.md) · [README](../../README.md)

Héberger l’interface d’administration de Mairie360: navigation, contexte de session et composant d’administration partagé. Le service expose les routes de BFF User à la même origine que l’interface.

## Public et utilité

Les administrateurs des comptes et des habilitations.

Domaine fonctionnel: Identité et administration.

## Fonctions disponibles

- Console d'administration alimentée par le BFF dans l'`AppShell` partagé.
- Client typé pour utilisateurs, rôles, groupes, membres et sessions.
- Les lignes de sessions distinguent Active, Expirée et Révoquée selon les champs
  publiés ; une expiration inexploitable donne un état indéterminé. Un seul timer
  local actualise les libellés à l’expiration, sans requête ni changement de compteur.
- Les confirmations locales placent le focus sur Annuler, confinent la navigation
  clavier et rendent le focus au déclencheur encore présent lors de l’annulation.
  Une action en attente garde son verrou contre double soumission et annulation ;
  aucune permission serveur n’est modifiée.
- Navigation entre modules, profil et déconnexion basés sur la session.

### Panneaux adaptatifs de la console (MAIR-372)

L’échelle par défaut est de 17px à la racine et le corps utilise la police sans
empattement du système, comme la référence locale conservée (MAIR-180). Le
sélecteur du corps conserve cette police même si la feuille partagée est chargée
après dans un build de production. Les tokens de petits textes restent standards ;
le header partagé atteint 68px par son dimensionnement en rem existant, sans
hauteur fixe ni nouveau réglage d’apparence.

Les cartes conservent l'ombre de la référence locale. Les noms longs passent
à la ligne dans l'espace disponible, y compris le titre du groupe sélectionné,
sans élargir la page. Les actions des panneaux et identifiants de groupe ne
rétrécissent pas et ne se coupent pas au milieu d'un mot. Les tableaux larges gardent leur propre défilement
horizontal. Seule la présentation du front change : les données, permissions
et opérations du contrat restent inchangées. La recette adaptative se fait
dans le navigateur à 390px, 768px et 1280px ; les tests HTML seuls ne prouvent
pas la fidélité du rendu.

Le libellé masqué de la colonne d'action des utilisateurs est positionné par
rapport à sa cellule d'en-tête, afin que son texte accessible ne déborde pas du
défilement du tableau et n'élargisse pas le document sur mobile. Le tableau et
le libellé accessible restent complets ; la page ne masque pas le débordement
horizontal pour dissimuler le problème.

### Confirmation de l’enregistrement des groupes (MAIR-440)

La console refuse les actions simultanées synchroniquement. Les champs groupes,
la sélection, les onglets de console et l’actualisation sont verrouillés jusqu’à
la fin de l’écriture et de sa relecture. Un refus conserve le brouillon pour une
tentative explicite. Une création confirmée vide son formulaire ; une modification
confirmée reprend le groupe retourné. Un échec de relecture est signalé séparément
de l’écriture réussie, avec une reprise en lecture seule : ne pas répéter une
écriture confirmée. Les réponses de fiche obsolètes ne remplacent pas la dernière
sélection. Ces garanties frontend ne prouvent ni les droits déployés, ni une
modification de credentials, ni une suppression permanente.

### Cohérence des fiches utilisateurs et rôles (MAIR-441)

Les champs et commandes utilisateurs/rôles sont verrouillés pendant les écritures
et relectures. La sélection d’une ligne utilisateur est aussi protégée à la souris
et au clavier : une réponse tardive ne mélange plus la fiche d’une personne avec
le formulaire d’une autre. Un refus conserve le brouillon pour une reprise
explicite. Modifier uniquement le profil conserve tous ses rôles ; leur remplacement
n’est envoyé qu’après changement de sélection. Ouvrir un rôle conserve son attribut
publié `can_be_deleted`, y compris false, null ou absent, sans autoriser implicitement
sa suppression. Ces protections frontend ne certifient ni les credentials, ni une
suppression permanente, ni les autorisations déployées, ni l’atomicité d’un
remplacement de rôles explicitement demandé en plusieurs opérations.

## Parcours type

1. Ouvrir l’interface avec une session disposant des habilitations nécessaires.
2. Consulter les fonctions d’administration disponibles dans le composant partagé.
3. Effectuer les opérations prises en charge par le contrat et consulter les réponses serveur.

## Place dans Mairie360

Dépôts associés: [BFF_user](https://github.com/mairie360/BFF_user).

Ce dépôt contient l’interface navigateur et ses adaptateurs Next.js. Le BFF associé fournit les données métier et coordonne leurs sources.

## Données et état actuel

Core fournit les opérations d’identité et de session. Les dépôts SQL du BFF lisent aussi les utilisateurs et rôles, et réalisent certaines mutations de mots de passe et de groupes. Le parcours de première connexion utilise PostgreSQL et Redis. Les données ne sont donc pas toutes accessibles exclusivement par HTTP.

## Périmètre et limites

Les fonctions de supervision, sauvegarde, journaux applicatifs et politique système décrites dans les besoins d’administration ne sont pas garanties par ce contrat. Les accès SQL exigent un schéma compatible, notamment `group_members`; ne pas confondre ce nom avec `group_users` utilisé dans d’autres contrats.

`src/app/page.tsx` monte la console locale `AdministrationConsole`, qui utilise
le client typé `src/lib/administration-api.ts`, dans l'`AppShell` de
`@mairie360/lib-components`. La bibliothèque fournit navigation et mise en page,
pas les données métier.

## Pour développer ou exploiter ce module

Le [guide technique](technical.md) détaille architecture, configuration, routes, session, persistance, tests et CI/CD. Il décrit les sources de vérité et les étapes de synchronisation des contrats avec les dépôts associés.


## Direction visuelle commune — MAIR-547

DA claire option 1 : tokens et police communs, navigation accessible et contenu métier conservé. Voir la [recette visuelle](../qa/design-qa.md) pour les preuves, vérifications et limites RGAA.
