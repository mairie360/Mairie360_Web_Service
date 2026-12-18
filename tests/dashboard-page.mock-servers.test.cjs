const { inertNotifications } = require('./support/inert-notifications.cjs');
const assert = require('node:assert/strict');
const path = require('node:path');
const { test, before, after, beforeEach, afterEach } = require('node:test');
const { ROOT } = require('./support/load-ts.cjs');
const { installReactRuntime, mount } = require('./support/server-view.cjs');

// HTML of the dashboard page (src/app/page.tsx) rendered with react-dom/server against the mocked
// BFF_Dashboard: the real page and the Dashboard section components of @mairie360/lib-components are rendered, the
// hook state is kept between render passes (tests/support/server-view.cjs), so the markup reflects what the
// BFF answered through the contract-gated proxy.

const { router } = installReactRuntime();
const React = require('react');
const { FrontApp } = require('./support/front-app.cjs');
const { bootstrapResponse } = require('./support/fixtures.cjs');
const { ContractMockServer } = require('./support/contract-mock-server.ts');
const { OpenApiContract } = require('./support/openapi-contract.ts');
const { setBrowserFrontUrls } = require('../src/lib/front-urls.ts');

// MAIR-1235: every section is a route of the single front. The dashboard opens them through the client router (the
// shared shell stays in place); the URLs of the former fronts are still configured below, and ignored.
const DashboardPage = require('../src/modules/dashboard/components/DashboardPage/index.ts').default;
const { AppFrame } = require('../src/components/AppFrame/index.ts');
// MAIR-1235: the section as the root layout mounts it, inside the one shared shell.
const Home = (props) => React.createElement(AppFrame, { notifications: inertNotifications }, React.createElement(DashboardPage, props));

const dashboardBff = new ContractMockServer('DASHBOARD_BFF', OpenApiContract.load(path.join(ROOT, 'contracts', 'openapi.json')));
const front = new FrontApp();
const TOKEN = 'contract-session-token';
let view;
/** Full page navigations of the page: none is expected towards a section. */
let assigned = [];
/** The client route the page last opened, and the same as a URL of the front. */
const opened = () => router.pushes.at(-1);
const openedUrl = () => new URL(opened(), front.origin);

before(async () => {
  await dashboardBff.start();
  process.env.MAIRIE360_BFF_URL = dashboardBff.url;
  front.allow(dashboardBff.url).install();
});
after(async () => {
  front.uninstall();
  await dashboardBff.stop();
});
beforeEach(() => {
  router.reset();
  assigned = [];
  // What the root layout reads from the runtime environment and hands to the browser.
  setBrowserFrontUrls({
    LOGIN_FRONT_URL: 'https://login.test.example/',
    CALENDAR_FRONT_URL: 'https://calendar.test.example/',
    PROJECT_FRONT_URL: 'https://project.test.example/',
    FILES_FRONT_URL: 'https://files.test.example/',
    MESSAGE_FRONT_URL: 'https://message.test.example/',
    SETTINGS_FRONT_URL: 'https://settings.test.example/',
    ADMINISTRATION_FRONT_URL: 'https://admin.test.example/',
  });
  dashboardBff.reset();
  front.reset();
  front.cookies.accessToken = TOKEN;
  global.window = { location: { href: `${front.origin}/`, assign: (href) => assigned.push(href) } };
});
afterEach(() => {
  view?.unmount();
  view = undefined;
  delete global.window;
  assert.deepEqual([...front.violations, ...dashboardBff.violations], []);
});

const upstreamCalls = () => dashboardBff.requests.map((call) => `${call.method} ${call.template}`);

async function renderLoadedPage(body = bootstrapResponse()) {
  dashboardBff.on('get', '/dashboard/bootstrap', { body });
  view = mount(React.createElement(Home));
  return view.waitFor((html) => !html.includes('Chargement du tableau de bord'));
}

