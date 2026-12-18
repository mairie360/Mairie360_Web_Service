# Messaging section (`/messagerie`)

Functional notes of the messaging, carried over from the messaging front. In the single front:

- the section is served on `/messagerie` (links to a conversation are `/messagerie?conversation=<id>`, a search
  result adds `&message=<id>`, another section opens it with `?context=project-<n>`);
- the shell is the one of the root layout: the section only hands it the unread total (counter of « Messagerie »),
  the mention alerts of the header bell and its sign-out, and asks for the full-height layout (`mainLayout="fill"`);
- the agent of the messaging is read on `GET /messaging/me` (`GET /me` of the single BFF is the Core session);
- every operation goes through the shared contract proxy, `/business-references` included (no explicit route);
- the WebSocket `/ws` is relayed to the single BFF by the Node server around Next (`server.cjs`).

Where this note says « BFF Message » or `MESSAGE_FRONT_URL`, read the single BFF and `MAIRIE360_FRONT_URL`.

## Active-module navigation

Desktop and mobile menus omit the archived E-mails and Files modules, matching
the local presentation. The remaining module order and administrator visibility
are unchanged; Settings remains available through the shared AppShell.
Attachments and business documents inside active modules are not removed.

## One account destination

Profile access now opens **Settings**. Existing `/profile` bookmarks and subpaths
redirect to the configured Settings frontend for authenticated visitors. The
sidebar keeps Settings without a duplicate Profile entry. If Settings is not
configured correctly, those bookmarks return an uncached 503; no demo identity
or simulated save is shown.

[Technical documentation](technical.md) · [Français](../fr/module.md) · [README](../../README.md)

Provide the instant-messaging interface with conversations, contacts and links to business objects. Calls go through BFF Message.

## Audience and value

Staff exchanging messages with colleagues or work groups.

Business domain: Instant messaging.

## Available capabilities

Default presentation uses the local reference's 17px root size and system font.
The font rule takes precedence over the library's body default independently
of production CSS chunk ordering.
The shared header scales with its existing rem sizing; small-text tokens are not
overridden. Conversations and messages retain independent scroll areas on desktop.
On narrower screens, the conversation-list toggle keeps one full-height pane
visible at a time and preserves the unsent draft when switching panes.

The message panel uses the reference's full available width without a desktop
maximum-width cap. Outer spacing is 20px from 768px upward and 10px below that
breakpoint; the panel keeps the reference two-layer card shadow. The stack does
not clip that outer shadow; viewport and message-content clipping remain in
their own containers. From 1024px the conversation column is 300px, as in the
reference. Below that width the full-height pane switch is retained. These frontend
styles preserve bounded scrolling, pane switching and always reachable composer
controls; they do not add simulated notifications, identity or business data.

- Conversation list, active messages and contact search, with refresh while the tab is visible.
- Direct messages, conversation replies, group creation and deletion.
- Messages of one author written the same day, at most 10 minutes apart, form a block: avatar, name and time once.
- A new message is followed only when the thread is already at its end; otherwise the position is kept and the
  unread pill appears. Your own send always goes to the end.
- The text field empties on send and keeps the focus; a refused or failed send gives the text back.
- Opening a thread shows no loading banner; the wait is still announced to screen readers.

Initial pending or refused bootstrap is not an empty conversation list. Write
controls become available only after confirmation; an explicit, single-flight
Retry preserves an allowed deep link and bootstrap contacts when the contacts
read is refused. New message/group controls become available after recovery.

