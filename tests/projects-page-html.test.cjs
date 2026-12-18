const assert = require('node:assert/strict');
const { JSDOM } = require('jsdom');
const { test, before, after, beforeEach, afterEach } = require('node:test');
const { requireTs } = require('./support/typescript.cjs');
const { installReactRuntime, mount } = require('./support/server-view.cjs');

// HTML of the projects page (src/app/projets/page.tsx) rendered with react-dom/server against the mocked BFF_Project:
// the real page, its components and the shell components of @mairie360/lib-components are rendered, the hook
// state is kept between render passes (tests/support/server-view.cjs), so the markup reflects what the BFF
// answered through the contract-gated proxy.

const { router } = installReactRuntime({ pathname: '/projets' });
const React = require('react');
const { createFrontHarness } = require('./support/front-harness.cjs');
const fixtures = require('./support/bff-fixtures.cjs');
const ProjectsPage = require('./support/framed-projects.cjs').framedProjects();
const { setBrowserFrontUrls } = requireTs('src/lib/front-urls.ts');
const { projectDueBounds } = requireTs('src/modules/projects/components/ProjectsWorkspace/project-due-range.ts');

const harness = createFrontHarness();
const { bffProject } = harness;
let view;

before(() => harness.start());
after(() => harness.stop());
beforeEach(() => {
  harness.reset();
  harness.location.search = '';
  harness.signIn(fixtures.jwt(fixtures.agents.marie.id));
});
afterEach(() => {
  view?.unmount();
  view = undefined;
  assert.deepEqual(harness.violations(), []);
});

const pageCalls = () => bffProject.calls('/projects-page', 'get').map((call) => Object.fromEntries(call.url.searchParams));

async function renderLoadedPage(body = fixtures.projectsPage()) {
  bffProject.on('get', '/projects-page', { body });
  view = mount(React.createElement(ProjectsPage));
  return view.waitFor((html) => !html.includes('Chargement des projets'));
}

test('the first pass renders the loading state, the next one the projects of GET /projects-page', async () => {
  bffProject.on('get', '/projects-page', { body: fixtures.projectsPage() });
  view = mount(React.createElement(ProjectsPage));

  assert.equal(view.passes, 1);
  assert.match(view.html, /<h1[^>]*>Projets<\/h1>/);
  // Lib 2.6: the Skeleton's status region is mounted first, its label written on the next pass (RGAA 7.5).
  assert.match(view.html, /role="status"[^>]*aria-live="polite"/);
  assert.equal(view.props('LoadingLabel').label, 'Chargement des projets...');
  assert.equal(view.find('KanbanBoard').length, 0);
  assert.equal(view.find('AppShell').length, 1);
  assert.doesNotMatch(view.text(), /Nouveau projet/);

  const html = await view.waitFor((current) => !current.includes('Chargement des projets'));

  // The page debounces its first load (250 ms) and sends only the declared filters.
  assert.deepEqual(pageCalls(), [{ status: 'all', priority: 'all', view: 'kanban', page: '1', limit: '50' }]);
  assert.equal(bffProject.requests[0].headers.authorization, `Bearer ${fixtures.jwt(fixtures.agents.marie.id)}`);
  // MAIR-1134: the subtitle of the page is the front's.
  assert.match(html, /<p[^>]*>Pilotez les projets de votre mairie<\/p>/);
  // MAIR-1254: the access scope tag is not in the artifact.
  assert.doesNotMatch(view.text(), /Projets de mon équipe|Tous les projets municipaux|Gérer les modèles/);
  assert.match(view.text(), /Rénovation de l’éclairage public/);
  assert.match(view.text(), /Remplacement des candélabres du centre-ville\./);
  assert.match(view.text(), /Nouveau projet/);
  assert.equal(view.find('KanbanBoard').length, 1);
  assert.deepEqual(view.props('KanbanBoard').columns.map((column) => column.label), ['À faire', 'En cours', 'En revue', 'Suspendu', 'Terminé']);
  assert.deepEqual(view.props('ProjectFiltersBar').views.map((option) => option.value), ['kanban', 'grid', 'table']);
  assert.equal(view.props('Header').isAdmin, false);
  // MAIR-1133: lib-components 2.3 page base, white frame without footer.
  assert.doesNotMatch(html, /<footer\b|role="contentinfo"|app-shell-footer/);
  assert.doesNotMatch(html.replace(/<[^>]*>/g, ''), /© \d{4} Mairie360/);
});

test('an agent without the creation right sees no "Nouveau projet" button', async () => {
  const page = fixtures.projectsPage();
  page.access = { ...page.access, role: 'User', scope: 'assigned', canCreateProject: false };
  await renderLoadedPage(page);

  assert.doesNotMatch(view.text(), /Nouveau projet/);
  assert.doesNotMatch(view.text(), /Mes projets assignés/);
  assert.equal(view.props('KanbanBoard').onAddProject, undefined);
});