// Deliberately malformed successful replies, not published-contract conformance claims.
const unusableBootstraps = [
  ['null', () => null], ['array', () => []], ['missing collections', () => ({ userFirstName: 'Unverified' })],
  ['invalid first name', () => bootstrapResponse({ userFirstName: null })],
  ['projects object', () => bootstrapResponse({ projects: {} })],
  ['tasks object', () => bootstrapResponse({ tasks: {} })],
  ['events object', () => bootstrapResponse({ events: {} })],
  ['sources null', () => bootstrapResponse({ sources: null })],
  ['sources array', () => bootstrapResponse({ sources: [] })],
  ...['projects', 'tasks', 'calendar'].flatMap(source => [
    [`missing ${source} source`, () => { const body = bootstrapResponse(); delete body.sources[source]; return body; }],
    [`invalid ${source} source`, () => { const body = bootstrapResponse(); body.sources[source] = 'unknown'; return body; }],
  ]),
  ...['projects', 'tasks', 'events'].map(collection => [
    `null ${collection} entry`, () => bootstrapResponse({ [collection]: [null] }),
  ]),
  ...[
    ['projects', 'id', 9], ['projects', 'title', {}], ['projects', 'progress', '50'],
    ['projects', 'status', 'unknown'], ['projects', 'dueDate', null],
    ['tasks', 'id', 9], ['tasks', 'projectId', null], ['tasks', 'title', false],
    ['tasks', 'dueDate', {}], ['tasks', 'priority', 'unknown'],
    ['events', 'id', false], ['events', 'title', {}], ['events', 'date', 9],
    ['events', 'startTime', 9], ['events', 'location', {}],
  ].map(([collection, key, value]) => [
    `${collection}.${key}`, () => { const body = bootstrapResponse(); body[collection][0][key] = value; return body; },
  ]),
];
for (const [label, body] of unusableBootstraps) {
  test(`unusable initial bootstrap (${label}) exposes controlled GET-only recovery`, async () => {
    dashboardBff.on('get', '/dashboard/bootstrap', { body: body(), outOfContract: true });
    view = mount(React.createElement(Home));
    // MAIR-1378 (artifact `erreur`): one card in place of the tiles, the front's explanation of incoherent data.
    await view.waitFor(html => html.includes('dashboard-failure'));
    assert.match(view.text(), /Le tableau de bord est temporairement indisponible\.[^]*Les données reçues du tableau de bord sont incohérentes/);
    assert.equal(view.find('DashboardRecentProjects').length, 0);
    assert.deepEqual(upstreamCalls(), ['GET /dashboard/bootstrap']);
    dashboardBff.on('get', '/dashboard/bootstrap', { body: bootstrapResponse() });
    await view.click((_props, text, tag) => tag === 'button' && text === 'Réessayer');
    await view.waitFor(html => html.includes('Budget participatif'));
    assert.doesNotMatch(view.html, /dashboard-failure|role="alert" data-tone="danger"|incohérentes/);
    assert.deepEqual(upstreamCalls(), Array(2).fill('GET /dashboard/bootstrap'));
  });
  test(`unusable refreshed bootstrap (${label}) keeps confirmed cards and identity`, async () => {
    await renderLoadedPage(bootstrapResponse({ sources: { projects: 'available', tasks: 'available', calendar: 'unavailable' } }));
    // Isolate the existing logout-error path without a valid Login destination.
    setBrowserFrontUrls({ PROJECT_FRONT_URL: 'https://project.test.example/' });
    await view.act(() => view.props('AppShell').onLogout());
    dashboardBff.on('get', '/dashboard/bootstrap', { body: body(), outOfContract: true });
    // MAIR-1378: the unavailable calendar is retried from its own tile.
    await view.click((props, text, tag) => tag === 'button' && text === 'Réessayer');
    await view.waitFor(html => html.includes('incohérentes'));
    assert.equal(view.props('AppShell').user.first_name, 'Alice');
    assert.match(view.text(), /Budget participatif/);
    assert.match(view.text(), /Les dernières données reçues restent affichées/);
    assert.match(view.text(), /La déconnexion est temporairement indisponible/);
    await view.act(() => view.props('DashboardPendingTasks').onSelect(view.props('DashboardPendingTasks').tasks[0]));
    assert.equal(opened(), '/projets?project=project-42&task=task-2');
    assert.equal(upstreamCalls().length, 2, 'no automatic retry or mutation from retained cards');
    dashboardBff.on('get', '/dashboard/bootstrap', { body: bootstrapResponse({ userFirstName: 'Nouveau confirmé', projects: [], tasks: [], events: [] }) });
    await view.click((_props, text, tag) => tag === 'button' && text === 'Réessayer le chargement');
    await view.waitFor(html => /Bon(?:jour|soir) Nouveau confirmé/.test(html));
    assert.doesNotMatch(view.html, /incohérentes|Budget participatif/);
    assert.match(view.text(), /Aucun projet récent|Aucune tâche en attente|Aucun événement à venir/);
    assert.match(view.text(), /La déconnexion est temporairement indisponible/);
    assert.deepEqual(upstreamCalls(), Array(3).fill('GET /dashboard/bootstrap'));
  });
}

test('optional event fields and unrecognized display text remain usable bootstrap data', async () => {
  const body = bootstrapResponse({ events: [{ id: 0, title: '', date: '2028-02-29' },
    { id: 'unusable-date', title: 'Unusable date value', date: '2026-02-31' }] });
  body.projects[0].dueDate = '3';
  body.tasks[0].dueDate = '';
  body.userFirstName = '';
  body.metrics.totalProjects = null;
  body.metrics.eventsThisMonth = null;
  await renderLoadedPage(body);
  assert.doesNotMatch(view.html, /role="alert" data-tone="danger"/);
  assert.match(view.text(), /Bienvenue sur votre espace Mairie360\./);
  assert.equal(view.props('DashboardRecentProjects').projects[0].dueDate, '3');
  assert.equal(view.props('DashboardPendingTasks').tasks[0].dueLabel, 'Sans échéance');
  assert.deepEqual(view.props('DashboardUpcomingEvents').events.map(event => event.id), ['0']);
  assert.match(view.text(), /Certains événements reçus/);
  // No count from the BFF: the tile titles stay alone.
  assert.doesNotMatch(view.text(), /Projets récents ·|Événements à venir ·/);
  assert.deepEqual(upstreamCalls(), ['GET /dashboard/bootstrap']);
});

