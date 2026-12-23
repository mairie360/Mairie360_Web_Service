
## Équipe, documents et activité (MAIR-874)

- **Équipe** (C1, Figma F8) : chaque membre avec `UserIdentity`, son rôle (Responsable / Contributeur / Lecteur) et sa
  charge (« n tâches terminées sur m », `ProgressMeter`, tâches actives seulement). Un responsable du projet
  (`canAssignMembers`) change un rôle (liste par membre), retire un membre après confirmation (Project API lui retire ses
  tâches du projet) et ajoute un agent des options de la page avec un rôle. Le propriétaire (le responsable du projet) est
  marqué « Responsable du projet » : ni retrait ni changement de rôle proposés ; un 409 du BFF sur lui est expliqué. Une
  ligne d’état confirme chaque changement, un refus affiche « Équipe non modifiée ».
- **Documents** (C2) : aucun service ne stocke encore les documents : l’onglet est un panneau « indisponible ».
- **Activité** (C3, Figma F10) : « Commentaire » + « Publier » (Ctrl + Entrée), 1 à 2000 caractères après suppression
  des espaces, sans `<` / `>` ; puis tout l’historique (commentaires et changements des tâches, du plus récent au plus
  ancien), 20 par page avec la `Pagination` de la lib, lu quand l’onglet s’affiche. Un commentaire publié relit
  l’historique depuis la première page (et la vue d’ensemble).

## Projet clôturé, en lecture seule

Un projet clôturé (« Terminé », `done`) est en lecture seule. Sa page affiche le bandeau « Projet clôturé — lecture
seule. » sous la description ; « Modifier », « Nouvelle tâche », « Modifier » de « Plus d’actions », la modification des
tâches, les jalons, l’équipe et les déplacements dans le Kanban disparaissent, tandis que les tâches, l’activité et les
jalons restent consultables et que Dupliquer / Supprimer restent proposés. Ses gestionnaires (`permissions.canReopen` de
BFF_Project) disposent de « Rouvrir », un menu « Rouvrir le projet en » (À faire, En cours, En revue, Suspendu) qui envoie
le statut choisi en `PATCH` ; le menu de la carte propose le même choix et eux seuls peuvent faire glisser une carte
clôturée hors de « Terminé ». Une écriture refusée parce que le projet est clôturé (`409` `Project is closed.` du BFF)
affiche « Ce projet est clôturé : il est en lecture seule. Rouvrez-le pour le modifier. »

## Tâches terminées, liens et recherche (MAIR-1421)

- **Tâches terminées** (F34, F36) : Project API archive une tâche dès qu’elle est terminée ; le détail du projet ne la
  liste plus et le tableau se contente de la compter (« + N tâches terminées », un bouton). Sous le tableau ou la liste,
  la section « Tâches terminées (N) » les liste (`GET /projects/{projectId}/archived-tasks`, 20 par page, « Afficher les
  tâches terminées suivantes »), lue à son ouverture ; elle est ouverte d’emblée dans un projet clôturé. Chacune ouvre
  sa page en lecture seule (ni modification, ni déplacement, ni duplication, ni suppression).
- Un lien vers un projet que l’agent ne peut pas voir (BFF `403`) ou qui n’existe plus (`404`), ou une carte dont le
  projet est refusé, affiche « Ce projet n’existe pas ou vous n’y avez pas accès. Retrouvez vos projets dans la liste
  ci-dessous. » au-dessus de la liste, et l’adresse revient à cette liste.
- La recherche lit `GET /projects-page` 500 ms après la dernière touche (un filtre de liste après 250 ms) : chaque
  lecture coûte au BFF une lecture de l’annuaire des agents, et une lecture abandonnée par le front n’y est pas arrêtée
  (le proxy ne transmet pas l’abandon) ; lire à chaque lettre empilait les lectures.
- L’historique d’une tâche et l’activité du projet affichent le libellé français que Project API écrit pour chaque
  changement (« Statut : À faire → En cours ») ; le front ne compose aucun texte à partir de `changes`.
- MAIR-1506 (F36) : la clôture et la réouverture du projet (`project_closed`, `project_reopened`) se lisent « … a clôturé
  le projet » / « … a rouvert le projet » ; une entrée sans titre de tâche dit « une
  tâche » (« … a créé une tâche », « … a changé l’état d’une tâche », « … a modifié une tâche »).

## Mes tâches (MAIR-1506, F19)