test('MAIR-1235 desktop and mobile navigation expose only active modules and open the settings section in place', async () => {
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
  });
  try {
    await renderLoadedPage();
    assert.equal(view.props('AppShell').activeItem, 'projects');
    // The settings are a section of this front: the configured URL of the former settings front is ignored.
    assert.equal(view.props('AppShell').hrefs.profile, '/parametres');
    assert.equal(view.props('Header').profileHref, '/parametres');
    // MAIR-828: lib-components 2, the desktop band is DesktopNavigation, Sidebar only renders in the mobile drawer.
    const desktop = view.props('DesktopNavigation');
    assert.equal(desktop.activeItem, 'projects');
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
    assert.equal(mobile.props.activeItem, 'projects');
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

test('MAIR-1235 the Settings action opens the settings section in place, whatever front URL is configured', async () => {
  setBrowserFrontUrls({ SETTINGS_FRONT_URL: 'https://settings.example/' });
  try {
    await renderLoadedPage();
    // MAIR-828: the header action is a lib Button inside the lib PageHeader.
    const settings = view.hostElements((props, text, tag) => tag === 'button' && text === 'Paramètres' && typeof props.onClick === 'function').at(-1);
    assert.ok(settings);

    router.reset();
    await view.act(() => settings.props.onClick());

    assert.deepEqual(router.pushes, ['/parametres']);
    assert.deepEqual(harness.location.assigned, []);
    assert.doesNotMatch(view.text(), /Paramètres en cours de développement/);
  } finally {
    setBrowserFrontUrls({});
  }
});

test('dragging a project changes only its status and reloads the Kanban from the BFF', async () => {
  await renderLoadedPage();
  const project = view.props('KanbanBoard').projects[0];
  const moved = fixtures.projectListItem({ status: 'review' });
  bffProject.on('patch', '/projects/{projectId}', ({ body }) => ({ body: fixtures.projectDetails(fixtures.projectListItem({ status: body.status })) }));
  bffProject.on('get', '/projects-page', { body: fixtures.projectsPage([moved]) });

  const payload = new Map();
  const dataTransfer = {
    effectAllowed: 'none',
    dropEffect: 'none',
    setData(type, value) { payload.set(type, value); },
    getData(type) { return payload.get(type) ?? ''; },
  };
  await view.fire((props) => props['data-project-id'] === project.id, 'onDragStart', { dataTransfer });
  await view.fire((props) => props['data-project-status'] === 'review', 'onDragOver', { dataTransfer });
  await view.fire((props) => props['data-project-status'] === 'review', 'onDrop', { dataTransfer });
  // The canonical PATCH can update the card before the following GET settles.
  // A recorded read is not completion of the detached onDrop callback.
  // MAIR-829: the confirmation is the lib toast « Statut mis à jour ».
  const toast = `« ${project.title} » est maintenant « En revue ».`;
  await view.waitFor(() => pageCalls().length === 2 && view.props('KanbanBoard').projects[0].status === 'review' && view.text().includes(toast));

  assert.equal(dataTransfer.effectAllowed, 'move');
  assert.equal(dataTransfer.dropEffect, 'move');
  assert.deepEqual(bffProject.calls('/projects/{projectId}', 'patch')[0].body, { status: 'review' });
  assert.equal(bffProject.calls('/projects/{projectId}', 'patch')[0].pathParams.projectId, project.id);
  assert.equal(pageCalls().length, 2);
  assert.equal(view.props('KanbanBoard').projects[0].status, 'review');
  assert.match(view.text(), /Statut mis à jour/);
  assert.equal(alertText(), undefined, 'no in-page alert duplicates the toast');
});

test('a failed status change keeps the project in its original column and reports the error', async () => {
  await renderLoadedPage();
  const project = view.props('KanbanBoard').projects[0];
  bffProject.on('patch', '/projects/{projectId}', harness.errorReply(403, fixtures.apiError('FORBIDDEN', 'Modification du projet interdite')));

  await view.act(() => view.props('KanbanBoard').onMoveProject(project, 'done'));

  assert.deepEqual(bffProject.calls('/projects/{projectId}', 'patch')[0].body, { status: 'done' });
  assert.equal(pageCalls().length, 1);
  assert.equal(view.props('KanbanBoard').projects[0].status, 'in-progress');
  assert.equal(alertText(), 'Modification du projet interdite');
});

test('Kanban status changes reject the same column and projects without management permission', async () => {
  const forbidden = fixtures.projectListItem({ permissions: { ...fixtures.projectListItem().permissions, canEdit: false } });
  await renderLoadedPage(fixtures.projectsPage([forbidden]));

  assert.equal(view.hostElements((props) => props['data-project-id'] === forbidden.id)[0].props.draggable, false);
  await view.act(() => view.props('KanbanBoard').onMoveProject(forbidden, 'done'));
  assert.equal(bffProject.calls('/projects/{projectId}', 'patch').length, 0);

  const allowed = fixtures.projectListItem();
  bffProject.on('get', '/projects-page', { body: fixtures.projectsPage([allowed]) });
  await view.act(() => view.props('SegmentedControl').onChange('grid'));
  await view.act(() => view.props('SegmentedControl').onChange('kanban'));
  await view.act(() => view.props('KanbanBoard').onMoveProject(allowed, allowed.status));
  assert.equal(bffProject.calls('/projects/{projectId}', 'patch').length, 0);
});

test('Kanban ignores control-origin and foreign drags, and prevents a post-drag card click', async () => {
  await renderLoadedPage();
  const card = (props) => props['data-project-id'] === 'project-1';
  const column = (props) => props['data-project-status'] === 'review';
  let prevented = 0;
  let stopped = 0;
  const payload = new Map();
  const dataTransfer = {
    effectAllowed: 'none',
    dropEffect: 'none',
    setData(type, value) { payload.set(type, value); },
    getData(type) { return payload.get(type) ?? ''; },
  };

  await view.fire(card, 'onPointerDownCapture', { target: { closest: () => ({ tagName: 'BUTTON' }) } });
  await view.fire(card, 'onDragStart', { dataTransfer, preventDefault() { prevented++; } });
  assert.equal(prevented, 1);
  assert.equal(dataTransfer.effectAllowed, 'none');

  await view.fire(card, 'onPointerDownCapture', { target: { closest: () => null } });
  await view.fire(card, 'onDragStart', { dataTransfer });
  await view.fire(column, 'onDragOver', { dataTransfer });
  await view.fire(column, 'onDragLeave', { currentTarget: { contains: () => false }, relatedTarget: null });
  dataTransfer.setData('application/x-mairie360-project', 'another-project');
  await view.fire(column, 'onDrop', { dataTransfer });
  assert.equal(bffProject.calls('/projects/{projectId}', 'patch').length, 0);

  await view.fire(card, 'onDragEnd');
  await view.fire(card, 'onClickCapture', { preventDefault() { prevented++; }, stopPropagation() { stopped++; } });
  assert.equal(prevented, 2);
  assert.equal(stopped, 1);
});

test('Kanban disables dragging when the project rights refuse its edition (MAIR-1088: the project decides)', async () => {
  const page = fixtures.projectsPage([fixtures.projectListItem({ permissions: { ...fixtures.projectListItem().permissions, canEdit: false } })]);
  page.access = { ...page.access, canManageProjects: false };
  await renderLoadedPage(page);

  assert.equal(view.hostElements((props) => props['data-project-id'] === 'project-1')[0].props.draggable, false);
});

test('a BFF error is rendered in the page instead of the board', async () => {
  bffProject.on('get', '/projects-page', harness.errorReply(503, fixtures.apiError('BFF_UNAVAILABLE', 'Le service projets est indisponible')));
  view = mount(React.createElement(ProjectsPage));

  const html = await view.waitFor((current) => !current.includes('Chargement des projets'));

  assert.match(html, /<div[^>]*>Le service projets est indisponible<\/div>/);
  assert.equal(view.find('KanbanBoard').length, 0);
  assert.match(html, /<h1[^>]*>Projets<\/h1>/);
});

test('switching the view reloads the page with the new view and renders the table', async () => {
  await renderLoadedPage();

  await view.act(() => view.props('SegmentedControl').onChange('table'));
  await view.waitFor(() => pageCalls().length === 2 && view.find('TableView').length === 1);

  assert.equal(pageCalls()[1].view, 'table');
  assert.equal(view.find('KanbanBoard').length, 0);
  assert.match(view.text(), /Rénovation de l’éclairage public/);
});

test('Table exposes a named detail button, stops row bubbling and uses only the existing detail GET', async () => {
  const project = fixtures.projectListItem();
  await renderLoadedPage(fixtures.projectsPage([project]));
  await view.act(() => view.props('SegmentedControl').onChange('table'));
  await view.waitFor(() => !view.props('ProjectsWorkspace').pageLoading);
  const name = `Ouvrir la fiche du projet ${project.title}`;
  const openers = view.hostElements((props, text, tag) => tag === 'button' && props['aria-label'] === name);
  assert.equal(openers.length, 1);
  // MAIR-846: the project opens as a page, no longer a dialog.
  assert.equal(openers[0].props['aria-haspopup'], undefined);
  assert.match(openers[0].props.className, /focus-visible:outline/);
  bffProject.on('get', '/projects/{projectId}', { body: fixtures.projectDetails(project) });
  let stopped = 0;
  await view.act(() => openers[0].props.onClick({ stopPropagation() { stopped++; } }));
  await view.waitFor(() => view.find('ProjectPage').length === 1);
  assert.equal(stopped, 1);
  assert.equal(view.props('ProjectPage').project.id, project.id);
  assert.equal(bffProject.calls('/projects/{projectId}', 'get').length, 1);
  await view.act(() => view.props('ProjectPage').onClose());
  assert.equal(view.find('ProjectPage').length, 0);
  assert.equal(bffProject.requests.filter(request => request.method !== 'GET').length, 0);
});

test('Table preserves a received view refusal without sending a detail GET from its row', async () => {
  const project = fixtures.projectListItem();
  project.permissions = { ...project.permissions, canView: false };
  await renderLoadedPage(fixtures.projectsPage([project]));
  await view.act(() => view.props('SegmentedControl').onChange('table'));
  await view.waitFor(() => !view.props('ProjectsWorkspace').pageLoading);
  const opener = view.hostElements((props, text, tag) => tag === 'button' && props['aria-label'] === `Ouvrir la fiche du projet ${project.title}`)[0];
  assert.equal(opener.props.disabled, true);
  const row = view.hostElements((props, text, tag) => tag === 'tr' && !!props.onClick)[0];
  await view.act(() => row.props.onClick());
  assert.equal(bffProject.calls('/projects/{projectId}', 'get').length, 0);
  assert.equal(view.find('ProjectPage').length, 0);
  assert.equal(bffProject.requests.filter(request => request.method !== 'GET').length, 0);
});

test('opening a project loads its details and renders them as the project page (MAIR-846)', async () => {
  await renderLoadedPage();
  bffProject.on('get', '/projects/{projectId}', ({ pathParams }) => ({ body: fixtures.projectDetails(fixtures.projectListItem({ id: pathParams.projectId })) }));
  const [project] = view.props('KanbanBoard').projects;

  await view.act(() => view.props('KanbanBoard').onProjectOpen(project));
  await view.waitFor(() => view.find('ProjectPage').length === 1);

  assert.equal(bffProject.calls('/projects/{projectId}', 'get')[0].pathParams.projectId, 'project-1');
  const modal = view.props('ProjectPage');
  assert.equal(modal.project.id, 'project-1');
  assert.deepEqual(modal.tasks.map((task) => task.id), ['task-1', 'task-2']);
  assert.match(view.text(), /Relevé des candélabres/);
  assert.match(view.html, /<section[^>]*aria-labelledby="[^"]+"[^>]*>/);
  assert.doesNotMatch(view.html, /aria-modal="true"/);
  assert.match(view.html, /<h1[^>]*>Rénovation de l’éclairage public<\/h1>/);
  // The list stays mounted behind the page, hidden.
  assert.match(view.html, /<div hidden=""[^>]*>[^]*aria-label="Ouvrir la fiche du projet Rénovation de l’éclairage public"/);

  await view.act(() => modal.onClose());
  assert.equal(view.find('ProjectPage').length, 0);
});

test('MAIR-569: the project detail says how many archived (done) tasks its counter includes but does not list', async () => {
  await renderLoadedPage();
  const counts = { total: 4, completed: 3, active: 1, archived: 3 };
  bffProject.on('get', '/projects/{projectId}', ({ pathParams }) => ({
    body: fixtures.projectDetails(fixtures.projectListItem({ id: pathParams.projectId, progress: 75, tasks: counts }), [fixtures.projectTask()]),
  }));

  await view.act(() => view.props('KanbanBoard').onProjectOpen(view.props('KanbanBoard').projects[0]));
  await view.waitFor(() => view.find('ProjectPage').length === 1);

  assert.deepEqual(view.props('ProjectPage').project.tasks, counts);
  assert.deepEqual(view.props('ProjectPage').tasks.map((task) => task.id), ['task-1']);
  // MAIR-859: the board says how many archived done tasks « Terminé » does not list.
  assert.match(view.text(), /\+ 3 tâches terminées/);
  await view.act(() => view.props('ProjectPage').onClose());
});

test('a project deep link loads the authorized detail even when absent from the first project page', async () => {
  harness.location.search = '?source=dashboard&project=project-99';
  bffProject.on('get', '/projects/{projectId}', ({ pathParams }) => ({
    body: fixtures.projectDetails(fixtures.projectListItem({ id: pathParams.projectId })),
  }));
  await renderLoadedPage();
  await view.waitFor(() => view.find('ProjectPage').length === 1);

  assert.equal(bffProject.calls('/projects/{projectId}', 'get')[0].pathParams.projectId, 'project-99');
  assert.equal(view.props('ProjectPage').project.id, 'project-99');
  assert.equal(view.props('ProjectPage').highlightTaskId, null);
});

// MAIR-1254, MAIR-1479: every view, the project sheet and the task editor write a deadline the same way.
for (const [dueDate, shown] of [
  ['', 'Sans échéance'],
  ['   ', 'Sans échéance'],
  ['incorrect', 'Échéance invalide'],
  ['2026-02-29', 'Échéance invalide'],
  ['2024-02-29T00:00:00.000Z', '29 févr. 2024'],
]) {
  test(`deadline presentation across real project views and task editors: ${JSON.stringify(dueDate)}`, async () => {
    const project = fixtures.projectListItem({ dueDate });
    const task = fixtures.projectTask({ dueDate });
    bffProject.on('get', '/projects/{projectId}', { body: fixtures.projectDetails(project, [task]) });
    await renderLoadedPage(fixtures.projectsPage([project]));
    assert.ok(view.text().includes(shown));

    for (const [value, component] of [['grid', 'GridView'], ['table', 'TableView'], ['kanban', 'KanbanBoard']]) {
      const count = pageCalls().length;
      await view.act(() => view.props('SegmentedControl').onChange(value));
      await view.waitFor(() => pageCalls().length === count + 1 && view.find(component).length === 1);
      // MAIR-1379: the table writes the date like the cards (« En retard » comes beside it once the day is known). The
      // former assertion found « En retard » among the options of the « Échéance » filter.
      assert.ok(view.text().includes(shown), value);
      assert.doesNotMatch(view.text(), /undefined|Invalid Date/);
    }

    await view.act(() => view.props('KanbanBoard').onProjectOpen(view.props('KanbanBoard').projects[0]));
    await view.waitFor(() => view.find('ProjectPage').length === 1);
    // The sheet itself: the cards of the board stay in the page behind it. A project without a deadline shows none there.
    if (project.dueDate.trim()) {
      assert.ok(view.hostElements((props, text) => props['aria-label'] === 'Résumé du projet' && text.includes(shown)).length > 0, 'the sheet');
    }
    assert.doesNotMatch(view.text(), /undefined|Invalid Date/);
    assert.equal(view.props('ProjectPage').tasks[0].dueDate,
      dueDate.includes('T') ? dueDate.slice(0, 10) : dueDate);
    await view.act(() => view.props('ProjectPage').onClose());

    await view.act(() => view.props('ProjectsWorkspace').openEditProject(project));
    await view.waitFor(() => view.find('CreateProjectModal').length === 1 && view.find('ProjectTasksEditor').length === 1);
    assert.ok(view.hostElements((props, text, tag) => tag === 'article' && text.includes(task.title) && text.includes(shown)).length > 0, 'the task editor');
    assert.doesNotMatch(view.text(), /undefined|Invalid Date/);
    assert.equal(bffProject.requests.filter((request) => request.method.toLowerCase() !== 'get').length, 0,
      'formatting and opening views must never write a replacement deadline');
  });
}

test('a task deep link makes the selected BFF task visible and identifiable', async () => {
  harness.location.search = '?project=project-1&task=task-2';
  bffProject.on('get', '/projects/{projectId}', { body: fixtures.projectDetails() });
  await renderLoadedPage();
  await view.waitFor(() => view.find('ProjectPage').length === 1 && view.props('ProjectPage').highlightTaskId === 'task-2');

  assert.match(view.html, /id="task-page-title-task-2"/);
  assert.equal(bffProject.calls('/projects/{projectId}', 'get').length, 1);
});

test('MAIR-1404 a link to a completed task (archived by Project API) opens its page, read-only', async () => {
  harness.location.search = '?project=project-1&task=task-8';
  bffProject.on('get', '/projects/{projectId}', { body: fixtures.projectDetails() });
  const done = fixtures.projectTask({ id: 'task-8', title: 'Devis signé', status: 'done', completed: true });
  bffProject.on('get', '/projects/{projectId}/archived-tasks', { body: fixtures.archivedTasks([done]) });
  await renderLoadedPage();
  await view.waitFor(() => view.find('ProjectPage').length === 1 && view.html.includes('id="task-page-title-task-8"'));

  assert.equal(bffProject.calls('/projects/{projectId}/archived-tasks', 'get')[0].url.searchParams.get('limit'), '100');
  assert.doesNotMatch(view.text(), /La tâche demandée est introuvable/);
});

test('MAIR-1404 a link to a task the project holds neither active nor completed says so and opens nothing', async () => {
  harness.location.search = '?project=project-1&task=task-404';
  bffProject.on('get', '/projects/{projectId}', { body: fixtures.projectDetails() });
  bffProject.on('get', '/projects/{projectId}/archived-tasks', { body: fixtures.archivedTasks([]) });
  await renderLoadedPage();
  await view.waitFor(() => view.text().includes('La tâche demandée est introuvable dans ce projet.'));
  assert.equal(view.find('ProjectPage').length, 0);
});

test('mair_1197 a messaging link with bare ids opens the project and its task through their public ids', async () => {
  harness.location.search = '?project=1&task=2';
  bffProject.on('get', '/projects/{projectId}', { body: fixtures.projectDetails() });
  await renderLoadedPage();
  await view.waitFor(() => view.find('ProjectPage').length === 1 && view.props('ProjectPage').highlightTaskId === 'task-2');

  const reads = bffProject.calls('/projects/{projectId}', 'get');
  assert.equal(reads.length, 1);
  assert.equal(reads[0].pathParams.projectId, 'project-1');
  assert.match(view.html, /id="task-page-title-task-2"/);
  assert.doesNotMatch(view.text(), /Lien de projet invalide|La tâche demandée est introuvable/);
});

test('mair_1197 a messaging link to a project the caller may not see is refused', async () => {
  harness.location.search = '?project=7';
  bffProject.on('get', '/projects/{projectId}', harness.errorReply(403, fixtures.apiError('FORBIDDEN', 'Projet inaccessible')));
  await renderLoadedPage();
  // MAIR-1421: the refusal reads in French whatever the BFF's text, above the list of projects.
  await view.waitFor((html) => html.includes('Ce projet n’existe pas ou vous n’y avez pas accès.'));

  assert.equal(view.find('ProjectPage').length, 0);
  assert.equal(bffProject.calls('/projects/{projectId}', 'get')[0].pathParams.projectId, 'project-7');
});

test('MAIR-1421 a link to a deleted project says it does not exist or is not reachable, with the list below', async () => {
  harness.location.search = '?project=project-9';
  bffProject.on('get', '/projects/{projectId}', harness.errorReply(404, fixtures.apiError('NOT_FOUND', 'Resource not found')));
  await renderLoadedPage();
  await view.waitFor((html) => html.includes('Ce projet n’existe pas ou vous n’y avez pas accès. Retrouvez vos projets dans la liste ci-dessous.'));

  assert.equal(view.find('ProjectPage').length, 0);
  assert.doesNotMatch(view.text(), /Resource not found/);
  assert.equal(view.find('KanbanBoard').length, 1, 'the list of projects stays under the message');
});

test('invalid, missing and unauthorized deep-link targets never create a fake detail', async () => {
  harness.location.search = '?task=task-2';
  await renderLoadedPage();
  assert.match(view.text(), /Lien de projet invalide/);
  assert.equal(view.find('ProjectPage').length, 0);
  assert.equal(bffProject.calls('/projects/{projectId}', 'get').length, 0);
  view.unmount();

  harness.reset();
  harness.signIn(fixtures.jwt(fixtures.agents.marie.id));
  harness.location.search = '?project=private-project';
  bffProject.on('get', '/projects-page', { body: fixtures.projectsPage() });
  bffProject.on('get', '/projects/{projectId}', harness.errorReply(403, fixtures.apiError('FORBIDDEN', 'Projet inaccessible')));
  view = mount(React.createElement(ProjectsPage));
  await view.waitFor((html) => html.includes('Ce projet n’existe pas ou vous n’y avez pas accès.'));
  assert.equal(view.find('ProjectPage').length, 0);
  assert.equal(bffProject.calls('/projects/{projectId}', 'get')[0].pathParams.projectId, 'private-project');
});

test('a link to a missing task leaves the modal closed and explains the missing target', async () => {
  harness.location.search = '?project=project-1&task=missing-task';
  bffProject.on('get', '/projects/{projectId}', { body: fixtures.projectDetails() });
  await renderLoadedPage();
  await view.waitFor((html) => html.includes('La tâche demandée est introuvable'));

  assert.equal(view.find('ProjectPage').length, 0);
  assert.doesNotMatch(view.html, /data-linked-task=/);
});

test('MAIR-836: creating a project posts the form, reloads the page and announces « Projet créé »', async () => {
  await renderLoadedPage();
  const created = fixtures.projectListItem({ id: 'project-9', title: 'Fête de la musique', status: 'todo' });
  bffProject.on('post', '/projects', { status: 201, body: fixtures.projectDetails(created, []) });
  bffProject.on('get', '/projects-page', { body: fixtures.projectsPage([fixtures.projectListItem(), created]) });

  await view.click('Nouveau projet');
  assert.equal(view.find('CreateProjectModal').length, 1);
  assert.equal(view.props('CreateProjectModal').mode, 'create');

  await view.act(() => view.props('CreateProjectModal').onChange({ title: 'Fête de la musique', description: 'Scène place de la mairie', dueDate: '2026-06-21', responsible: fixtures.people.marie.id }));
  await view.act(() => view.props('CreateProjectModal').onSubmit({ preventDefault() {} }));
  // MAIR-836 (Figma F3 3.5): the « Projet créé » toast names the project; no sheet opens.
  const html = await view.waitFor((current) => current.includes('Projet « Fête de la musique » créé.'));

  assert.equal(bffProject.calls('/projects', 'post').length, 1);
  assert.equal(pageCalls().length, 2, 'the page is reloaded after the creation');
  assert.equal(view.find('CreateProjectModal').length, 0);
  assert.match(view.text(), /Fête de la musique/);
  assert.match(html, /Projet créé/);
  assert.equal(view.find('ProjectPage').length, 0);
});

test('same-tick nested task drafts keep independent states in the actual project-create payload', async () => {
  await renderLoadedPage();
  await view.click('Nouveau projet');
  await view.act(() => view.props('CreateProjectModal').onChange({
    title: 'Projet avec tâches indépendantes', description: 'Recette des clés locales',
    responsible: fixtures.people.marie.id, dueDate: '2026-11-17',
  }));
  const originalNow = Date.now;
  try {
    Date.now = () => 1791290000000;
    for (const title of ['Première tâche', 'Deuxième tâche']) {
      await view.fire(props => props.placeholder === 'Ajouter une tâche...', 'onChange', { target: { value: title } });
      await view.click('Ajouter la tâche');
    }
  } finally {
    Date.now = originalNow;
  }
  const draftIds = view.props('CreateProjectModal').form.taskItems.map(task => task.id);
  assert.equal(new Set(draftIds).size, 2);
  await view.click(props => props['aria-label'] === 'Marquer Première tâche comme terminée');
  assert.deepEqual(view.props('CreateProjectModal').form.taskItems.map(task => task.completed), [true, false]);
  await view.act(() => view.find('TaskEditButton')[1].props.onClick());
  await view.fire(props => props.placeholder === 'Ajouter une tâche...', 'onChange', { target: { value: 'Deuxième tâche corrigée' } });
  await view.click('Enregistrer la tâche');
  const draft = view.props('CreateProjectModal').form;
  assert.deepEqual(draft.taskItems.map(task => task.id), draftIds);
  assert.deepEqual(draft.taskItems.map(task => task.title), ['Première tâche', 'Deuxième tâche corrigée']);
  assert.deepEqual([draft.totalTasks, draft.completedTasks, draft.progress], [2, 1, 50]);
  const created = fixtures.projectListItem({ id: 'project-9', title: draft.title });
  const officialTasks = [
    fixtures.projectTask({ id: 'official-1', title: 'Première tâche', status: 'done', completed: true }),
    fixtures.projectTask({ id: 'official-2', title: 'Deuxième tâche corrigée', status: 'todo', completed: false }),
  ];
  bffProject.on('post', '/projects', { status: 201, body: fixtures.projectDetails(created, officialTasks) });
  bffProject.on('get', '/projects-page', { body: fixtures.projectsPage([fixtures.projectListItem(), created]) });
  await view.act(() => view.props('CreateProjectModal').onSubmit({ preventDefault() {} }));
  await view.waitFor(() => view.find('CreateProjectModal').length === 0);
  const writes = bffProject.calls('/projects', 'post');
  assert.equal(writes.length, 1);
  assert.deepEqual(writes[0].body.taskItems.map(task => [task.title, task.status]), [
    ['Première tâche', 'done'], ['Deuxième tâche corrigée', 'todo'],
  ]);
  assert.equal(writes[0].body.taskItems.some(task => Object.hasOwn(task, 'id')), false,
    'presentation-only draft identities must not become claimed server task identities');
  assert.equal(bffProject.requests.filter(request => request.method.toLowerCase() !== 'get').length, 1);
});

test('nested task deadline ownership reaches the actual project-create payload without private markers', async () => {
  await renderLoadedPage();
  await view.click('Nouveau projet');
  await view.act(() => view.props('CreateProjectModal').onChange({
    title: 'Projet avec échéances propres', description: 'Reprise des dates de tâches',
    responsible: fixtures.people.marie.id,
  }));
  for (const value of ['0002-11-18', '0020-11-18', '0202-11-18', '2026-11-18']) {
    await view.act(() => view.find('DatePicker').find(({ props }) => props.id === 'project-due-date').props.onChange(value));
  }
  assert.equal(view.hostElements(props => props.id === 'project-form-task-due-date')[0].props.value, '2026-11-18');
  const addDraft = async title => {
    await view.fire(props => props.placeholder === 'Ajouter une tâche...', 'onChange', { target: { value: title } });
    await view.click('Ajouter la tâche');
  };
  await addDraft('Échéance héritée');
  await view.fire(props => props.id === 'project-form-task-due-date', 'onChange', { target: { value: '2026-10-21' } });
  await addDraft('Échéance choisie');
  await view.fire(props => props.id === 'project-form-task-due-date', 'onChange', { target: { value: '' } });
  await addDraft('Sans échéance volontaire');
  await view.act(() => view.find('DatePicker').find(({ props }) => props.id === 'project-due-date').props.onChange('2027-01-01'));
  assert.equal(view.hostElements(props => props.id === 'project-form-task-due-date')[0].props.value, '');
  const draft = view.props('CreateProjectModal').form;
  assert.deepEqual(draft.taskItems.map(task => task.dueDate), ['2026-11-18', '2026-10-21', '']);
  assert.equal(bffProject.requests.filter(request => request.method.toLowerCase() !== 'get').length, 0);
  const created = fixtures.projectListItem({
    id: 'project-date-qa', title: draft.title, dueDate: '2027-01-01',
    tasks: { total: 3, completed: 0, active: 3, archived: 0 }, progress: 0,
  });
  const officialTasks = draft.taskItems.map((task, index) => fixtures.projectTask({
    id: `official-date-${index + 1}`, title: task.title, dueDate: task.dueDate,
    status: task.status, completed: task.completed,
  }));
  bffProject.on('post', '/projects', { status: 201, body: fixtures.projectDetails(created, officialTasks) });
  bffProject.on('get', '/projects-page', { body: fixtures.projectsPage([fixtures.projectListItem(), created]) });
  await view.act(() => view.props('CreateProjectModal').onSubmit({ preventDefault() {} }));
  await view.waitFor(() => view.find('CreateProjectModal').length === 0);
  const writes = bffProject.calls('/projects', 'post');
  assert.equal(writes.length, 1);
  assert.equal(writes[0].body.dueDate, '2027-01-01');
  assert.deepEqual(writes[0].body.taskItems.map(task => task.dueDate), ['2026-11-18', '2026-10-21', '']);
  assert.equal(writes[0].body.taskItems.some(task => Object.hasOwn(task, 'id') || task.dueDate === null), false);
  assert.equal(bffProject.requests.filter(request => request.method.toLowerCase() !== 'get').length, 1);
});

test('nested task primary assignee order survives an unrelated edit in the project payload', async () => {
  await renderLoadedPage();
  await view.click('Nouveau projet');
  await view.act(() => view.props('CreateProjectModal').onChange({
    title: 'Projet assignés propres', description: 'Garder le responsable choisi', responsible: 'user-1', dueDate: '2026-11-18',
  }));
  await view.fire(props => props.placeholder === 'Ajouter une tâche...', 'onChange', { target: { value: 'Marie puis Alice' } });
  await view.act(() => view.find('MultiSelect').find(x => x.props.id === 'project-form-task-assignees').props.onChange(['user-3', 'user-2']));
  await view.click('Ajouter la tâche');
  await view.click((props, text, tag) => tag === 'button' && text === 'Modifier');
  await view.fire(props => props.placeholder === 'Ajouter une tâche...', 'onChange', { target: { value: 'Titre modifié uniquement' } });
  await view.click('Enregistrer la tâche');
  const created = fixtures.projectListItem({
    id: 'project-assignee-qa', title: 'Projet assignés propres', responsible: fixtures.people.admin,
    tasks: { total: 1, completed: 0, active: 1, archived: 0 }, progress: 0,
  });
  const official = fixtures.projectTask({ id: 'official-assignee-task', title: 'Titre modifié uniquement' });
  bffProject.on('post', '/projects', { status: 201, body: fixtures.projectDetails(created, [official]) });
  bffProject.on('get', '/projects-page', { body: fixtures.projectsPage([created]) });
  await view.act(() => view.props('CreateProjectModal').onSubmit({ preventDefault() {} }));
  await view.waitFor(() => view.find('CreateProjectModal').length === 0);
  const writes = bffProject.calls('/projects', 'post');
  assert.equal(writes.length, 1);
  assert.equal(writes[0].body.responsibleId, 'user-1');
  assert.deepEqual(writes[0].body.taskItems[0].assigneeIds, ['user-3', 'user-2']);
  assert.equal(writes[0].body.taskItems[0].title, 'Titre modifié uniquement');
  assert.equal(Object.hasOwn(writes[0].body.taskItems[0], 'id'), false);
  assert.equal(bffProject.requests.filter(x => x.method.toLowerCase() !== 'get').length, 1);
});

test('module boundaries preserve a nested creation draft across view and page refreshes without writes', async () => {
  await renderLoadedPage();
  await view.click('Nouveau projet');
  await view.act(() => view.props('CreateProjectModal').onChange({
    title: 'Brouillon entre composants', description: 'À conserver',
    responsible: fixtures.people.marie.id, dueDate: '2026-11-17',
    taskItems: [fixtures.projectTask({ title: 'Tâche imbriquée à conserver' })],
    totalTasks: 1, completedTasks: 0, progress: 0,
  }));
  const draft = structuredClone(view.props('CreateProjectModal').form);
  for (const value of ['grid', 'table', 'kanban']) {
    const reads = pageCalls().length;
    await view.act(() => view.props('SegmentedControl').onChange(value));
    await view.waitFor(() => pageCalls().length === reads + 1);
    assert.deepEqual(view.props('CreateProjectModal').form, draft);
    assert.equal(view.find('CreateProjectModal').length, 1);
    assert.match(view.text(), /Tâche imbriquée à conserver/);
  }
  await view.act(() => view.props('CreateProjectModal').onClose());
  assert.equal(view.find('CreateProjectModal').length, 0);
  assert.equal(bffProject.requests.filter(request => request.method.toLowerCase() !== 'get').length, 0);
});

test('module boundaries retain detail task search and comment drafts through underlying view refreshes', async () => {
  await renderLoadedPage();
  bffProject.on('get', '/projects/{projectId}', { body: fixtures.projectDetails() });
  bffProject.on('get', '/projects/{projectId}/tasks/{taskId}/collaboration', { body: fixtures.taskCollaboration() });
  await view.act(() => view.props('KanbanBoard').onProjectOpen(view.props('KanbanBoard').projects[0]));
  await view.waitFor(() => view.find('ProjectPage').length === 1);
  await view.fire(props => props['aria-label'] === 'Rechercher une tâche', 'onChange', { target: { value: 'candélabres' } });
  await follow();
  await view.waitFor(html => html.includes('Devis reçu.'));
  await view.fire(props => props.placeholder === 'Ajouter un commentaire...', 'onChange', { target: { value: 'Commentaire non envoyé' } });
  for (const value of ['grid', 'table']) {
    const reads = pageCalls().length;
    await view.act(() => view.find('SegmentedControl').find(x => x.props.label === 'Vue des projets').props.onChange(value));
    await view.waitFor(() => pageCalls().length === reads + 1);
    assert.equal(view.find('ProjectPage').length, 1);
    // MAIR-1137: the task page replaces the toolbar while it is open; the search stays in the page state.
    assert.equal(view.props('ProjectTasksTab').filters.search, 'candélabres');
    const comment = view.hostElements(props => props.placeholder === 'Ajouter un commentaire...');
    assert.equal(comment.length, 1);
    assert.equal(comment[0].props.value, 'Commentaire non envoyé');
  }
  assert.equal(bffProject.calls('/projects/{projectId}', 'get').length, 1);
  assert.equal(bffProject.calls('/projects/{projectId}/tasks/{taskId}/collaboration', 'get').length, 1);
  assert.equal(bffProject.requests.filter(request => request.method.toLowerCase() !== 'get').length, 0);
});

test('an incomplete creation form is refused in the page without any network call', async () => {
  await renderLoadedPage();

  await view.click('Nouveau projet');
  await view.act(() => view.props('CreateProjectModal').onSubmit({ preventDefault() {} }));

  assert.equal(view.props('CreateProjectModal').error, 'Les champs obligatoires doivent être renseignés.');
  assert.match(view.text(), /Les champs obligatoires doivent être renseignés\./);
  assert.equal(bffProject.calls('/projects', 'post').length, 0);
});

// Filters, card actions and the detail modal: every interaction below goes through the real component
// callbacks or host elements (buttons, inputs) of the rendered page.

const alertText = () => {
  const dom = new JSDOM(view.html);
  try {
    // MAIR-608: the page feedback is the lib Alert; its title carries the message.
    return dom.window.document.querySelector('[data-tone][role="alert"] p, [data-tone][role="status"] p')?.textContent;
  } finally { dom.window.close(); }
};

const pagedFixture = (page) => fixtures.projectsPage([
  fixtures.projectListItem({ id: `project-${page}`, title: `Projet page ${page}` }),
], { pagination: { page, limit: 50, total: 85, hasNextPage: page === 1 } });

test('pagination uses confirmed DTO metadata in all views and preserves current-page view queries', async () => {
  bffProject.on('get', '/projects-page', ({ url }) => ({ body: pagedFixture(Number(url.searchParams.get('page'))) }));
  view = mount(React.createElement(ProjectsPage));
  await view.waitFor(() => view.find('ProjectPagination').length === 1);
  assert.match(view.text(), /1 – 50 sur 85 projets/);
  await view.act(() => view.props('ProjectPagination').onChange('previous'));
  assert.equal(pageCalls().length, 1);
  await view.click(props => props['aria-label'] === 'Suivant');
  await view.waitFor(() => view.props('ProjectPagination').pagination.page === 2);
  assert.doesNotMatch(view.text(), /Projet page 1/);
  assert.match(view.text(), /51 – 85 sur 85 projets/);
  await view.act(() => view.props('ProjectPagination').onChange('next'));
  assert.equal(pageCalls().length, 2);
  for (const mode of ['grid', 'table', 'kanban']) {
    await view.act(() => view.props('SegmentedControl').onChange(mode));
    await view.waitFor(() => pageCalls().at(-1).view === mode && !view.props('ProjectPagination').pending);
    assert.equal(pageCalls().at(-1).page, '2');
    assert.match(view.text(), /Projet page 2/);
    assert.equal(view.find(mode === 'grid' ? 'GridView' : mode === 'table' ? 'TableView' : 'KanbanBoard').length, 1);
  }
  await view.click(props => props['aria-label'] === 'Précédent');
  await view.waitFor(() => view.props('ProjectPagination').pagination.page === 1);
  assert.equal(pageCalls().at(-1).limit, '50');
  assert.equal(bffProject.requests.filter(request => request.method.toLowerCase() !== 'get').length, 0);
});

test('each changed project filter resets to page one while retaining all other query values', async () => {
  bffProject.on('get', '/projects-page', ({ url }) => ({ body: pagedFixture(Number(url.searchParams.get('page'))) }));
  view = mount(React.createElement(ProjectsPage));
  await view.waitFor(() => view.find('ProjectPagination').length === 1);
  const controls = [
    () => view.props('ProjectFiltersBar').onSearchChange('Projet'),
    () => view.props('ProjectFiltersBar').onStatusChange('in-progress'),
    () => view.props('ProjectFiltersBar').onPriorityChange('high'),
    () => view.act(() => view.find('FilterSelect').find(({ props }) => props.label === 'Échéance').props.onChange('later')),
  ];
  for (const change of controls) {
    await view.click(props => props['aria-label'] === 'Suivant');
    await view.waitFor(() => view.props('ProjectPagination').pagination.page === 2);
    const count = pageCalls().length;
    await view.act(change);
    assert.equal(view.props('ProjectPagination').pending, true);
    await view.waitFor(() => pageCalls().length === count + 1 && !view.props('ProjectPagination').pending);
    assert.equal(pageCalls().at(-1).page, '1');
  }
  assert.deepEqual(pageCalls().at(-1), { q: 'Projet', status: 'in-progress', priority: 'high', dueAfter: projectDueBounds('later').dueAfter, view: 'kanban', page: '1', limit: '50' });
  const count = pageCalls().length;
  await view.act(() => {
    view.props('ProjectFiltersBar').onSearchChange('Projet');
    view.props('ProjectFiltersBar').onStatusChange('in-progress');
    view.props('ProjectFiltersBar').onPriorityChange('high');
    view.props('SegmentedControl').onChange('kanban');
  });
  assert.equal(pageCalls().length, count);
  assert.equal(view.props('ProjectPagination').pending, false);
});

test('a refused page navigation preserves page one and GET retry targets the failed page without writes', async () => {
  await renderLoadedPage(pagedFixture(1));
  bffProject.on('get', '/projects-page', harness.errorReply(503, fixtures.apiError('UNAVAILABLE', 'Page suivante refusée')));
  await view.click(props => props['aria-label'] === 'Suivant');
  await view.waitFor(html => html.includes('Page suivante refusée'));
  assert.equal(pageCalls().at(-1).page, '2');
  assert.match(view.text(), /1 – 50 sur 85 projets|Projet page 1/);
  assert.equal(view.props('ProjectPagination').stale, true);
  await view.act(() => view.props('ProjectPagination').onChange('next'));
  assert.equal(pageCalls().length, 2);
  bffProject.on('get', '/projects-page', { body: pagedFixture(2) });
  await view.click('Réessayer');
  await view.waitFor(() => view.props('ProjectPagination').pagination.page === 2);
  assert.deepEqual(pageCalls().map(query => query.page), ['1', '2', '2']);
  assert.equal(view.props('ProjectPagination').stale, false);
  assert.equal(bffProject.requests.filter(request => request.method.toLowerCase() !== 'get').length, 0);
});

test('pagination refuses contract-shaped inconsistent metadata and recovers without fabricated totals', async () => {
  await renderLoadedPage(pagedFixture(1));
  bffProject.on('get', '/projects-page', { body: pagedFixture(1) });
  await view.click(props => props['aria-label'] === 'Suivant');
  await view.waitFor(html => html.includes('La pagination reçue est incohérente'));
  assert.equal(view.props('ProjectPagination').pagination.page, 1);
  bffProject.on('get', '/projects-page', { body: pagedFixture(2) });
  await view.click('Réessayer');
  await view.waitFor(() => view.props('ProjectPagination').pagination.page === 2);
  const { isProjectPaginationValid } = requireTs('src/modules/projects/lib/projectPagination.ts');
  for (const invalid of [null, {}, { page: 2, limit: 0, total: 85, hasNextPage: false }, { page: 2, limit: 50, total: -1, hasNextPage: false }, { page: 2, limit: 50, total: 85, hasNextPage: 'false' }, { page: 2, limit: 50, total: 85, hasNextPage: true }]) {
    assert.equal(isProjectPaginationValid(invalid, 2), false);
  }
  assert.equal(isProjectPaginationValid(pagedFixture(1).pagination, 0), false);
});

test('paging guards repeated events and ignores a late page after a newer filter read', async (t) => {
  await renderLoadedPage(pagedFixture(1));
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  t.after(() => release());
  const originalFetch = global.fetch;
  t.mock.method(global, 'fetch', async (target, init) => {
    const response = await originalFetch(target, init);
    if (String(target).includes('/projects-page') && String(target).includes('page=2')) await gate;
    return response;
  });
  bffProject.on('get', '/projects-page', ({ url }) => ({ body: pagedFixture(Number(url.searchParams.get('page'))) }));
  const navigate = view.props('ProjectPagination').onChange;
  let first, second;
  await view.act(() => { first = navigate('next'); second = navigate('next'); });
  await second;
  await view.waitFor(() => pageCalls().length === 2);
  assert.equal(view.props('ProjectPagination').pending, true);
  await view.act(() => view.props('ProjectFiltersBar').onSearchChange('Projet'));
  await view.waitFor(() => pageCalls().length === 3 && !view.props('ProjectPagination').pending);
  release();
  await first;
  await view.settle();
  assert.equal(view.props('ProjectPagination').pagination.page, 1);
  assert.match(view.text(), /Projet page 1/);
  assert.doesNotMatch(view.text(), /Projet page 2/);
  assert.deepEqual(pageCalls().map(query => query.page), ['1', '2', '1']);
});

test('a confirmed duplicate from page two retries page one after a refused refresh without repeating POST', async () => {
  await renderLoadedPage(pagedFixture(1));
  bffProject.on('get', '/projects-page', { body: pagedFixture(2) });
  await view.click(props => props['aria-label'] === 'Suivant');
  await view.waitFor(() => view.props('ProjectPagination').pagination.page === 2);
  bffProject.on('post', '/projects/{projectId}/duplicate', { status: 201, body: fixtures.projectDetails(fixtures.projectListItem({ id: 'project-3', title: 'Copie confirmée depuis la page deux' })) });
  bffProject.on('get', '/projects-page', harness.errorReply(503, fixtures.apiError('UNAVAILABLE', 'Première page refusée après duplication')));
  await view.act(() => view.props('KanbanBoard').onProjectDuplicate(view.props('KanbanBoard').projects[0]));
  assert.equal(pageCalls().at(-1).page, '1');
  assert.equal(view.props('ProjectPagination').pagination.page, 2, 'only the last confirmed metadata is labelled');
  assert.match(view.text(), /Copie confirmée depuis la page deux/);
  assert.equal(view.props('ProjectPagination').stale, true);
  bffProject.on('get', '/projects-page', { body: pagedFixture(1) });
  await view.click('Réessayer');
  await view.waitFor(() => view.props('ProjectPagination').pagination.page === 1);
  assert.deepEqual(pageCalls().map(query => query.page), ['1', '2', '1', '1']);
  assert.equal(bffProject.calls('/projects/{projectId}/duplicate', 'post').length, 1);
});

const openDetails = async () => {
  bffProject.on('get', '/projects/{projectId}', ({ pathParams }) => ({ body: fixtures.projectDetails(fixtures.projectListItem({ id: pathParams.projectId })) }));
  await view.act(() => view.props('KanbanBoard').onProjectOpen(view.props('KanbanBoard').projects[0]));
  await view.waitFor(() => view.find('ProjectPage').length === 1);
};

// MAIR-859, MAIR-1137: a card opens the task page; « Modifier » opens the task window (lib Modal), « Nouvelle tâche »
// the creation in three steps.
const boardTask = (taskId) => view.props('TaskBoard').items.find((item) => item.task.id === taskId).task;
const taskPageShown = (taskId) => view.find('TaskPage').length > 0 && view.props('TaskPage').task.id === taskId;
const openTaskPage = async (taskId = 'task-1') => {
  if (taskPageShown(taskId)) return;
  if (view.find('TaskPage').length) await view.act(() => view.props('TaskPage').onBack());
  await view.act(() => view.props('TaskBoard').onOpenTask(boardTask(taskId)));
  await view.waitFor(() => taskPageShown(taskId));
};
const openTaskSheet = async (taskId = 'task-1') => {
  await openTaskPage(taskId);
  await view.act(() => view.props('TaskPage').onEdit());
  await view.waitFor(() => view.props('TaskDialog').open && view.props('TaskDialog').task?.id === taskId);
};
const openNewTaskSheet = async () => {
  await view.click((props, text, tag) => tag === 'button' && text === 'Nouvelle tâche');
  await view.waitFor(() => view.props('TaskDialog').open && !view.props('TaskDialog').task);
};
const submitTaskSheet = () => view.fire((props, text, tag) => tag === 'form' && /^(Créer|Modifier) une tâche$/.test(props['aria-label'] ?? ''), 'onSubmit');
// A creation goes through « L’essentiel », « Attribution », then the recap writes it (MAIR-1137 C12).
const submitTaskCreation = async () => {
  for (let step = 0; step < 3; step += 1) await submitTaskSheet();
};
const setTaskRadio = (name, value) => view.act(() => view.find('RadioGroup').find((group) => group.props.name === name).props.onChange(value));
// Shows (or hides) the follow-up of a task: its page reads it when it opens, `open` toggles it afterwards.
const follow = async (taskId = 'task-1') => {
  if (!taskPageShown(taskId)) return openTaskPage(taskId);
  await view.act(() => view.props('TaskPage').collaboration.open(taskId));
};

test('search, filters and the grid view reload the page with the declared query parameters', async () => {
  // The page keeps its rows on screen through the « En retard » range, read in the current instance day.
  await renderLoadedPage(fixtures.projectsPage([fixtures.projectListItem({ status: 'in-progress', dueDate: `${projectDueBounds('overdue').dueBefore}T00:00:00.000Z` })]));

  await view.act(() => view.props('ProjectFiltersBar').onSearchChange('éclairage'));
  assert.match(view.html, /<input[^>]*placeholder="Rechercher un projet, une étiquette…"[^>]*value="éclairage"/);
  await view.waitFor(() => pageCalls().length === 2);
  assert.equal(pageCalls()[1].q, 'éclairage');

  // MAIR-828: the lib FilterSelect is a menu (MAIR-1479); its "no filter" value maps back to the BFF `all`.
  await view.act(() => view.find('FilterSelect').find(({ props }) => props.label === 'Tous les statuts').props.onChange('in-progress'));
  await view.waitFor(() => pageCalls().length === 3);
  assert.equal(pageCalls()[2].status, 'in-progress');

  // MAIR-1254: « Échéance » is a menu of ranges sent as the declared `dueBefore` / `dueAfter` bounds.
  await view.act(() => view.find('FilterSelect').find(({ props }) => props.label === 'Échéance').props.onChange('overdue'));
  await view.waitFor(() => pageCalls().length === 4);
  assert.equal(pageCalls()[3].dueBefore, projectDueBounds('overdue').dueBefore);
  assert.equal(pageCalls()[3].dueAfter, undefined);
  assert.equal(view.hostElements((props) => props['aria-label'] === 'Échéance : En retard').length, 1);

  await view.act(() => view.props('SegmentedControl').onChange('grid'));
  await view.waitFor(() => pageCalls().length === 5 && view.find('GridView').length === 1);
  assert.equal(pageCalls()[4].view, 'grid');
  assert.match(view.text(), /Rénovation de l’éclairage public/);

  await view.act(() => view.props('ProjectFiltersBar').onSearchChange('inexistant'));
  bffProject.on('get', '/projects-page', { body: fixtures.projectsPage([]) });
  await view.waitFor(() => pageCalls().length === 6 && view.props('GridView').projects.length === 0);
  assert.doesNotMatch(view.text(), /Rénovation de l’éclairage public/);
});

test('filter controls show and restore the actual unfiltered BFF query', async () => {
  await renderLoadedPage();

  assert.equal(pageCalls()[0].status, 'all');
  assert.equal(pageCalls()[0].priority, 'all');
  assert.deepEqual(view.props('ProjectFiltersBar').statusOptions.map((option) => option.value), ['all', 'todo', 'in-progress', 'review', 'on-hold', 'done']);
  assert.deepEqual(view.props('ProjectFiltersBar').priorityOptions.map((option) => option.value), ['all', 'high', 'medium', 'low']);
  assert.match(view.text(), /Tous les statuts/);
  assert.match(view.text(), /Toutes les priorités/);

  await view.act(() => view.props('ProjectFiltersBar').onStatusChange('in-progress'));
  await view.waitFor(() => pageCalls().length === 2);
  assert.equal(pageCalls()[1].status, 'in-progress');
  assert.equal(view.props('ProjectFiltersBar').status, 'in-progress');

  await view.act(() => view.props('ProjectFiltersBar').onStatusChange('all'));
  await view.waitFor(() => pageCalls().length === 3);
  assert.equal(pageCalls()[2].status, 'all');
  assert.match(view.text(), /Tous les statuts/);

  await view.act(() => view.props('ProjectFiltersBar').onPriorityChange('high'));
  await view.waitFor(() => pageCalls().length === 4);
  assert.equal(pageCalls()[3].priority, 'high');

  await view.act(() => view.props('ProjectFiltersBar').onPriorityChange('all'));
  await view.waitFor(() => pageCalls().length === 5);
  assert.equal(pageCalls()[4].priority, 'all');
  assert.match(view.text(), /Toutes les priorités/);
});

test('filter controls do not duplicate all when the BFF already supplies it', async () => {
  const page = fixtures.projectsPage();
  page.filters.statuses.unshift({ value: 'all', label: 'Tous' });
  page.filters.priorities.unshift({ value: 'all', label: 'Toutes' });
  await renderLoadedPage(page);

  assert.deepEqual(view.props('ProjectFiltersBar').statusOptions.map((option) => option.value), ['all', 'todo', 'in-progress', 'review', 'on-hold', 'done']);
  assert.deepEqual(view.props('ProjectFiltersBar').priorityOptions.map((option) => option.value), ['all', 'high', 'medium', 'low']);
  assert.match(view.text(), /Tous les statuts/);
  assert.match(view.text(), /Toutes les priorités/);
});

test('MAIR-829: the card menu duplicates, opens, changes the status and deletes a project through the BFF', async () => {
  await renderLoadedPage();
  const title = 'Rénovation de l’éclairage public';

  await view.click((props) => props['aria-label'] === `Actions pour ${title}`);
  assert.match(view.html, /role="menuitem"[^>]*>[\s\S]*?Dupliquer/);
  bffProject.on('post', '/projects/{projectId}/duplicate', { status: 201, body: fixtures.projectDetails(fixtures.projectListItem({ id: 'project-2', title: `${title} (copie)` })) });
  bffProject.on('get', '/projects-page', { body: fixtures.projectsPage([fixtures.projectListItem(), fixtures.projectListItem({ id: 'project-2', title: `${title} (copie)` })]) });
  await view.click((props, text) => props.role === 'menuitem' && props['data-slot'] === 'dropdown-menu-item' && text === 'Dupliquer');
  await view.waitFor(() => alertText() === `Projet "${title} (copie)" dupliqué.`);
  assert.equal(bffProject.calls('/projects/{projectId}/duplicate', 'post')[0].pathParams.projectId, 'project-1');
  assert.match(view.text(), /\(copie\)/);
  assert.doesNotMatch(view.html, /role="menuitem"/, 'the menu closes after an action');

  await view.click(props => props['aria-label'] === 'Fermer le message');
  assert.equal(alertText(), undefined);

  // MAIR-829: « Ouvrir le projet » opens the project sheet.
  bffProject.on('get', '/projects/{projectId}', ({ pathParams }) => ({ body: fixtures.projectDetails(fixtures.projectListItem({ id: pathParams.projectId })) }));
  await view.click((props) => props['aria-label'] === `Actions pour ${title}`);
  // MAIR-1134 (C14): « Modifier » sits under « Ouvrir le projet ».
  assert.match(view.text(), /Ouvrir le projet\s*Modifier/);
  await view.click((props, text) => props.role === 'menuitem' && props['data-slot'] === 'dropdown-menu-item' && text === 'Ouvrir le projet');
  await view.waitFor(() => view.find('ProjectPage').length === 1);
  assert.equal(view.props('ProjectPage').project.id, 'project-1');
  await view.act(() => view.props('ProjectPage').onClose());

  // MAIR-829: « Changer le statut » is a single choice that PATCHes the status and confirms with a toast.
  bffProject.on('patch', '/projects/{projectId}', ({ body }) => ({ body: fixtures.projectDetails(fixtures.projectListItem({ status: body.status })) }));
  await view.click((props) => props['aria-label'] === `Actions pour ${title}`);
  assert.match(view.text(), /Changer le statut/);
  const radios = view.find('DropdownMenuRadioGroup');
  assert.equal(radios.at(-1).props.value, 'in-progress');
  await view.act(() => radios.at(-1).props.onValueChange('done'));
  await view.waitFor(() => bffProject.calls('/projects/{projectId}', 'patch').length === 1 && view.text().includes(`« ${title} » est maintenant « Terminé ».`));
  assert.deepEqual(bffProject.calls('/projects/{projectId}', 'patch')[0].body, { status: 'done' });

  await view.click((props) => props['aria-label'] === `Actions pour ${title}`);
  await view.click((props, text) => props.role === 'menuitem' && props['data-slot'] === 'dropdown-menu-item' && text === 'Supprimer');
  // MAIR-828: the project deletion is confirmed in the lib ConfirmModal.
  assert.equal(view.find('ConfirmModal').some(modal => modal.props.open && modal.props.title === 'Supprimer le projet'), true);
  assert.match(view.html, /role="dialog"/);
  assert.match(view.text(), new RegExp(`Le projet ${title} et ses tâches seront supprimés définitivement\\.`));
  await view.click((props, text, tag) => tag === 'button' && text === 'Annuler');
  assert.doesNotMatch(view.html, /role="dialog"/);

  bffProject.on('delete', '/projects/{projectId}', { status: 204 });
  bffProject.on('get', '/projects-page', { body: fixtures.projectsPage([]) });
  await view.act(() => view.props('KanbanBoard').onProjectDelete(view.props('KanbanBoard').projects[0]));
  await view.click((props, text, tag) => tag === 'button' && text === 'Supprimer' && props.role !== 'menuitem');
  await view.waitFor(() => alertText() === `Projet "${title}" supprimé.`);
  assert.equal(bffProject.calls('/projects/{projectId}', 'delete')[0].pathParams.projectId, 'project-1');
  assert.doesNotMatch(view.html, /role="dialog"/);
  assert.equal(view.props('KanbanBoard').projects.length, 0);
});

for (const mode of ['create', 'edit']) {
  test(`a refused detail task ${mode} preserves the draft through real page callbacks and existing routes`, async () => {
    await renderLoadedPage();
    await openDetails();
    if (mode === 'edit') await openTaskSheet('task-1');
    else await openNewTaskSheet();
    const method = mode === 'edit' ? 'patch' : 'post';
    const route = mode === 'edit' ? '/projects/{projectId}/tasks/{taskId}' : '/projects/{projectId}/tasks';
    bffProject.on(method, route, harness.errorReply(503, fixtures.apiError('UNAVAILABLE', 'Sauvegarde temporairement refusée')));
    await view.fire((props) => props.id === 'task-sheet-title', 'onChange', { target: { value: 'Saisie à conserver' } });
    await setTaskRadio('task-status', 'status-3');
    await setTaskRadio('task-priority', 'low');
    await view.fire((props) => props.id === 'task-sheet-due-date', 'onChange', { target: { value: '2026-11-17' } });
    if (mode === 'create') await setTaskRadio('task-assignee', 'user-3');
    if (mode === 'create') await submitTaskCreation(); else await submitTaskSheet();
    await view.waitFor(html => html.includes('Sauvegarde temporairement refusée'));
    assert.match(view.html, /id="task-sheet-title"[^>]*value="Saisie à conserver"|value="Saisie à conserver"[^>]*id="task-sheet-title"/);
    // MAIR-1137: the task window is a lib Modal of the « Tâches » panel.
    assert.match(view.html, /role="dialog"[^]*role="alert"[^>]*>Sauvegarde temporairement refusée/);
    assert.match(view.text(), mode === 'edit' ? /Enregistrer \(\d+\)/ : /Ajouter la tâche/);
    assert.equal(bffProject.calls(route, method).length, 1);
    assert.equal(bffProject.calls('/projects/{projectId}', 'get').length, 1, 'no refresh before confirmation');
    bffProject.on(method, route, ({ body }) => ({ status: mode === 'edit' ? 200 : 201, body: fixtures.projectTask({ ...body, id: mode === 'edit' ? 'task-1' : 'task-3' }) }));
    await submitTaskSheet();
    await view.waitFor(() => !view.props('TaskDialog').open);
    assert.equal(bffProject.calls(route, method).length, 2);
    assert.deepEqual(bffProject.calls(route, method)[1].body, bffProject.calls(route, method)[0].body);
    assert.doesNotMatch(view.text(), /Sauvegarde temporairement refusée/);
    await view.waitFor(() => view.text().includes(mode === 'edit' ? 'Tâche mise à jour' : 'Tâche ajoutée'));
  });
}

for (const mode of ['create', 'edit']) {
  test(`detail task primary assignee survives ${mode} refusal and explicit retry through the actual route`, async () => {
    await renderLoadedPage();
    await openDetails();
    if (mode === 'edit') await openTaskSheet('task-1');
    else await openNewTaskSheet();
    await view.fire(props => props.id === 'task-sheet-title', 'onChange', { target: { value: 'Responsable conservé' } });
    // MAIR-1137 (C12): the « Assignée à » cards name one agent.
    await setTaskRadio('task-assignee', 'user-3');
    const method = mode === 'edit' ? 'patch' : 'post';
    const route = mode === 'edit' ? '/projects/{projectId}/tasks/{taskId}' : '/projects/{projectId}/tasks';
    bffProject.on(method, route, harness.errorReply(503, fixtures.apiError('UNAVAILABLE', 'Assignation refusée')));
    if (mode === 'create') await submitTaskCreation(); else await submitTaskSheet();
    await view.waitFor(html => html.includes('Assignation refusée'));
    const expected = ['user-3'];
    const first = bffProject.calls(route, method)[0];
    assert.equal(first.pathParams.projectId, 'project-1');
    if (mode === 'edit') assert.equal(first.pathParams.taskId, 'task-1');
    assert.equal(first.body.responsibleId, 'user-3');
    assert.deepEqual(first.body.assigneeIds, expected);
    assert.match(view.text(), /Assignation refusée/);
    const official = fixtures.projectTask({
      id: mode === 'edit' ? 'task-1' : 'new-primary-task', title: 'Responsable conservé',
      responsible: fixtures.people.marie,
      assignees: expected.map(id => Object.values(fixtures.people).find(person => person.id === id)),
    });
    bffProject.on(method, route, { status: mode === 'edit' ? 200 : 201, body: official });
    bffProject.on('get', '/projects/{projectId}', { body: fixtures.projectDetails(fixtures.projectListItem(),
      [official, fixtures.projectTask({ id: 'task-2', status: 'done' })]) });
    await submitTaskSheet();
    await view.waitFor(() => !view.props('TaskDialog').open);
    assert.equal(bffProject.calls(route, method).length, 2);
    assert.deepEqual(bffProject.calls(route, method)[1].body, first.body);
    assert.equal(view.props('ProjectPage').tasks.find(task => task.id === official.id).responsible.id, 'user-3');
    assert.equal(bffProject.requests.filter(x => x.method.toLowerCase() !== 'get').length, 2);
  });
}

test('MAIR-859: task cards wrap long titles and keep the permission-gated moves and deletion', async () => {
  const title = 'ValiderLePlanDesNouveauxEspaces'.repeat(3);
  const editable = fixtures.projectTask({ title });
  const restricted = fixtures.projectTask({
    id: 'task-2', title: 'Tâche en lecture seule',
    permissions: { ...editable.permissions, canEdit: false, canDelete: false, canUpdateStatus: false },
  });
  const project = fixtures.projectListItem();
  await renderLoadedPage(fixtures.projectsPage([project]));
  bffProject.on('get', '/projects/{projectId}', { body: fixtures.projectDetails(project, [editable, restricted]) });
  await view.act(() => view.props('KanbanBoard').onProjectOpen(view.props('KanbanBoard').projects[0]));
  await view.waitFor(() => view.find('ProjectPage').length === 1);

  const groups = view.html.match(/<div[^>]*role="group"[^>]*>[\s\S]*?<\/article>/g);
  const taskHtml = groups.find(html => html.includes(`aria-label="${title}"`));
  const restrictedHtml = groups.find(html => html.includes('aria-label="Tâche en lecture seule"'));
  assert.ok(taskHtml && restrictedHtml);
  assert.match(taskHtml, /draggable="true"/);
  assert.match(restrictedHtml, /draggable="false"/);
  assert.match(taskHtml, /<h4[^>]*class="[^"]*\[overflow-wrap:anywhere\]/);
  const cards = view.find('TaskCard');
  const editableCard = cards.find(card => card.props.task.id === 'task-1').props;
  const restrictedCard = cards.find(card => card.props.task.id === 'task-2').props;
  assert.equal(typeof editableCard.onMove, 'function');
  assert.equal(typeof editableCard.onDelete, 'function');
  assert.equal(restrictedCard.onMove, undefined);
  assert.equal(restrictedCard.onDelete, undefined);
  assert.equal(bffProject.requests.filter(request => request.method !== 'GET').length, 0,
    'rendering the cards never writes business data');
});

