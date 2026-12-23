const assert = require('node:assert/strict');
const { test, before, after, beforeEach, afterEach } = require('node:test');
const { FrontHarness, jwtFor } = require('./support/calendar/front-harness.cjs');
const { loadTs } = require('./support/calendar/load-ts.cjs');
const { installReactRuntime, mount } = require('./support/server-view.cjs');
const { alice, apiError, bootstrap, calendarEvent, globalSearchResult, installWindow, sessionResponse, withoutToastRegions } = require('./support/calendar/calendar-fixtures.cjs');

// HTML of the calendar page (src/app/calendrier/page.tsx) rendered with react-dom/server against the mocked BFFs:
// the real page, shell and @mairie360/lib-components are rendered, the hook state is kept between render
// passes (tests/support/server-view.cjs), so the markup reflects what the BFF answered.

const { router } = installReactRuntime({ pathname: '/calendrier' });
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
const Page = require('./support/calendar/framed-calendar.cjs').framedCalendar();
const initialDate = loadTs('app/calendar/date-utils').calendarToday();
const { getPeriodTitle } = loadTs('app/calendar/date-utils');
const { formatFullDate } = loadTs('components/CalendarPage/calendar-date');
const ddmmyyyy = (date) => `${String(date.getDate()).padStart(2, '0')}-${String(date.getMonth() + 1).padStart(2, '0')}-${date.getFullYear()}`;

const front = new FrontHarness();
let view;
const isCalendarPending = () => view.hostElements(props => props.role === 'status').some(({ text }) => /Chargement des données du calendrier|Enregistrement en cours/.test(text));
let window;
const toastTexts = () => (view.html.match(/<section data-m360-component="ToastProvider"[\s\S]*?<\/section>/)?.[0] ?? '').replace(/<[^>]*>/g, ' ');
const dialogHtml = () => { const html = withoutToastRegions(view.html); return html.slice(html.indexOf('role="dialog"')); };

before(() => front.start());
after(() => front.stop());
beforeEach(() => {
  front.reset();
  router.reset();
  window = installWindow();
  front.cookies.set('accessToken', jwtFor(1));
  front.userBff.on('get', '/me', { body: sessionResponse() });
});
afterEach(async () => {
  await front.settle();
  view?.unmount();
  view = undefined;
  assert.deepEqual(front.allViolations(), []);
});

// Opening an event shows it at once and completes its actions from GET /calendar/events/{id} (MAIR-557).
async function openEventDetails(event) {
  await view.act(() => view.props('MonthGrid').onEventClick(event));
  await view.waitFor(() => view.props('ValidatedEventDetailsModal')?.event?.canEdit !== undefined);
}

// The period heading of the calendar card's one-line toolbar (it names the card).
const periodHeading = () => view.html.match(/<h2 [^>]*id="calendar-period-title"[^>]*>([^<]*)<\/h2>/)?.[1];

async function renderLoadedPage(body = bootstrap()) {
  front.calendarRead({ body });
  view = mount(React.createElement(Page));
  return view.waitFor((html) => !isCalendarPending() && view.find('Header')[0]?.props.user.name !== 'Chargement…');
}

test('server renders on either side of a month boundary expose no server-local calendar date', () => {
  const RealDate = Date;
  try {
    for (const clock of [new RealDate(2026, 8, 30, 23, 59).getTime(), new RealDate(2026, 9, 1, 0, 1).getTime()]) {
      global.Date = class extends RealDate {
        constructor(...args) { super(...(args.length ? args : [clock])); }
        static now() { return clock; }
      };
      // Real SSR has no effects: this is not the effect-running mount harness.
      const html = renderToStaticMarkup(React.createElement(Page));
      // ARIA22: the server sends the status region empty; the browser adds the message after mounting it.
      assert.match(html, /<p role="status"[^>]*><\/p>/);
      assert.doesNotMatch(html, /Chargement des données du calendrier…/);
      assert.doesNotMatch(html, /calendar-month-grid|calendar-week-grid|Sélectionner le|>Créer<\/button>/);
      assert.deepEqual(front.calendarBff.sequence(), []);
    }
  } finally {
    global.Date = RealDate;
  }
});

