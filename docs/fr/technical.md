# Mairie360_Web_Service — Documentation technique

## Maintenance des dépendances d’exécution — MAIR-436

Next et sa configuration lint correspondante passent à la maintenance `16.3.8`,
avec leurs paquets de plateforme associés, après le délai de sept jours.
La correction compatible du moteur d’image reste limitée à sharp consommé par
Next (`^0.35.5`, verrou `0.35.5`, librsvg précompilé `2.63.2`). Le verrou
transitif source-map-js passe à `1.2.2` dans les plages parentes existantes,
après son délai de publication de sept jours. L’override global PostCSS
`8.5.28` est conservé ; aucun paquet sans rapport, contrat, route, source UI ou
contrôle de sécurité ne change. Les tests `dependency-runtime.test.cjs`
vérifient les versions installées face au verrou et exercent uniquement un
SVG ordinaire et une source map bornée, pas une reproduction de faille.
Quatre assertions de versions échouent avant correction, tandis que les deux
opérations ordinaires fonctionnent déjà. Les six passent après correction.
Les alertes d’audit braces ne sont pas contournées : fusion et acceptance
globale MAIR-436 restent ouvertes, indépendamment des tests/build locaux.

## Pied de page partagé — MAIR-180

L’audit CI inchangé a détecté la dépendance d’outillage transitive
`brace-expansion@1.1.18`. Son entrée verrouillée passe à la version corrigée
compatible `1.1.21`, avec l’intégrité vérifiée sur le registre, conformément à
[l’avis amont](https://github.com/advisories/GHSA-qhr7-859c-m2p7).
Aucun seuil d’audit, workflow ou contrôle de sécurité n’est assoupli.

Le paquet est épinglé à `@mairie360/lib-components@2.3.0` (MAIR-825, Dashboard V2). Sa provenance
(archive, intégrité, empreintes des fichiers) est enregistrée dans `tests/fixtures/shared-ui-releases.json` et
vérifiée par `tests/shared-sidebar-footer.test.cjs`. Le cadre 2.x porte le logo « mairie / 360 » (plus de
`public/mairie360-logo.png` local), la charte claire, plus de pied de page (MAIR-1092, 2.3), la variante « Accueil » du
PageHeader (MAIR-1113) et la confirmation de déconnexion du Header (MAIR-834). Les contrats, les API/BFF et les approbations de déploiement
sont inchangés.

[Présentation du module](module.md) · [English](../en/technical.md) · [README](../../README.md)

## Front unique : sections, routes et coque

Ce dépôt est le front métier unique. Les sept anciens fronts y sont fusionnés section par section ; `Login_Web_Service` reste un front dédié, et le serveur Next.js relaie les données vers le **BFF unique** (`Mairie360_BFF`).

```mermaid
flowchart LR
  Browser --> Next["Mairie360_Web_Service"]
  Next --> BFF["Mairie360_BFF"]
```

| Section | Route | Montée |
| --- | --- | --- |
| Tableau de bord | `/` | oui |
| Projets | `/projets` | oui |
| Calendrier | `/calendrier` | oui |
| Messagerie | `/messagerie` | oui |
| E-learning | `/e-learning` (écran de lecture : `/e-learning/lecture`, sans la coque) | oui |
| Paramètres | `/parametres` | oui |
| Administration | `/administration` (administrateurs seulement) | oui |

- Le registre est `src/lib/sections.ts`. Les routes sont celles, en français, de la maquette : les chemins du BFF sont servis sur la même origine par le proxy, donc une page au nom anglais d'un module (`/projects`) masquerait un chemin de données (`POST /projects`). Un test échoue si la route d'une section correspond à un chemin du contrat.
- Le layout racine rend une seule coque (`src/components/AppFrame`, le `AccessibleShell` de la bibliothèque) autour de chaque section. L'entrée active suit la route ; une destination interne passe par le routeur client, la coque n'est donc pas rechargée entre sections : les entrées de navigation, les liens d'une section vers une autre (la coque intercepte un clic simple sur un lien vers une route de section) et les scripts des sections (`useSectionNavigation`). Chaque section est sa route sur cette origine, quelle que soit l'URL `*_FRONT_URL` d'un ancien front configurée. La navigation ne propose que les modules ouverts au rôle de la session (`modules` de `GET /me`, MAIR-916), lus une fois par le layout racine.
- Le compte de l'en-tête est lu une fois par document sur `GET /me` ; la commune vient de `COMMUNE_NAME`. Une section les complète avec ses propres données tant que la coque n'en a pas (le tableau de bord transmet le compte, la commune et les messages non lus de son bootstrap).
- Le code d'une section est sous `src/modules/<section>/` ; ce que toutes les sections partagent est dans `src/lib/` et `src/components/`.

## Cloche de l’en-tête (MAIR-1399, epic MAIR-1392)

La cloche de l’en-tête est la même sur tous les écrans et appartient à la coque (`AppFrame`), pas à une section :

- **Badge** : lu tout de suite sur `GET /notifications/unread-count`, puis tenu à jour par le flux
  `GET /notifications/ws` (deux trames : `NOTIFICATION` avec la nouvelle notification et le compte, `UNREAD_COUNT`
  après une consommation). Le navigateur ouvre le flux sur cette origine ; `server.cjs` le relaie au BFF unique comme
  le `/ws` de la messagerie (`Origin`, cookie de session, `Authorization: Bearer` seulement, mêmes plafonds). Le flux
  ne porte pas d’historique : chaque connexion relit le badge. Après un `4008` (évincé par une sixième socket) ou cinq
  connexions en échec, le badge est relu toutes les minutes.
- **Panneau** : un clic sur la cloche ouvre `NotificationList` de la lib (tiroir, regroupé par jour), qui lit
  `GET /notifications` (les 50 plus récentes). La phrase et le lien d’une ligne viennent du BFF (`label`, `href`) ; un
  lien qui n’est pas une page de cette origine est écarté (la ligne reste, sans lien).
- **Consommation** : une notification est non lue tant qu’elle n’est pas consommée, et la consommer la supprime.
  Ouvrir une ligne la consomme et ouvre son objet exact (message, tâche, jour de l’événement, formation, sessions)
  par le routeur client ; « Marquer comme lu » en consomme une, « Tout marquer comme lu » toutes (`DELETE
  /notifications/{id}`, `DELETE /notifications`). Une consommation refusée relit le badge et la liste.
- Pas sur l’écran de lecture d’une formation (`/e-learning/lecture`, route focus). La messagerie ne garde plus
  d’alertes de mention à elle : une mention est une notification comme les autres.
- E-mails : l’API métier envoie un e-mail par notification, ou un récapitulatif toutes les heures ou tous les jours
  (Paramètres > Notifications, « Fréquence des e-mails » ; rien quand « Notifications par e-mail » est coupé).

## Architecture et traitement des requêtes

Application Next.js 15.5.25, React 19 et TypeScript avec App Router. Le navigateur appelle les routes de la même origine; le serveur Next.js relaie les données vers **Mairie360_BFF**.

```mermaid
flowchart LR
  Browser --> Next["Mairie360_Web_Service"]
  Next --> BFF["Mairie360_BFF"]
```

La page charge une seule réponse bootstrap, mappe ses données vers `DashboardModule` et affiche les indisponibilités. Les actions rapides naviguent vers les interfaces concernées. Les rapports restent annoncés comme indisponibles.

La sélection d’un événement à venir utilise `CALENDAR_FRONT_URL` fourni à l’exécution et ajoute les paramètres `date` (`YYYY-MM-DD`) et `event` (identifiant). Les paramètres existants sont conservés; l’action générale Calendrier ouvre toujours son URL de base. La page ne contient ni événement de démonstration ni hôte de déploiement en dur.

Les six commandes des cartes résolvent leur destination Projets/Calendrier avec
le helper `validatedFrontHref` existant, comme AppShell : seules les URLs absolues
HTTP(S) sans identifiants incorporés sont acceptées. La normalisation se fait à
l'utilisation, sans cache dans l'état React ni valeur figée au build. Une
configuration invalide/absente conserve le comportement sans navigation existant
et ne construit plus une URL pouvant lever une exception. Aucun changement de
variable d'environnement, route serveur, proxy ou contrat.

Le proxy générique lit le contrat OpenAPI versionné pour autoriser chemins et méthodes. Il conserve paramètres de requête, corps binaire, statuts et en-têtes utiles, filtre les en-têtes de transport, désactive le cache et n’effectue pas de suivi automatique des redirections. Son délai est de 15 secondes.

## Données et persistance

Les sources et limites suivantes concernent le BFF associé, dont dépend la sauvegarde des données affichées.

Depuis MAIR-525, Mairie360_BFF lit directement les APIs, jamais un autre BFF : Core API fournit l’identité, Project API les projets et leurs tâches, Calendar API les événements de la période; ses dates d’événements peuvent être au format `YYYY-MM-DD` ou `DD-MM-YYYY` et sont relayées telles quelles, donc `src/lib/dashboard-view.ts` les normalise et ignore un événement dont la date n’est pas affichable. Les échéances des projets et des tâches reprennent le format numérique local (`01/12/2026`) : les instants ISO 8601 de BFF Project gardent le jour Europe/Paris, les dates seules gardent leur jour UTC et une valeur non reconnue est affichée telle quelle. Les formateurs à fuseaux explicites ne dépendent pas du fuseau machine ; le format des événements est inchangé. Le BFF ne dispose pas de base propre ni de mutations métier. Depuis Mairie360_BFF MAIR-1234, ces lectures passent par l’API métier unique (`mairie360-api`), les sessions par l’API d’authentification (`auth-api`) : les stacks de test de ce front (`docker-compose*.yml`) lancent ces deux images, plus les cinq anciennes APIs.

Avant parsing, le mapper valide les jours civils grégoriens, y compris les années bissextiles, et accepte les échéances uniquement dans les formats de dates seuls existants ou en chaîne date-heure ISO. Dates impossibles et textes ambigus restent tels quels ; Date.parse ne doit pas inventer un jour. Une heure d’événement doit être HH:mm,00:00–23:59 (absence conservant00:00). `unusableEventCount` est calculé côté affichage, sans ajout au DTO BFF ni modification du statut de sa source. Les réponses partielles gardent les événements valides et signalent ceux écartés. Si tous les événements reçus sont illisibles, une section d’indisponibilité nommée remplace le faux message vide et conserve l’action Calendrier générale. Le GET bootstrap existant et protégé permet une reprise explicite ; une liste vide confirmée ensuite restitue l’état vide publié. Échéances UTC/Paris et représentation locale des heures d’événement inchangées ; cette validation n’implémente ni préférences de fuseau ni nouvelle interprétation des transitions d’heure.

L’aperçu est limité et ne remplace pas les listes complètes des modules. Une source indisponible est signalée et les statistiques absentes restent nulles ou non affichées. Les rapports et mesures de population ou de performance ne sont pas fournis par ce contrat.

L’état React gère l’affichage et les opérations en cours. Ce dépôt ne définit pas de base métier propre; les garanties de sauvegarde sont celles du BFF et de ses sources décrites ci-dessus.

## Installation et lancement local

Utiliser Node.js 24.21.0 (la version épinglée en CI et dans Docker) pour reproduire le job de contrats et npm avec le fichier de verrouillage versionné. Les versions des autres jobs et de Docker sont précisées plus bas.

Les dépendances privées `@mairie360/*` nécessitent un accès GitHub Packages. Configurer `NODE_AUTH_TOKEN` dans l’environnement avec un jeton autorisé à lire ces packages, conformément à `.npmrc`. Ne pas enregistrer la valeur dans Git.

```bash
npm ci
```

Créer `.env.local` à la racine. Exemple pour Mairie360_BFF exécuté sur la même machine:

```dotenv
MAIRIE360_BFF_URL=http://localhost:4000
```

Démarrer Mairie360_BFF (et les services dont il dépend), puis lancer le web service. Le port `5007` ci-dessous est un choix local explicite pour éviter les collisions; ce n’est pas une affirmation sur les ports de tous les fichiers Compose.

```bash
npm run dev -- --port 5007
```

Ouvrir `http://localhost:5007`. Pour exécuter le build avec le script Next.js:

```bash
npm run build
npm run start -- --port 5007
```

## Configuration

Les valeurs ci-dessous sont des exemples locaux ou des comportements explicitement indiqués, pas des identifiants de production.

| Variable ou priorité | Exemple / repli indiqué | Rôle |
| --- | --- | --- |
| `MAIRIE360_BFF_URL` → `BFF_MAIRIE360_BASE_URL` | http://localhost:4000 | Priorité de gauche à droite dans le proxy ; configurer explicitement une URL HTTP(S). Une configuration absente ou invalide renvoie un 503 non mis en cache, sans appel réseau. |
| `JWT_PUBLIC_KEY` | `-----BEGIN PUBLIC KEY-----…` | Clé publique Ed25519 (PEM SPKI) de l'API d'authentification, la même que le BFF et les APIs ; plusieurs blocs pendant une rotation, échappements `\n` acceptés. La garde et le rôle affiché par le shell ne font confiance qu'à un JWT de session vérifié avec elle ; sans clé utilisable, toute page répond 503 non mis en cache. |
| `MAIRIE360_FRONT_URL` | http://localhost:5000/ | Origine publique de ce front : gardes same-origin, lectures côté serveur et URL de chaque section. |
| `ELEARNING_STORAGE_ORIGIN` | — | Origine du stockage objet des fichiers des formations (par ex. `https://mairie360-elearning.s3.fr-par.scw.cloud`). Ajoutée au `connect-src` de la CSP à chaque requête pour que le navigateur d’un administrateur envoie (`PUT`) un PDF ou une vidéo à l’URL présignée donnée par le BFF (`POST /elearning/admin/uploads`) ; non définie, la CSP bloque l’envoi. |
| `COMMUNE_NAME` | — | Commune nommée par l'en-tête partagé ; masquée si absente. |
| `FEATURE_FLAGS` | `*` dans toutes les stacks locales et de test | Drapeaux de fonctionnalité de l'instance (MAIR-1463), lus par le serveur à chaque requête : noms séparés par des virgules, ou `*` pour toutes. Absente ou vide, toute fonctionnalité est désactivée. Jamais une variable `NEXT_PUBLIC_*` : l'image est promue sans reconstruction. |
| `LOGIN_FRONT_URL` | — | Origine Login validée à l’exécution : la page de connexion vers laquelle est envoyé un agent anonyme, refusé ou déconnecté. Ce front ne l’appelle jamais. |
| `COOKIE_DOMAIN` | .mairie.example | Domaine parent de l’instance. Il ne porte plus les cookies de session, qui sont limités à l’hôte (`__Host-accessToken`, `__Secure-refreshToken` en production, noms simples en dehors : les noms suivent `NODE_ENV`, donc `npm run start` en HTTP utilise déjà les noms préfixés) : ce front les pose lui-même quand Login lui passe la session avec un code à usage unique (`GET /api/auth/handoff`), quand il la renouvelle ou la termine. Il porte encore la préférence de la barre latérale et, en production, permet d’expirer les cookies partagés que posaient les anciens fronts sur ce domaine. |
| `TRUST_INGRESS_IP_HEADERS` | non défini | `true` transmet les en-têtes `X-Forwarded-For` / `X-Real-IP` de l’ingress avec le renouvellement et la fin de session, pour que l’API d’authentification limite chaque agent et non le BFF. À n’activer que derrière un ingress qui maîtrise ces en-têtes ; l’API d’authentification doit lister le BFF dans `TRUSTED_PROXIES`. |
| `WS_MAX_CONNECTIONS` | `1000` | Sockets WebSocket de la messagerie que le relais garde ouvertes à la fois (poignées de main en cours comprises) ; au-delà, une nouvelle reçoit `429` avec `Retry-After: 30`. |
| `WS_MAX_CONNECTIONS_PER_CLIENT` | `20` | Même plafond par adresse d’agent. Appliqué seulement avec `TRUST_INGRESS_IP_HEADERS=true` (l’adresse est alors le `X-Real-IP` de l’ingress) ; sans lui, toutes les sockets peuvent venir de l’ingress, seul le plafond global s’applique. |
| `PROJECT_FRONT_URL`, `CALENDAR_FRONT_URL`, `MESSAGE_FRONT_URL`, `ELEARNING_FRONT_URL`, `SETTINGS_FRONT_URL`, `ADMINISTRATION_FRONT_URL` | — | Anciennes URL des fronts : elles ne décident plus de la destination d’une section, qui est toujours sa route sur cette origine (`MAIRIE360_FRONT_URL`). |

Dans un conteneur, `localhost` désigne le conteneur lui-même. Utiliser le nom DNS du service BFF sur le réseau Docker, ou une adresse d’hôte accessible. Les fichiers Compose incluent parfois d’autres services et des paramètres hérités; vérifier les URL et ports effectifs avant de les employer.

## Drapeaux de fonctionnalité (MAIR-1463)

Une fonctionnalité est livrée désactivée tant que la recette ne l'a pas validée (épopée MAIR-1457). Les drapeaux de l'instance viennent de `FEATURE_FLAGS`, que le chart Helm de Deploiment injecte dans chaque front (`*` en dev et en staging, la liste validée en prod) ; les stacks docker compose de ce dépôt fixent `*`. Un nom de drapeau est en minuscules kebab-case, nommé d'après la fonctionnalité (`project-budget`), jamais un numéro de ticket, et déclaré dans `features.yaml` de Deploiment ; une entrée invalide est ignorée avec un avertissement, un nom qu'aucun code ne vérifie n'active rien.

- `src/lib/feature-flags.ts` : `parseFeatureFlags`, `readFeatureFlags` (l'environnement du serveur, à chaque requête), `isFeatureEnabled`, et la forme sérialisable `{ all, names }`.
- Le layout racine lit les drapeaux côté serveur et les transmet à `FeatureFlagsProvider` (`src/components/FeatureFlagsProvider`, avec `useFeature(name)`).
- Un bouton, une entrée de menu ou un bloc : l'envelopper dans `<Feature name="…">` (`src/components/Feature`, `fallback` facultatif). Une fonctionnalité désactivée ne laisse rien dans le DOM ; envelopper tout le `li` ou la région, pour ne laisser ni élément de liste ni repère vide.
- Une page : appeler `requireFeature('…')` (`src/lib/require-feature.ts`) en premier dans son composant serveur : un accès direct répond la 404 de Next. Les routes BFF d'une fonctionnalité désactivée répondent déjà 404 côté BFF.

## Routes et contrat de données

Inventaire extrait de `contracts/openapi.json`, reconstruit du paquet publié `@mairie360/bff-mairie360-openapi` (version épinglée dans `package.json`). Les paramètres entre accolades sont remplacés par des identifiants réels. Les types détaillés, champs requis, réponses et exemples éventuels sont définis dans ce contrat; le paquet, généré par orval, ne type que les réponses de succès (`2XX`): les erreurs du BFF ne figurent pas dans le contrat et sont relayées telles quelles.

Ces chemins de données sont exposés à la même origine par le proxy; les pages Next.js sont distinctes. `/openapi.json` et `/swagger.json` sont également relayés. L’interface Swagger `/docs` se consulte directement sur le BFF.

| Méthode | Chemin | Corps déclaré | Réponse de succès |
| --- | --- | --- | --- |
| GET | `/health` | — | 2XX, sans corps typé |
| GET | `/check_apis` | — | 2XX, sans corps typé |
| GET | `/dashboard/bootstrap` | — | 2XX `DashboardBootstrap` |
| PUT | `/dashboard/onboarding` | — | 2XX (204) |
| GET | `/search?q=…&limit=…` | — | 2XX `GlobalSearchResponse` (recherche globale de l'en-tête, appelée par `createBffSearchSource` de la lib) |

### Pages et adaptateurs locaux

| Page | Source |
| --- | --- |
| `/` | [src/app/page.tsx](../../src/app/page.tsx) |

Le seul route handler est le proxy BFF [src/app/[...path]/route.ts](../../src/app/%5B...path%5D/route.ts) : toutes les données métier passent par les opérations de `contracts/openapi.json`. Les routes de session de la lib le complètent : `POST /api/auth/refresh`, `POST /api/auth/logout` et `GET /api/auth/resume`. Ce front possède la session : il la renouvelle et la termine via le BFF unique (`POST /auth/refresh`, `POST /auth/logout`, qui relaient l’API d’authentification) et écrit lui-même les deux cookies. Ces deux opérations sont réservées au serveur : le proxy catch-all répond 404 pour tout chemin `/auth/*`.

## Session, permissions et erreurs

Ce front ne consomme qu’un BFF, Mairie360_BFF, et qu’un contrat OpenAPI; il n’appelle pas BFF User directement (le prénom affiché vient de `/dashboard/bootstrap`). Le proxy générique utilise le Bearer explicite ou, en son absence, le cookie `accessToken`. Les permissions métier restent celles du BFF et de ses sources.

Le menu de compte de l’AppShell envoie `POST /api/auth/logout` : le front révoque le jeton de rafraîchissement via le BFF unique (204 de l’API d’authentification), expire les deux cookies, puis ouvre toujours `LOGIN_FRONT_URL` (validée à l’exécution). Une révocation refusée ou en échec expire quand même les deux cookies (`session_revoked: false`) et l’agent arrive sur Login dans tous les cas, jamais sur un « Réessayer ». Quand le serveur du front est injoignable, l’agent arrive aussi sur Login, mais les cookies ne sont pas effacés : aucune réponse n’est revenue pour les expirer. Sans cookie de rafraîchissement, les cookies sont expirés sans appeler le BFF. Un 401 métier est renouvelé par le proxy lui-même, ou par le navigateur via `/api/auth/refresh` quand le cookie de rafraîchissement (chemin `/api`) n’a pas atteint le proxy ; seul un renouvellement refusé ouvre Login, une seule fois. Les réponses annulées ne naviguent pas, et les 403/503/pannes réseau ne déconnectent pas.

Le proxy générique répond 400 pour un chemin invalide, 404 pour un chemin hors contrat, 405 pour une méthode interdite et 502 si le service est injoignable ou dépasse le délai. Les réponses amont sont conservées, y compris les corps vides 204/205/304. Sur `/dashboard/bootstrap`, Mairie360_BFF répond 401 pour une session refusée et 502 si le contexte utilisateur est indisponible (et, à partir de sa branche `mair-121`, 503 si une URL amont n’est pas configurée); la page affiche le `error.message` de ces réponses.

Avant rendu, [src/middleware.ts](../../src/middleware.ts) vérifie le cookie d'accès avec `JWT_PUBLIC_KEY` (clé publique Ed25519 de l'API d'authentification, plusieurs blocs PEM pendant une rotation) : une session est un JWT dont la signature EdDSA, l'émetteur `mairie360-core`, l'audience `mairie360`, le sujet et l'expiration sont valides. Un cookie falsifié ou non signé est traité comme expiré, et sans clé utilisable toute page répond 503. Le rôle affiché par le shell (navigation, entrée Administration) ne vient que des claims vérifiés ([src/lib/verified-role.ts](../../src/lib/verified-role.ts)). Aucun script ne garde le JWT de session dans le stockage du navigateur : le shell efface une fois les copies que les anciens fronts laissaient dans `localStorage` (`mairie360.auth.jwt`, `mairie360.projects.jwt`, [src/lib/legacy-jwt-storage.ts](../../src/lib/legacy-jwt-storage.ts)). Page anonyme→Login validé ; cookie expiré→renouvellement via `/api/auth/resume`, qui revient à la page ou ouvre Login si le renouvellement est refusé. Login absent/non sûr→503uncached. Données/metadata sans cookie utilisable→401JSON/no-store, jamais redirection cross-origin ; chemins metadataJSON explicitement couverts. Le BFF autorise toujours chaque donnée. Les pages autorisées conservent la CSP nonce par requête transmise à Next.js, les en-têtes statiques et X-Powered-By désactivé. Les attributs style sont refusés (`style-src-attr 'none'`) : les composants passent par des classes et posent la géométrie calculée via le CSSOM (`useCssProperties` de l’entrée `react` de la lib), jamais par une prop `style`. Les violations sont remontées (`report-to csp-endpoint` avec l’en-tête `Reporting-Endpoints` ; les navigateurs sans Reporting API n’en envoient pas) à la route publique [src/app/api/csp-report/route.ts](../../src/app/api/csp-report/route.ts) (`application/csp-report` ou `application/reports+json`, plafond 16 ko, 204), qui journalise une ligne par violation — directive, origine ou mot-clé bloqué, chemin de la page sans query string — et ne transmet rien au BFF. Toute nouvelle ressource externe reste soumise à un changement explicite de CSP.

## Synchronisation et vérifications

### Cartes Dashboard adaptatives (MAIR-371)

La page définit explicitement une colonne `minmax(0, 1fr)` sous le seuil
desktop existant à deux colonnes. Le CSS limité au Dashboard permet aux cartes
de se réduire, aux titres longs des projets/tâches/événements de revenir à la
ligne, conserve les actions des en-têtes sans réduction et rétablit les
bordures des projets et les ombres de la référence locale. Il ne masque pas
le débordement horizontal et ne change ni le bootstrap, ni la navigation,
l’AppShell, les dépendances ou les environnements. La vérification navigateur
doit mesurer le **main** défilant autant que le document à 390×844, 768×1024
et 1280×720 ; les contrôles de composants et de CSS ne prouvent pas seuls
l’absence de débordement. Les événements gardent leurs seuils à 1/2/3 colonnes.

Le seul contrat de ce front est le paquet publié `@mairie360/bff-mairie360-openapi`, épinglé sur une version exacte : une release `X.Y.Z`, ou, tant qu’aucune release n’est coupée, le paquet `0.0.0-dev.<sha>` publié par la CICD pour le commit courant du `main` de Mairie360_BFF (MAIR-509), ou, une fois ce commit livré en staging, le paquet `0.0.0-staging.<sha40>` du même commit, préféré lors d’une release staging pour la lisibilité (MAIR-600 ; ni plage, ni `0.0.0-staging.<sha court>` ; `scripts/contract-version.mjs` porte cette règle ; les stacks démarrent les images amont sur le tag mobile de l’étape testée, `${UPSTREAM_TAG:-dev}`, MAIR-998), jamais le checkout local du BFF. Pour adopter une nouvelle version publiée:

Une pull request peut aussi épingler `0.0.0-pr-<n>-<sha7>`, la préversion que la CICD publie pour une pull request ouverte du BFF (MAIR-1244), pour tester un changement de contrat avant sa fusion ; la vérification `contract_pins` de mairie360/CICD échoue tant qu’elle n’est pas remplacée par la `0.0.0-dev-<sha7>` du commit de fusion.

```bash
npm install --save-exact @mairie360/bff-mairie360-openapi@<version>
npm run contracts:sync
npm run contracts:check
npm run test:contracts
npm run lint
npm run build
```

`contracts:sync` reconstruit `contracts/openapi.json` depuis le paquet installé (sortie orval lue par `tests/support/orval-contract.ts`, partagé avec les BFF). Le code importe ses types directement du paquet (`@mairie360/bff-mairie360-openapi/model`); aucun `.d.ts` n’est généré. `contracts:check` échoue si la version n’est pas `X.X.X`, si le paquet installé diffère de `package.json`, si `contracts/openapi.json` ne correspond plus au paquet. Les stacks de sécurité et de performance utilisent l’image `ghcr.io/mairie360/bff-mairie360` de la même version (vérifié par un test). Ces commandes nécessitent le paquet installé avec `NODE_AUTH_TOKEN` (paquet privé). `test:contracts` exécute les tests Node sans couverture; `npm test` exécute les mêmes tests avec un minimum de 60 % sur les lignes, branches et fonctions (rapporté sur les fichiers `.ts` grâce aux source maps).

### Tests contre un mock serveur piloté par le contrat

- `tests/bff.mock-servers.test.cjs` suit chaque appel de bout en bout: `fetch` same-origin du navigateur (opérations générées `bffMairie360` via `requestBff`) → route handler Next.js → vrai serveur HTTP local simulant Mairie360_BFF, piloté par `contracts/openapi.json`, donc par le contrat publié. Le mock rejette les chemins, méthodes et paramètres de requête absents du contrat et valide les réponses de succès (les erreurs simulées sont marquées `outOfContract`, orval ne les typant pas); Mairie360_BFF est la seule origine joignable, tout autre appel fait échouer le test. Seule exception volontaire: `/openapi.json` / `/swagger.json`, relayés par le proxy.
- `tests/network-contract.test.cjs` analyse les sources : chaque appel `bffMairie360` est une opération du client généré, aucun chemin n’est écrit à la main, axios n’est utilisé que par `src/lib/bff-client.ts`, et `fetch` n’est appelé que par `src/lib/bff-client.ts` et `src/lib/bff-proxy.ts`. Il vérifie aussi qu’il n’y a qu’un contrat dans `contracts/`, que le proxy catch-all est le seul route handler, que lui seul relaie vers Mairie360_BFF et que le paquet de contrat publié correspond à sa reconstruction. Il charge aussi chaque module `src/**/*.ts` pour que la couverture les compte.
- `tests/dashboard-view.test.cjs` vérifie le passage de `/dashboard/bootstrap` vers `DashboardModule` (`src/lib/dashboard-view.ts`) avec des données conformes au contrat.
- `tests/support/openapi-contract.ts`, `contract-mock-server.ts` et `orval-contract.ts` sont des copies à l’identique de celles des BFF (`Mairie360_BFF`, `BFF_Calendar`); les garder identiques.

Pour une modification uniquement documentaire, vérifier les liens, l’exactitude des deux langues et `git diff --check`; ne pas régénérer les contrats sans modification de leur source.

## CI/CD et exécution Docker

Le job `contracts.yml` utilise Node.js 24.21.0 et des références de commit immuables pour `actions/checkout` et `actions/setup-node` (tous deux v7). Il s’exécute sur pull request, lancement manuel et push vers `main` uniquement (MAIR-436); il installe avec `npm ci`, contrôle les contrats et lance les tests dédiés.

`cicd.yml` appelle `mairie360/CICD/.github/workflows/frontend-cicd.yml` épinglé sur un commit CICD, avec le même `cicd_version` et `node_version: "24.21.0"`. Il s’exécute sur les pull requests, au déclenchement manuel et sur les push vers `main` uniquement ; son jeton est en lecture seule par défaut et seul le job qui appelle le pipeline de release reçoit les droits d’écriture `contents`, `packages` et `id-token` (MAIR-436, `tests/workflow-permissions.test.cjs`). Le job Semgrep requis s’exécute avec le lint et l’audit npm ; seuls les secrets Codecov et n8n déclarés par le workflow réutilisable sont transmis. `.npmrc` impose un âge minimal de sept jours aux nouvelles résolutions de paquets, sans exclusion. Les étapes réutilisables et les environnements GitHub déterminent les contrôles, publications et déploiements effectifs.

Le Dockerfile épingle `NODE_VERSION=24.21.0` (image officielle bookworm-slim épinglée par digest) et le build Next.js `standalone` ; la commande de l’image est `["node", "server.cjs"]`, le serveur Node qui entoure Next et relaie aussi le WebSocket `/ws` de la messagerie vers le BFF unique (`server/ws-relay.cjs` ; un route handler ne peut pas accepter un upgrade HTTP). Le port de l’image et les mappings Compose peuvent différer du port local proposé plus haut.

Avant un lancement Docker, vérifier les variables de service, les secrets de build et les réseaux dans les fichiers du dépôt. Une CI verte valide ses jobs; elle ne prouve pas la disponibilité des services métier dans un environnement distant.

### Passes ZAP et k6 par module (MAIR-1406)

`scripts/test-modules.sh <zap|k6>` affiche les modules des deux stacks, un par section de `src/lib/sections.ts` (`dashboard`, `projects`, `calendar`, `messages`, `training`, `settings`, `admin`) ; la liste est dans `scripts/test-modules-lib.sh`, que `security_test.sh` et `performance_test.sh` chargent. La promotion staging de mairie360/CICD lance un job de matrice par module avec `TEST_MODULES=<module>`. `TEST_MODULES` accepte une liste séparée par des virgules ou des espaces, ou `all` (tous les modules à la suite, chacun sur une stack neuve) ; vide ou absente, la passe unique sur tout le front est conservée. Une passe ZAP d'un module explore toujours le front depuis `/` (le tableau de bord, le shell partagé, les assets et les chemins du BFF relayés par le proxy) avec une copie de `.zap/rules.tsv` qui met hors périmètre les pages des autres sections (lignes `*  OUTOFSCOPE`, que `zap-baseline.py` transforme en exclusions de son contexte de scan) ; une passe k6 d'un module ne joue que les parcours de sa section (`MODULES` de `load-test.js`, choisi par `LOAD_TEST_MODULE`) avec les deux mêmes scénarios, et seulement les seuils des endpoints de sa section plus les seuils partagés. `tests/test-modules.test.cjs` vérifie la liste, la sélection et que les passes des modules couvrent ensemble chaque page et chaque parcours et seuil de la passe unique.

Session ZAP d'une passe (MAIR-1412) : le shell ne propose Administration qu'à un JWT de session dont le claim `role` vaut `Admin`. Avec la session utilisateur (`ACCESS_TOKEN`, `role=user`), le spider n'atteignait donc jamais les pages d'administration, et le scan passait quand même. `stack_secrets.sh` signe aussi `ADMIN_ACCESS_TOKEN` (utilisateur 2, `role=Admin`), et `test_modules_zap_session` de `scripts/test-modules-lib.sh` choisit la session de chaque passe : la passe `admin` envoie la session administrateur sur toutes les requêtes ; les autres modules gardent la session utilisateur, comme avant ; la passe unique garde la session utilisateur et active une deuxième règle du replacer de `docker-compose-security.yml`, qui envoie la session administrateur sur le document du tableau de bord (dont le shell affiche alors le bouton Administration) et sur les pages `/administration` seulement. Ce bouton navigue par le routeur client (pas de `href`) : seul le spider AJAX le suit. La passe `admin` l'atteint à chaque fois, la passe unique seulement si ses 3 minutes de spider AJAX vont jusque-là. `tests/test-modules.test.cjs` vérifie la session de chaque passe et les URL de cette règle.

### Comparaison avec l’artefact (MAIR-1388, epic MAIR-1386)

Le job `design_match` de la CI (mairie360/CICD `actions/design-match`, informatif jusqu’à MAIR-1376) compare le
front aux 49 frames de l’artefact « Front unique Mairie360 » ; son résumé donne, par frame, la part de pixels
différents, les textes dont le style calculé diffère (regroupés par composant de la lib) et les variables
`--mairie-*` qui diffèrent. Tout ce dont il a besoin est dans `design-match/` :

- `artifact/` : la copie des fichiers de l’artefact (les artefacts sont privés sur claude.ai, la CI ne peut pas les
  télécharger). Les recopier quand l’artefact est validé, sauf `maquette/driver.js` : le moteur sert sa copie de
  référence (la même dans chaque artefact), que le Semgrep du front refuserait (`postMessage` vers `'*'`). Les
  identifiants des frames sont stables, le plan les associe. Une retouche à refaire à chaque copie : dans
  `calendrier.html`, la constante de stockage local `KEY` est renommée `STORE_NAME`, car la règle `generic-api-key`
  de Gitleaks lit `const KEY = '…'` comme un secret.
- `design-match.json` : le plan, frame → route, scénario du BFF simulé et étapes (grammaire du
  `maquette/driver.js` de l’artefact) ; une frame que le front ne peut pas encore atteindre porte `skip` avec la
  raison (la fiche d’un projet et la lecture d’une formation, pas encore dans le jeu de données ; le retard du temps
  réel ; la bande de navigation qui se déplie au survol ; l’onglet Sécurité que la console d’administration n’a pas
  encore).
- `mock-bff.mjs` + `dataset.mjs` + `contract-sample.mjs` : le BFF unique simulé. Il sert le jeu de données partagé
  de l’artefact (Claire Martin, l’horloge figée au 2026-12-07) dans le scénario que le moteur demande avant chaque
  frame (`default`, `empty`, `error`, `calendar-unavailable`, `loading`), la plus petite réponse du contrat pour
  toute autre lecture, et fabrique le cookie de session (`/__design-match/cookies`, un JWT non signé : la garde du
  front ne lit que son expiration). `tests/design-match-dataset.test.cjs` valide chaque réponse contre
  `contracts/openapi.json` et vérifie que le plan associe chaque frame de la copie.
- `start.mjs` : démarre le BFF simulé (4010) et le build de production du front (5000).

En local : `npm run build`, `node design-match/start.mjs`, puis le moteur d’un checkout de mairie360/CICD :
`node actions/design-match/run.mjs --plan <front>/design-match/design-match.json --out /tmp/design-match` (avec
`CHROMIUM_PATH` vers un Chromium ; `--frames <id,...>` pour itérer sur quelques frames).

Règles des feuilles des sections, tenues par `tests/section-styles-guard.test.cjs` : pas de `font-family`, pas de
`font-size` en pixels (un jeton `--mairie-text-*`, ou des `rem` quand aucun jeton ne convient), pas de règle sur un
élément nu (html, body, un titre, un contrôle) hors de la feuille de base ; une exception nomme son sélecteur et sa
raison. L’état de chargement d’une section ne rend aucun `<main>` à lui (celui du cadre est le seul) : l’administration
et les paramètres utilisent le `SectionLoading` partagé (`src/components/SectionLoading` : le titre, les squelettes de
la lib, le statut pour les lecteurs d’écran seulement), les autres sections dessinent leur propre premier affichage
(MAIR-1378 à MAIR-1380).
`e2e/frame.spec.ts` vérifie, sur chaque section, la racine à 16 px, la police de la lib et la hauteur des champs de
l’échelle des contrôles de la lib.

### Parcours de bout en bout (MAIR-603)

`./e2e_test.sh` démarre `docker-compose-e2e.yml` (la stack de performance avec un exécuteur
Playwright à la place de k6) et lance les parcours de `e2e/` : widgets d'un agent qui affichent son projet et sa tâche (créés par Project API), projet invisible pour un agent qui n'en fait pas partie (vérifié une fois ses panneaux vides chargés), refus d'une session falsifiée, et redirection `307` d'un visiteur sans session. La promotion prod lance
le même script sur l'image `staging-<sha>` vérifiée (job `e2e_tests`, action `actions/e2e/fronts`
de mairie360/CICD, MAIR-602) et bloque la release si un parcours échoue ou si le dossier manque.
Le rapport (HTML, traces et vidéos des parcours en échec) est conservé dans `e2e-report/`. Pour
itérer en local, démarrer la stack avec `docker compose -f docker-compose-e2e.yml up -d mairie360-front`
puis lancer `E2E_BASE_URL=http://localhost:5000 npm run e2e` (après `npm run e2e:install`) ; la
supprimer avec `docker compose -f docker-compose-e2e.yml down -v` avant un nouveau lancement.

Les parcours de la cloche (`e2e/notifications.spec.ts`, MAIR-1400) jouent les cinq sortes de notification sur la vraie
stack : une mention qui arrive dans la cloche d’une page ouverte par le flux (F51), une tâche assignée, une invitation
à un événement, un rappel de formation et une alerte de connexion, chacune ouverte depuis le panneau sur son objet
exact, puis « Tout marquer comme lu ». Ils utilisent les comptes 60 et 61 de `e2e/seed/notifications.sql` (chargé
après `init-test.sql`) et lisent les e-mails envoyés par l’API métier dans le journal du faux Resend de la stack
(`fake-resend`, WireMock, `E2E_FAKE_RESEND_URL`) ; l’envoi des e-mails et les alertes de connexion y tournent toutes les
deux secondes.

Le parcours de changement d’adresse e-mail (`e2e/settings.spec.ts`, MAIR-1512) utilise le compte 62 de
`e2e/seed/settings.sql`, réservé à ce parcours : il demande une nouvelle adresse, prend le lien dans le même journal de
Resend, le confirme sur l’API d’authentification comme le fait Login, puis relit la nouvelle adresse.

## Diagnostic

Diagnostic du BFF associé: Examiner `sources.projects`, `sources.tasks` et `sources.calendar` avant d’interpréter une liste vide. Un compteur `null` signifie une donnée indisponible. Tester la même session dans les BFF métier pour comprendre une différence de visibilité.

En cas d’erreur de proxy, comparer la route et la méthode à l’inventaire, vérifier l’URL du BFF puis la session. Pour un 401 après navigation entre modules, vérifier le cookie `accessToken`, son domaine et le service BFF User. Un 404 sur un besoin décrit dans `BACKEND.md` peut correspondre à une fonctionnalité seulement proposée.

## Repères dans le dépôt

- [src/app/page.tsx](../../src/app/page.tsx)
- [src/lib/bff-client.ts](../../src/lib/bff-client.ts)
- [src/lib/bff-proxy.ts](../../src/lib/bff-proxy.ts)
- [src/app/[...path]/route.ts](../../src/app/%5B...path%5D/route.ts)
- [contracts/openapi.json](../../contracts/openapi.json)
- [src/lib/dashboard-view.ts](../../src/lib/dashboard-view.ts)
- [scripts/contracts.mjs](../../scripts/contracts.mjs)
- [package.json](../../package.json)
- [.github/workflows/contracts.yml](../../.github/workflows/contracts.yml)
- [.github/workflows/cicd.yml](../../.github/workflows/cicd.yml)
- [Dockerfile](../../Dockerfile)
- [docker-compose.yml](../../docker-compose.yml)

Compléments historiques: [BFF.md](../../BFF.md), [BACKEND.md](../../BACKEND.md). Les besoins proposés doivent rester distincts du comportement effectivement implémenté.