test('the project page drives the tasks: board move with its toast, deletion with confirmation, collaboration and comments', async () => {
  await renderLoadedPage();
  await openDetails();
  const task = 'Relevé des candélabres';

  bffProject.on('patch', '/projects/{projectId}/tasks/{taskId}/status', { body: fixtures.projectTask({ status: 'done' }) });
  // The project statuses are read once the detail is in (MAIR-567).
  await view.waitFor(() => view.props('ProjectTasksTab').statusOptions.some(option => option.value === 'status-4'));
  await view.act(() => view.props('TaskBoard').onMoveTask(boardTask('task-1'), 'done'));
  // MAIR-859 (C2): « Tâche terminée » toast; the project status of the « Terminé » category is sent.
  await view.waitFor(() => view.text().includes('Tâche terminée') && view.text().includes(`« ${task} » est terminée.`));
  assert.deepEqual(bffProject.calls('/projects/{projectId}/tasks/{taskId}/status', 'patch')[0].body, { statusId: 'status-4' });

  // The mocked BFF keeps the comments posted during the test, as the real one would.
  const comments = [fixtures.taskComment()];
  bffProject.on('get', '/projects/{projectId}/tasks/{taskId}/collaboration', () => ({ body: { ...fixtures.taskCollaboration(), comments } }));
  await follow();
  await view.waitFor((html) => html.includes('Devis reçu.'));
  assert.match(view.text(), /Statut modifié/);
  assert.deepEqual(bffProject.calls('/projects/{projectId}/tasks/{taskId}/collaboration', 'get')[0].pathParams, { projectId: 'project-1', taskId: 'task-1' });

  bffProject.on('post', '/projects/{projectId}/tasks/{taskId}/comments', ({ body }) => {
    comments.push(fixtures.taskComment({ id: 'comment-2', message: body.message }));
    return { status: 201, body: comments.at(-1) };
  });
  await view.fire((props) => props.placeholder === 'Ajouter un commentaire...', 'onChange', { target: { value: 'Mâts livrés.' } });
  assert.match(view.html, /placeholder="Ajouter un commentaire\.\.\."[^>]*value="Mâts livrés\."/);
  await view.fire((props, text, tag) => tag === 'form' && text.includes('Envoyer'), 'onSubmit');
  await view.waitFor(() => bffProject.calls('/projects/{projectId}/tasks/{taskId}/comments', 'post').length === 1 && view.text().includes('Mâts livrés.'));
  assert.equal(bffProject.calls('/projects/{projectId}/tasks/{taskId}/comments', 'post')[0].body.message, 'Mâts livrés.');
  assert.match(view.html, /placeholder="Ajouter un commentaire\.\.\."[^>]*value=""/, 'the comment field is cleared once sent');

  bffProject.on('delete', '/projects/{projectId}/tasks/{taskId}', { status: 204 });
  // MAIR-1137 (C15): « Supprimer la tâche » of the task page « … ».
  await view.act(() => view.props('TaskPage').onDelete());
  assert.match(view.text(), /Supprimer définitivement cette tâche \?/);
  await view.click((props, text, tag) => tag === 'button' && text === 'Supprimer' && props.role !== 'menuitem');
  await view.waitFor(() => view.text().includes(`Tâche « ${task} » supprimée.`));
  assert.equal(view.find('TaskPage').length, 0, 'back to the board');
  assert.deepEqual(bffProject.calls('/projects/{projectId}/tasks/{taskId}', 'delete')[0].pathParams, { projectId: 'project-1', taskId: 'task-1' });
});

