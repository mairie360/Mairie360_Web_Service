# E-learning section (`/e-learning`)

Functional notes of the e-learning, carried over from the e-learning front. In the single front:

- the catalogue is served on `/e-learning`, inside the shared shell (the section hands it its account and its
  sign-out, and renders no shell of its own);
- the course screen is a focused task without the shell: it has its own route, `/e-learning/lecture?play=<id>`,
  which the root layout renders bare (its own bar and main area). « Commencer » / « Reprendre » navigate to it,
  « Quitter la formation » goes back to `/e-learning`; the address keeps the search and the filters of the
  catalogue both ways, and a `/e-learning?play=<id>` link is redirected to the course screen. Leaving it shows
  « Progression enregistrée » once on the catalogue page;
- a link to a course sheet is `/e-learning?course=<id>` (global search included);
- every operation goes through the shared contract proxy of the single BFF.

Where this note says « BFF_Elearning » or `ELEARNING_FRONT_URL`, read the single BFF and `MAIRIE360_FRONT_URL`.

## Module V2 (epic MAIR-827)

The module follows the V2 mock-up and only uses components of `@mairie360/lib-components` 2.3 (light mode only).

- **Global search**: the field of the shared header searches every module (agents, projects and tasks, events, conversations and messages, courses) through BFF_Elearning `GET /search` and lists the results by module; a module that does not answer is named under the list. A course result opens the e-learning page with `?course=<id>`, which opens the sheet of that course; an id absent from the catalogue shows « Cette formation n’est plus disponible ».
- **Page**: « E-learning » header (agent subtitle « Développez vos compétences à votre rythme. », administrator « Pilotez les formations proposées aux agents de la commune. » with « Nouvelle formation » only), no page footer. The content is a centred column (1240 px at most).
- **Resume**: at the top of the page, for agents and administrators alike, the course in progress the agent touched last (« Reprendre où vous en étiez », with « Dernière activité hier »), else the next mandatory course not started, nearest deadline first (« À commencer en priorité »).
- **Mon suivi**: courses in progress, mandatory to finish (next deadline), « Terminées en <year> » (completion dates of the year) and « Temps de formation en <year> » with the yearly goal. The first three filter the list in place (a second click removes the filter); each card names where it leads (« Voir mes formations en cours », « Voir les obligatoires », « Voir mes formations terminées », « Voir mon historique »), the training time shows a gauge of the yearly goal; the training time opens the « Mon temps de formation » drawer (time per course, status, total) with « Télécharger mes attestations » (one PDF for the year; « Aucune attestation pour cette année » when nothing was completed).
- **Administrators** see « Indicateurs de la commune » with « Actualiser » instead (MAIR-1150), under « Reprendre » and with the time of the last read (« mis à jour à 9 h 12 »): « Formations internes » and « Formations de l’outil » set the « Origine » filter in place, « Taux de participation » opens « Participation par service », « Complétion moyenne » opens « Complétion par formation », « Obligatoires en retard » opens « Agents en retard » with « Relancer les n agents » (one reminder per course concerned, toast with the number sent). Each card names where it leads (« Voir la liste », « Détail par service », « Détail par formation », « Voir les agents »); participation and completion show a gauge, overdue mandatory courses are in the danger colour when there are any. When the indicators cannot be read the panel says « Indicateurs temporairement indisponibles. » and the catalogue stays usable.
- **Enrolment** (MAIR-817): only an administrator enrols agents. The « Agents inscrits » button of a tile opens the drawer of the course: its learners by name with status, progress, last activity and last reminder (« Afficher plus » past 50), « Désinscrire » after a confirmation (the progress on the course is erased), and « Inscrire des agents »: a search by name or e-mail among the agents who do not follow the course, ticked then enrolled at once (toast « 2 agents inscrits ; 1 agent déjà inscrit »). The same drawer opens from « Agents inscrits » at the top of the course sheet; the page header has no enrolment entry. Below the indicators, « Catalogue de la commune » titles the list; the administrator's counter splits it by origin (« 12 formations · 9 internes, 3 de l’outil »), the filters show their « all » label until one is chosen, and the search field has a placeholder only (its name stays « Rechercher une formation » for screen readers). On the course screen the chapter actions sit in the « Actions du chapitre » region; the shared header names the commune of the deployment (`COMMUNE_NAME`).
- **Search and filters**: search, Catégorie, Statut (« À terminer » gathers not started and in progress), Origine (administrators: internal / Mairie360), Caractère (mandatory / optional), then the result counter on the right of the same row (MAIR-1257, artifact order); the filters are plain selects without the funnel icon, « Toutes les catégories » always accented; filters are kept in the URL. The page title uses the 26 px lib `PageHeader size="l"`.
- **Tiles**: the same fields for every course; the whole tile opens the course sheet.
- **Sheet**: category, level, mandatory, origin, trainer, duration, average rating with its label (« 4,5 (12 avis) »), deadline (« 30 juin 2026 »), « Relancé le … » when an administrator reminded the agent of a course not finished, and « Votre avancement »; « Commencer », « Continuer » or « Revoir » open the course screen.
- **Course screen** (`?play=<id>`): full screen without the navigation band, table of contents, chapter, « Marquer le chapitre comme terminé » (the remaining contents are sent one after the other until the service says the chapter is complete, with one confirmation toast for the chapter, MAIR-1506), « Précédent » / « Suivant » / « Terminer ». The browser back button or « Quitter la formation » returns to the catalogue.
- **Course contents**: each content shows its type, duration and optional flag; a link opens its `https://` address, a stored file (video, PDF, document, audio) opens through a signed URL the service gives at every opening (new tab); a quiz or « Autre » has no file.
- **End of course**: « Télécharger l’attestation » (PDF), star rating (« Merci pour votre avis · Votre note : n/5 », the choice is kept when the service refuses it), written reviews, back to the catalogue.
- **Course form** (administrators): create, edit and delete through the service. A new resource is a video, a PDF, a link, a quiz or « Autre »: the file of a new video (MP4, 500 MB at most) or PDF (50 MB at most) is sent to the storage as soon as it is chosen (presigned URL of `POST /elearning/admin/uploads`), and the course can only be saved once it is sent; a link needs an absolute `https://` address. A field the service refuses is shown under that field. A course the commune creates is internal.
- **Feedback**: every action shows a toast (success, failure, information); read errors stay above the catalogue with « Réessayer ».
- **Links**: only `https://` links (domain shown, new tab) and paths of this site are offered; the form only accepts absolute `https://` addresses.