test('MAIR-1255 business journey: the dashboard opens, each panel shows its items under a bare title and links to its module', async () => {
  setBrowserFrontUrls({
    LOGIN_FRONT_URL: 'https://login.test.example/', CALENDAR_FRONT_URL: 'https://calendar.test.example/',
    PROJECT_FRONT_URL: 'https://project.test.example/', ELEARNING_FRONT_URL: 'https://elearning.test.example/',
  });
  const html = await renderLoadedPage();
  const text = view.text();
  // The four panel titles stand alone: no « · 17 projets » nor « · 2 en septembre » although the BFF sent both counts.
  for (const title of ['Projets récents', 'Tâches en attente', 'Événements à venir', 'Mes formations']) {
    assert.match(html, new RegExp(`>${title}</h2>`), `${title} is a bare heading`);
  }
  assert.doesNotMatch(text, /Projets récents ·|Événements à venir ·|17 projets|en septembre/);
  assert.doesNotMatch(html, /dashboard-panel-indicator/);
  // Each panel shows what the BFF returned, dates written « 1 déc. 2026 », never « 01/12/2026 ».
  for (const expected of ['Budget participatif', '1 déc. 2026', 'Rénovation de la médiathèque', '30 juin 2026',
    'Validation', 'Échéance : En retard · 1 nov. 2026', 'Conseil municipal', 'Permanence', 'Accueil du public', 'Protection des données']) {
    assert.ok(text.includes(expected), `${expected} is rendered`);
  }
  assert.doesNotMatch(text, /\d{2}\/\d{2}\/\d{4}/);
  // Event date block: day without a leading zero, then the lowercase abbreviated month.
  assert.match(html, /class="dashboard-event-date"><span[^>]*>18<\/span><span[^>]*dashboard-event-month[^>]*>sept\.<\/span>/);
  // Each panel links to its module.
  const actions = [...html.matchAll(/<a\b[^>]*class="[^"]*dashboard-panel-action[^"]*"[^>]*>([^<]*)<\/a>/g)]
    .map(([tag, label]) => [label, /href="([^"]*)"/.exec(tag)[1]]);
  // MAIR-1235: on the routes of the single origin, whatever former front URLs are configured.
  assert.deepEqual(actions, [
    ['Voir les projets', `${front.origin}/projets`],
    // MAIR-1421 F19: the tasks of the project of the first pending task, not the list of projects.
    ['Voir les tâches', `${front.origin}/projets?project=project-42&amp;tab=tasks`],
    ['Ouvrir le calendrier', `${front.origin}/calendrier`],
    ['Voir les formations', `${front.origin}/e-learning`],
  ]);
  // The content is not capped to a centred column any more.
  assert.doesNotMatch(html, /max-w-\[1520px\]/);
  assert.deepEqual(upstreamCalls(), ['GET /dashboard/bootstrap']);
});

