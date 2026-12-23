# Calendars_Web_Service — Module overview

## Active-module navigation

Desktop and mobile menus omit the archived E-mails and Files modules, matching
the local presentation. The remaining module order and administrator visibility
are unchanged; Settings remains available. The calendar now uses the shared
AppShell with the existing BFF-backed user session. Its main viewport scrolls
without moving the header or footer. Attachments and business documents inside
active modules are not removed.

Calendar-scoped styles preserve the reference sidebar's 44px navigation targets
and separating shadow. The mobile sidebar stays below the published Close
control; keyboard dismissal and focus management remain owned by the shared
component. No prototype identity, notifications or appearance data are copied.

## One account destination

Profile access now opens **Settings**. Existing `/profile` bookmarks and subpaths
redirect to the configured Settings frontend. The sidebar keeps Settings without
a duplicate Profile entry. If Settings is not configured correctly, an explicit
uncached 503 replaces the redirect; no demo identity or simulated save is shown.

## Prototype presentation (MAIR-383)

Calendar-specific styles restore the preserved prototype's 17px system typography,
28px desktop padding, 20px/14px mobile padding, upcoming-list inner spacing
and card shadows. Below 1700px,
long upcoming lists use the viewport-based `clamp(320px, 100dvh - 440px, 560px)`
cap; short and empty lists remain compact. From 1700px the 310px sidebar fits
the calendar grid height, with only the upcoming list scrolling. The existing
named region, focus outline, Home/End keys and event controls are unchanged.
Dark/density presentation attributes are honored if supplied; this does not
provide unavailable persisted appearance preferences or change business data,
contracts, APIs/BFFs, shared package or another frontend.

## Opening dates and midnight (MAIR-407, date scope only)

Each mounted page initializes its calendar from the current browser-local date,
not a timestamp captured when the module/server started. Server and initial
hydration show a date-free loading state before the browser resolves today or
a valid linked date. A new event opened after midnight refreshes an implicit
today default; deliberate date selection, a linked date or a time slot keeps
its own date/time. Browsing periods is never forcibly reset at midnight.
The existing today marker and contract-backed requests remain unchanged.
Period arrows keep the title, selected day, schedule, statistics, read range
and new-event default aligned. Switching month/week/day cannot restore a stale
selection; consecutive arrow actions retain functional date updates. A navigated
period is deliberate and is not replaced by today when creation opens after midnight.
This does not resolve the separate timezone, proxy, logout or infrastructure
audit points in MAIR-407 and changes no API/BFF or environment.

## Refused event saves (MAIR-387)

Create/edit drafts remain open until the existing BFF confirms a save. Pending
controls are disabled and a synchronous guard prevents duplicate mutations.
Status/errors are announced inside the form; refused edits retain all fields
for correction and retry. Explicit cancellation discards the submitted draft;
reopening starts from official event data. Chronology/recurrence validation and
published permissions are unchanged. This corrects a defect inherited from the
preserved prototype, without changing the shared package, API/BFF or data.

Read failures and refused writes keep separate feedback. A late or retried
bootstrap cannot clear a refused save or its in-form message; opening a form
cannot clear a failed read. The calendar's **Retry** only reloads data, never
replays an event write. Both failures remain visible when they coexist; only
the corresponding successful read, a new write attempt or an explicit new
form resets its own feedback. Existing draft and latest-read guards are preserved.

Delete and approve/reject outcomes are also announced **inside the event details
dialog**, through the shared component's public title slot. Pending controls stay
locked; a refused operation keeps the official event and authorized actions
available for an explicit retry. A successful read cannot erase that refusal.
Only the existing mutation response confirms removal or a changed approval status.
The shared component, permissions and details content remain unchanged.

## Confirmed results and delayed reads (MAIR-447)