Written reviews (MAIR-1433): the end screen reads and publishes them through `GET` / `POST /elearning/courses/{courseId}/reviews` of the BFF (enrolled agents read, an agent who completed the course publishes, a new review replaces the previous one).

Limits: un-ticking a completed content is not served by the training service.

## Alignment with the « Front unique » artifact (MAIR-1382)

- **Resume card**: a media block (content type and duration of the next chapter) on wide screens, the kicker, the course title, « Catégorie · Dernière activité … · à terminer avant le 30 nov. » (the deadline in the warning colour when it is 15 days away or less), the next chapter, a « Progression » bar with « n / N chapitres · P % » on its right, « Reprendre » and « Voir la fiche ».
- **Mon suivi**: icons on the cards, « Prochaine échéance : 30 nov. » only when that deadline is near, « dont N ce mois-ci » under the completed courses.
- **Catalogue**: « Catalogue de la commune » for administrators, « Catalogue » for agents. An empty catalogue hides « Mon suivi », the indicators and the filters, and says why (administrators get « Nouvelle formation »); a filter matching nothing offers « Réinitialiser les filtres ». Tiles: category kicker, two-line title, duration / level / chapters with icons, deadline in the warning colour only when near.
- **Sheet**: the category above the title, « Niveau » in the details, the outline framed with the next chapter highlighted, « Votre avancement » with « Commencée le », the next chapter and the countdown to the deadline (« dans 12 jours »).
- **Loading and errors**: the loading screen shows the header, the catalogue title and six card placeholders; when the catalogue cannot be read the page keeps its header and shows « Le service de formation est momentanément indisponible. » with « Réessayer ».
- **Course screen**: « Quitter la formation » with its arrow, the bar progress « n / N · P % », the « Sommaire » with the current chapter highlighted, the chapter on a dark media block with its type and duration, resources as framed rows; the footer holds « Précédent », « Marquer le chapitre comme terminé » and « Suivant » / « Terminer » (outlined until the chapter is done). The progress is kept per chapter, so this button is the only completion control and the contents show no completion state of their own (MAIR-1506).
- Not shown, no data in the contract: the time spent on one course, the size of a file.