`/projets/mes-taches`, ouverte par « Voir les tâches » du tableau de bord : les tâches en attente de tous les projets, de
l’échéance la plus proche à la plus lointaine, lues par `GET /projects-tasks` (20 par page, `?page=`). Même périmètre que
la tuile du tableau de bord, décidé par le BFF : toutes les tâches des projets visibles pour Admin, Maire et Responsable
(« Assignée à » nomme alors l’agent, « Vous » pour le lecteur, « Non assignée » pour personne ; la colonne n’apparaît que
si une tâche de la page n’est pas la sienne, MAIR-1513), les siennes pour les autres. Chaque ligne montre le projet, l’état, la priorité
et l’échéance (« En retard » si elle est passée) et son titre ouvre `/projets?project=…&task=…`. Le chargement, l’absence
de tâche et la lecture refusée (« Réessayer ») sont trois états distincts. Aucune maquette n’est encore validée pour
cette page : son emplacement attend la revue de design.

## Liste des projets

- En-tête : titre, sous-titre, puis « Paramètres » et « Nouveau projet » (si autorisé). Pas d’étiquette de portée ni
  de gestion des modèles sur la liste.
- Filtres sans libellé au-dessus : recherche « Rechercher un projet, une étiquette… », « Tous les statuts », « Toutes
  les priorités » et « Échéance » (En retard / Ce mois-ci / Plus tard, lus dans le jour de l’instance et envoyés comme
  bornes inclusives `dueBefore` / `dueAfter` de `GET /projects-page` ; les bornes d’un lien qui ne correspondent à
  aucune plage s’affichent « Du … au … » / « Jusqu’au … » / « À partir du … »), « Effacer » tant qu’un filtre est posé.
- Vues Kanban / Tableau / Grille ; colonnes Kanban À faire, En cours, En revue, Terminé, Suspendu (`on-hold`), quel
  que soit l’ordre du BFF. Les projets affichent leur clé `PRJ-<n>` (affichage seulement). Les cartes (Kanban, grille) et le tableau affichent l’échéance « 30 mars 2027 » (MAIR-1254, MAIR-1379). La liste occupe toute la
  largeur.

## Alignement sur l’artefact « Front unique Mairie360 » (MAIR-1379)

- La section ne pose aucune règle de police : elle est rendue dans la police commune et ses contrôles gardent la
  taille et la graisse de la bibliothèque. Le texte secondaire utilise `--mairie-muted`.
- Liste : plus de traits sous l’en-tête et les filtres (24 px entre les blocs) ; les filtres de statut et de priorité
  n’ont pas d’icône ; icônes de vue Kanban / Table2 / LayoutGrid. Les tons des colonnes sont ceux des statuts de la
  bibliothèque. Une carte montre clé, statut (grille) et menu sur une ligne, une pastille de priorité avec son point et
  « 2/6 tâches ». La grille remplit des colonnes `minmax(280px, 1fr)`. Le tableau est dans une carte, trié par échéance
  (la plus proche d’abord) par défaut, sans la description, avec « En retard » à côté de la date. Aucun résultat :
  « Aucun projet ne correspond aux filtres sélectionnés. » dans une carte. La pagination est masquée quand tout tient
  sur une page. Le chargement montre l’en-tête, les filtres (désactivés) et cinq colonnes de cartes squelettes.
- Création : une ligne au-dessus des étapes donne le nom de l’étape (« · facultatif » pour Tâches) et « Étape n sur 4 »,
  chaque étape s’ouvre sur une phrase d’introduction, « Annuler » est à gauche d’un pied blanc et « Suivant » porte sa
  flèche à la fin. Aide du groupe : « Tous les membres du groupe verront le projet. »
- Page projet : libellés des indicateurs en casse de phrase avec icônes (TrendingUp, CalendarClock, Wallet,
  TriangleAlert), une barre sous « Avancement », budget « 312 k€ » / « sur 480 k€ votés · 65 % ». La pastille de
  l’en-tête lit « Priorité haute » et l’échéance « 15 déc. 2026 ». « Prochaines tâches » liste les 5 tâches ouvertes
  les plus proches. « Informations » : une ligne « Période » (jour de création → échéance), le budget en barre « X
  engagés sur Y », ni priorité ni avancement répétés.
- Laissés de côté, aucune route ni champ du contrat du BFF ne les sert : la date de début du formulaire de création, le
  compteur « Documents », une date de début de projet autre que son jour de création.