test('task follow-up ignores a late response from a previously selected task', async (t) => {
  await renderLoadedPage();
  await openDetails();
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  t.after(() => release());
  const originalFetch = global.fetch;
  t.mock.method(global, 'fetch', async (target, init) => {
    const response = await originalFetch(target, init);
    if (typeof target === 'string' && target === '/projects/project-1/tasks/task-1/collaboration') await gate;
    return response;
  });
  bffProject.on('get', '/projects/{projectId}/tasks/{taskId}/collaboration', ({ pathParams }) => ({ body: { ...fixtures.taskCollaboration(),
    comments: [fixtures.taskComment({ message: `Suivi ${pathParams.taskId}` })], history: [],
  } }));
  // MAIR-1137: the task page reads its follow-up when it opens.
  await openTaskPage('task-1');
  await view.waitFor(() => bffProject.calls('/projects/{projectId}/tasks/{taskId}/collaboration', 'get').length === 1);
  await view.act(() => view.props('TaskPage').onBack());
  await openTaskPage('task-2');
  await view.waitFor(html => html.includes('Suivi task-2'));
  release();
  await view.waitFor(() => !view.text().includes('Chargement du suivi'));
  await new Promise(resolve => setTimeout(resolve, 20));
  await view.settle();
  assert.match(view.text(), /Suivi task-2/);
  assert.doesNotMatch(view.text(), /Suivi task-1/);
});