## Learner receipt identity (MAIR-350)

A course-start receipt confirms only its requested nonblank course identifier.
A completion receipt must repeat the requested chapter/content identifiers and
the explicitly requested completed state, with exactly one matching chapter and
content in its returned chapter list. Foreign, negative or ambiguous receipts
retain every last confirmed course and return refusal to the published reader;
they do not trigger a refresh or automatically repeat the write. An explicit
coherent retry remains possible. Confirmed progress and counters are supplied by
the server, never recomputed from content counts; recovery after a failed refresh
is GET-only. The existing completion DTO does not echo a course identifier, so
this check does not invent course correlation or prove durable persistence.

## Confirmed administration feedback (MAIR-452)

An edit captures its requested course ID before awaiting PATCH. Only a receipt
with that same nonblank identity can replace the course or announce success.
A foreign or blank receipt retains every catalogue entry and the actual form's
course/chapter/resource drafts, returns refusal, and starts no automatic read or
write. A deliberate coherent retry remains possible; its confirmed canonical
data survive a refused refresh and GET-only recovery. Uncorrelated confirmation
does not prove that the service made no write. Creation may return a new canonical
ID and is deliberately not subjected to an edit's identity rule.

Creation and editing announce success with the canonical title returned by the
existing POST/PATCH response. Deletion announces success only when `deleted` is
true and the response identifies the requested course. Pending/refused writes
never show this success. A later failed catalogue read keeps the confirmation
beside its separate read error; Retry sends GET only. The next mutation clears
the preceding success, while Close dismisses the message without a request or
timer. Keyboard-accessible feedback does not cover author-form retry/cancel controls.

This restores the prototype's visible return, not its optimistic confirmation
before a server response. No data, business counters, backend operation, shared
library, dependency or environment is invented or changed. Resource downloads,
written reviews, uploads, keys and deployed persistence remain separate scopes.

## Reference sidebar presentation (MAIR-180)

The shared navigation keeps the measured prototype's 44px minimum targets and
sidebar shadow, without a local navigation copy. In the mobile drawer, the
sidebar is below the published close control; click, keyboard and focus-return
checks are required alongside catalogue/filter/reader checks. Published data,
permissions and learner actions remain unchanged. The prototype's unsupported
detail/review request and static footer version are not reintroduced. This
presentation slice does not validate resource downloads or deployed persistence.

## Current cookie session (MAIR-410)

Catalogue reads and learner/administrator actions use the current cookie session
through the existing same-origin proxy, without reading or migrating old browser
JWTs (MAIR-410). Stale primary or legacy localStorage values cannot override it.
Real service refusals still log out; only known token keys are removed, preserving
unrelated preferences. When a data call instead receives a middleware redirect,
the current protected page reloads once with its path/query preserved for Login.
Cancelled calls do not navigate and refused mutations are never replayed.
400/403/503 feedback remains distinct. Server revocation, GET logout policy and
durable persistence remain separate unresolved audit findings; integration and
deployed session validation are not implied by local checks.

## Active-module navigation

Desktop and mobile menus omit the archived E-mails and Files modules, matching
the local presentation. The remaining module order and administrator visibility
are unchanged; Settings remains available through the shared AppShell. Attachments
and business documents inside active modules are not removed.

## One account destination