New message to a contact (MAIR-204): when a direct conversation with that contact
already exists (`kind: 'direct'` with the contact's `contactId`), the message is
posted into it (`POST /conversations/{id}/messages`) and that conversation opens;
only a contact without one gets a new chat from `POST /direct-messages`. A refused
send keeps the draft and never falls back to creating another chat.
The dedicated dialog-focus correction (MAIR-318, #212) is postponed with RGAA;
it is not included in this functional-only composition.

A confirmed deletion or disappearance immediately reads the replacement thread,
including the first arrival in an empty list. Visible reception runs every two
seconds, skipping pending reads, selection and mutations. Confirmed unread counts
stay authoritative; stale replies cannot overwrite newer selections or writes.
Refused reads retain known data and expose recovery, not simulated success.

An unseen thread is not treated as empty while its messages are loading or refused.
The requested conversation is named in the pending/unavailable status, with its
composer disabled until a matching successful read. Confirmed empty responses
retain the ordinary empty-message label and enable writing. Already known history
and unsent drafts remain mounted through refresh failures; this does not isolate
per-conversation drafts or persist them across navigation. A captured callback
cannot send to an older or unconfirmed selection. Retry uses the existing thread
selection or the next allowed refresh, without replaying a write.

Selecting a thread after session expiry starts the existing protected-page
navigation immediately, without waiting for reception polling. A genuine 401
clears the rejected cookie through the existing local logout; an opaque redirect
reloads without inventing a destination. Refusals 403/503 do not log out. This
does not replay a send or promise durable draft recovery after authentication.

Opening a `?conversation=` deep link uses the same session recovery before
mounting an unrelated bootstrap thread. A visible, current 401 or opaque redirect
recovers immediately; hidden or disposed responses cannot navigate. A 403/503
keeps the actual bootstrap and reports the inaccessible target without logging out.

Deletion keeps the known conversation and messages until the published response
confirms `deleted: true`. If an ID is returned, it must match the requested
conversation. A missing/invalid acknowledgement or refusal displays an error
and leaves retry available. Only one deletion may be pending; a visible status
replaces the delete action until completion. A different thread selected while
deleting remains selected and may finish loading after the deletion completes.
This frontend guard does not add server persistence or change the BFF contract.

Group creation keeps its name, optional description and selected members until
the service confirms success. While pending, form and close controls are disabled
to prevent duplicate creation. A refusal preserves the form for retry and displays
an error; only the server-created conversation is added to the list.
- Conversation and message timestamps displayed in French (day/month and hour:minute), using the browser timezone. Missing or unrecognized values are preserved without invented dates; message content is unchanged.
- Load project, task and event references, refreshing suggestions when returning to the visible tab. Temporary failures retain the last successful list; an access refusal clears it.
- Message about a project: the project page of the Projects front links to `/?context=project-<n>`. The page reads the project title from BFF_Message (`GET /link-suggestions`, the objects the agent may read; never from the URL), shows the « Message contextuel » bar (« Ouvrir », « Retirer ») and opens « Nouveau message » with « Message lié au projet « <titre> » ». Closing the modal lets the agent write in an existing conversation instead. The project is sent as the business link (`links`) of the first message, on `POST /direct-messages` or on the conversation, then the bar goes away; « Retirer » drops it before (toast « Contexte retiré »). A project the agent may not read, or a failed read, opens the page without a context with the toast « Le projet lié n’est pas accessible ».
- Writing a message: a multi-line field, Enter sends, Shift + Enter starts a new line.
- Narrow screen: the section opens on the conversation list, or on the thread when the address names a conversation (`?conversation=`); a hidden thread is never marked as read.
- First load refused: « Messagerie indisponible » and « Réessayer »; the BFF's technical message is not shown.
- Global search (shared header): the header field of the lib shell searches every module through BFF_Message `GET /search` (same-origin, relayed by the contract proxy with the session; `createBffSearchSource` of the lib) and lists the results by module (« Agents », « Projets », « Calendrier », « Messagerie », « E-learning »), with the modules that did not answer. A result opens its module's page. A messaging result links to `/?conversation=<n>` (conversation) or `/?conversation=<n>&message=<m>` (message): the numbers become the page's public ids (`conversation-<n>`, `message-<m>`), the conversation opens like any `?conversation=` link, then the thread scrolls to the message and highlights it for a moment, as a result of « Rechercher dans la conversation » does. A message that is not in the loaded page of the thread (older messages) leaves the conversation open at its usual place; an unknown or forbidden conversation shows « La conversation demandée est introuvable ou inaccessible. ». The `message` parameter is dropped once used and when the agent picks another conversation.

Attachments: « Joindre un fichier » adds files to the draft (at most 10, 25 MB each:
PDF, images, office documents, text, CSV, ZIP; anything else is refused in French
before any network call). On send, each file is signed by the BFF for the
conversation (`POST /conversations/{id}/attachments`), sent by the browser to the
object storage (presigned `PUT`, without the session cookie), then the message names
the files in `attachmentIds`; a message may carry only files. A failed transfer sends
no message. A file of a message is downloaded through
`GET /conversations/{id}/attachments/{attachmentId}` (a short-lived URL, read without
the cookie) and saved under its name; only members can. Mentions offer contacts and group
conversations; only user mentions are transmitted to the BFF, group mentions stay
highlighted in the text. A BFF refusal of a send, a direct message or a group
creation is explained in French per refused field (markup `<` `>`, length,
unknown recipient or member); other refusals keep the BFF message.

## Typical workflow

### Polling session recovery — MAIR-409 / issue #215

Synchronization reads use manual redirects. An opaque browser redirect reopens
the same protected page; the existing guard determines Login and the return path.
A 401 uses the existing frontend logout-and-reload flow once, avoiding repeated
polls with a rejected but apparently unexpired cookie. A 403, network failure or
503 keeps known messages and the draft, allowing later reads to recover. Obsolete
or hidden responses do not start navigation. No API/BFF, middleware, proxy or
authentication route is changed; server-side revocation is not provided by this
consumer fix. Unsent drafts are not durable across a full page navigation.

The candidate has native desktop before/after evidence with the unchanged guard
and logout handler, a disposable cookie and a labelled QA Login landing. The
deployed Login/authentication flow is not certified. The attempted 390×844
override remained actually 1280×720, so this session slice has no mobile proof.
Integration and applicable green CI remain required before issue #215 is closed.

1. Load `/messaging/bootstrap` and select a conversation.
2. Find a contact or business reference, then send a message.
3. Inspect messages returned by the BFF; the list and active thread sync when the tab resumes and every two seconds while it stays visible.

## Role within Mairie360

Associated repositories: [BFF_Message](https://github.com/mairie360/BFF_Message).

This repository contains the browser interface and its Next.js adapters. The associated BFF supplies business data and coordinates its sources.

## Data and current state

Conversations and messages use Message API. Contacts are read directly from the SQL `users` table, including the current user (token `sub` identifier). Business references are aggregated from BFF Project and BFF Calendar. Local profile edits, attachment metadata and the read acknowledgement do not provide complete persistence.

## Scope and limitations

The Messages consumer restores the preserved reference sidebar shadow and 44px
minimum navigation-button height using scoped CSS, without copying navigation
or changing the published AppShell. Inside the mobile drawer, the sidebar stays
below its published Close button instead of inheriting the desktop stacking level.
The mobile full-height list/thread switch
intentionally adds a 48px control row instead of restoring the old stacked list.
Reference-source QA uses the available Next16/UI runtime, not a certification of
the original installation. Fake version, identity and notification data are not
restored. Header-shadow layering and global shell parity remain separate checks.

The 4 October 390×844 native evidence belongs to the historical mixed candidate,
including its dialog-focus correction; it does not certify this functional-only
composition. See README for revision-specific checks and limits. Recipient draft
isolation remains the separate library #407 defect, reproduced without sending.
GET-only recipes do not certify writes, deployed persistence or authorization.

The installed 0.4.0 contract and isolated fixtures do not prove durable binary
storage, persistent read acknowledgement or deployed permissions. Current upstream
read acknowledgement is refused; the frontend does not call it or invent a zero
counter. Downloads/business links (#176), persistent acknowledgement (#149/#144)
and composer-recipient draft isolation (lib-components #407) remain separate open
acceptance. Local candidate tests do not prove green applicable CI, integration
into main, exact refreshed local delivery, full-route RGAA or a complete image.

## Developing or operating this module

The [technical guide](technical.md) covers architecture, configuration, routes, session handling, persistence, tests and CI/CD. It describes sources of truth and contract synchronization with associated repositories.
### Send confirmation — MAIR-370

An incomplete or unrelated successful receipt retains the draft and previews. The next activation reads the thread instead of repeating the send or upload. Only the original server message ID in the requested thread confirms that send. A changed draft remains available and requires another explicit activation to send. A missing receipt ID remains unconfirmed and needs investigation of the service response. Drafts are not durable across reloads.


## Shared visual direction — MAIR-547

Approved light option 1: shared tokens and font, accessible navigation, and preserved business layouts. See the [visual QA](../qa/design-qa.md) for evidence, checks, and RGAA limitations.

## V2 screen (epic MAIR-821)

Messaging follows the agreed V2 mockup ([Figma, journeys F1–F9](https://www.figma.com/design/aZKHSHhAj0NQnutKdS82jk/?node-id=18-902)) on `@mairie360/lib-components` 2.

- **Frame (MAIR-838).** Lib 2: the collapsible navigation band, top bar, typography and the
  full-height main area (`mainLayout="fill"`: no page scroll, 20 px / 24 px padding) come from the lib
  frame; `app-shell.css` keeps only the messaging module geometry. The theme is always light.
- **Shell (MAIR-844).** The navigation band shows the lib logo and the commune name (`COMMUNE_NAME`),
  « Messagerie » is active with the unread total as its badge (« 9+ » beyond 9 since MAIR-1156), and the footer shows the
  version (`APP_VERSION`) and the legal notice / privacy policy pages of the Login front.
- **Start states (MAIR-847).** Loading and unavailable messaging use the lib `Card`, `ErrorAlert`
  (the refused start), `Skeleton` and `RetryButton` (« Chargement en cours… », disabled while loading).
- **Errors and statuses (MAIR-854).** A refused action is a closable lib `ErrorAlert`, a refused
  synchronisation a lasting one (the next read clears it); « Suppression de la conversation en cours… » and
  the thread opening text are info `Alert`s. Texts and `alert` / `status` announcements are unchanged.
- **Reception (MAIR-860).** The automatic reception state is a lib `StatusPill` (active: success,
  refreshing: info, connecting: neutral, delayed: warning); « Réessayer la réception » is a lib `Button`
  (44 px target) shown only while delayed.
- **Confirmations (MAIR-865).** « Message direct créé. », « Groupe … créé. » and the other action
  confirmations float in a lib toast bottom right, above the footer, without moving the module (5 s, no
  title, closable with the mouse or the keyboard).
- **Empty states (MAIR-870).** « Sélectionnez une conversation » (empty header, large semibold), « Aucune
  conversation trouvée. » (local search without result), « Aucun contact trouvé. » and the thread placeholders
  are lib `Text` (muted), no hand-styled paragraph; the thread keeps a ready-made `DataState` as is.
- **Composer icons (MAIR-872).** Attach, mention, business reference, emoji, send, attachment chips and
  mention suggestions render their lucide glyph through the lib `Icon` (`s`, 16 px token, current text colour);
  buttons keep their accessible names.
- **Dialogs (MAIR-878).** « Nouveau message » and « Créer un groupe » are small lib `Modal`s (480 px). The primary
  button (lib `SendButton` / `CreateButton` with its icon) stays disabled until the form is complete (recipient +
  message; group name + one member). A refusal shows as an `ErrorAlert` above the form, the dialog stays open and
  keeps the input; Escape, the backdrop and « Annuler » do nothing while the request is pending.
- **Page base (MAIR-1156).** Lib 2.3.0 page base: no footer (`showFooter={false}`), the module is the white
  bordered card (12 px radius, `--mairie-radius-l`) of the main area, and the only page title is the « Messagerie »
  `h1` of the list. « Messagerie » is active in the navigation with the unread total in the lib `Counter`, « 9+ »
  beyond 9; Administration stays role-gated.
- **Conversation list (MAIR-1157).** The list is titled « Messagerie » with a single « + » (lib `IconButton`, lib
  `ToolTip` « Nouvelle conversation ») opening a lib `DropdownMenu`: « Nouveau message » and « Créer un groupe » open
  the existing dialogs. The menu is announced as a menu, opens with Entrée / Espace / ↓, moves with ↑ ↓ Début Fin,
  closes on Échap, Tab or an outside click and gives the focus back to the « + » (`use-menu-keyboard.ts`, shared with
  the header menu). « Rechercher une conversation » is the lib `SearchField` filtering as the agent types (name,
  group, service); without result, « Aucune conversation trouvée. ». Each line shows the lib `Avatar` (photo or
  initials, colour derived from the name; a group shows the « users » icon on a raised disc, MAIR-1253) with its presence dot, then the full name, the service
  (« Groupe · N membres » for a group) and the preview, each on one line, and on the right the time (today) or the day
  (« Hier », « 28 oct. ») above the unread lib `Counter` (« 9+ »), spoken as « N messages non lus ». The list column is
  320 px wide and the card fills the height of the page.
- **Thread and composer (artifact).** A day separator (« Aujourd’hui », « Hier », « 28 oct. ») opens each day; a
  received message shows the author's avatar on the left and their name before the time (mine: the time only). The
  header of a group shows « Groupe · N membres » and the member count (from the conversation, or
  the member list once read) with the avatars of the members; before the list is read only authors who are still
  members (`memberIds`) are shown, never a former member. « Hier » counts calendar days of the instance zone. The composer field reads « Écrire un message à <nom>… (@ pour
  mentionner, # pour lier un élément) », the bar below holds file / mention (`user-round`) / link (`link`) / emoji
  then the lib `SendButton` « Envoyer ». The header shows the agent of the bootstrap (name and role) from the first
  render.
- **Explicit icons (MAIR-1158).** Every icon goes through the lib `Icon` (lib 2.3 `icons` for the Messagerie
  glyphs). Composer: « Joindre un fichier » `file-up`, « Mentionner une personne » `user-round`, « Lier un élément »
  `link`, « Insérer un emoji » `smile-plus`, each a lib `IconButton` with its `ToolTip`, then « Envoyer » (lib `SendButton`). Header:
  « Appeler » `phone` and « Lancer une visio » `video` are shown unavailable (`aria-disabled`, still focusable,
  tooltip « … · bientôt disponible »), « Rechercher dans la conversation » `text-search` only when wired, « Plus
  d'actions » `more-horizontal`. Menus: `check-check`, `trash`, `message-square-plus`, `users`. Linked elements:
  project `folder-kanban`, task `list-checks`, folder `folder-open`, event `calendar`, service `building-2`.
- **My bubbles (MAIR-1159).** My messages use the lib 2.3 tokens `--mairie-message-own-background` (#efebe2),
  `--mairie-message-own-on` (#383f51, contrast 8.8:1) and `--mairie-message-own-border` (#d6d0c3), their links and
  attachments too; received bubbles keep the white surface and `--mairie-border`. The time sits above the bubble,
  right-aligned for my messages.
- **Unread messages (MAIR-1160).** The « N notifications non lues » banner is gone (« Marquer comme lus » stays in
  « Plus d'actions »). A conversation opens on its first unread message, after the lib `Divider` « Nouveaux
  messages » (`NewMessagesSeparator`); the unread ones are the last `unreadCount` messages written by others. The
  neutral `UnreadMessagesPill` (lib `Button`, sticky at the bottom of the thread, polite live region) says « N
  nouveaux messages » and counts down as they come into view; a click scrolls smoothly to the last message (instant
  under `prefers-reduced-motion`). Reaching the end by the agent (wheel, touch, keyboard, pointer, pill) hides the pill
  and marks the conversation read; a thread that does not scroll is read when opened; the opening placement and other
  programmatic scrolls never read. The list and navigation counters both follow the refreshed conversation.
- **Delayed reception (MAIR-1161).** « Réception automatique active » and the other reception pills are gone: nothing
  is shown while the reception works. Once the real-time connection is lost, `MessagesReceptionDelayed` shows a small
  lib warning `Alert` « Réception des messages retardée » above the module, announced by its polite live region without
  taking the focus, with « Réessayer la réception ». The connection is a WebSocket: the banner appears
  once it is given up (5 failed attempts, or this tab was evicted by a 6th one of the same agent), while the messages
  keep being reloaded every 2 s. On reconnection the module reads the missed messages again, then the banner goes away.
- **Send status (MAIR-1162).** `MessageSendStatus` under my bubbles: « Envoyé » (check) under my last confirmed
  message, « Envoi… » (loader-circle turning only without `prefers-reduced-motion`, dimmed bubble) while the send is
  confirmed, « Non envoyé · Réessayer l'envoi » (circle-alert, lib link `Button` with refresh-cw, dashed error border)
  after a failure. Each change is spoken by a polite live region of the thread. A retry sends the same message once
  (one attempt per conversation; a composer send of a message the bubble already delivered writes nothing); the
  composer keeps its draft until a send is confirmed (MAIR-370) and releases it when the bubble delivered it unchanged.
  Only the thread scrolls: the composer keeps its height.
- **« Plus d'actions » (MAIR-1163).** The header menu is a lib `DropdownMenu` (keyboard: Entrée / Espace / ↓ to open,
  ↑ ↓ Début Fin, Échap and outside click to close, focus back on the button). Direct: « Marquer les messages comme
  lus », « Rechercher dans la conversation », « Créer un groupe avec <personne> » (opens « Créer un groupe » with the
  person preselected); group: « Marquer comme lus », « Rechercher dans la conversation », « Gérer les membres »; then
  « Supprimer la conversation » (danger, separated). Search and members only appear once wired (MAIR-1164, MAIR-1165).
  « Marquer comme lus » acknowledges up to the last message, so the list and navigation counters reach zero. The
  deletion is confirmed in the lib `ConfirmModal` (danger), then the toast « Conversation supprimée. »; a failure is the
  danger `ErrorAlert` above the module.
- **Search in the conversation (MAIR-1164).** « Rechercher dans la conversation » (header button or « Plus
  d'actions ») opens a lib `Drawer` (size m, focus kept inside, given back to the button on close): a search field,
  fixed lib `Tabs` « Messages · Fichiers · Personnes » with their counters, and the results scrolling below them
  (`GET /conversations/{id}/search`, the three tabs searched together 300 ms after the last key, older requests
  cancelled). The matches the BFF located are highlighted in each excerpt; « Afficher plus de résultats » loads the
  next page. Choosing a message closes the panel, scrolls the thread smoothly to it (instantly under reduced motion)
  and highlights it for two seconds; « Écrire » of a person opens the direct conversation with them, or « Nouveau
  message » to them. Loading, error (with « Réessayer ») and no result are lib `DataState`s. The files tab stays empty
  until the BFF searches the files.
- **Group members (MAIR-1165).** The header of a group shows a lib `AvatarGroup` « N membres, gérer les membres »
  (also « Gérer les membres » in « Plus d'actions »), which opens the lib `Drawer` « Membres du groupe »
  (`GET /conversations/{id}/members`, read when the panel opens and again when the size of the group changes). Every
  member is listed with their service and the « Administrateur » badge (lib `Tag`); the administrator of the group
  (`canManage`) also gets « Ajouter des membres » (search the directory, tick with lib `Checkbox`, validate) and
  « Retirer » per member; these actions are hidden from a plain member. Everyone may « Quitter le groupe » after a lib
  `ConfirmModal`: the conversation leaves the list and a toast confirms it. A refused action is a lib `ErrorAlert`
  inside the panel, the selection kept. Each change adds the system note the BFF returns to the thread, centred
  (« Vous avez ajouté Sophie Leroy au groupe. », « Paul Martin vous a retiré du groupe. »…), and the new size of the
  group to the list; a system note is never unread nor « Envoyé ».
- **Mentions and links (MAIR-1166).** Typing `@` (or the « Mentionner une personne » button) opens
  `MentionSuggestions` under the sections « Tout le monde », « Groupes et services » and « Personnes »
  (`GET /conversations/{id}/mention-suggestions`); `#` (« Lier un élément ») lists the projects, events and tasks the
  agent may read, with their kind icon and detail (`GET /link-suggestions`). The text field is a combobox and the
  list a listbox: ↑ ↓ move, Entrée / Tab choose, Échap closes, and the list disappears when nothing matches any more;
  Entrée sends when no list is open. A chosen tag is frozen (followed by a space, what is typed next is plain text);
  a chosen `#` title, although it may hold spaces, closes the list too, so Entrée then sends (MAIR-1421).
  The send carries `mentionIds`, `mentionEveryone`, `groupMentionIds` and `links`. In the bubbles the tags are
  emphasised in the accent colour, and a linked element is a lib `Link` that opens its page in this front
  (MAIR-1421 F52, `lib/business-links.ts`): a project `/projets?project=<id>`, a task or an event the route of its
  section built from the query of the `url` the BFF gives (`?project=&task=`, `?date=&event=`), whatever front host it
  names; a task or an event without `url` stays emphasised text (its project or day is unknown). A person's tag is an underlined button that opens their card (name, department, presence, « (vous) » for the
  agent themself); its « Écrire » opens the direct conversation with them, or « Nouveau message » to them when there
  is none yet. `@tout le monde` and groups are not clickable, so not underlined.
- **Mention alerts.** When a colleague mentions the agent (by name, `@everyone` or a group), the header bell counts
  it (« Notifications, 1 non lues ») and its panel (lib `NotificationCenter`) lists « Mention dans « <conversation> » »
  with « <personne> vous a mentionné(e). » (the author, read once from the conversation; « Un message vous
  mentionne. » until then or if that read fails).
  « Ouvrir » opens that conversation in the page (`?conversation=<id>`, no reload) and marks the alert read, like
  opening the conversation from the list or « Marquer comme lu ». A mention gives one alert, even though it arrives
  with the message signal; none is made for the conversation the agent is reading. The alerts live in the page's
  memory of the signed-in account: another account signing in forgets them. The socket only lives on this page, so
  when it opens the mentions sent meanwhile are recovered (MAIR-1421 F51): the unread messages of the five latest
  conversations with unread messages (not the open one) are read once, and those naming the agent or « tout le
  monde » become alerts, dated by their message. A group mention is not recovered (the page does not know the agent's
  groups); nothing is stored in the browser.
- **Message actions and reply (MAIR-1167).** Hovering a bubble, giving it the keyboard focus (each bubble with actions
  is focusable) or a long press on a touch screen shows `MessageActionsToolbar` (lib `IconButton`s with their
  `ToolTip`): « Réagir », « Répondre », and on my messages « Modifier » and « Supprimer ». « Répondre » shows
  `ReplyBar` above the text field (author, excerpt, « Annuler la réponse ») and moves the focus there; the send
  carries `replyTo` and the bar goes once the message is confirmed. A reply shows `MessageQuote` above its bubble
  (author and excerpt from `quoted`); a click scrolls smoothly to the original and highlights it. The quote of a
  deleted message reads « Message supprimé », and only then: when `quoted.deleted` is true or the deletion was seen
  in the thread. A reply without `quoted` quotes the loaded message it answers (« Message cité » when it is not
  loaded). The toolbar is overlaid on the top corner of the bubble: it never pushes the next messages and its
  tooltips open above it, not over the text.
- **Edit a message (MAIR-1168).** « Modifier » (toolbar, my messages only) replaces the bubble with
  `MessageEditBox`: a lib `TextArea` with the same `@` / `#` buttons and suggestions as the composer (the tags of the
  message stay tags), the help « Échap pour annuler · Entrée pour enregistrer », Annuler and Enregistrer (disabled
  while the text is empty or unchanged). The save (`PATCH /conversations/{id}/messages/{messageId}`, every tag field
  sent so that a removed tag goes) replaces the message; its time is then followed by « · modifié ». A refusal is a
  lib `ErrorAlert` under the box, the text kept.
- **Delete a message (MAIR-1169).** « Supprimer » (toolbar, my messages only) opens the lib `ConfirmModal` (danger)
  « Supprimer le message ? » / « Le message sera remplacé par « Message supprimé » pour tous les participants. ».
  Once confirmed (`DELETE /conversations/{id}/messages/{messageId}`), `DeletedMessage` (ban icon, muted italics)
  replaces the bubble, its tags, quote and reactions; no action is offered on it any more, and the preview of the list
  reads « Message supprimé » when it was the last message. A failure is a danger `ErrorAlert` above the thread, the
  message kept.
- **Reactions (MAIR-1170).** « Réagir » (toolbar) opens `ReactionPicker` (👍 ❤️ 😂 🎉 👀 🙏 ✅, lib `Button`s that take
  the focus, ← → to move, Échap to close). `MessageReactions` shows one pill per emoji under the bubble: a toggle
  button (`aria-pressed`, « 👍 3, dont vous »), mine highlighted, the names of the agents in its lib `ToolTip`, and
  « Ajouter une réaction ». A click adds or removes my reaction (`POST` / `DELETE
  /conversations/{id}/messages/{messageId}/reactions`); the reactions the BFF returns replace those of the message.
  The other participants see them on the next refresh triggered by the `message_reacted` stream event. A failure is
  the danger `ErrorAlert` above the thread.
- **Empty states (MAIR-1171).** One illustrated visual per screen, from the lib 2.3 `DataState`: without any
  conversation, the list only says « Aucune conversation pour l'instant. » and the thread shows « Commencez à
  échanger » (size m, illustrated); with conversations but none selected, « Sélectionnez une conversation » (size m);
  a conversation without message (a group just created) shows « Aucun message pour l'instant » (size s, icon), centred.
  A search without result keeps « Aucune conversation trouvée. ».

## Alignment on the « Front unique Mairie360 » artifact (MAIR-1381)

The artifact is the visual reference of the section; these points supersede the older descriptions above.

- **Backgrounds.** The column of the conversations has no background of its own (the white of the card), its title
  and search sit in a head ruled off from the list (14 px padding, 8 px around the lines, 2 px between them); the
  thread lies on the page background (`--mairie-background`, 18 × 20 px padding, 14 px between messages) so that the
  received bubbles stand out in white. The thread header has neither background nor shadow, 64 px high, the avatar of
  the list size. The card keeps the shared `--mairie-shadow`.
- **Messages.** A bubble holds the text alone: 12 px radius, 10 × 14 px padding, no shadow, a row at most
  min(620 px, 86 %) of the thread. Under it, in its column (4 px apart): the reactions, the linked items, the files.
  A linked item is a white 26 px chip « Tâche · <titre> » with the « open » arrow; a file is a white card of 340 px at
  most (file icon by extension in a tinted chip, name cut with an ellipsis, size muted) with its own « Télécharger
  <fichier> » button. Reactions are white rounded pills; « Ajouter une réaction » only shows on the hover or focus of
  the message. « ✓ Envoyé » only follows a send of the page, for 2.6 s (`SENT_STATUS_MS`), never an old message.
- **Unread.** The jump pill reads « N messages non lus » (white, rounded, green text, pop shadow).
- **Days.** The list and the day separators name the weekday within the last week (« Lun. »), then the date.
- **States.** Loading (the route boundary and the client state) and « Messagerie indisponible » are one card filling
  the section, content centred; the refusal reason of the BFF stays a discreet alert line under the sentence. Without
  any conversation, the thread is « Commencez à échanger » alone (h2), with « Nouveau message » and « Créer un groupe »,
  without header nor composer. A lost real-time connection shows the warning pill « Réception automatique retardée »
  and « Réessayer la réception » above the card. The composer field is 44 px with 16 px text and the control border.

## Presence and department (MAIR-1483)

An agent is online while the application is open on any page: `src/lib/use-presence-socket.ts`, mounted by
`AppFrame`, keeps the `/ws` WebSocket open outside messaging, and takes over on `/messagerie` when the tab stays hidden
for more than 61 s. A closed session is renewed by one `GET /me` read before reconnecting; a refused connection is only retried
when the focus or the network comes back.

A direct conversation shows the contact's department and presence as the BFF sends them. Presence raises no signal: an
open messaging page reads the list again every 30 s. Leaving can take up to about a minute to show (45 s expiry in the
API, plus that read). Records of other agents show no presence.