A calendar read started before a confirmed create, edit, delete or approval
cannot replace that confirmed result. Concurrent retries accept only the latest
response, including its error/loading state; a later fresh read remains authoritative.
The hook also isolates completion callbacks from a different or explicitly closed
event selection. A confirmed deletion closes any reopened copy of that deleted
event, never another event. These selection checks are defensive: the current
form continues to lock cancellation and writes while saving. Refused drafts,
permissions and the existing contract/client are unchanged. No optimistic event,
new endpoint, persistence guarantee or environment change is introduced.

[Technical documentation](technical.md) · [Français](../fr/module.md) · [README](../../README.md)

Display and operate the municipal calendar in the browser using events, assignments and approvals supplied by BFF Calendar.

## Audience and value

Staff organizing their calendars and managers approving events.

Business domain: Calendar.

## Available capabilities

- Browse the calendar and load a date range.
- Follow a Dashboard event link to its date and details.
- Create, edit and delete events according to permissions.
- Select people, categories and services; display approval and recurrence.
- Event texts (title, description, location) refuse `<` and `>` before the request, with a French message per field (MAIR-514); a BFF refusal with field details is listed per field.

## Typical workflow

Event dialogs own their draft until the existing operation
confirms the write or the user cancels. A concurrent category read cannot reset
entered fields or clear a refused-write message. Pending controls stay disabled;
after refusal, only an explicit retry submits again. The dedicated dialog-focus
correction (MAIR-318/#208) is postponed with RGAA and is not included in this
functional-only composition. Historical focus evidence does not certify it.
These frontend behaviors do not imply deployed permission/persistence or full
accessibility certification; those require their own acceptance evidence.

1. Load a date range through `/calendar/bootstrap`, including the month in a valid event link.
2. Create or update an event and choose authorized assignees.
3. Inspect approval status and reload the date range after a mutation.

## Role within Mairie360

Associated repositories: [BFF_Calendar](https://github.com/mairie360/BFF_Calendar).

This repository contains the browser interface and its Next.js adapters. The associated BFF supplies business data and coordinates its sources.

## Data and current state

Calendar API supplies event operations. `calendarAccessRepository.ts` accesses PostgreSQL directly for the directory, assignments, some updates and metadata. The `calendar_event_metadata` table, created by the BFF when needed, references `events.id` and stores category, service, location and recurrence. Categories and services include reference lists defined in the helpers.

## Scope and limitations

Operation depends on consistent user identifiers between Core and Calendar and the expected SQL schema. The Docker stack uses the database shared with BFF User; start that stack first. Metadata and direct SQL access remain current BFF responsibilities.

## Developing or operating this module

The [technical guide](technical.md) covers architecture, configuration, routes, session handling, persistence, tests and CI/CD. It describes sources of truth and contract synchronization with associated repositories.


## Shared visual direction — MAIR-547

Approved light option 1: shared tokens and font, accessible navigation, and preserved business layouts. See the [visual QA](../qa/design-qa.md) for evidence, checks, and RGAA limitations.

## V2 screen (epic MAIR-820)

The calendar follows the agreed V2 mockup ([Figma, journeys F1–F9](https://www.figma.com/design/TaP7bHBB2E4uyTEJ5wg6Df/Mairie360-%E2%80%93-Calendars_Web_Service?node-id=19-794)) on `@mairie360/lib-components` 2.

- **Foundation (MAIR-879).** Lib 2.1.0: collapsible teal navigation band, tinted top bar and full-width
  footer owned by the lib frame (the calendar no longer reshapes it), always-light theme. Action results
  float in the lib toasts (`ToastProvider`, bottom right): a success disappears after 5 s, a refused write
  stays until dismissed.
- **Loading and unavailable states (MAIR-911).** The first read and « Réessayer » show
  skeletons in the three panels (calendar, upcoming events, statistics); a period change keeps the grid.
  When the calendar cannot be read, the toolbar stays and the panels show « Calendrier indisponible. »
  (with the error and « Réessayer »), an unavailable alert with « Réessayer » and « Statistiques
  indisponibles. ». The former status bar is gone: write errors stay in the dialogs and the toasts.
- **Page header (MAIR-884).** Subtitle « Planifiez et organisez les activités de la mairie »; actions
  « Actualiser » (rereads the displayed period, disabled while a read runs) then « Créer » (opens « Nouvel
  événement », shown once the data is ready).
- **Calendar card (MAIR-893).** The calendar sits in a card whose header is one line, like the mockup:
  lib Précédent / Suivant (one month, week or day), the displayed period as the card's heading (« Novembre
  2026 », « 9 – 15 novembre 2026 », « Jeudi 12 novembre 2026 », announced when it changes), « Aujourd’hui » as
  an outline button (back to the period holding today), and on the right the view choice as a lib
  `SegmentedControl` (Mois / Semaine / Jour, arrow keys). The URL keeps following `view` and `date`.
- **Shared header.** The page renders the library shell (`AccessibleShell`) directly: the header names the
  signed-in agent and their role from the BFF User session, or, while that session is read or when it cannot be,
  from the current user BFF_Calendar returns with the calendar.
- **Overlapping meetings (MAIR-1123).** In the week view, each group of overlapping meetings shows one of them,
  readable at the full width of the day (title on two lines at most, start time), with a « +N » button (label « N
  autres rendez-vous le …, ouvrir la vue Jour ») that opens the Day view on that date; a lone meeting keeps the
  full width. The Day view lays overlapping meetings side by side.
- **Month grid (MAIR-905).** Clicking a day (or Enter / Space on it) keeps it selected and opens « Nouvel
  événement » on that day, 09:00 – 10:00; clicking a pill still opens its details. Cells follow the mockup:
  Default, Selected, Today (accent border, number on an accent pill) and Outside (days of the adjacent
  months on `surface-raised`, not interactive). Pills take the tone of their category. A day keeps a fixed
  height with its number at the top: a lone event shows its title then its start time, two or three events one
  line each, and past three the first two and « + N » (« Plus d’événements »), which opens the day view.
- **Week view.** Continuous hour lines, today's column tinted, a red line at the current time (refreshed every
  minute), and each event shows its time range (« 14:00 – 15:30 »). Overlapping events keep one readable event
  and « +N » towards the day view, where they sit side by side.
- **Colours and legend (MAIR-1121).** No grey nor neutral event: meeting navy (`secondary` / `on-secondary`),
  activity success, ceremony warning, other purple (`purple-surface` / `purple-text`), in the three views and
  on the `StatusPill`s (lib 2.3 tones `secondary-strong` and `purple`). The legend under the grid follows the
  mockup: « Réunions : » and the three looks of a meeting (below); the categories are named by the statistics
  and the badges of « À venir ».
- **My participation (MAIR-1122).** A meeting follows my answer to its invitation, in the three views: accepted =
  solid navy; pending (MAIR-1262) = `mairie-info-surface` background, 1.5 px dashed `mairie-secondary` border and
  bold `mairie-info-text` text; declined = no background, 1 px `mairie-border` border, `mairie-muted` text and
  struck-through title (the state is also read by screen readers). The details of a meeting I am invited to show the « Ma
  participation » block (state, « Je décline » / « Je participe »); an answer gives the « Réponse envoyée » toast
  and the pill changes at once, a refusal gives an error toast and keeps the previous state. The legend shows the
  three looks.
- **Right column (MAIR-918).** « À venir » comes first: the next three occurrences from now (recurrences
  included, an event of today stays until its end time), each row with its title, category pill, day
  (« Aujourd’hui », « Demain », « ven. 20 nov. ») and hours, and participants; a row opens the event details.
  Then « Statistiques »: « N événements en <mois> » for the displayed month and one metric card per API
  category (Réunions, Animations, Cérémonies, Autres), each with the icon of its type on a chip in the
  Calendar module colour, recomputed when the month changes. They count the whole displayed month in every view
  (MAIR-1421 F42): every view reads the month grid of its date (MAIR-1380). The participants of « À venir » are avatars
  (three at most, then « +n »).
- **« À venir » and the displayed period (MAIR-1506).** The list always starts today, whatever month, week or day is
  displayed, and looks 365 days ahead, today included (`page/use-upcoming-events.ts`). The displayed month that holds
  today is enough when it gives three events; otherwise the page reads `GET /calendar/period` once from today to the
  end of the horizon and keeps it, so navigating and filtering read nothing more. A created, edited, deleted,
  approved or answered event changes the list at once; « Actualiser » and coming back to the tab read it again, and an
  answer older than a write is dropped. With one or two events within the horizon only those are listed, with none the
  panel says « Aucun événement prévu. ». A refused read only makes « À venir » unavailable, with « Réessayer ».
- **First display (MAIR-1471).** « À venir » shows its skeleton in the page the server sends and lists the events once
  the browser has taken over: which events come next depends on the clock, and the server's is not the browser's.
- **Event details (MAIR-929).** The dialog is titled with the event; under the title the category pill
  (and « En attente » / « Refusé » when relevant, « Privé » for a private event) and the description; then five
  facts with icons: Date with the recurrence (« Jeudi 12 novembre 2026 · chaque mois »), Horaire, Lieu,
  Participants, Visibilité. The training
  link and the approve / reject actions of pending events follow. Footer: « Supprimer » on the left,
  « Fermer » and « Modifier » on the right, each only when allowed. Saving and refusals no longer show in the
  title: the dialog is busy while saving and the outcome goes to the toasts.
- **Deletion (MAIR-931).** « Supprimer » opens a danger confirmation (« Supprimer cet événement ? », « « <titre> »
  sera retiré du calendrier[, avec toutes ses répétitions]. Cette action est définitive. »). « Annuler », ✕ or
  Escape return to the details with focus on « Supprimer »; « Confirmer la suppression » loads during the call.
  Success closes every dialog and toasts « Événement supprimé »; a refusal returns to the details and toasts
  « Suppression impossible — <raison> ».
- **Event form (MAIR-926).** « Nouvel événement » and « Modifier l’événement » have no subtitle and save with
  « Enregistrer », which loads during the call (no double submit). Fields: Titre*, Description, Date de début* +
  Date de fin, Heure de début + Heure de fin, Catégorie + Récurrence (recurrence details below), Lieu,
  Participants (« Les participants reçoivent l’événement dans leur calendrier. »), Visibilité. Errors show under their field
  (« Donnez un titre à l’événement. », « La date de fin doit suivre la date de début. », « L’heure de fin doit
  suivre l’heure de début. ») and the first one takes the focus. A refusal shows « Impossible d’enregistrer » at
  the top of the dialog, keeps the entries and toasts the error; success closes the dialog, moves the calendar to
  the event date and toasts « Événement créé » / « Événement modifié ».
- **Form fields (MAIR-1256, lib 2.9.0).** The dates use the lib `DatePicker` (« jeudi 12 novembre 2026 », calendar
  with shortcuts, clear button; « Date de début » marked required); picking a start fills an empty or earlier end
  with the same day. The hours use the lib `TimeField` (« 09:00 », clock icon, 15-minute step). Placeholders
  follow the artifact: « Ordre du jour, informations pratiques… », « Salle du conseil », « Ajouter un
  participant… ». The two « Visibilité » cards share the row equally.
- **Visibility.** The form ends with « Visibilité », two radio cards (lib `RadioGroup`, `card` variant): « Public »
  (« Visible par tous les agents », the default of a new event) and « Privé » (« Visible seulement par vous et les
  invités »). Editing starts from the event's value and every save sends `visibility`; an event read without it is
  shown as public and its update omits the field, so BFF_Calendar keeps the stored value. The details show
  « Public · visible par tous les agents » or « Privé · visible seulement par vous et les invités » (globe or lock
  icon), and a private event gets a small lock before its title in the month, week and day views and in « À venir »,
  read « (privé) » by screen readers. Who may read a private event (its creator and its participants) is the BFF's
  decision: anyone else gets a 403.
- **Search (MAIR-935).** The top-bar « Rechercher » filters on every keystroke, ignoring case and
  accents, on the title and the location: in the month, week and day views the events that do not match fade to
  30 % and stay clickable (no match fades everything, no dedicated message); clearing it (✕, or Escape once the
  result list is closed) shows every event again. The query survives period and view changes.
- **Global search (MAIR-1230).** The same field also searches every module (agents, projects and tasks, events,
  conversations and messages, courses) through the same-origin `GET /search`, forwarded to BFF_Calendar: from
  2 characters and after a 250 ms pause, a list under the field shows the results grouped by module, the modules
  that did not answer, and first « Rechercher « … » dans Calendrier », which keeps the calendar filter above. A
  result opens its module; an event opens this page on `?date=<YYYY-MM-DD>&event=<id>`, the period of that day
  with the day selected and the event details open (the same link the dashboard uses). An
  invalid date shows the current month.
- **Linked event (MAIR-1513).** The bell, the search, the dashboard and the messages all use this link. When the
  loaded period does not hold the event, it is read once by id. Found: its details open and the calendar moves to
  its real date (it may have been moved since). Deleted or no longer readable (404 / 403): the day stays and a toast,
  announced by screen readers, says « Cet événement n’existe plus ou ne vous est plus accessible. ». Any other
  failure is an ordinary error toast. The link is used once: `event` then leaves the address, and an answer that
  arrives after the agent went elsewhere is ignored.
- **Filters.** Under the toolbar, « Du » / « Au » (each optional), « Type » (several categories, with their
  colour dots) and « Service » (« Tous les services » first) hide the events that do not match, in every view;
  the search still dims inside what is left. An event without service only shows while no service is chosen. A
  recurring event keeps only its occurrences overlapping the date range; a range outside the displayed period
  moves the calendar to it (the period is read from the BFF as on any navigation). Active filters appear as
  removable tags with « Effacer les filtres » and « N événements sur M dans la période »; when none is left the
  grid gives way to « Aucun événement ne correspond aux filtres ». « À venir » follows the filters, the
  statistics do not. Filters live in the URL (`from`, `to`, `type`, `service`), so a reload or a shared link
  keeps them. On small screens they move to a « Filtres » drawer. Filtering is done by the front only.
- **Alignment on the validated artifact (MAIR-1380).** The page reads the whole month grid of the displayed date
  (`GET /calendar/bootstrap` from the Monday before the 1st to the Sunday after the last day), whatever the view:
  switching to Semaine or Jour inside that month reads nothing, and « Statistiques » stays the same in the three
  views. Month: cells of 104 px with an 8 px radius, two events per day at most then
  « +N autre(s) » (opens the day view), day names left aligned in 12 px; a pending meeting has a dashed navy border
  on the info surface, a declined one a thin grey border and muted text. Week and Day: one scrolling grid
  (07:00 – 21:00, 48 px per hour, 640 px high, sticky head) opened at 08:00, the day number on a round button
  (accent when today), the current-time line with its red dot. The card has a 12 px radius, no shadow, the
  toolbar as its head; the right column is 340 px. Unavailable: « Le calendrier est temporairement
  indisponible. » / « Le service ne répond pas. Vos événements restent enregistrés. » without the filters,
  « Service temporairement indisponible » in « À venir », « Statistiques indisponibles » in the statistics
  (subtitle « Chiffres du mois »). Loading: the route keeps the title and « Actualiser », the grid is a month
  skeleton. Details: each fact has a visible label and an icon chip, the participants their avatars, « Ma
  participation » shows the answer as a pill and only the buttons that change it. The end date of a new event is
  required and starts on the start day.