test('the first pass renders the loading state, the next one the data of GET /dashboard/bootstrap', async () => {
  dashboardBff.on('get', '/dashboard/bootstrap', { body: bootstrapResponse() });
  view = mount(React.createElement(Home));

  assert.equal(view.passes, 1);
  assert.equal((view.html.match(/<h1\b/g) || []).length, 1);
  // MAIR-899: the announcement is for screen readers; the tiles are drawn at once with 3 skeleton rows each.
  assert.match(view.html, /<p role="status" class="sr-only">Chargement du tableau de bord…<\/p>/);
  assert.match(view.html, /Bon(?:jour|soir)/);
  for (const title of ['Projets récents', 'Tâches en attente', 'Événements à venir', 'Mes formations']) assert.match(view.html, new RegExp(title));
  assert.equal((view.html.match(/data-skeleton="/g) || []).length, 12);
  assert.equal(view.props('DashboardRecentProjects').loading, true);

  const html = await view.waitFor((current) => !current.includes('Chargement du tableau de bord'));

  assert.deepEqual(upstreamCalls(), ['GET /dashboard/bootstrap']);
  assert.equal(dashboardBff.requests[0].headers.authorization, `Bearer ${TOKEN}`);
  assert.doesNotMatch(html, /role="alert" data-tone="danger"/);
  assert.doesNotMatch(html, /<main\b[^>]*>0(?:<|$)/, 'The zero unusable-event count is not rendered as text');
  assert.match(view.text(), /Bon(?:jour|soir) Alice/);
  assert.equal(view.find('AppShell').length, 1);
  assert.doesNotMatch(html, /<aside\b[^]*?<footer\b[^]*?<\/footer>[^]*?<\/aside>/);
  // MAIR-1106: the page base of lib-components 2.3 has no footer.
  assert.doesNotMatch(html, /<footer\b|role="contentinfo"/);
  assert.equal(view.props('AppShell').activeItem, 'dashboard');
  assert.equal(view.props('AppShell').user.first_name, 'Alice');
  assert.equal(view.props('AppShell').hrefs.profile, '/parametres');
  assert.equal(view.props('AppShell').isAdmin, false);
  assert.equal(typeof view.props('AppShell').onLogout, 'function');
  assert.doesNotMatch(html, />Administration</);
  assert.match(html, /aria-label="Notifications"/);
  assert.doesNotMatch(view.text(), /Projets accessibles|Actions rapides|Voir les rapports/);
  for (const expected of ['Budget participatif', 'Rénovation de la médiathèque', 'Validation', 'Relecture', 'Conseil municipal', 'Permanence']) {
    assert.match(view.text(), new RegExp(expected), `${expected} is rendered`);
  }
  // MAIR-1421 F20: the project « en revue » of the BFF keeps its status (it was shown « En cours »).
  assert.deepEqual(view.props('DashboardRecentProjects').projects.map((project) => project.status), ['review', 'completed']);
  assert.match(view.text(), /En revue/);
  assert.equal(view.find('DashboardQuickActions').length, 0);
  assert.match(view.text(), /1 déc\. 2026/);
  assert.match(view.text(), /30 juin 2026/);
  assert.match(view.text(), /1 nov\. 2026/);
  assert.match(view.text(), /Sans échéance/);
});

test('MAIR-1267 the account-menu logout ends the session through the single BFF, then opens Login', async () => {
  const destinations = [];
  global.window.location.replace = (href) => destinations.push(href);
  front.cookies.refreshToken = 'dashboard-refresh';
  dashboardBff.on('post', '/auth/logout', { status: 204 });
  await renderLoadedPage();
  // MAIR-919: the lib Header confirms first (confirmLogout left to its default), and the
  // returned promise keeps « Se déconnecter » loading until Login opens.
  assert.notEqual(view.props('AppShell').headerProps?.confirmLogout, false);
  let pending;
  await view.act(() => { pending = view.props('AppShell').onLogout(); return pending; });
  assert.ok(pending instanceof Promise);

  assert.deepEqual(destinations, ['https://login.test.example/']);
  assert.deepEqual(front.calls.map(({ side, method, url }) => `${side} ${method} ${url.pathname}`), [
    'browser GET /dashboard/bootstrap',
    'server GET /dashboard/bootstrap',
    'browser POST /api/auth/logout',
    'server POST /auth/logout',
  ]);
  assert.deepEqual(upstreamCalls(), ['GET /dashboard/bootstrap', 'POST /auth/logout']);
  assert.deepEqual(dashboardBff.calls('/auth/logout', 'post')[0].body, { refresh_token: 'dashboard-refresh' });
  assert.equal(front.cookies.accessToken, undefined);
  assert.equal(front.cookies.refreshToken, undefined);
});

// MAIR-1285: a refused revocation still clears the session and ends on Login.
test('MAIR-1285 a refused account-menu logout clears the session and ends on Login', async () => {
  const destinations = [];
  global.window.location.replace = (href) => destinations.push(href);
  front.cookies.refreshToken = 'dashboard-refresh';
  dashboardBff.on('post', '/auth/logout', { status: 503, body: { error: { code: 'SERVICE_UNAVAILABLE', message: 'Indisponible', details: [] } }, outOfContract: true });
  await renderLoadedPage();
  await view.act(() => view.props('AppShell').onLogout());
  assert.equal(dashboardBff.calls('/auth/logout', 'post').length, 1);
  assert.equal(destinations.length, 1);
  assert.equal(new URL(destinations[0]).hostname.startsWith('login'), true);
  assert.equal(front.cookies.accessToken, undefined);
  assert.equal(front.cookies.refreshToken, undefined);
});

test('unrecognized project/task deadlines stay verbatim rather than becoming invented calendar days', async () => {
  const body = bootstrapResponse();
  body.projects[0].dueDate = '3';
  body.tasks[0].dueDate = '2026-02-31';
  await renderLoadedPage(body);
  assert.equal(view.props('DashboardRecentProjects').projects[0].dueDate, '3');
  assert.equal(view.props('DashboardPendingTasks').tasks[0].dueLabel, '2026-02-31');
  assert.doesNotMatch(view.text(), /2001|3 mars 2026/);
  assert.deepEqual(upstreamCalls(), ['GET /dashboard/bootstrap']);
});

test('partially unusable event dates retain only valid returned events and offer read-only recovery', async () => {
  await renderLoadedPage(bootstrapResponse({ events: [
    { id: 'bad', title: 'Impossible calendar date', date: '2026-02-31', startTime: '09:00' },
    { id: 'good', title: 'Returned leap day', date: '2028-02-29', startTime: '09:00' },
  ] }));
  assert.deepEqual(view.props('DashboardUpcomingEvents').events.map(event => event.id), ['good']);
  assert.match(view.text(), /Certains événements reçus ont une date ou une heure illisible/);
  assert.doesNotMatch(view.text(), /Impossible calendar date/);
  // The server-view collector can revisit a shared host node; count real rendered controls.
  // MAIR-608: the lib RetryButton carries its icon before the label.
  assert.equal((view.html.match(/<button\b[^>]*>(?:<svg\b[^]*?<\/svg>)?Actualiser les dates illisibles<\/button>/g) ?? []).length, 1);
  assert.match(view.text(), /Budget participatif/);
  assert.deepEqual(upstreamCalls(), ['GET /dashboard/bootstrap']);
});

test('all unusable event dates are not a confirmed empty result and an explicit GET can recover them', async () => {
  await renderLoadedPage(bootstrapResponse({ events: [
    { id: 'bad', title: 'Unusable event date', date: '2026-02-31', startTime: '09:00' },
  ] }));
  assert.match(view.text(), /Les événements reçus ne peuvent pas être affichés/);
  assert.doesNotMatch(view.text(), /Aucun événement à venir|Unusable event date/);
  assert.equal(view.find('DashboardUpcomingEvents').length, 0);
  dashboardBff.on('get', '/dashboard/bootstrap', { body: bootstrapResponse() });
  await view.fire((_props, text, tag) => tag === 'button' && text === 'Actualiser les dates illisibles', 'onClick');
  await view.waitFor(html => html.includes('Conseil municipal'));
  assert.doesNotMatch(view.text(), /date ou une heure illisible|Les événements reçus ne peuvent pas être affichés/);
  assert.deepEqual(upstreamCalls(), ['GET /dashboard/bootstrap', 'GET /dashboard/bootstrap']);
  assert.equal(view.props('DashboardUpcomingEvents').events.length, 2);
});

test('confirmed empty event dates keep the existing empty label without a date-recovery warning', async () => {
  await renderLoadedPage(bootstrapResponse({ events: [] }));
  assert.match(view.text(), /Aucun événement à venir/);
  assert.doesNotMatch(view.text(), /date ou une heure illisible|Actualiser les dates illisibles/);
});

test('an unavailable source is announced above the real sections', async () => {
  const html = await renderLoadedPage(bootstrapResponse({ sources: { projects: 'available', tasks: 'unavailable', calendar: 'available' } }));

  // MAIR-915, MAIR-1378: a lib WarningAlert (role status), not dismissible, one line under the welcome (artifact).
  assert.match(html, /<h1\b[^]*?class="dashboard-notices"><div[^>]*role="status" data-tone="warning" data-size="s"[^]*?Certaines données sont temporairement indisponibles\./);
  assert.doesNotMatch(html, /Actualiser les données indisponibles/);
  assert.match(view.text(), /Budget participatif/);
});

test('MAIR-1235 the shared sidebar opens the settings section in place without exposing an unknown admin role', async () => {
  const html = await renderLoadedPage();
  const navigation = view.props('DesktopNavigation');

  assert.equal(navigation.isAdmin, false);
  assert.doesNotMatch(html, />Administration</);
  // MAIR-1106: Agent entries, « E-learning » instead of « Formation », no Workflows.
  // MAIR-1260 (lib 2.9.0): the artifact order of the shared navigation.
  assert.deepEqual(navigation.sidebarProps.items.map((item) => item.label), ['Tableau de bord', 'Projets', 'Calendrier', 'Messagerie', 'E-learning', 'Administration', 'Paramètres']);
  assert.doesNotMatch(html, />Formation<|Workflows/);
  // MAIR-883 / MAIR-1223: the commune of the bootstrap through the shell's single `commune` prop, shown by the shared
  // header and navigation, never the lib's placeholder name.
  assert.equal(view.props('AppShell').commune, 'Saint-Pierre');
  assert.equal(view.props('Header').commune, 'Saint-Pierre');
  assert.equal(navigation.sidebarProps.brandLabel, 'Saint-Pierre');
  assert.doesNotMatch(html, /Saint-André/);
  await view.click((_props, text, tag) => tag === 'button' && /Paramètres/.test(text));
  assert.deepEqual(router.pushes, ['/parametres']);
  assert.deepEqual(assigned, []);
});

test('empty BFF collections stay empty instead of showing library fixtures', async () => {
  const html = await renderLoadedPage(bootstrapResponse({ projects: [], tasks: [], events: [], metrics: { totalProjects: 0, eventsThisMonth: 0, eventsPeriod: { from: '2026-09-01', to: '2026-09-30' } } }));

  assert.match(html, /Aucun projet récent\./);
  assert.match(html, /Aucune tâche en attente\./);
  assert.match(html, /Aucun événement à venir\./);
  assert.doesNotMatch(html, /Actions rapides|Voir les rapports|Budget participatif|Conseil municipal/);
});

test('a BFF error is rendered as an alert and the dashboard stays unavailable', async () => {
  dashboardBff.on('get', '/dashboard/bootstrap', { status: 502, body: { error: { message: 'BFF Project injoignable' } }, outOfContract: true });
  view = mount(React.createElement(Home));

  const html = await view.waitFor((current) => current.includes('dashboard-failure'));

  // MAIR-915, MAIR-1378 (artifact `erreur`): one card under the welcome, the error DataState announced as an alert,
  // a solid « Réessayer »; the service message never reaches the agent and no page banner is shown.
  assert.match(html, /class="dashboard-failure"[^]*?data-state="error"[^]*?Le tableau de bord est temporairement indisponible\.[^]*?Le service n’a pas répondu\. Vos projets, tâches, événements et formations s’afficheront dès qu’il répondra\./);
  assert.doesNotMatch(html, /BFF Project injoignable|502/);
  assert.doesNotMatch(html, /data-tone="danger"|Réessayer le chargement/);
  assert.equal((html.match(/<h1\b/g) || []).length, 1);
  assert.equal(view.find('DashboardRecentProjects').length, 0);
});

test('an unreachable proxy target becomes the controlled error of the page', async () => {
  const closed = await require('./support/contract-mock-server.ts').unreachableUrl();
  front.allow(closed);
  process.env.MAIRIE360_BFF_URL = closed;
  try {
    view = mount(React.createElement(Home));
    const html = await view.waitFor((current) => current.includes('dashboard-failure'));
    assert.match(html, /class="dashboard-failure"[^]*?Le tableau de bord est temporairement indisponible\./);
    assert.deepEqual(upstreamCalls(), []);
  } finally {
    process.env.MAIRIE360_BFF_URL = dashboardBff.url;
  }
});

test('an initial refusal offers explicit recovery using only the published bootstrap GET', async () => {
  dashboardBff.on('get', '/dashboard/bootstrap', { status: 503, body: { error: { message: 'Chargement refusé' } }, outOfContract: true });
  view = mount(React.createElement(Home));
  await view.waitFor((html) => html.includes('dashboard-failure'));
  assert.equal(view.html.match(/>Réessayer<\/button>/g)?.length, 1);
  assert.equal(dashboardBff.requests.length, 1, 'there is no automatic retry');
  dashboardBff.on('get', '/dashboard/bootstrap', { body: bootstrapResponse() });
  await view.click((props, text, tag) => tag === 'button' && text === 'Réessayer');
  await view.waitFor((html) => html.includes('Budget participatif') && !html.includes('dashboard-failure'));
  assert.deepEqual(upstreamCalls(), ['GET /dashboard/bootstrap', 'GET /dashboard/bootstrap']);
  assert.doesNotMatch(view.html, /Réessayer|Actualiser les données indisponibles|Actions rapides/);
});

test('partial data stays visible through a refused recovery and a later complete response replaces it', async () => {
  await renderLoadedPage(bootstrapResponse({ events: [], sources: { projects: 'available', tasks: 'available', calendar: 'unavailable' } }));
  dashboardBff.on('get', '/dashboard/bootstrap', { status: 503, body: { error: { message: 'Actualisation refusée' } }, outOfContract: true });
  // MAIR-1378 (artifact): no page button for an unavailable source, its tile retries.
  assert.doesNotMatch(view.html, /Actualiser les données indisponibles/);
  await view.click((props, text, tag) => tag === 'button' && text === 'Réessayer');
  await view.waitFor((html) => html.includes('role="alert" data-tone="danger"'));
  assert.doesNotMatch(view.html, /Actualisation refusée/, 'the service message never reaches the agent (MAIR-915)');
  assert.match(view.text(), /Budget participatif/);
  assert.match(view.text(), /Les dernières données reçues restent affichées/);
  assert.match(view.text(), /Certaines données sont temporairement indisponibles/);
  // MAIR-915 (F2): the refused refresh is announced by an error toast.
  assert.match(view.text(), /Le tableau de bord est toujours indisponible/);
  dashboardBff.on('get', '/dashboard/bootstrap', { body: bootstrapResponse({ projects: [] }) });
  await view.click((props, text, tag) => tag === 'button' && text === 'Réessayer le chargement');
  await view.waitFor((html) => html.includes('Conseil municipal') && !html.includes('role="alert" data-tone="danger"'));
  assert.match(view.text(), /Tableau de bord à jour/);
  assert.match(view.text(), /Toutes les données ont été récupérées\./);
  assert.match(view.text(), /Aucun projet récent/);
  assert.doesNotMatch(view.text(), /Budget participatif|indisponibles|Actualisation refusée/);
  assert.deepEqual(upstreamCalls(), ['GET /dashboard/bootstrap', 'GET /dashboard/bootstrap', 'GET /dashboard/bootstrap']);
});

test('composed read recovery replaces retained cards only after confirmed empty bootstrap', async () => {
  dashboardBff.on('get', '/dashboard/bootstrap', { status: 503, body: { error: { message: 'Lecture initiale refusée' } }, outOfContract: true });
  view = mount(React.createElement(Home));
  await view.waitFor((html) => html.includes('dashboard-failure'));
  assert.equal(upstreamCalls().length, 1);
  dashboardBff.on('get', '/dashboard/bootstrap', { body: bootstrapResponse({ events: [], sources: { projects: 'available', tasks: 'available', calendar: 'unavailable' } }) });
  await view.click((props, text, tag) => tag === 'button' && text === 'Réessayer');
  await view.waitFor((html) => html.includes('Budget participatif'));
  dashboardBff.on('get', '/dashboard/bootstrap', { status: 503, body: { error: { message: 'Nouvelle lecture refusée' } }, outOfContract: true });
  await view.click((props, text, tag) => tag === 'button' && text === 'Réessayer');
  await view.waitFor((html) => html.includes('role="alert" data-tone="danger"'));
  assert.match(view.text(), /Budget participatif|Les dernières données reçues restent affichées/);
  await view.act(() => view.props('DashboardPendingTasks').onSelect(view.props('DashboardPendingTasks').tasks[0]));
  assert.equal(opened(), '/projets?project=project-42&task=task-2');
  assert.equal(upstreamCalls().length, 3, 'retained card navigation is not a retry');
  dashboardBff.on('get', '/dashboard/bootstrap', { body: bootstrapResponse({ projects: [], tasks: [], events: [], userFirstName: 'Confirmé', metrics: { totalProjects: 0, eventsThisMonth: 0, eventsPeriod: { from: '2026-09-01', to: '2026-09-30' } } }) });
  await view.click((props, text, tag) => tag === 'button' && text === 'Réessayer le chargement');
  await view.waitFor((html) => /Bon(?:jour|soir) Confirmé/.test(html) && !html.includes('role="alert" data-tone="danger"'));
  for (const text of ['Aucun projet récent', 'Aucune tâche en attente', 'Aucun événement à venir']) assert.ok(view.text().includes(text));
  assert.doesNotMatch(view.html, /Budget participatif|Nouvelle lecture refusée|Actualiser les données indisponibles|Réessayer/);
  assert.deepEqual(upstreamCalls(), Array(4).fill('GET /dashboard/bootstrap'));
});

test('MAIR-1235 the tiles open the projects and calendar sections in place', async () => {
  await renderLoadedPage();
  assert.doesNotMatch(view.html, /Actions rapides|Voir les rapports|Projets accessibles/);
  await view.act(() => view.props('DashboardRecentProjects').onViewAll());
  await view.act(() => view.props('DashboardRecentProjects').onSelect(view.props('DashboardRecentProjects').projects[0]));
  await view.act(() => view.props('DashboardPendingTasks').onSelect(view.props('DashboardPendingTasks').tasks[0]));
  await view.act(() => view.props('DashboardUpcomingEvents').onOpenCalendar());
  assert.deepEqual(router.pushes, ['/projets', '/projets?project=project-42', '/projets?project=project-42&task=task-2', '/calendrier']);
  assert.deepEqual(assigned, [], 'no full page load: the shell stays in place');
  assert.deepEqual(upstreamCalls(), ['GET /dashboard/bootstrap'], 'navigation never calls the BFF again');
});

test('project links encode the BFF identifiers', async () => {
  await renderLoadedPage(bootstrapResponse({
    projects: [{ id: 'project/42', title: 'Budget', progress: 0, status: 'review', dueDate: '2026-12-01' }],
    tasks: [{ id: 'task & 2', title: 'Validation', dueDate: '', priority: 'high', completed: false, projectId: 'project/42' }],
  }));

  await view.act(() => view.props('DashboardPendingTasks').onSelect(view.props('DashboardPendingTasks').tasks[0]));
  const destination = openedUrl();
  assert.equal(destination.pathname, '/projets');
  assert.equal(destination.searchParams.get('project'), 'project/42');
  assert.equal(destination.searchParams.get('task'), 'task & 2');
  assert.deepEqual(upstreamCalls(), ['GET /dashboard/bootstrap']);
});

test('selecting an upcoming event deep-links to its date and ID without another BFF call', async () => {
  await renderLoadedPage();

  const section = view.props('DashboardUpcomingEvents');
  await view.act(() => section.onSelect(section.events[0]));

  const destination = openedUrl();
  assert.equal(destination.pathname, '/calendrier');
  assert.equal(destination.searchParams.get('date'), section.events[0].startsAt.slice(0, 10));
  assert.equal(destination.searchParams.get('event'), section.events[0].id);
  assert.deepEqual(upstreamCalls(), ['GET /dashboard/bootstrap']);
});

const cardNavigationActions = [
  () => view.props('DashboardRecentProjects').onViewAll(),
  () => view.props('DashboardPendingTasks').onViewAll(),
  () => view.props('DashboardUpcomingEvents').onOpenCalendar(),
  () => { const section = view.props('DashboardRecentProjects'); section.onSelect(section.projects[0]); },
  () => { const section = view.props('DashboardPendingTasks'); section.onSelect(section.tasks[0]); },
  () => { const section = view.props('DashboardUpcomingEvents'); section.onSelect(section.events[0]); },
];

// MAIR-1235: a former front URL, missing or not, no longer decides where a card leads.
for (const [fault, destination] of [
  ['missing', undefined], ['blank', '   '], ['malformed', 'not-an-absolute-url'], ['unsupported protocol', 'ftp://front.example.test/'],
  ['another front', 'https://project.test.example/?source=dashboard'],
]) {
  test(`MAIR-1235 the cards open their section whatever the former front URL is (${fault})`, async () => {
    setBrowserFrontUrls(destination === undefined ? {} : { PROJECT_FRONT_URL: destination, CALENDAR_FRONT_URL: destination });
    await renderLoadedPage();

    for (const action of cardNavigationActions) await view.act(action);

    assert.deepEqual(router.pushes.map((route) => new URL(route, front.origin).pathname),
      ['/projets', '/projets', '/calendrier', '/projets', '/projets', '/calendrier']);
    assert.deepEqual(assigned, []);
    assert.match(view.text(), /Budget participatif/);
    assert.deepEqual(upstreamCalls(), ['GET /dashboard/bootstrap'], 'navigation does not replay a read or mutation');
  });
}

test('MAIR-889: the user menu gets the full name and the role of the bootstrap', async () => {
  await renderLoadedPage();
  assert.deepEqual(view.props('AppShell').user, { first_name: 'Alice', last_name: 'Martin', name: 'Alice Martin', role: 'Agent' });
});

test('MAIR-889 / MAIR-883: without role nor commune, no empty label and no placeholder commune', async () => {
  await renderLoadedPage(bootstrapResponse({ userLastName: '', userRole: null, communeName: null }));
  assert.deepEqual(view.props('AppShell').user, { first_name: 'Alice' });
  assert.equal(view.props('AppShell').commune, undefined);
  assert.equal(view.props('Header').showCommune, false);
  assert.equal(view.props('DesktopNavigation').sidebarProps.brandLabel, undefined);
  assert.doesNotMatch(view.html, /Saint-André|Commune de/);
});

test('MAIR-1110: « Mes formations » lists the trainings and opens them in the e-learning section', async () => {
  await renderLoadedPage();
  // MAIR-1378 (artifact): the modules completed, « 3 modules sur 3 » once done.
  assert.match(view.text(), /Mes formations[^]*Accueil du public[^]*Module 2 sur 5 · avant le 15 déc\.(?: 2026)?[^]*Protection des données[^]*3 modules sur 3/);
  const trainings = view.props('DashboardTrainings');
  await view.act(() => trainings.onSelect(trainings.trainings[0]));
  await view.act(() => trainings.onViewAll());
  assert.deepEqual(router.pushes, ['/e-learning?course=4', '/e-learning']);
  assert.deepEqual(assigned, []);
  assert.deepEqual(upstreamCalls(), ['GET /dashboard/bootstrap']);
});

test('MAIR-1110: unavailable trainings show their own state without the page banner', async () => {
  await renderLoadedPage(bootstrapResponse({ trainings: [], sources: { projects: 'available', tasks: 'available', calendar: 'available', trainings: 'unavailable' } }));
  // MAIR-1255 (artifact): the tile names the module that did not answer and offers « Réessayer ».
  assert.match(view.text(), /Formations indisponibles\. Le module E-learning ne répond pas\. Réessayer/);
  assert.doesNotMatch(view.text(), /Certaines données sont temporairement indisponibles/);
});

test('MAIR-1110: a bare formation id opens the training too, any other id the catalogue', () => {
  const { trainingHref } = require('../src/modules/dashboard/components/DashboardPage/components/DashboardGrid/dashboard-links.ts');
  assert.equal(trainingHref('training-4'), `${front.origin}/e-learning?course=4`);
  assert.equal(trainingHref('42'), `${front.origin}/e-learning?course=42`);
  assert.equal(trainingHref('formation-x'), `${front.origin}/e-learning`);
  // Without a page origin nor MAIRIE360_FRONT_URL the section has no URL: the card opens nothing.
  const previous = process.env.MAIRIE360_FRONT_URL;
  global.window = { location: { href: '' } };
  delete process.env.MAIRIE360_FRONT_URL;
  try {
    assert.equal(trainingHref('training-4'), undefined);
  } finally {
    if (previous !== undefined) process.env.MAIRIE360_FRONT_URL = previous;
  }
});

test('MAIR-1230 journey: typing in the header search lists results with links into the other modules', async () => {
  setBrowserFrontUrls({
    LOGIN_FRONT_URL: 'https://login.test.example/',
    CALENDAR_FRONT_URL: 'https://calendar.test.example/',
    PROJECT_FRONT_URL: 'https://project.test.example/',
    MESSAGE_FRONT_URL: 'https://message.test.example/',
    ELEARNING_FRONT_URL: 'https://elearning.test.example/',
    SETTINGS_FRONT_URL: 'https://settings.test.example/',
    ADMINISTRATION_FRONT_URL: 'https://admin.test.example/',
  });
  dashboardBff.on('get', '/search', { body: {
    groups: [
      { module: 'agents', items: [{ kind: 'agent', id: 3, title: 'Bernard Budget', excerpt: null, parent_id: null, updated_at: '2026-11-20T09:00:00Z' }] },
      { module: 'projects', items: [
        { kind: 'project', id: 7, title: 'Budget participatif 2027', excerpt: null, parent_id: null, updated_at: '2026-11-20T09:00:00Z' },
        { kind: 'task', id: 9, title: 'Voter le budget', excerpt: 'Avant le conseil', parent_id: 7, updated_at: '2026-11-20T09:00:00Z' },
      ] },
      { module: 'calendar', items: [{ kind: 'event', id: 4, title: 'Conseil budget', excerpt: null, parent_id: null, updated_at: '2026-12-03T12:00:00Z' }] },
      { module: 'messages', items: [{ kind: 'message', id: 12, title: 'Réunion budget', excerpt: 'Ordre du jour', parent_id: 5, updated_at: '2026-11-20T09:00:00Z' }] },
      { module: 'elearning', items: [{ kind: 'course', id: 6, title: 'Budget communal', excerpt: null, parent_id: null, updated_at: '2026-11-20T09:00:00Z' }] },
    ],
    unavailable: [],
  } });
  await renderLoadedPage();

  await view.fire((props, _text, tag) => tag === 'input' && props.role === 'combobox', 'onChange', { target: { value: 'budget' } });
  const html = await view.waitFor((current) => current.includes('Voter le budget'));

  const searches = dashboardBff.requests.filter((call) => call.template === '/search');
  assert.equal(searches.length, 1, 'one search for the debounced term');
  assert.equal(searches[0].headers.authorization, `Bearer ${TOKEN}`);
  const decode = (value) => value.replace(/&amp;/g, '&').replace(/&#x27;/g, "'").replace(/&quot;/g, '"');
  const options = [...html.matchAll(/<li ([^>]*role="option"[^>]*)>(.*?)<\/li>/g)].map(([, attributes, inner]) => ({
    text: decode(inner.replace(/<[^>]+>/g, ' ')),
    href: attributes.match(/data-href="([^"]*)"/) ? decode(attributes.match(/data-href="([^"]*)"/)[1]) : undefined,
  }));
  assert.equal(options.length, 6, JSON.stringify(options));
  const href = (title) => options.find(({ text }) => text.includes(title))?.href;
  // MAIR-1235: every result opens its section on this origin, whatever former front URLs are configured.
  assert.equal(href('Budget participatif 2027'), '/projets?project=7');
  assert.equal(href('Voter le budget'), '/projets?project=7&task=9');
  assert.match(href('Conseil budget'), /^\/calendrier\?date=2026-12-0[34]&event=4$/);
  assert.equal(href('Réunion budget'), '/messagerie?conversation=5&message=12');
  assert.equal(href('Budget communal'), '/e-learning?course=6');
  // An agent session gets the agent listed but no link into Administration.
  assert.equal(href('Bernard Budget'), undefined);
  for (const label of ['Agents', 'Projets', 'Calendrier', 'Messagerie', 'E-learning']) assert.ok(html.includes(label), label);
  assert.ok(html.includes('aria-expanded="true"'));
});