Profile access now opens **Settings**. Existing `/profile` bookmarks and subpaths
redirect to the configured Settings frontend for authenticated visitors. The
sidebar keeps Settings without a duplicate Profile entry. If Settings is not
configured correctly, those bookmarks return an uncached 503; no demo identity
or simulated save is shown.

[Technical documentation](technical.md) · [Français](../fr/module.md) · [README](../../README.md)

Present the training catalogue and let staff track their learning. The interface consumes BFF Elearning routes and exposes administrator functions according to context.

## Audience and value

Learners and training catalogue administrators.

Business domain: E-learning.

## Available capabilities

- Catalogue, filters and course details.
- Start, resume and content progress, persisted per chapter by the E-learning API. The catalogue lists the courses the learner is enrolled in.
- Account access through Settings.
- Course rating, attestations, training time and stored files (agents); indicators, reminders and course management (administrators).
- Not available yet (MAIR-513): un-ticking a completed content, refused locally (the BFF answers 501; a 501 that still arrives is shown in French).

## Typical workflow

1. Validate the session with BFF User and load the catalogue.
2. Start a course, view its content and record progress.
3. Retrieve progress and ratings while the BFF process retains its state.

## Role within Mairie360

Associated repositories: [BFF_Elearning](https://github.com/mairie360/BFF_Elearning).

This repository contains the browser interface and its Next.js adapters. The associated BFF supplies business data and coordinates its sources.

## Data and current state

Since MAIR-401 the BFF reads the E-learning API: the catalogue is the learner's enrolments, course starts and progress are persisted per chapter. Ratings, course administration, reminders, indicators, training time and attestations are served by the E-learning API through the BFF (E-learning V2); un-completing a content still answers 501 and is refused locally (`pinnedBffCapabilities`, MAIR-513). Identity comes from the session token.

## Scope and limitations

Restarting resets in-memory data; multiple instances do not share that state. Contract validation or an HTTP success does not prove durable storage in Elearning API.

### Refresh failures and response ordering (MAIR-350)

If catalogue refresh fails after a progress, rating or administrator action, the
last successfully loaded catalogue stays visible with an error and a retry button.
Retry only reloads the catalogue: it does not submit the mutation again. An older
catalogue response or error cannot replace a newer refresh or a server-confirmed
course start. No optimistic progress or rating success is invented by the front.
Error feedback is visible above the course dialog. A 401 always triggers logout,
including a superseded request; response ordering does not relax authentication.

This is a frontend-only reliability slice. Authorized resource downloads, written
reviews and durable cross-session progress remain unverified dependencies of
MAIR-350; this change does not declare that ticket complete or add unpublished routes.

### Editing a confirmed numeric rating (MAIR-350)

After a numeric rating is confirmed, **Modifier ma note** explicitly opens editing.
Select stars and use **Enregistrer ma note** to send the existing rating POST.
While it is pending, stars, saving and cancellation are locked. A refusal keeps
the draft available for an explicit retry; only success confirms the change.
**Annuler la modification** restores the last confirmed own note without a write.
The submitted own note is separate from the server's aggregate rating; the front
does not increment vote counts or replace the official rating distribution.
HTTP success alone is not confirmation: the existing rating response must have
`submitted: true`. A negative acknowledgement preserves every last confirmed
field and returns refusal to the reader, without an automatic GET or another POST.
The selected draft stays available for an explicit retry or cancellation.
This does not implement an attributed written review or its editing: the
published contract still supplies only the numeric rating operation.

### Learner action confirmation (MAIR-350)

The installed `0.6.10` reader keeps a supplied empty chapter visible but does not
create a fallback video, resource link, completion button or progress percentage.
Absent course details or chapter lists similarly show an honest unavailable/empty
content state. Five HTTP/HTML regressions verify these four absence cases and
actual chapter selection followed by a completion response and refused refresh:
the reader keeps the selected chapter and the returned percentage, not a local
calculated percentage. This verification does not establish download eligibility,
written reviews, media playback, native layout or cross-session persistence.

Start, content completion and numeric-rating callbacks forward their full result
to the published shared UI `0.6.10`. The reader/card controls lock while a write
and its catalogue refresh are pending; repeated dispatches share the same request.
Pending completion uses neutral “Enregistrement…” styling, not the green completed
state. A refusal keeps the confirmed progress and selected stars, with retry feedback.
Only a successful response confirms completion or the numeric rating. Its official
DTO is retained even if the subsequent catalogue GET fails; retry reloads only GET.
No written review or download acknowledgment is simulated, and this reliability
slice does not satisfy the remaining durable/cross-session acceptance criteria.

### Statistics after a confirmed start (MAIR-382)

Starting a course retains the server-confirmed course immediately, then fetches
the catalogue with `no-store` to display its official statistics. No full page
reload or client-side business counter calculation is needed. A refused start
changes nothing and does not fetch the catalogue. If only the refresh fails, the
confirmed course and reader remain visible with GET-only retry, never a second
start POST. Search/category/status filters remain intact. Existing 401 logout and
stale-response protection still apply; no contract or backend change is made.

### Course form confirmation (MAIR-378)

Course creation/update actions return `false` after a refused mutation and `true`
after a confirmed mutation, independently of a later catalogue refresh failure.
The component forwards that promise to the shared catalogue instead of discarding
it. The exact published `@mairie360/lib-components@0.6.10` release is pinned for the
form to retain fields/chapters/resources after refusal and freeze edits/cancellation
while pending. A confirmed mutation closes the form; retrying a failed catalogue
refresh only reloads the catalogue and does not repeat the mutation. While an author
form is open, its own failure alert replaces global catalogue toasts so retry/cancel
controls stay accessible; learner reader feedback is unaffected. Existing contract DTOs
and routes remain unchanged; uploads/keys and written reviews are separate work.

### Resetting category filters (MAIR-379)

The catalog always offers one usable `all` reset choice. If category options are
supplied without it (including an empty list), the front adds only the neutral
“Toutes les catégories” control, not business data. Existing reset labels/positions
are retained and duplicate resets removed; disabled business categories remain
disabled. When options are absent, the shared component derives them from received
courses as before. Resetting preserves search/status filters and makes no additional
network request. The published library, BFF contract and environment are unchanged.

### Status reset and confirmed administration recovery (MAIR-458 / MAIR-452)

The status selector always offers exactly one usable neutral `all` reset, including
received empty, missing-reset, disabled-reset or duplicate-reset lists. Business
labels, order and disabled flags are preserved without adding business statuses.
Resetting stays local and retains search/category, including after a refused read.
Create/update use only the returned server course; deletion requires matching
positive confirmation. Confirmed changes survive a refused catalogue refresh;
the reset never restores a confirmed deletion or resends a write. GET-only retry
clears only its read error after a confirmed latest response, preserving independent
write refusal and filters. Official statistics remain unchanged until a new GET.
This does not supply protected downloads, written reviews or upload/access keys.

## Developing or operating this module

### Preserved catalogue and reader presentation (MAIR-384)

The catalogue retains the preserved prototype's 17px system typography, full-width
content with 1.5rem horizontal / 2rem vertical spacing (25.5px / 34px at 17px), card shadows and
poster colour. The reader preserves its desktop chapter columns and mobile stack;
its title and close control stay visible while its own content scrolls. The mobile
reader uses 16px padding. CSS targets only the published reader's chapter-aside
structure, not author forms, and adds no scroll listeners or network calls. Search,
filters and existing contract-backed actions are unchanged. Authorized downloads,
persisted progress and written reviews remain separate unresolved MAIR-350 work.

The [technical guide](technical.md) covers architecture, configuration, routes, session handling, persistence, tests and CI/CD. It describes sources of truth and contract synchronization with associated repositories.


## Shared visual direction — MAIR-547

Approved light option 1: shared tokens and font, accessible navigation, and preserved business layouts. See the [visual QA](../qa/design-qa.md) for evidence, checks, and RGAA limitations.