test('task follow-up guards synchronous repeated comment submission and preserves a refused draft', async () => {
  await renderLoadedPage();
  await openDetails();
  bffProject.on('get', '/projects/{projectId}/tasks/{taskId}/collaboration', { body: fixtures.taskCollaboration() });
  await follow();
  await view.waitFor(html => html.includes('Devis reçu.'));
  await view.fire(props => props.placeholder === 'Ajouter un commentaire...', 'onChange', { target: { value: 'Brouillon à conserver' } });
  bffProject.on('post', '/projects/{projectId}/tasks/{taskId}/comments', harness.errorReply(503, fixtures.apiError('UNAVAILABLE', 'Commentaire refusé')));
  const submit = view.hostElements((props, text, tag) => tag === 'form' && text.includes('Envoyer'))[0].props.onSubmit;
  await view.act(() => {
    submit({ preventDefault() {} });
    submit({ preventDefault() {} });
  });
  await view.waitFor(html => html.includes('Commentaire refusé'));
  assert.equal(bffProject.calls('/projects/{projectId}/tasks/{taskId}/comments', 'post').length, 1);
  assert.match(view.html, /placeholder="Ajouter un commentaire\.\.\."[^>]*value="Brouillon à conserver"|value="Brouillon à conserver"[^>]*placeholder="Ajouter un commentaire/);
  assert.match(view.html, /role="alert"[^>]*>Commentaire refusé/);
  const confirmed = fixtures.taskComment({ id: 'comment-retry', message: 'Brouillon à conserver' });
  bffProject.on('post', '/projects/{projectId}/tasks/{taskId}/comments', { status: 201, body: confirmed });
  bffProject.on('get', '/projects/{projectId}/tasks/{taskId}/collaboration', { body: { ...fixtures.taskCollaboration(), comments: [confirmed], history: [] } });
  await view.fire((props, text, tag) => tag === 'form' && text.includes('Envoyer'), 'onSubmit');
  await view.waitFor(html => html.includes('Brouillon à conserver') && !html.includes('Envoi du commentaire'));
  assert.equal(bffProject.calls('/projects/{projectId}/tasks/{taskId}/comments', 'post').length, 2);
  assert.deepEqual(bffProject.calls('/projects/{projectId}/tasks/{taskId}/comments', 'post')[1].body, { message: 'Brouillon à conserver' });
  assert.doesNotMatch(view.html, /Commentaire refusé/);
});

test('task follow-up retains a confirmed comment when its reload fails and retries only the read', async () => {
  await renderLoadedPage();
  await openDetails();
  bffProject.on('get', '/projects/{projectId}/tasks/{taskId}/collaboration', { body: fixtures.taskCollaboration() });
  await follow();
  await view.waitFor(html => html.includes('Devis reçu.'));
  await view.fire(props => props.placeholder === 'Ajouter un commentaire...', 'onChange', { target: { value: 'Commentaire confirmé' } });
  const comment = fixtures.taskComment({ id: 'comment-confirmed', message: 'Commentaire confirmé' });
  bffProject.on('post', '/projects/{projectId}/tasks/{taskId}/comments', { status: 201, body: comment });
  bffProject.on('get', '/projects/{projectId}/tasks/{taskId}/collaboration', harness.errorReply(503, fixtures.apiError('UNAVAILABLE', 'Suivi indisponible')));
  await view.fire((props, text, tag) => tag === 'form' && text.includes('Envoyer'), 'onSubmit');
  await view.waitFor(html => html.includes('Suivi indisponible'));
  assert.match(view.text(), /Commentaire confirmé/);
  assert.match(view.text(), /Commentaire enregistré\. Actualisation impossible/);
  bffProject.on('get', '/projects/{projectId}/tasks/{taskId}/collaboration', { body: { ...fixtures.taskCollaboration(), comments: [fixtures.taskComment(), comment], history: [] } });
  await view.click((props, text, tag) => tag === 'button' && text === 'Actualiser le suivi');
  await view.waitFor(html => !html.includes('Suivi indisponible') && !html.includes('Chargement du suivi'));
  assert.equal(bffProject.calls('/projects/{projectId}/tasks/{taskId}/comments', 'post').length, 1);
  assert.equal(view.text().split('Commentaire confirmé').length - 1, 1);
});

test('task follow-up retries an initial read refusal without posting a comment', async () => {
  await renderLoadedPage();
  await openDetails();
  bffProject.on('get', '/projects/{projectId}/tasks/{taskId}/collaboration', harness.errorReply(503, fixtures.apiError('UNAVAILABLE', 'Lecture refusée')));
  await follow();
  await view.waitFor(html => html.includes('Lecture refusée'));
  assert.match(view.html, /role="alert"[^>]*>Lecture refusée/);
  assert.doesNotMatch(view.html, /placeholder="Ajouter un commentaire/);
  bffProject.on('get', '/projects/{projectId}/tasks/{taskId}/collaboration', { body: fixtures.taskCollaboration() });
  await view.click((props, text, tag) => tag === 'button' && text === 'Actualiser le suivi');
  await view.waitFor(html => html.includes('Devis reçu.') && !html.includes('Chargement du suivi'));
  assert.equal(bffProject.calls('/projects/{projectId}/tasks/{taskId}/comments', 'post').length, 0);
  assert.equal(bffProject.calls('/projects/{projectId}/tasks/{taskId}/collaboration', 'get').length, 2);
});

test('task follow-up ignores a late failure after the panel has been closed and reopened', async (t) => {
  await renderLoadedPage();
  await openDetails();
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  t.after(() => release());
  let reads = 0;
  const originalFetch = global.fetch;
  t.mock.method(global, 'fetch', async (target, init) => {
    const delayed = typeof target === 'string' && target.endsWith('/task-1/collaboration') && ++reads === 1;
    const response = await originalFetch(target, init);
    if (delayed) await gate;
    return response;
  });
  bffProject.on('get', '/projects/{projectId}/tasks/{taskId}/collaboration', harness.errorReply(503, fixtures.apiError('UNAVAILABLE', 'Ancienne erreur')));
  await follow();
  await view.waitFor(() => bffProject.calls('/projects/{projectId}/tasks/{taskId}/collaboration', 'get').length === 1);
  await follow();
  bffProject.on('get', '/projects/{projectId}/tasks/{taskId}/collaboration', { body: fixtures.taskCollaboration() });
  await follow();
  await view.waitFor(html => html.includes('Devis reçu.'));
  release();
  await new Promise(resolve => setTimeout(resolve, 20));
  await view.settle();
  assert.doesNotMatch(view.html, /Ancienne erreur|Chargement du suivi/);
  assert.match(view.text(), /Devis reçu\./);
});

test('task follow-up never applies a late comment confirmation to another task', async (t) => {
  await renderLoadedPage();
  await openDetails();
  bffProject.on('get', '/projects/{projectId}/tasks/{taskId}/collaboration', ({ pathParams }) => ({ body: { ...fixtures.taskCollaboration(),
    comments: [fixtures.taskComment({ message: `Suivi ${pathParams.taskId}` })], history: [],
  } }));
  await follow();
  await view.waitFor(html => html.includes('Suivi task-1'));
  await view.fire(props => props.placeholder === 'Ajouter un commentaire...', 'onChange', { target: { value: 'Envoi pour task-1' } });
  bffProject.on('post', '/projects/{projectId}/tasks/{taskId}/comments', { status: 201, body: fixtures.taskComment({ message: 'Envoi pour task-1' }) });
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  t.after(() => release());
  const originalFetch = global.fetch;
  t.mock.method(global, 'fetch', async (target, init) => {
    const response = await originalFetch(target, init);
    if (typeof target === 'string' && target.endsWith('/task-1/comments')) await gate;
    return response;
  });
  const submit = view.hostElements((props, text, tag) => tag === 'form' && text.includes('Envoyer'))[0].props.onSubmit;
  await view.act(() => submit({ preventDefault() {} }));
  await view.waitFor(() => bffProject.calls('/projects/{projectId}/tasks/{taskId}/comments', 'post').length === 1);
  assert.match(view.html, /role="status"[^>]*>Envoi du commentaire/);
  assert.equal(view.hostElements(props => props.placeholder === 'Ajouter un commentaire...')[0].props.disabled, true);
  await view.act(() => view.props('TaskPage').onBack());
  await follow('task-2');
  await view.waitFor(html => html.includes('Suivi task-2'));
  await view.act(() => submit({ preventDefault() {} }));
  release();
  await view.waitFor(html => !html.includes('Envoi du commentaire'));
  assert.match(view.text(), /Suivi task-2/);
  assert.doesNotMatch(view.text(), /Envoi pour task-1|Suivi task-1/);
  assert.equal(bffProject.calls('/projects/{projectId}/tasks/{taskId}/comments', 'post').length, 1);
  assert.equal(bffProject.calls('/projects/{projectId}/tasks/{taskId}/collaboration', 'get').length, 2, 'no stale POST-triggered read');
});

test('task follow-up preserves its draft across a same-project status refresh', async () => {
  await renderLoadedPage();
  await openDetails();
  bffProject.on('get', '/projects/{projectId}/tasks/{taskId}/collaboration', { body: fixtures.taskCollaboration() });
  await follow();
  await view.waitFor(html => html.includes('Devis reçu.'));
  await view.fire(props => props.placeholder === 'Ajouter un commentaire...', 'onChange', { target: { value: 'Brouillon encore présent' } });
  bffProject.on('patch', '/projects/{projectId}/tasks/{taskId}/status', { body: fixtures.projectTask({ status: 'in-progress' }) });
  // MAIR-859, MAIR-1137: a state change from the task page refreshes the project while it keeps its comment draft.
  await view.act(() => view.props('TaskPage').onMove('in-progress'));
  await view.waitFor(() => view.text().includes('Statut mis à jour'));
  assert.match(view.html, /placeholder="Ajouter un commentaire\.\.\."[^>]*value="Brouillon encore présent"/);
  assert.match(view.text(), /Devis reçu\./);
  assert.equal(bffProject.calls('/projects/{projectId}/tasks/{taskId}/comments', 'post').length, 0);
});

test('task follow-up keeps a confirmed comment once while a successful read is still catching up', async () => {
  await renderLoadedPage();
  await openDetails();
  bffProject.on('get', '/projects/{projectId}/tasks/{taskId}/collaboration', { body: fixtures.taskCollaboration() });
  await follow();
  await view.waitFor(html => html.includes('Devis reçu.'));
  await view.fire(props => props.placeholder === 'Ajouter un commentaire...', 'onChange', { target: { value: 'Confirmé avant relecture' } });
  bffProject.on('post', '/projects/{projectId}/tasks/{taskId}/comments', { status: 201, body: fixtures.taskComment({ id: 'confirmed-lag', message: 'Confirmé avant relecture' }) });
  await view.fire((props, text, tag) => tag === 'form' && text.includes('Envoyer'), 'onSubmit');
  await view.waitFor(html => html.includes('Confirmé avant relecture') && !html.includes('Envoi du commentaire'));
  assert.equal(view.text().split('Confirmé avant relecture').length - 1, 1);
  assert.match(view.text(), /Devis reçu\./);
  assert.match(view.html, /placeholder="Ajouter un commentaire\.\.\."[^>]*value=""/);
});

test('task follow-up bounds long content and preserves the existing comment submission', async () => {
  await renderLoadedPage();
  await openDetails();
  const author = 'LongUnbrokenAuthor'.repeat(8);
  const message = `${'LongUnbrokenComment'.repeat(12)}\nSecond line.`;
  const label = 'LongUnbrokenHistory'.repeat(8);
  const collaboration = fixtures.taskCollaboration();
  collaboration.comments = [fixtures.taskComment({ message, author: { id: fixtures.people.alice.id, name: author } })];
  collaboration.history[0] = { ...collaboration.history[0], label, author: { id: fixtures.people.marie.id, name: author } };
  bffProject.on('get', '/projects/{projectId}/tasks/{taskId}/collaboration', { body: collaboration });
  await follow();
  await view.waitFor((html) => html.includes(message));
  assert.match(view.html, /grid min-w-0 grid-cols-1 gap-4"/);
  assert.match(view.html, /flex flex-col[^"<>]*\[overflow-wrap:anywhere\][^"<>]*sm:flex-wrap/);
  assert.match(view.html, /whitespace-pre-wrap[^"<>]*\[overflow-wrap:anywhere\]/);
  assert.match(view.html, /border-l-2[^"<>]*\[overflow-wrap:anywhere\]/);
  assert.match(view.html, /<form class="mt-2 flex min-w-0 flex-col gap-2 sm:flex-row"/);
  assert.match(view.html, /placeholder="Ajouter un commentaire\.\.\."[^>]*class="h-8 min-w-0 rounded-md[^"<>]*sm:flex-1"/);
  assert.ok(view.text().includes(author));
  assert.ok(view.text().includes(label));
  const sent = 'CommentWithoutSpaces'.repeat(20);
  bffProject.on('post', '/projects/{projectId}/tasks/{taskId}/comments', ({ body }) => {
    const comment = fixtures.taskComment({ id: 'comment-long', message: body.message });
    collaboration.comments.push(comment);
    return { status: 201, body: comment };
  });
  await view.fire((props) => props.placeholder === 'Ajouter un commentaire...', 'onChange', { target: { value: sent } });
  await view.fire((props, text, tag) => tag === 'form' && text.includes('Envoyer'), 'onSubmit');
  await view.waitFor(() => view.text().includes(sent));
  const posts = bffProject.calls('/projects/{projectId}/tasks/{taskId}/comments', 'post');
  assert.equal(posts.length, 1);
  assert.deepEqual(posts[0].body, { message: sent });
  assert.match(view.html, /placeholder="Ajouter un commentaire\.\.\."[^>]*value=""/);
  await view.waitFor(html => !html.includes('Chargement du suivi') && !html.includes('Envoi du commentaire'));
});

test('read-only task follow-up keeps comments and history without exposing a composer', async () => {
  await renderLoadedPage();
  const task = fixtures.projectTask();
  bffProject.on('get', '/projects/{projectId}', { body: fixtures.projectDetails(undefined, [{ ...task, permissions: { ...task.permissions, canComment: false } }]) });
  await view.act(() => view.props('KanbanBoard').onProjectOpen(view.props('KanbanBoard').projects[0]));
  await view.waitFor(() => view.find('ProjectPage').length === 1);
  bffProject.on('get', '/projects/{projectId}/tasks/{taskId}/collaboration', { body: fixtures.taskCollaboration() });
  await follow();
  await view.waitFor((html) => html.includes('Devis reçu.'));
  assert.match(view.text(), /Statut modifié/);
  assert.doesNotMatch(view.html, /placeholder="Ajouter un commentaire/);
  assert.equal(bffProject.calls('/projects/{projectId}/tasks/{taskId}/comments', 'post').length, 0);
});

test('inline project edits preserve the visible draft on refused PATCH and retry the same body', async () => {
  await renderLoadedPage();
  await openDetails();
  await view.click((props, text, tag) => tag === 'button' && text === 'Modifier');
  await view.fire((props) => props.id === 'detail-project-title', 'onChange', { target: { value: 'Projet à conserver' } });
  await view.fire((props) => props.id === 'detail-project-description', 'onChange', { target: { value: 'Description conservée' } });
  bffProject.on('patch', '/projects/{projectId}', harness.errorReply(503, fixtures.apiError('UNAVAILABLE', 'Projet temporairement refusé')));
  const submit = () => view.fire((props, text, tag) => tag === 'form' && props['aria-label'] === 'Modifier le projet', 'onSubmit');
  await submit();
  assert.match(view.html, /id="detail-project-title"[^>]*value="Projet à conserver"/);
  assert.match(view.html, /role="alert"[^>]*>Projet temporairement refusé/);
  assert.match(view.text(), /Description conservée/);
  assert.equal(bffProject.calls('/projects-page', 'get').length, 1, 'no refresh for an unconfirmed PATCH');
  bffProject.on('patch', '/projects/{projectId}', ({ body }) => ({ body: fixtures.projectDetails(fixtures.projectListItem({ title: body.title, description: body.description })) }));
  await submit();
  assert.equal(bffProject.calls('/projects/{projectId}', 'patch').length, 2);
  assert.deepEqual(bffProject.calls('/projects/{projectId}', 'patch')[1].body, bffProject.calls('/projects/{projectId}', 'patch')[0].body);
  assert.doesNotMatch(view.html, /id="detail-project-title"|Projet temporairement refusé/);
  assert.match(view.text(), /Projet à conserver/);
});

test('a confirmed inline project edit closes even when the later page refresh fails, without another PATCH', async () => {
  await renderLoadedPage();
  await openDetails();
  await view.click((props, text, tag) => tag === 'button' && text === 'Modifier');
  await view.fire((props) => props.id === 'detail-project-title', 'onChange', { target: { value: 'Projet confirmé' } });
  bffProject.on('patch', '/projects/{projectId}', { body: fixtures.projectDetails(fixtures.projectListItem({ title: 'Projet confirmé' })) });
  bffProject.on('get', '/projects-page', harness.errorReply(503, fixtures.apiError('UNAVAILABLE', 'Liste indisponible')));
  await view.fire((props, text, tag) => tag === 'form' && props['aria-label'] === 'Modifier le projet', 'onSubmit');
  assert.match(alertText(), /Projet "Projet confirmé" enregistré\. Actualisation impossible : Liste indisponible/);
  assert.doesNotMatch(view.html, /id="detail-project-title"/);
  assert.match(view.text(), /Projet confirmé/);
  assert.equal(bffProject.calls('/projects/{projectId}', 'patch').length, 1);
  await view.click((props, text, tag) => tag === 'button' && text === 'Modifier');
  assert.match(view.html, /id="detail-project-title"[^>]*value="Projet confirmé"/);
  assert.equal(bffProject.calls('/projects/{projectId}', 'patch').length, 1);
});

test('the project page edits the project in its modal, adds a task from its sheet and goes back to the list (MAIR-846)', async () => {
  await renderLoadedPage();
  await openDetails();

  await view.click((props, text, tag) => tag === 'button' && text === 'Modifier');
  const editModal = view.find('Modal').map(modal => modal.props).find(props => props.open);
  assert.equal(editModal?.title, 'Modifier le projet · PRJ-01');
  bffProject.on('patch', '/projects/{projectId}', ({ body }) => ({ body: fixtures.projectDetails(fixtures.projectListItem({ title: body.title })) }));
  await view.fire((props) => props.id === 'detail-project-title', 'onChange', { target: { value: 'Éclairage LED' } });
  await view.fire((props, text, tag) => tag === 'form' && props['aria-label'] === 'Modifier le projet', 'onSubmit');
  await view.waitFor(() => bffProject.calls('/projects/{projectId}', 'patch').length === 1 && !view.find('ProjectEditForm').length);
  await view.waitFor(() => view.text().includes('Modifications enregistrées') && view.text().includes('Projet « Éclairage LED » modifié.'));
  assert.deepEqual(bffProject.calls('/projects/{projectId}', 'patch')[0].body, { title: 'Éclairage LED' }, 'only the changed field is sent');

  bffProject.on('post', '/projects/{projectId}/tasks', { status: 201, body: fixtures.projectTask({ id: 'task-3', title: 'Poser les lanternes' }) });
  await openNewTaskSheet();
  await view.fire((props) => props.id === 'task-sheet-title', 'onChange', { target: { value: 'Poser les lanternes' } });
  await setTaskRadio('task-assignee', 'user-3');
  await submitTaskCreation();
  await view.waitFor(() => view.text().includes('Tâche « Poser les lanternes » ajoutée à « Éclairage LED ».'));
  assert.equal(bffProject.calls('/projects/{projectId}/tasks', 'post')[0].body.title, 'Poser les lanternes');

  bffProject.on('patch', '/projects/{projectId}/close', ({ body }) => ({ body: fixtures.projectDetails(fixtures.projectListItem({ status: body.status })) }));
  await view.click((props, text, tag) => tag === 'button' && text === 'Suspendre');
  await view.waitFor(() => alertText() === 'Projet "Rénovation de l’éclairage public" suspendu.');
  assert.deepEqual(bffProject.calls('/projects/{projectId}/close', 'patch')[0].body, { status: 'on-hold' }, 'MAIR-1084: « Suspendre » puts the project on hold');
  await view.click((props, text, tag) => tag === 'button' && text === 'Clôturer');
  await view.waitFor(() => alertText() === 'Projet "Rénovation de l’éclairage public" clôturé.');
  assert.deepEqual(bffProject.calls('/projects/{projectId}/close', 'patch')[1].body, { status: 'done' });

  await view.click((props, text, tag) => tag === 'button' && text === 'Projets' && !props['aria-label']);
  assert.equal(view.find('ProjectPage').length, 0);
});

// MAIR-1285: whatever the single BFF answers, the sign-out clears the session and ends on Login.
test('MAIR-1285 an unavailable logout still clears the session and ends on Login', async () => {
  await renderLoadedPage();
  harness.cookies.set('refreshToken', 'page-refresh');
  harness.replyFromOwner(() => Response.json({ error: { code: 'SERVICE_UNAVAILABLE', message: 'Unavailable', details: [] } }, { status: 503 }));
  await view.act(() => view.props('ProjectsWorkspace').logout());
  assert.doesNotMatch(view.text(), /La déconnexion n’a pas abouti/);
  assert.equal(harness.cookies.has('accessToken'), false);
  assert.equal(harness.cookies.has('refreshToken'), false);
  assert.deepEqual(harness.location.assigned, ['https://login.mairie.test/']);
  assert.equal(harness.ownerCalls.length, 1);
});


test('MAIR-1285 an unreachable front server still ends on Login', async t => {
  await renderLoadedPage();
  t.mock.method(global, 'fetch', async () => { throw new TypeError('Failed to fetch'); });
  await view.act(() => view.props('ProjectsWorkspace').logout());
  assert.doesNotMatch(view.text(), /Failed to fetch/);
  assert.deepEqual(harness.location.assigned, ['https://login.mairie.test/']);
});
