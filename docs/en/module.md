# Dashboard_Web_Service — Module overview

[Technical documentation](technical.md) · [Français](../fr/module.md) · [README](../../README.md)

Display a personalized summary of projects, tasks and events with quick links to business modules.

## Audience and value

Staff and managers who need an activity overview.

Business domain: Dashboard.

## Available capabilities

- Display aggregated `/dashboard/bootstrap` data.
- Welcome tour: on the first visit (`onboardingCompleted === false`) the lib `Onboarding` opens as a modal with its five slides (« Bienvenue dans Mairie360 » … « Formez-vous à votre rythme », step counter « 1 sur 5 »). « Commencer », « Passer » or Escape records it with `PUT /dashboard/onboarding` and closes it; it never shows again once recorded, nor when the BFF cannot tell (`null`).
- Display project, task and training deadlines as « 15 déc. 2026 » (day, abbreviated month, year), matching the reference screen. Date-only values retain their UTC day; ISO instants retain the existing Europe/Paris day independently of the host timezone. Task deadlines up to six days ahead are relative instead (« Aujourd’hui », « Demain », « Dans 3 jours ») and a past one reads « En retard · <date> »; the relative label is computed in the browser after mounting (the server render shows the date), so the hydration never depends on the browser clock. Missing task deadlines and unrecognized values keep their existing fallbacks. Event badges read the day over the lowercase abbreviated month (« 4 / déc. »).
- Impossible civil dates and ambiguous free-text deadlines remain verbatim rather than being guessed or rolled into another day. Event dates and HH:mm clocks are validated before display; valid returned events remain selectable. Unusable events are announced separately from confirmed empty collections, with an explicit bootstrap GET recovery. The existing UTC/Paris deadline and local event-clock policies are unchanged.
- Use the reference's default 17px root scale and system font, including the shared rem-based header (68px by default). Standard small-text tokens remain unchanged; this does not simulate saved appearance preferences.
- Keep the mockup's content spacing at desktop and mobile widths: 24 px on the sides, 16 px at the bottom and the welcome's 28 px margin as the gap under the header. This Dashboard-only shell class does not change shared library defaults or other frontends.
- Retain the reference sidebar's 44px minimum navigation rows and lateral shadow through Dashboard-only CSS. The mobile sidebar remains below the published Close button; this does not copy prototype navigation or invent roles, notifications or version data (MAIR-182 / issue #32).
- Keep the reference's opaque `#f5f3f0` content background so the header boundary paints consistently. Do not alter the shared header's shadow token or stacking to compensate for transparent content (MAIR-182 / issue #32).
- Report temporarily unavailable sources.
- Recover a refused bootstrap explicitly without replacing confirmed cards by invented empty data. A confirmed empty response replaces the old cards; read recovery does not dismiss an independent logout error or call a mutation.
- Refuse an unusable successful bootstrap before replacing confirmed cards or identity. The page checks the consumed name, collections, card fields and source states; invalid shapes show a controlled French read error with deliberate GET-only recovery (MAIR-455 / issue #84). Pending, abort and stale-read guards remain unchanged.
- Keep optional event time/location and valid string/number event identifiers. Unrecognized textual dates still use the established display fallback rather than invalidating the entire read. Summary metrics and unused fields are not reinterpreted; no identifier uniqueness, date permission or user role is invented.
- Open Projects and Calendar from the cards using the same validated runtime URL policy as the common navigation. Blank, malformed or unsupported destinations behave like missing configuration: card actions stay on Dashboard without throwing, reloading data or inventing a fallback. Valid destinations preserve existing query values and received record identifiers.
- Reach the other configured active modules through AppShell; archived Files/Emails are not added back to navigation.
- Open an upcoming event directly in Calendar from its dashboard card.

## Typical workflow

### Session recovery — MAIR-404 / issue #87

A page without a session cookie opens the configured Login front before loading
business data. A known-expired cookie opens its existing Logout flow, which owns
shared-cookie expiry. Missing/unsafe Login configuration fails with uncached503.
Data and metadata requests without a usable cookie receive uncached JSON401,
not a cross-origin HTML redirect. A current401 read delegates once to Login;
aborted reads cannot navigate, while403/503/network errors remain recoverable.
This early presence/expiry check is not signature validation or authorization;
opaque tokens remain the BFF's responsibility. No second BFF, local cookie-domain
setting, mutation replay or simulated authentication is added.

1. Load `/dashboard/bootstrap` with the session.
2. Inspect available projects, tasks and events.
3. Open the relevant business module, or select an event to see it in Calendar.

## Role within Mairie360

Associated repositories: [BFF_Dashboard](https://github.com/mairie360/BFF_Dashboard).

This repository contains the browser interface and its Next.js adapters. The associated BFF supplies business data and coordinates its sources.

## Data and current state

Since MAIR-525 BFF_Dashboard reads the APIs directly, never another BFF: Core API supplies identity, Project API the projects and their tasks, Calendar API the events of the date range. The BFF has no database of its own and no business mutations.

## Scope and limitations

The overview is limited and does not replace complete module listings. Unavailable sources are flagged and missing metrics remain null or absent. Reports and population or performance metrics are not supplied by this contract.

## Developing or operating this module

The [technical guide](technical.md) covers architecture, configuration, routes, session handling, persistence, tests and CI/CD. It describes sources of truth and contract synchronization with associated repositories.


Accessibility (MAIR-485)

Every initial, loaded or unavailable state retains one h1 page heading. Secondary text uses a contrasting foreground on the page background.


## Shared visual direction — MAIR-547

Approved light option 1: shared tokens and font, accessible navigation, and preserved business layouts. See the [visual QA](../qa/design-qa.md) for evidence, checks, and RGAA limitations.

## Dashboard V2 — MAIR-825

Figma: [feature index](https://www.figma.com/design/U4LxYJ8TDpZxqB8BmpBuRh?node-id=34-861).

- The navigation shows the « mairie / 360 » logo of lib-components; the front serves no logo of its own (MAIR-883, F4).
- « Déconnexion » first opens the lib confirmation « Se déconnecter ? »; « Annuler », the cross or Escape close it
  without leaving. « Se déconnecter » stays loading while the front ends the session through the single BFF, then
  opens Login; when the end is not confirmed or Login is not configured, the page stays open with the alert
  « La déconnexion est temporairement indisponible. » (the page stays open; when the logout call runs without a refresh
  cookie, it expires both cookies, and when Login is not configured no request is made) (MAIR-919, F6).
- The top of the page is a welcome: h1 « Bonjour <first name> » (« Bonsoir » from 18:00 on the instance clock) and
  « Bienvenue sur votre espace Mairie360. »; there is no « Tableau de bord » title nor date any more, the active
  navigation entry marks the page. It is rendered while loading too (MAIR-924, F1). It uses the lib PageHeader
  « Accueil » variant (`variant="welcome"`, MAIR-1113, lib-components 2.3).
- Navigation entries: the lib defaults with « E-learning » instead of « Formation »; Administration only for
  administrators, no Workflows (MAIR-1106). No footer: lib-components 2.3 removed it from the page base (MAIR-1092). The Header's commune block is hidden until
  the bootstrap gives the commune.
- Shared header (lib-components 2.5.1): the same header and navigation as every other front; the shell gets the
  commune through its single `commune` prop. The content sits 24 px from the sides and 16 px above the bottom, the
  welcome's 28 px margin being the gap under the header, as in the mockup.
- Global search (lib-components 2.7.0, now 2.9.0): the header search field searches every module. After a short pause on 2
  characters or more it calls the same-origin `GET /search`, which the proxy forwards to BFF_Dashboard, and lists the
  results by module (Agents, Projets, Calendrier, Messagerie, E-learning) with a link into the module that opens the
  target (`?project=7&task=9`, `?date=…&event=4`, `?conversation=…&message=…`, `?course=…`); Administration results
  are listed without a link for a non-administrator. The dashboard itself has no search target.
- Tiles (MAIR-1107, F1): a 2 × 2 grid of equal tiles that fills the height under the welcome from 900 px (one column
  below, the page scrolling rather than cutting content); the « Voir les… » links have no arrow; empty and unavailable
  states are centred.
- Tile titles stand alone (« Projets récents », « Événements à venir »): no count after them, although the bootstrap
  still carries `metrics.totalProjects` and `metrics.eventsThisMonth`. The « Voir les… » header links are underlined
  text links (3 px offset, the underline thickens on hover). « Voir les tâches » opens « Mes tâches »
  (`/projets/mes-taches`), the pending tasks of every project (MAIR-1506 F19). In the
  tile, a task of someone else says whose it is after its deadline (« Assignée à Marie Dupont », « Non assignée », MAIR-1513). The content takes the full width of the shell.
- Compact rows (MAIR-907, F1/F5): at most 3 per tile (first projects and tasks, soonest events), no background, a
  `--mairie-border` rule between rows, 10 px inset, `--mairie-surface-raised` on hover, `--mairie-accent` focus ring.
  Projects: name and status (« À faire », « En cours », « En revue », « Terminé »: the status of the BFF, MAIR-1421
  F20), then a calendar icon with the project's own deadline (« 15 déc. 2026 », « Sans échéance » when the BFF sends
  none), the progress track over the
  rest of the line and its percentage on the right (trainings use the same line); tasks: title and priority pill (with
  its dot, like the status pills), then the deadline, relative up to six days ahead (« Aujourd’hui », « Demain »,
  « Dans 3 jours », « En retard · <date> », MAIR-1255); each tile header is separated from its rows by a rule; events: date badge (bold day without leading zero, lowercase abbreviated month
  « déc. », `--mairie-module-calendar` top edge), title, « heure · lieu ».
- Loading (MAIR-899, F1): the final page is drawn at once (welcome, tiles with their titles and links); each tile shows
  3 skeleton rows the size of the real ones, « Chargement du tableau de bord… » is announced to screen readers only,
  and the shimmer stops under `prefers-reduced-motion`.
- Alerts and recovery (MAIR-915, F1/F2/F3): the notices are lib Alerts, size m, not dismissible (« Certaines données
  sont temporairement indisponibles. » as a `status`, « Le tableau de bord est temporairement indisponible. » and « La
  déconnexion est temporairement indisponible. » as `alert`); no service message nor HTTP status is shown. A first read
  that fails shows a Panel with the error DataState « Le tableau de bord est indisponible. ». Each explicit recovery is
  announced by a toast (success « Tableau de bord à jour » / « Tableau de bord chargé », error « Le calendrier est
  toujours indisponible » / « Le service ne répond toujours pas »…).
- Identity and commune (MAIR-889, MAIR-883, F4/F6): the user menu shows « Prénom Nom · Rôle » from the bootstrap
  (no role label when it has none); « Commune de <nom> » in the expanded navigation and the Header's « Mairie de »
  block use the commune of the instance (`MAIRIE_NAME` on BFF_Dashboard), and nothing is shown without it.
- « Mes formations » (MAIR-1110, F1): 4th tile, the 3 trainings of the agent from BFF_Dashboard (unfinished first):
  title, status pill, « Module x sur y », progress track in `--mairie-module-training` and its percentage. A row
  opens the training in the E-learning front (`?course=<id>`), « Voir les formations » its catalogue (disabled
  without `ELEARNING_FRONT_URL`). The contract has no training deadline, so « avant le <date> » is not shown.
  Unavailable trainings (ELearning API down or not configured on BFF_Dashboard) show the tile's own state, without the
  page banner. A bootstrap from an older BFF (without these fields) stays usable: no role, no commune, trainings
  unavailable.
- Artifact alignment (MAIR-1378): the route loading (`src/app/loading.tsx`) is the dashboard itself (welcome, the
  four tiles with their titles, links and 3 skeleton rows each), not a generic page. The page fills the height of the
  main area and the 2 × 2 grid takes what the welcome and the banners leave (rows of about 93 px on a 900 px screen);
  tile headers are 10 × 16 px, rows sit 8 px from the tile sides (9 × 10 px inset, 8 px radius). Banners sit under
  the welcome, small and on one line (title, then its explanation); an unavailable source has no page-level button, its
  tile retries with a small solid « Réessayer » (spinning while the read runs, result announced by the toast). A first
  read that fails shows one card « Le tableau de bord est temporairement indisponible. » / « Le service n’a pas
  répondu. Vos projets, tâches, événements et formations s’afficheront dès qu’il répondra. » with a solid « Réessayer »,
  in place of the tiles; the greeting keeps the session's first name (read by the server page only when its bootstrap
  read failed). « Réessayer le chargement » remains only for a read that failed under confirmed cards, « Actualiser
  les dates illisibles » for unreadable event dates. Rows: the task priority pill is centred on the right of the row and
  « Échéance : <date> » is one text; project and training tracks are 8 px with a rule (projects in `--mairie-accent`,
  trainings in `--mairie-module-training`), the percentage 14 px medium muted; the event badge is 48 px wide with a
  16 px day. Trainings read « Module 3 sur 5 » (modules completed), « 6 modules sur 6 » once done, « 0 module sur 6 »
  before the first one, and their deadline leaves out the current year (« avant le 30 nov. »).
- Tile states (MAIR-1255, artifact): an empty tile shows the illustrated lib `DataState` (size m) with a hint (« Les
  projets que vous suivez apparaîtront ici. »…); a tile whose source is down shows « <Module> indisponibles. », the
  module that did not answer (« Le calendrier ne répond pas. ») and « Réessayer », which reloads the dashboard. The
  page banner names the missing data (« Les événements à venir ne peuvent pas être affichés pour le moment. »).
