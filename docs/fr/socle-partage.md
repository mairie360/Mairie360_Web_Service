# Socle frontend partagé

Les huit fronts importent le socle partagé (renouvellement, déconnexion et reprise de session, garde du proxy, CSP, thème, contexte d’instance) depuis les sous-chemins `next`, `guard`, `browser`, `shared`, `react` et `theme` du paquet publié `@mairie360/lib-components` (MAIR-126), épinglé à la même version exacte que les composants d’interface ; l’ancienne archive `@mairie360/front-kit` versionnée dans `vendor/` est supprimée. Chaque front n’importe que des sous-chemins de la lib, jamais l’entrée racine, pour que son build client ne contienne que les entrées utilisées par son code : `npm run test:bundle` (après `npm run build`, lancé par le workflow de performance) échoue si une entrée inutilisée ou du code serveur de la lib arrive dans `.next/static`.

## Session et proxy

Les sept modules authentifiés partagent le garde : un cookie absent, opaque, malformé ou expiré est invalide. Les requêtes de données reçoivent un JSON 401 ; une navigation de document reprend via `GET /api/auth/resume?next=<chemin local>`. Les chemins externes, API, internes et ambigus sont refusés. Les routes de documentation restent en 404.

Un 401 ordinaire déclenche `POST /api/auth/refresh` sur l’origine courante, où le cookie HttpOnly refreshToken, limité à /api, est réellement envoyé. Les requêtes simultanées partagent le renouvellement ; chaque requête métier est rejouée au plus une fois et son corps est préservé. Le front renouvelle lui-même la session, via le BFF unique qui relaie l’API d’authentification ; un refus explicite arrête cette reprise et ouvre Login, une panne reste une erreur récupérable. Aucun jeton n’est lu en JavaScript, ajouté à l’URL ou stocké dans localStorage.

La déconnexion est un POST avec contrôle d’origine. Le front lit refreshToken côté serveur, demande au BFF unique de le révoquer (204 de l’API d’authentification), puis efface les cookies après confirmation ; Login n’est jamais appelé. Une panne ne devient pas un faux succès. Les cookies rafraîchis restent HttpOnly, Secure en production, SameSite=Strict ; refreshToken a maxAge de 30 jours. La durée effective dépend encore de la rétention de l’API d’authentification ; cette modification frontend ne la prolonge pas côté serveur.

Le proxy applique la liste des opérations publiées, filtre les en-têtes entrants/sortants et borne le corps. Authorization vient du cookie serveur, jamais d’un en-tête arbitraire du navigateur. Les Set-Cookie et en-têtes internes amont ne sont pas relayés librement ; seules les paires de session validées sont reposées avec la politique locale.

## Configuration au runtime

Renseigner LOGIN_FRONT_URL et l’URL de ce module ; les liens utilisent les URL publiques configurées, sans repli localhost. COOKIE_DOMAIN partage l’apparence confirmée entre les sous-domaines ; les cookies de session sont limités à l’hôte, et Login passe la session avec un code à usage unique échangé par `/api/auth/handoff`.

INSTANCE_TIMEZONE désigne le fuseau IANA unique de l’instance (par exemple Indian/Reunion). Le repli documenté est UTC. Le layout transmet ce fuseau aux composants ; les dates civiles restent des dates et les instants sont affichés dans ce fuseau. La conversion serveur et la récurrence Calendar restent sous la responsabilité du BFF/API ; aucun code serveur métier n’est modifié ici.

Le layout lit le claim role du JWT pour afficher l’entrée Admin dès le rendu initial. Une seule table d’alias est partagée ; claim manquant, inconnu ou expiré => Guest. Cette lecture ne vérifie pas la signature et n’accorde aucun droit : les BFF restent seuls décisionnaires pour chaque opération.

Après lecture ou enregistrement confirmé dans Settings, les préférences d’apparence valides (thème, densité, police) alimentent un cookie public versionné, sans données personnelles ni secret. Les autres modules et onglets reprennent ce cache ; les brouillons et refus ne publient pas un nouvel état. Le stockage facultatif indisponible ne transforme pas la réponse serveur en échec.

## Vérification

Exécuter npm test, npm run lint, tsc --noEmit --incremental false et npm run contracts:check sous Node 24/npm 11. Les tests vérifient l’intégrité de l’archive, le rôle SSR, les frontières réseau, les renouvellements/refus, la révocation et les dates aux limites de jour. Les rapports Node natifs sont conservés ; la couverture V8 des composants, quand présente, écrit séparément dans coverage/components. Les seuils de 60 % ne constituent pas une certification RGAA. La recette déployée, le lecteur d’écran et les contrôles exhaustifs de zoom/espacement restent à réaliser.