test('the first pass renders the loading state, the second the events answered by GET /calendar/bootstrap', async () => {
  front.calendarRead({ body: bootstrap() });
  view = mount(React.createElement(Page));

  assert.equal(view.passes, 1);
  // MAIR-911 / MAIR-484: the three panels start as decorative skeletons, the load is announced once by
  // the page's permanent status region (RGAA 7.5), mounted empty first and filled on the next pass (ARIA22).
  assert.match(view.html, /<p role="status"[^>]*><\/p>/);
  assert.doesNotMatch(view.html, /Chargement des données du calendrier…/);
  assert.equal((view.html.match(/data-calendar-skeleton="/g) ?? []).length, 3);
  assert.match(view.html, /data-calendar-skeleton="month"/, 'MAIR-1380: the month grid in skeleton');
  assert.doesNotMatch(view.html, /Chargement des statistiques…|Chargement des événements à venir…/);
  assert.doesNotMatch(view.text(), /Événement 5/);
  assert.doesNotMatch(view.html, new RegExp(`<h2[^>]*>${getPeriodTitle('month', initialDate)}</h2>`), 'do not expose server-local date markup before client initialization');
  assert.equal(view.find('MonthGrid').length, 0);
  assert.doesNotMatch(view.html, />Créer<\/button>/);

  const html = await view.waitFor((current) => !isCalendarPending());

  assert.match(html, new RegExp(`<h2[^>]*>${getPeriodTitle('month', initialDate)}</h2>`));
  assert.deepEqual(front.calendarBff.sequence().map((line) => line.split('?')[0]), ['GET /calendar/bootstrap']);
  assert.doesNotMatch(withoutToastRegions(html), /role="alert"/);
  assert.match(view.text(), /Événement 5/);
  assert.match(view.text(), /Permanence/);
  assert.doesNotMatch(view.text(), /Description 5/, 'MAIR-918: « À venir » no longer shows descriptions');
  assert.match(html, /role="radiogroup" aria-label="Changer de vue"/);
  assert.match(html, /<button type="button" role="radio" aria-checked="true"[^>]*>Mois<\/button>/);
  assert.match(html, /<button type="button" role="radio" aria-checked="false"[^>]*>Semaine<\/button>/);
  assert.equal(view.find('MonthGrid').length, 1);
  assert.equal(view.find('WeekGrid').length, 0);
});

test('the shell shows the user resolved from BFF User in the header', async () => {
  const html = await renderLoadedPage();

  // MAIR-879: lib-components 2 frame — collapsible navigation band, tinted top bar, full-width footer.
  assert.match(html, /data-m360-component="AccessibleShell"/);
  assert.match(html, /class="app-shell-veil h-screen[^"]*app-shell-frame flex flex-col calendar-app-shell"/);
  assert.doesNotMatch(html, /calendar-scroll-shell/, 'the front no longer reshapes the shared frame');
  assert.match(html, /<main\b[^>]*class="app-shell-main-area min-h-0 flex-1[^"]*overflow-auto app-shell-main"/);
  assert.deepEqual(front.userBff.sequence(), ['GET /me']);
  assert.match(html, /<(?:span|div) data-slot="avatar-fallback"[^>]*>AM<\/(?:span|div)>|<span[^>]*>AM<\/span>/);
  assert.match(html, /<span[^>]*>Admin Mairie<\/span>/);
  // lib-components 2.3: the page base has no footer anymore, the white frame ends with the content.
  assert.doesNotMatch(html, /<footer\b/);
  assert.doesNotMatch(html, /app-shell-footer/);
  assert.equal(view.props('DesktopNavigation').isAdmin, false, 'a page mounted without its server provider keeps the least privileged display role');
});

test('MAIR-1235 desktop and mobile navigation expose only active modules and open the settings section in place', async () => {
  const { setBrowserFrontUrls } = loadTs('lib/front-urls');
  const assigned = [];
  const originalAssign = global.window.location.assign;
  global.window.location.assign = (href) => assigned.push(href);
  setBrowserFrontUrls({
    DASHBOARD_FRONT_URL: 'https://dashboard.test.example/',
    PROJECT_FRONT_URL: 'https://projects.test.example/',
    MESSAGE_FRONT_URL: 'https://messages.test.example/',
    ELEARNING_FRONT_URL: 'https://training.test.example/',
    CALENDAR_FRONT_URL: 'https://calendar.test.example/',
    ADMINISTRATION_FRONT_URL: 'https://admin.test.example/',
    SETTINGS_FRONT_URL: 'https://settings.test.example/',
    EMAIL_FRONT_URL: 'https://emails.test.example/',
    FILES_FRONT_URL: 'https://files.test.example/',
  });
  try {
    await renderLoadedPage();
    // The settings are a section of this front: the configured URL of the former settings front is ignored.
    assert.equal(view.props('Header').profileHref, '/parametres');
    const desktop = view.props('DesktopNavigation');
    assert.equal(desktop.activeItem, 'calendar');
    const isAdmin = desktop.isAdmin;
    const desktopMenu = view.html.match(/<aside\b[^>]*class="app-desktop-navigation"[\s\S]*?<\/aside>/)?.[0] ?? '';
    assert.doesNotMatch(desktopMenu, /E-mails|Fichiers/);
    assert.match(desktopMenu, /aria-label="Paramètres"/);
    assert.equal(desktopMenu.includes('aria-label="Administration"'), isAdmin);
    assert.equal(view.find('Sidebar').length, 0, 'the desktop band is not the mobile drawer');

    await view.act(() => view.props('Header').setSidebarOpen(true));
    const [mobile] = view.find('Sidebar');
    assert.ok(mobile, 'the mobile drawer renders the shared sidebar');
    assert.deepEqual(mobile.props.items.map(item => item.id),
      ['dashboard', 'projects', 'calendar', 'messages', 'training', 'admin', 'settings']);
    assert.equal(mobile.props.items.find(item => item.id === 'admin').adminOnly, true);
    assert.equal(mobile.props.isAdmin, isAdmin);
    assert.equal(mobile.props.activeItem, 'calendar');
    const drawer = view.html.match(/<div[^>]*role="dialog"[^>]*aria-label="Navigation mobile"[\s\S]*?<\/nav>/)?.[0] ?? '';
    assert.doesNotMatch(drawer, /E-mails|Fichiers/);
    assert.match(drawer, /Paramètres/);
    router.reset();
    await view.act(() => mobile.props.onItemSelect(mobile.props.items.find(item => item.id === 'settings')));
    await view.act(() => view.props('Header').onPageChange('profile'));
    assert.deepEqual(router.pushes, ['/parametres', '/parametres']);
    assert.deepEqual(assigned, [], 'no full page load');
    assert.equal(view.find('Sidebar').length, 0);
  } finally {
    setBrowserFrontUrls({});
    global.window.location.assign = originalAssign;
  }
});

test('MAIR-884 F9: « Actualiser » rereads the displayed period through skeletons and is disabled meanwhile', async () => {
  await renderLoadedPage();
  await view.act(() => view.props('CalendarToolbar').onNext());
  await view.waitFor(() => !isCalendarPending() && front.pageRequests().length === 2);
  const title = view.props('CalendarToolbar').title;
  const reads = front.pageRequests().length;
  let reply;
  front.calendarBff.on('get', '/calendar/bootstrap', () => new Promise(resolve => { reply = resolve; }));
  await view.click('Actualiser');
  await view.waitFor(() => Boolean(reply));
  assert.equal(view.props('RefreshButton').disabled, true, '« Actualiser » cannot be pressed twice');
  assert.equal(view.find('MonthGrid').length, 0, 'the panels show their skeletons');
  assert.equal((view.html.match(/data-calendar-skeleton="/g) ?? []).length, 3);
  assert.match(view.html, /data-calendar-skeleton="month"/, 'MAIR-1380: the month grid in skeleton');
  assert.match(view.html, /role="status"[^>]*>(?:<[^>]*>)*Chargement des données du calendrier…/);
  await view.act(() => reply({ body: bootstrap() }));
  await view.waitFor(() => !isCalendarPending() && view.find('MonthGrid').length === 1);
  assert.equal(front.pageRequests().length, reads + 1);
  assert.equal(view.props('CalendarToolbar').title, title, 'the period does not change');
  assert.equal(view.props('RefreshButton').disabled, false);
});

test('a BFF error is rendered as an alert with a retry button that reloads the calendar', async () => {
  front.calendarRead({ status: 502, body: apiError('BFF_ERROR', 'Calendar API unavailable') });
  view = mount(React.createElement(Page));
  const failed = await view.waitFor((html) => withoutToastRegions(html).includes('role="alert"'));

  // MAIR-1380: the artifact's texts of an unavailable calendar.
  assert.match(failed, /<span role="alert">Le service ne répond pas\. Vos événements restent enregistrés\.<\/span>/);
  assert.match(failed, /<button type="button"[^>]*>[\s\S]*?Réessayer<\/button>/);
  assert.doesNotMatch(view.text(), /Événement 5/);
  // MAIR-911 « API Calendar en panne »: the toolbar stays, the three panels show their unavailable states.
  assert.equal(view.find('CalendarToolbar').length, 1);
  assert.match(view.text(), /Le calendrier est temporairement indisponible\./);
  assert.match(view.text(), /Statistiques indisponibles Les chiffres du mois reviendront dès que le service répondra\./);
  assert.match(view.text(), /Chiffres du mois/);
  assert.equal(view.find('UnavailableAlert').length, 1, 'À venir offers its own retry');
  assert.equal(view.find('CalendarFilters').length, 0, 'no filter bar over an unavailable calendar');
  assert.equal(view.find('MonthGrid').length, 0);

  front.calendarRead({ body: bootstrap() });
  await view.click('Réessayer');
  const html = await view.waitFor((current) => !withoutToastRegions(current).includes('role="alert"') && !isCalendarPending());

  assert.equal(front.calendarBff.requests.length, 2);
  assert.match(view.text(), /Événement 5/);
  assert.doesNotMatch(html, /Réessayer/);
});

test('opening creation keeps the failed read and its retry, without claiming a refused save in the form', async () => {
  front.calendarRead({ status: 502, body: apiError('UNAVAILABLE', 'Read unavailable') });
  view = mount(React.createElement(Page));
  await view.waitFor(html => html.includes('Le service ne répond pas.'));
  await view.act(() => view.props('CalendarHeader').onCreate());
  assert.match(view.html, /<span role="alert">Le service ne répond pas\. Vos événements restent enregistrés\.<\/span>/);
  assert.match(view.text(), /Réessayer/);
  assert.equal(view.props('ValidatedCreateEventModal').error, null);
  assert.equal(front.calendarBff.requests.length, 1);
  await view.act(() => view.props('ValidatedCreateEventModal').onCancel());
  assert.match(view.text(), /Le calendrier est temporairement indisponible\./);
});

test('a successful independent read cannot hide a refused edit or reset its draft', async () => {
  await renderLoadedPage();
  await openEventDetails(view.props('MonthGrid').events[0]);
  await view.click('Modifier');
  await view.fire(props => props.id === 'event-title', 'onChange', { target: { value: 'Draft retained' } });
  front.calendarBff.on('patch', '/calendar/events/{id}', { status: 403, body: apiError('FORBIDDEN', 'Edit refused') });
  // Submit the actual shared form so the wrapper owns the refused draft too.
  const form = view.hostElements((props, _text, tag) => tag === 'form' && props.onSubmit && props.role !== 'search')[0];
  await view.act(() => form.props.onSubmit({ preventDefault() {} }));
  await view.waitFor(html => html.includes('Edit refused'));
  front.calendarRead({ status: 502, body: apiError('UNAVAILABLE', 'Read unavailable') });
  // MAIR-1380: another month is read (a view change within the month reads nothing).
  await view.act(() => view.props('CalendarToolbar').onNext());
  await view.waitFor(html => html.includes('Le service ne répond pas.'));
  assert.match(view.text(), /Edit refused/);
  assert.equal(view.props('ValidatedEventDetailsModal').error, 'Edit refused');
  front.calendarRead({ body: bootstrap() });
  await view.click('Réessayer');
  await view.waitFor(html => !html.includes('Le service ne répond pas.') && !html.includes('Chargement des données'));
  assert.equal(view.props('ValidatedEventDetailsModal').error, 'Edit refused');
  // MAIR-926 C5: the refusal sits at the top of the edit dialog as « Impossible d’enregistrer ».
  assert.match(view.text(), /Modifier l’événement Impossible d’enregistrer Edit refused/);
  assert.equal(view.hostElements(props => props.id === 'event-title')[0].props.value, 'Draft retained');
  assert.doesNotMatch(view.text(), /Réessayer/);
  assert.equal(front.calendarBff.calls('/calendar/events/{id}', 'PATCH').length, 1);
});

test('pending and refused edit keeps its draft through reordered category reads, then confirms only an explicit retry', async () => {
  await renderLoadedPage();
  const event = view.props('MonthGrid').events[0];
  await openEventDetails(event);
  await view.click('Modifier');
  await view.fire(props => props.id === 'event-title', 'onChange', { target: { value: 'Combined draft' } });
  await view.fire(props => props.id === 'event-category', 'onChange', { target: { value: 'other' } });
  let reply;
  front.calendarBff.on('patch', '/calendar/events/{id}', () => new Promise(resolve => { reply = resolve; }));
  const submitEdit = () => view.hostElements((props, _text, tag) => tag === 'form' && props.onSubmit && props.role !== 'search')[0]
    .props.onSubmit({ preventDefault() {} });
  await view.act(submitEdit);
  await view.waitFor(() => Boolean(reply));
  assert.match(view.html, /<fieldset[^>]*disabled=""[^>]*aria-busy="true"/);
  const reordered = bootstrap({ categories: [{ label: 'Autre reçue', value: 'other' }, { label: 'Réunion reçue', value: 'meeting' }] });
  front.calendarRead({ body: reordered });
  // MAIR-1380: a period read comes from another month; back on the event's month, the week view reads nothing.
  await view.act(() => view.props('CalendarToolbar').onNext());
  await view.waitFor(() => front.calendarBff.calls('/calendar/period', 'GET').length > 0 && !isCalendarPending());
  await view.act(() => view.props('CalendarToolbar').onPrevious());
  await view.act(() => view.props('CalendarToolbar').onViewChange('week'));
  await view.waitFor(() => view.find('WeekGrid').length > 0 && !isCalendarPending());
  assert.equal(view.props('ValidatedEventDetailsModal').categories[0].value, 'meeting', 'period reads keep the bootstrap categories');
  assert.equal(view.hostElements(props => props.id === 'event-title')[0].props.value, 'Combined draft');
  assert.equal(view.hostElements(props => props.id === 'event-category')[0].props.value, 'other');
  assert.equal(view.props('ValidatedEventDetailsModal').saving, true);
  await view.act(() => reply({ status: 403, body: apiError('FORBIDDEN', 'Combined edit refused') }));
  await view.waitFor(html => html.includes('Combined edit refused'));
  front.calendarRead({ body: bootstrap() });
  await view.act(() => view.props('CalendarToolbar').onViewChange('day'));
  await view.waitFor(() => !view.props('ValidatedEventDetailsModal').saving && view.props('ValidatedEventDetailsModal').categories[0].value === 'meeting');
  assert.equal(view.hostElements(props => props.id === 'event-title')[0].props.value, 'Combined draft');
  assert.equal(view.hostElements(props => props.id === 'event-category')[0].props.value, 'other');
  assert.match(dialogHtml(), /role="alert"[\s\S]*Impossible d’enregistrer[\s\S]*Combined edit refused/);
  assert.equal(front.calendarBff.calls('/calendar/events/{id}', 'PATCH').length, 1);
  const confirmed = calendarEvent(event.id, { ...event, title: 'Combined draft', category: 'other' });
  front.calendarBff.on('patch', '/calendar/events/{id}', { body: confirmed });
  await view.act(submitEdit);
  await view.waitFor(() => !view.html.includes('Modifier l’événement'));
  assert.equal(front.calendarBff.calls('/calendar/events/{id}', 'PATCH').length, 2);
  assert.equal(view.props('DaySchedule').events[0].title, 'Combined draft');
  assert.equal(view.props('DaySchedule').events[0].category, 'other');
  assert.doesNotMatch(view.html, /role="dialog"/);
  assert.doesNotMatch(withoutToastRegions(view.html), /Combined edit refused/);
  // MAIR-879: the refused write stays in an error toast until dismissed; the confirmed one is a success toast.
  assert.match(toastTexts(), /Combined edit refused/);
  assert.match(toastTexts(), /Événement modifié/);
});

test('MAIR-935 F8: typing in the header search dims the other events in every view, clearing restores them', async () => {
  // MAIR-1230: the same field also lists the global results, served here by the contract mock.
  front.calendarBff.on('get', '/search', { body: globalSearchResult({ groups: [], unavailable: [] }) });
  await renderLoadedPage();
  const search = () => view.hostElements((props, _text, tag) => tag === 'input' && props.type === 'search' && props['aria-label'] === 'Rechercher')[0];
  const dimmed = () => view.hostElements((props) => props['data-dimmed'] === 'true').map(({ text }) => text);
  assert.ok(search(), 'the top bar offers the calendar search');
  assert.deepEqual(dimmed(), []);

  await view.fire((props, _text, tag) => tag === 'input' && props.type === 'search', 'onChange', { target: { value: 'perma' } });
  assert.deepEqual(dimmed().map((text) => /Événement 5/.test(text)), [true], 'C1: only the non-matching event fades');
  assert.match(view.html, /data-dimmed="true"[^>]*class|class="[^"]*opacity-30/);

  await view.act(() => view.props('CalendarToolbar').onViewChange('day'));
  await view.waitFor(() => view.find('DaySchedule').length === 1 && !isCalendarPending());
  assert.equal(view.props('DaySchedule').events.find((event) => event.id === 5).searchDimmed, true, 'still filtered after a view change');
  assert.equal(view.props('DaySchedule').events.find((event) => event.id === 6).searchDimmed, undefined);

  await view.fire((props, _text, tag) => tag === 'input' && props.type === 'search', 'onChange', { target: { value: 'introuvable' } });
  assert.equal(view.props('DaySchedule').events.every((event) => event.searchDimmed), true, 'C2: no match dims everything');

  // MAIR-1230: the field is a combobox: a first Escape closes the result list and keeps the filter, the next one clears it.
  await view.fire((props, _text, tag) => tag === 'input' && props.type === 'search', 'onKeyDown', { key: 'Escape', preventDefault() {} });
  assert.equal(search().props.value, 'introuvable');
  assert.equal(search().props['aria-expanded'], false);
  await view.fire((props, _text, tag) => tag === 'input' && props.type === 'search', 'onKeyDown', { key: 'Escape', preventDefault() {} });
  assert.deepEqual(dimmed(), [], 'C3: Escape clears the search and restores every event');
  assert.equal(search().props.value, '');
});

// MAIR-1230: the header search lists the results of every module and opens an event of this module on its day.
test('MAIR-1230: typing in the header search lists the global results with their links and opens the chosen one', async () => {
  const calendarUrl = new URL(process.env.MAIRIE360_FRONT_URL ?? 'http://calendar.mairie.test/').href;
  loadTs('lib/front-urls').setBrowserFrontUrls({ LOGIN_FRONT_URL: process.env.LOGIN_FRONT_URL ?? 'https://login.mairie.test', CALENDAR_FRONT_URL: calendarUrl, PROJECT_FRONT_URL: 'https://projects.mairie.test/' });
  front.calendarBff.on('get', '/search', { body: globalSearchResult() });
  await renderLoadedPage();
  const field = (props, _text, tag) => tag === 'input' && props.type === 'search';
  const options = () => view.hostElements((props) => props.role === 'option');
  assert.equal(view.hostElements(field)[0].props.role, 'combobox');

  await view.fire(field, 'onFocus', {});
  await view.fire(field, 'onChange', { target: { value: 'perma' } });
  await view.waitFor(() => options().length === 3);

  assert.deepEqual(front.calendarBff.calls('/search', 'GET').map((call) => call.url.search), ['?q=perma']);
  assert.deepEqual(options().map(({ props }) => props.id.replace(/^.*-(scope|calendar-0|projects-0)$/, '$1')), ['scope', 'calendar-0', 'projects-0'], 'the calendar search stays the first option');
  assert.match(view.text(), /Rechercher « perma » dans Calendrier/);
  assert.match(view.text(), /Conseil municipal Événement · 16 septembre · Salle du conseil/);
  assert.match(view.text(), /Conseil des jeunes Projet/);
  assert.match(view.text(), /Messagerie ne répond pas/);
  const start = new Date('2026-09-16T18:00:00Z');
  const day = `${start.getFullYear()}-${String(start.getMonth() + 1).padStart(2, '0')}-${String(start.getDate()).padStart(2, '0')}`;
  const [, event, project] = options();
  // The calendar section is mounted in the single front: the result opens its route.
  assert.equal(event.props['data-href'], `/calendrier?date=${day}&event=5`, 'an event opens the calendar on its day');
  assert.equal(project.props['data-href'], '/projets?project=7', 'a project opens the projects section');
  // The calendar's own filter still applies to the typed term: only « Permanence » matches it.
  assert.deepEqual(view.props('MonthGrid').events.map((item) => [item.id, Boolean(item.searchDimmed)]), [[5, true], [6, false]]);

  // A destination inside the single front goes through the client router: no full page load.
  router.reset();
  await view.act(() => event.props.onClick());
  assert.deepEqual(router.pushes, [event.props['data-href']]);
  assert.deepEqual(window.location.assigned, []);
});

test('MAIR-1230: a search link « ?date=<day>&event=<id> » shows that day and opens the event details', async () => {
  const date = '2026-12-03';
  window.location.search = `?date=${date}&event=42`;
  front.calendarBff.on('get', '/calendar/events/{id}', { body: calendarEvent(42, { date, title: 'Conseil municipal' }) });
  await renderLoadedPage(bootstrap({ events: [calendarEvent(42, { date, title: 'Conseil municipal' })] }));
  await view.waitFor(() => view.props('ValidatedEventDetailsModal')?.event?.id === 42);

  assert.equal(view.props('CalendarToolbar').title, getPeriodTitle('month', new Date(2026, 11, 3)));
  assert.match(dialogHtml(), /Conseil municipal/);
  await view.waitFor(() => front.calendarBff.calls('/calendar/events/{id}', 'GET').length === 1);
  assert.deepEqual(front.calendarBff.calls('/calendar/events/{id}', 'GET').map((call) => call.pathParams.id), ['42']);
});

test('MAIR-1513: a link to an event that no longer exists shows its day and says so, without a dialog nor a retry', async () => {
  window.location.search = '?date=2026-12-03&event=999';
  await renderLoadedPage(bootstrap({ events: [calendarEvent(42, { date: '2026-12-03' })] }));
  await view.waitFor(() => !isCalendarPending());

  assert.equal(view.props('CalendarToolbar').title, getPeriodTitle('month', new Date(2026, 11, 3)));
  assert.doesNotMatch(withoutToastRegions(view.html), /role="dialog"/);
  await view.waitFor(() => /Cet événement n’existe plus ou ne vous est plus accessible\./.test(toastTexts()));
  assert.doesNotMatch(withoutToastRegions(view.html), /role="dialog"/);
  assert.equal(front.calendarBff.calls('/calendar/events/{id}', 'GET').length, 1);
  assert.equal(front.calendarBff.calls('/calendar/bootstrap', 'GET').length, 1);
});

test('MAIR-1180: the type and service filters hide events, combine with the search, empty the grid and clear back', async () => {
  const body = bootstrap();
  delete body.events[1].service; // « Permanence » has no service: it passes only while no service is chosen.
  await renderLoadedPage(body);
  const monthIds = () => view.props('MonthGrid').events.map((event) => event.id);
  const filters = () => view.props('CalendarFilters');
  assert.deepEqual(filters().filters, { from: '', to: '', categories: [], service: '' });
  assert.deepEqual(filters().categories.map(({ value }) => value), ['meeting', 'other'], 'the BFF categories feed the type filter');
  assert.deepEqual(monthIds(), [5, 6]);

  await view.act(() => filters().onChange({ categories: ['other'] }));
  assert.deepEqual(monthIds(), [6], 'C1: a type hides the other events');
  assert.equal(view.props('CalendarFilters').shownCount, 1);
  assert.equal(view.props('CalendarFilters').totalCount, 2);
  assert.match(view.text(), /1 événement sur 2 dans la période/);
  assert.equal(view.props('CalendarSidebar').upcomingFiltered, true);
  assert.equal(view.props('CalendarSidebar').upcoming.every(({ event }) => event.id === 6), true, '« À venir » is filtered');
  assert.equal(view.props('StatsPanel').stats.total, 2, 'the statistics are not filtered');

  await view.fire((props, _text, tag) => tag === 'input' && props.type === 'search', 'onChange', { target: { value: 'introuvable' } });
  assert.deepEqual(view.props('MonthGrid').events.map((event) => [event.id, Boolean(event.searchDimmed)]), [[6, true]], 'C2: the search dims inside the filtered events');
  await view.fire((props, _text, tag) => tag === 'input' && props.type === 'search', 'onChange', { target: { value: 'perma' } });
  assert.deepEqual(view.props('MonthGrid').events.map((event) => [event.id, Boolean(event.searchDimmed)]), [[6, false]], 'a matching filtered event stays plain');
  await view.fire((props, _text, tag) => tag === 'input' && props.type === 'search', 'onChange', { target: { value: '' } });

  await view.act(() => filters().onChange({ service: 'direction' }));
  assert.equal(view.find('MonthGrid').length, 0, 'C3: the event without service is hidden too, the grid gives way to the empty state');
  assert.match(view.text(), /Aucun événement ne correspond aux filtres/);
  // MAIR-1506: it says so once the days past the month are read too.
  await view.waitFor(() => /Aucun événement à venir ne correspond aux filtres\./.test(view.text()));
  assert.equal(view.find('CalendarLegend').length, 0);

  await view.click((props, text, tag) => tag === 'button' && /Effacer les filtres/.test(text) && !props.disabled && view.find('NoMatchingEvents').length > 0);
  await view.waitFor(() => view.find('MonthGrid').length === 1);
  assert.deepEqual(monthIds(), [5, 6], 'C4: « Effacer les filtres » shows every event again');
  assert.deepEqual(view.props('CalendarFilters').filters, { from: '', to: '', categories: [], service: '' });
  assert.equal(front.upcomingReads().length, 1, 'MAIR-1506: the days to come are read once, whatever the filters');
  assert.equal(front.pageRequests().length, 1, 'type and service filters need no new BFF read');
});

test('MAIR-1180: filters are read from the URL, unknown values ignored, and an out-of-period range reloads that period', async () => {
  window.location.search = '?type=meeting,ghost&service=nowhere';
  await renderLoadedPage();
  assert.deepEqual(view.props('CalendarFilters').filters, { from: '', to: '', categories: ['meeting'], service: '' });
  assert.deepEqual(view.props('MonthGrid').events.map((event) => event.id), [5]);
  assert.deepEqual(view.hostElements((props) => props['aria-label'] === 'Filtres actifs').length, 1);

  const target = new Date(initialDate.getFullYear() + 1, 2, 10);
  const iso = `${target.getFullYear()}-03-10`;
  await view.act(() => view.props('CalendarFilters').onChange({ from: iso, to: `${target.getFullYear()}-03-20` }));
  const covers = (request) => request.url.searchParams.get('from') <= iso && iso <= request.url.searchParams.get('to');
  await view.waitFor(() => front.calendarBff.calls('/calendar/period', 'get').some(covers) && !isCalendarPending());
  assert.equal(view.props('CalendarToolbar').title, getPeriodTitle('month', target), 'the view moved to the range');
  assert.equal(view.props('CalendarFilters').filters.from, iso);
});

test('MAIR-1180: a link whose filter range lies outside its period opens on the range', async () => {
  const year = initialDate.getFullYear() + 1;
  window.location.search = `?from=${year}-03-10&to=${year}-03-20`;
  await renderLoadedPage();
  assert.equal(view.props('CalendarToolbar').title, getPeriodTitle('month', new Date(year, 2, 10)));
  const period = front.calendarBff.requests[0].url.searchParams;
  assert.ok(period.get('from') <= `${year}-03-10` && `${year}-03-10` <= period.get('to'), 'the first read covers the range');
});

test('changing the view re-renders the week grid with the events of the month already read (MAIR-1380)', async () => {
  await renderLoadedPage();
  const stats = view.props('CalendarSidebar').stats;
  const upcoming = view.props('CalendarSidebar').upcoming.map(({ event }) => event.id);

  await view.act(() => view.props('CalendarToolbar').onViewChange('week'));
  const html = await view.waitFor(() => view.find('WeekGrid').length === 1 && !isCalendarPending());

  assert.equal(front.pageRequests().length, 1, 'the week of the displayed month needs no read');
  assert.deepEqual(view.props('CalendarSidebar').stats, stats, 'the statistics do not change with the view');
  assert.deepEqual(view.props('CalendarSidebar').upcoming.map(({ event }) => event.id), upcoming, '« À venir » does not change with the view');
  assert.equal(view.find('WeekGrid').length, 1);
  assert.equal(view.find('MonthGrid').length, 0);
  assert.match(html, /<button type="button" role="radio" aria-checked="true"[^>]*>Semaine<\/button>/);
  assert.match(view.text(), /Événement 5/);
});

test('day arrows render the navigated date in the actual schedule, statistics and new-event form', async () => {
  window.location.search = '?date=2026-12-31';
  await renderLoadedPage(bootstrap({ events: [calendarEvent(42, { date: '2027-01-01' })] }));
  await view.act(() => view.props('CalendarToolbar').onViewChange('day'));
  await view.waitFor(() => !isCalendarPending());
  await view.act(() => view.props('CalendarToolbar').onNext());
  const html = await view.waitFor(() => !isCalendarPending() && view.props('CalendarToolbar').title === 'Vendredi 1 janvier 2027');
  assert.equal(periodHeading(), 'Vendredi 1 janvier 2027', 'MAIR-1256: the period is the heading of the calendar card toolbar');
  assert.match(html, /aria-label="1 Janvier 2027 à 09:00"/);
  assert.doesNotMatch(html, /aria-label="31 Décembre 2026 à/);
  assert.equal(view.props('CalendarSidebar').stats.total, 1, 'MAIR-918: statistics of the displayed month (January)');
  await view.act(() => view.props('CalendarHeader').onCreate());
  assert.equal(view.props('ValidatedCreateEventModal').initialValues.date, '01-01-2027');
  assert.ok(front.calendarBff.sequence().every((call) => /^GET \/calendar\/(bootstrap|period)\?/.test(call)));
});

for (const mode of ['month', 'week', 'day']) {
  test(`MAIR-893 F3 (${mode}): Précédent / Suivant move one period, « Aujourd’hui » comes back, the panel title follows`, async () => {
    await renderLoadedPage();
    if (mode !== 'month') {
      await view.act(() => view.props('SegmentedControl').onChange(mode));
      await view.waitFor(() => !isCalendarPending() && view.props('CalendarToolbar').view === mode);
    }
    const today = getPeriodTitle(mode, initialDate);
    const panelTitles = () => [periodHeading()];
    assert.ok(panelTitles().includes(today));
    const iconButton = (name) => (props) => props['aria-label'] === name;
    await view.click(iconButton('Période suivante'));
    await view.click(iconButton('Période suivante'));
    await view.waitFor(() => !isCalendarPending() && view.props('CalendarToolbar').title !== today);
    const ahead = view.props('CalendarToolbar').title;
    assert.ok(panelTitles().includes(ahead));
    assert.equal(view.html.includes('aria-current="date"'), false, 'today is not highlighted outside its period');
    await view.click(iconButton('Période précédente'));
    await view.waitFor(() => !isCalendarPending() && view.props('CalendarToolbar').title !== ahead);
    await view.click('Aujourd’hui');
    await view.waitFor(() => !isCalendarPending() && view.props('CalendarToolbar').title === today);
    assert.ok(panelTitles().includes(today));
    assert.ok(front.calendarBff.sequence().every((call) => /^GET \/calendar\/(bootstrap|period)\?/.test(call)));
  });
}

test('MAIR-905 F4: a month day opens « Nouvel événement » on that day at 09:00 – 10:00, a pill opens its details', async () => {
  await renderLoadedPage();
  const day = new Date(initialDate.getFullYear(), initialDate.getMonth(), 12);
  const label = (props) => props['aria-label'] === `Sélectionner le ${formatFullDate(day)}`;
  await view.click(label);
  await view.waitFor(() => view.props('ValidatedCreateEventModal').isOpen === true);
  const values = view.props('ValidatedCreateEventModal').initialValues;
  assert.equal(values.date, ddmmyyyy(day));
  assert.equal(values.startTime, '09:00');
  assert.equal(values.endTime, '10:00');
  assert.equal(view.props('MonthGrid').selectedDate.getDate(), 12, 'the clicked day stays selected for navigation');
  await view.act(() => view.props('ValidatedCreateEventModal').onCancel());
  await view.waitFor(() => view.props('ValidatedCreateEventModal').isOpen === false);
  await openEventDetails(view.props('MonthGrid').events[0]);
  assert.equal(view.props('ValidatedEventDetailsModal').isOpen, true);
  assert.equal(view.props('ValidatedCreateEventModal').isOpen, false, 'a pill never starts a creation');
  assert.ok(front.calendarBff.sequence().every((call) => /^GET \/calendar\//.test(call)));
});

test('MAIR-1256: the header names the agent from the calendar answer while BFF User cannot be read', async () => {
  front.userBff.on('get', '/me', { status: 502, body: { error: { code: 'BAD_GATEWAY', message: 'Core API indisponible', details: [] } } });
  front.calendarRead({ body: bootstrap() });
  view = mount(React.createElement(Page));
  await view.waitFor(() => !isCalendarPending() && front.userBff.sequence().length === 1);
  await front.settle();
  const html = await view.waitFor(() => view.find('Header')[0]?.props.user.name === 'Admin Mairie');
  assert.match(html, /<span[^>]*>Admin Mairie<\/span>/);
  assert.doesNotMatch(html, /Chargement…/, 'never the session placeholder once the calendar named the agent');
});

test('MAIR-1256: the calendar card header is one line « ‹ › <period> [Aujourd’hui] » with the views on the right', async () => {
  const html = withoutToastRegions(await renderLoadedPage());
  const period = getPeriodTitle('month', initialDate);
  const card = html.slice(html.indexOf('aria-labelledby="calendar-period-title"'));
  const order = ['aria-label="Période précédente"', 'aria-label="Période suivante"', `>${period}</h2>`, '>Aujourd’hui<', 'aria-label="Changer de vue"']
    .map((marker) => card.indexOf(marker));
  assert.ok(order.every((index) => index >= 0), `every control is in the card: ${order}`);
  assert.deepEqual([...order].sort((a, b) => a - b), order, 'previous, next, period, today, then the views');
  assert.equal(periodHeading(), period);
  // MAIR-1215: the title is no live region (inserted with its text, it was never announced); an empty status region
  // beside it announces the next period.
  assert.doesNotMatch(card, /<h2 [^>]*aria-live=/);
  assert.match(card, /<span role="status" class="calendar-period-status sr-only"><\/span>/, 'the period change is announced');
  assert.equal(view.find('Panel').some(({ props }) => props.title === period), false, 'the period is no longer a separate panel title');
  const today = card.match(/<button [^>]*>Aujourd’hui<\/button>/)?.[0] ?? '';
  assert.match(today, /data-variant="outline"/, '« Aujourd’hui » is an outline button');
  assert.match(today, /data-tone="neutral"/);
});

test('MAIR-1256: a created event with a participant appears in the month and in « À venir » with its avatar', async () => {
  await renderLoadedPage(bootstrap({ events: [] }));
  const tomorrow = new Date(initialDate.getFullYear(), initialDate.getMonth(), initialDate.getDate() + 1);
  const ymd = `${tomorrow.getFullYear()}-${String(tomorrow.getMonth() + 1).padStart(2, '0')}-${String(tomorrow.getDate()).padStart(2, '0')}`;
  // As BFF_Calendar answers since the `users` index: the participants as ids only.
  const created = calendarEvent(11, { title: 'Commission travaux', date: ymd, startTime: '14:00', endTime: '15:00', assignees: undefined, assigneeIds: [alice.id] });
  front.calendarRead({ body: bootstrap({ events: [created] }) });
  front.calendarBff.on('post', '/calendar/events', { status: 201, body: { ...created, assignees: [] } });
  await view.act(() => view.props('CalendarHeader').onCreate());
  await view.act(() => view.props('ValidatedCreateEventModal').onCreate({
    title: 'Commission travaux', date: tomorrow, startTime: '14:00', endTime: '15:00', category: 'meeting', service: 'direction',
    location: 'Salle du conseil', description: '', assigneeIds: [alice.id],
  }));
  await view.waitFor(() => !isCalendarPending() && view.props('CalendarSidebar').upcoming.length === 1);
  const posted = front.calendarBff.requests.find((request) => request.method === 'POST');
  assert.deepEqual(posted.body.assigneeIds, [alice.id]);
  assert.ok(view.props('MonthGrid').events.some((event) => event.id === 11), 'the event is in the month grid');
  const [{ event }] = view.props('CalendarSidebar').upcoming;
  assert.equal(event.title, 'Commission travaux');
  assert.deepEqual(event.assignees.map((person) => person.name), ['Alice Martin'], 'participants resolved from the users index');
  const stack = view.find('AvatarStack').find(({ props }) => props.label === 'Participants');
  assert.ok(stack, '« À venir » shows the participants');
  assert.deepEqual(stack.props.people.map((person) => person.name), ['Alice Martin']);
  const upcomingHtml = view.html.slice(view.html.indexOf('Commission travaux'));
  assert.match(upcomingHtml, /aria-label="Participants"[\s\S]*>AM</, 'the avatar initials are rendered');
});

test('MAIR-918 F5: « À venir » lists the next occurrences first and a row opens the event details', async () => {
  const inThreeDays = new Date(initialDate.getFullYear(), initialDate.getMonth(), initialDate.getDate() + 3);
  const ymd = `${inThreeDays.getFullYear()}-${String(inThreeDays.getMonth() + 1).padStart(2, '0')}-${String(inThreeDays.getDate()).padStart(2, '0')}`;
  await renderLoadedPage(bootstrap({ events: [calendarEvent(7, { title: 'Conseil à venir', date: ymd, startTime: '18:00', endTime: '19:30' })] }));
  const sidebar = view.props('CalendarSidebar');
  assert.deepEqual(sidebar.upcoming.map(({ event }) => event.title), ['Conseil à venir']);
  assert.deepEqual(view.find('Panel').map(({ props }) => props.title).slice(-2), ['À venir', 'Statistiques'], 'À venir comes first');
  assert.match(view.text(), /Conseil à venir\s*Réunion/);
  assert.match(view.text(), /18:00 – 19:30/);
  await view.click((props, text, tag) => tag === 'button' && /Conseil à venir/.test(text));
  await view.waitFor(() => view.props('ValidatedEventDetailsModal')?.event?.canEdit !== undefined);
  assert.equal(view.props('ValidatedEventDetailsModal').event.id, 7);
});

test('calendar layout uses responsive grids and a bounded sidebar with BFF-backed events', async () => {
  const monthHtml = await renderLoadedPage();

  // MAIR-1380: the artifact's insets (`.cal-slot` 20 × 24 px), 20 px between the panels, 14 px under the filters.
  assert.match(monthHtml, /class="calendar-page p-4 sm:px-6 sm:pb-8 sm:pt-5"/);
  assert.match(monthHtml, /class="calendar-board mt-5 grid items-start gap-5"/);
  assert.match(monthHtml, /class="calendar-grid-viewport mt-3.5"/);
  assert.equal(view.props('MonthGrid').className, 'calendar-month-grid');
  assert.equal(view.props('CalendarSidebar').className, 'calendar-sidebar');
  assert.deepEqual(view.props('CalendarSidebar').stats.items.map((item) => [item.label, item.value]), [['Réunions', 1], ['Autres', 1]]);
  assert.deepEqual(front.pageSequence().map((line) => line.split('?')[0]), ['GET /calendar/bootstrap']);

  await view.act(() => view.props('CalendarToolbar').onViewChange('week'));
  await view.waitFor(() => Boolean(view.find('WeekGrid').length) && !isCalendarPending());

  assert.equal(view.props('WeekGrid').className, 'calendar-week-grid');
  assert.match(view.html, /class="calendar-grid-viewport mt-3.5"/);
  // MAIR-1380: the week of the displayed month is already read: no new request, the statistics do not change.
  assert.equal(front.pageRequests().length, 1);
  assert.deepEqual(view.props('CalendarSidebar').stats.items.map((item) => [item.label, item.value]), [['Réunions', 1], ['Autres', 1]]);
});

test('the create modal opens from the title bar and the created event appears in the page', async () => {
  await renderLoadedPage();
  assert.doesNotMatch(view.html, /role="dialog"/);

  await view.act(() => view.props('CalendarHeader').onCreate());
  // MAIR-926 C1: « Nouvel événement » without subtitle, saved with « Enregistrer ».
  assert.match(dialogHtml(), /Nouvel événement/);
  assert.doesNotMatch(dialogHtml(), /Ajoutez une date au calendrier de la mairie\./);
  assert.match(dialogHtml(), /Enregistrer/);
  assert.equal(view.props('ValidatedCreateEventModal').isOpen, true);

  const created = calendarEvent(9, { title: 'Conseil municipal', date: '2026-09-18' });
  // Creating in another month reloads that visible range. The mock must return
  // the persisted event too, rather than overwrite it with today's old fixture.
  front.calendarRead({ body: bootstrap({ events: [created] }) });
  front.calendarBff.on('post', '/calendar/events', { status: 201, body: created });
  await view.act(() => view.props('ValidatedCreateEventModal').onCreate({
    title: 'Conseil municipal', date: new Date(2026, 8, 18), startTime: '18:00', endTime: '20:00', category: 'meeting', service: 'direction',
    location: 'Salle du conseil', description: '', assigneeIds: [alice.id],
  }));
  const html = await view.waitFor((current) => current.includes('Conseil municipal') && !isCalendarPending());

  assert.equal(front.calendarBff.sequence().filter((line) => line.startsWith('POST')).length, 1);
  // MAIR-926 C6: the dialog closes and « Événement créé » is toasted.
  assert.doesNotMatch(withoutToastRegions(html), /role="dialog"/);
  await view.waitFor(() => toastTexts().includes('Événement créé'));
  assert.match(view.text(), /Conseil municipal/);
  assert.equal(view.props('MonthGrid').events.some((event) => event.id === created.id), true);
});

test('clicking an event opens its details with the BFF permissions', async () => {
  await renderLoadedPage();
  const [event] = view.props('MonthGrid').events;

  await openEventDetails(event);

  const details = view.props('ValidatedEventDetailsModal');
  assert.equal(details.isOpen, true);
  assert.equal(details.event.title, 'Événement 5');
  assert.equal(details.canValidate, true);
  assert.match(view.html, /Salle du conseil/);
  assert.match(view.html, />Supprimer</);
  assert.match(view.html, />Modifier</);
});

test('MAIR-929 F5: the details dialog is titled with the event, shows its category and facts, and orders its actions', async () => {
  await renderLoadedPage();
  await openEventDetails(view.props('MonthGrid').events[0]);
  const dialog = dialogHtml();
  assert.ok(view.find('Modal').some(({ props }) => props.open && props.title === 'Événement 5'), 'MAIR-929: titled with the event');
  assert.match(dialog, /data-tone="secondary-strong"[^>]*>(?:<[^>]*>)*Réunion</, 'category pill in the navy tone (MAIR-1121)');
  assert.deepEqual(view.find('EventDetailRow').map(({ props }) => props.label), ['Date', 'Horaire', 'Lieu', 'Participants', 'Visibilité']);
  assert.match(view.text(), /Description 5/);
  const footer = dialog.slice(dialog.indexOf('<footer'));
  const order = ['Supprimer', 'Fermer', 'Modifier'].map((name) => footer.indexOf(`>${name}<`));
  assert.ok(order.every((index) => index > 0) && order[0] < order[1] && order[1] < order[2], `footer order ${order}`);
  assert.doesNotMatch(footer, />Valider<|>Refuser</, 'approval stays between the facts and the footer');
  await view.click((props, text, tag) => tag === 'button' && text === 'Fermer');
  await view.waitFor(() => view.props('ValidatedEventDetailsModal').isOpen === false);
});

test('MAIR-1179: a private event read from the BFF shows its lock in the grid and « Privé » in its details', async () => {
  const events = [calendarEvent(5, { title: 'Planification interne', visibility: 'private' }), calendarEvent(6, { title: 'Permanence', visibility: 'public' })];
  await renderLoadedPage(bootstrap({ events }));
  const pills = view.find('EventPill').map(({ props }) => [props.event.title, props.event.visibility]);
  assert.ok(pills.some(([title, visibility]) => title === 'Planification interne' && visibility === 'private'), 'the period keeps the visibility');
  assert.match(view.html, /data-visibility="private"[\s\S]*?Planification interne[\s\S]*?\(privé\)/);

  await openEventDetails(view.props('MonthGrid').events.find((event) => event.id === 5));
  const dialog = dialogHtml();
  assert.match(dialog, />Privé</);
  assert.match(dialog, /Privé · visible seulement par vous et les invités/);
});

test('MAIR-1179: creating a private event posts visibility « private » and the created event keeps its lock', async () => {
  await renderLoadedPage();
  await view.act(() => view.props('CalendarHeader').onCreate());
  const created = calendarEvent(9, { title: 'Planification interne', visibility: 'private' });
  front.calendarRead({ body: bootstrap({ events: [created] }) });
  front.calendarBff.on('post', '/calendar/events', ({ body }) => ({ status: 201, body: { ...created, visibility: body.visibility } }));
  await view.act(() => view.props('ValidatedCreateEventModal').onCreate({
    title: 'Planification interne', date: new Date(), startTime: '15:00', endTime: '16:00', category: 'meeting', service: 'direction',
    location: 'Bureau du DGS', description: '', assigneeIds: [alice.id], visibility: 'private',
  }));
  // MAIR-1380: a day shows two events, the others behind « +N autres »: the grid's data says the event is there.
  await view.waitFor(() => view.props('MonthGrid').events.some((event) => event.id === created.id) && !isCalendarPending());
  const post = front.calendarBff.requests.find((call) => call.method === 'POST');
  assert.equal(post.body.visibility, 'private');
  assert.equal(view.props('MonthGrid').events.find((event) => event.id === created.id).visibility, 'private');
});

test('MAIR-931 F7: a confirmed deletion closes every dialog, updates the page and toasts « Événement supprimé »; a recurring event mentions its repetitions', async () => {
  await renderLoadedPage(bootstrap({ events: [calendarEvent(5, { recurrence: { frequency: 'daily', interval: 1, daysOfWeek: [] } }), calendarEvent(6, { title: 'Permanence', category: 'other' })] }));
  await openEventDetails(view.props('MonthGrid').events[0]);
  const exact = (name) => (props, text, tag) => tag === 'button' && text === name;
  await view.click(exact('Supprimer'));
  assert.match(view.html, /role="alertdialog"/);
  assert.match(view.text(), /« Événement 5 » sera retiré du calendrier, avec toutes ses répétitions\. Cette action est définitive\./);
  assert.equal(front.calendarBff.calls('/calendar/events/{id}', 'DELETE').length, 0);
  let reply;
  front.calendarBff.on('delete', '/calendar/events/{id}', () => new Promise(resolve => { reply = resolve; }));
  const confirming = view.click(exact('Confirmer la suppression'));
  await view.waitFor(() => Boolean(reply));
  assert.ok(view.find('ConfirmModal').some(({ props }) => props.open && props.busy), 'the confirm button loads during the call');
  // The BFF no longer lists the deleted event (MAIR-1506: « À venir » is read again, one event is left).
  front.calendarRead({ body: bootstrap({ events: [calendarEvent(6, { title: 'Permanence', category: 'other' })] }) });
  await view.act(() => reply({ status: 204 }));
  await confirming;
  await view.waitFor(() => view.props('ValidatedEventDetailsModal').isOpen === false && toastTexts().includes('Événement supprimé'));
  assert.doesNotMatch(view.html, /role="alertdialog"|role="dialog"/);
  assert.deepEqual(view.props('MonthGrid').events.map((event) => event.id), [6]);
  assert.equal(view.props('CalendarSidebar').stats.total > 0, true);
  assert.equal(view.props('CalendarSidebar').upcoming.some(({ event }) => event.id === 5), false);
});

for (const [label, method, route, approvalStatus] of [
  ['Supprimer', 'delete', '/calendar/events/{id}', null],
  ['Valider', 'patch', '/calendar/events/{id}/approval', 'approved'],
  ['Refuser', 'patch', '/calendar/events/{id}/approval', 'rejected'],
]) {
  test(`${label}: the details dialog is busy while pending, a refusal goes to an error toast, then a confirmed retry alone changes the event`, async () => {
    await renderLoadedPage();
    const event = view.props('MonthGrid').events[0];
    await openEventDetails(event);
    let reply;
    front.calendarBff.on(method, route, () => new Promise(resolve => { reply = resolve; }));
    // Delete returns its promise, unlike the void approval handlers. Keep the
    // click pending so this assertion observes the UI before either response.
    const exact = (name) => (props, text, tag) => tag === 'button' && text === name;
    // MAIR-931: a deletion goes through the confirmation first.
    const act = async () => {
      if (label !== 'Supprimer') return view.click(exact(label));
      await view.click(exact(label));
      return view.click(exact('Confirmer la suppression'));
    };
    const pendingClick = act();
    await view.waitFor(() => Boolean(reply));
    let dialog = dialogHtml();
    // MAIR-929 C4: no saving status in the title any more; the dialog is disabled and busy.
    assert.doesNotMatch(dialog, /Enregistrement en cours…/);
    assert.match(view.html, /<fieldset[^>]*disabled=""[^>]*aria-busy="true"/);
    assert.equal(view.props('MonthGrid').events[0].approvalStatus, event.approvalStatus);
    await view.act(() => reply({ status: 403, body: apiError('FORBIDDEN', `${label} refusé`) }));
    await pendingClick;
    const refusal = label === 'Supprimer' ? `Suppression impossible — ${label} refusé` : `${label} refusé`;
    await view.waitFor(() => toastTexts().includes(refusal));
    if (label === 'Supprimer') assert.doesNotMatch(view.html, /role="alertdialog"/, 'a refused deletion returns to the details');
    dialog = dialogHtml();
    assert.doesNotMatch(dialog, new RegExp(`${label} refusé`), 'the refusal is a toast, not a title status');
    assert.match(dialog, /Événement 5/);
    assert.equal(view.props('MonthGrid').events[0].approvalStatus, event.approvalStatus);
    // A read is not an acknowledgement of this refused detail action. MAIR-1380: the week of the displayed month is
    // already read, « Actualiser » reads it again.
    await view.act(() => view.props('CalendarToolbar').onViewChange('week'));
    await view.act(() => view.props('CalendarHeader').onRefresh());
    // bootstrap, the opened event's detail (MAIR-557), the refused action and the refresh.
    await view.waitFor(() => front.pageRequests().length === 4 && !isCalendarPending() && view.find('WeekGrid').length === 1);
    assert.ok(toastTexts().includes(`${label} refusé`), 'the error toast stays until dismissed');
    assert.equal(front.calendarBff.calls(route, method.toUpperCase()).length, 1);
    front.calendarBff.on(method, route, approvalStatus
      ? { body: calendarEvent(5, { approvalStatus }) }
      : { status: 204 });
    // The error toast also contains « <label> refusé »: target the dialog button by its exact text.
    await act();
    await view.waitFor(() => !isCalendarPending() && front.calendarBff.calls(route, method.toUpperCase()).length === 2 && !view.props('ValidatedEventDetailsModal')?.saving);
    if (approvalStatus) {
      assert.equal(view.props('WeekGrid').events[0].approvalStatus, approvalStatus);
      assert.doesNotMatch(dialogHtml(), /role="alert"/);
      assert.match(view.html, /role="dialog"/);
    } else {
      assert.equal(view.props('WeekGrid').events.some(item => item.id === event.id), false);
      assert.doesNotMatch(view.html, /role="dialog"/);
    }
  });
}

test('a refused session returns to Login without an automatic logout request', async () => {
  front.userBff.on('get', '/me', { status: 401 });
  front.userBff.on('post', '/auth/logout', { status: 204 });
  front.calendarRead({ body: bootstrap() });
  view = mount(React.createElement(Page));

  await view.waitFor(() => window.location.assigned.length === 1);
  assert.deepEqual(front.userBff.sequence(), ['GET /me']);
  assert.equal(front.ownerCalls.length,0);
  assert.equal(window.location.reloads,0);
});

test('MAIR-557: the details dialog offers the actions granted by the event detail, not by the period list', async () => {
  const full = bootstrap();
  const listed = full.events.map(({ canEdit, canDelete, canValidate, createdById, description, ...event }) => event);
  let release;
  const held = new Promise((resolve) => { release = resolve; });
  await renderLoadedPage({ ...full, events: listed });
  front.calendarBff.on('get', '/calendar/events/{id}', async ({ pathParams }) => {
    await held;
    return { body: full.events.find((event) => String(event.id) === pathParams.id) };
  });

  try {
    await view.act(() => view.props('MonthGrid').onEventClick(view.props('MonthGrid').events[0]));
    await view.waitFor((html) => html.includes('role="dialog"'));
    assert.doesNotMatch(dialogHtml(), />Modifier<|>Supprimer<|>Valider</);
  } finally {
    // Released even when an assertion fails, so afterEach's settle() does not wait forever.
    await view.act(() => release());
  }
  await view.waitFor((html) => />Modifier</.test(html.slice(html.indexOf('role="dialog"'))));
  const dialog = dialogHtml();
  assert.match(dialog, />Supprimer</);
  assert.match(dialog, />Valider</);
  assert.match(dialog, /Description 5/);
  assert.deepEqual(front.calendarBff.calls('/calendar/events/{id}', 'GET').map((call) => call.pathParams.id), ['5']);
});

test('MAIR-484: one main landmark and one status region, mounted before its text, across load and refresh (RGAA 9.2, 12.6, 7.5)', async () => {
  // The header search keeps its own (empty) result-count region in its search form (MAIR-1230), and the toolbar
  // its period region (MAIR-1215): the page's is the other one.
  const statuses = (html) => withoutToastRegions(html).replace(/<form role="search" aria-label="Rechercher"[\s\S]*?<\/form>/g, '').replace(/<span role="status" class="calendar-period-status sr-only">[^<]*<\/span>/g, '').match(/<[a-z]+\b[^>]*role="status"[^>]*>[\s\S]*?<\/[a-z]+>/g) ?? [];
  const html = await renderLoadedPage();
  assert.equal((html.match(/<main\b/g) ?? []).length, 1, 'only the AppShell main landmark');
  // Loaded: the region is already there, empty, so the next load only changes its text.
  assert.deepEqual(statuses(html).map(tag => tag.replace(/<[^>]*>/g, '')), ['']);

  let reply;
  front.calendarBff.on('get', '/calendar/bootstrap', () => new Promise(resolve => { reply = resolve; }));
  await view.click('Actualiser');
  await view.waitFor(() => Boolean(reply));
  assert.deepEqual(statuses(view.html).map(tag => tag.replace(/<[^>]*>/g, '')), ['Chargement des données du calendrier…']);
  assert.equal((view.html.match(/<main\b/g) ?? []).length, 1);

  await view.act(() => reply({ body: bootstrap() }));
  await view.waitFor(() => !isCalendarPending() && view.find('MonthGrid').length === 1);
  assert.deepEqual(statuses(view.html).map(tag => tag.replace(/<[^>]*>/g, '')), ['']);
});

test('MAIR-1256 (29/11 pass): each statistic carries its type icon, « Réunion » is solid navy and « Autre » purple, « À venir » rows are padded 16', async () => {
  const ymd = (offset) => { const d = new Date(initialDate.getFullYear(), initialDate.getMonth(), initialDate.getDate() + offset); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  await renderLoadedPage(bootstrap({
    categories: [{ label: 'Réunion', value: 'meeting' }, { label: 'Animation', value: 'activity' }, { label: 'Cérémonie', value: 'ceremony' }, { label: 'Autre', value: 'other' }],
    events: [calendarEvent(21, { title: 'Conseil', date: ymd(1), category: 'meeting' }), calendarEvent(22, { title: 'Divers', date: ymd(2), category: 'other' })],
  }));
  const card = (category) => { const at = view.html.indexOf(`data-category="${category}"`); return view.html.slice(at, view.html.indexOf('</div>', at)); };
  assert.match(card('activity'), /lucide-party-popper/);
  assert.match(card('ceremony'), /lucide-landmark/);
  assert.match(card('other'), /lucide-calendar /);
  assert.match(view.html, /data-tone="secondary-strong"[^>]*>(?:<span[^>]*><\/span>)?Réunion</, '« Réunion » is solid navy');
  assert.match(view.html, /data-tone="purple"[^>]*>(?:<span[^>]*><\/span>)?Autre</, '« Autre » is purple');
  // MAIR-1380 (artifact `.up-row`): 10 × 12 px padding, 10 px radius.
  assert.match(view.html, /calendar-upcoming-item [^"]*rounded-\[10px\][^"]*bg-\[var\(--mairie-surface-raised\)\] px-3 py-2\.5 /);
  const css = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'src/modules/calendar/calendar.css'), 'utf8');
  assert.match(css, /\.calendar-stats \[data-m360-component~="Metric"\] \{\s*font-size: 1\.75rem !important;\s*line-height: 2\.625rem !important;/);
});
