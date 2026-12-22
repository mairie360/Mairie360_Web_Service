const assert = require('node:assert/strict');
const { test, before, after, beforeEach, afterEach } = require('node:test');
const { requireTs } = require('./support/typescript.cjs');
const { installReactRuntime, mount } = require('./support/server-view.cjs');

// MAIR-1506 (ATP run of 2026-12-22): « Voir les tâches » opened the project of the first task only (F19) and the closure
// of a project read « a modifié la tâche une tâche » (F36). Real pages, real proxy, contract-driven mock of the BFF.

installReactRuntime({ pathname: '/projets/mes-taches' });
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
const { createFrontHarness } = require('./support/front-harness.cjs');
const f = require('./support/bff-fixtures.cjs');
const { default: MyTasksPage, metadata } = requireTs('src/app/projets/mes-taches/page.tsx');
const Loading = requireTs('src/app/projets/mes-taches/loading.tsx').default;
const { describeActivity } = requireTs('src/modules/projects/components/ProjectsWorkspace/components/ProjectPage/activity-text.ts');
const { taskHref, myTasksUrlSchema } = requireTs('src/modules/projects/lib/my-tasks-route.ts');
const { parseProjectDeepLink } = requireTs('src/modules/projects/lib/projectDeepLink.ts');
const { MY_TASKS_ROUTE, sectionForPath, isFocusPath } = requireTs('src/lib/sections.ts');

const harness = createFrontHarness();
const { bffProject } = harness;
const task = (overrides = {}) => ({
  id: 'task-87', title: 'Consulter les riverains', status: 'in-progress', statusLabel: 'En cours', statusName: 'En cours', priority: 'high', priorityLabel: 'Haute',
  dueDate: '2026-10-15T00:00:00Z', projectId: 'project-12', projectName: 'Place du marché', assignedToMe: true, ...overrides,
});
const answer = (tasks, pagination = {}) => ({ tasks, pagination: { page: 1, limit: 20, total: tasks.length, hasNextPage: false, ...pagination } });
const reads = () => bffProject.calls('/projects-tasks', 'get').map((call) => call.url.search);
let view;

before(() => harness.start());
after(() => harness.stop());
beforeEach(() => { harness.reset(); harness.location.search = ''; harness.signIn(f.jwt(f.agents.marie.id)); });
afterEach(() => { view?.unmount(); view = undefined; assert.deepEqual(harness.violations(), []); });

const open = async (searchParams = {}) => { view = mount(await MyTasksPage({ searchParams: Promise.resolve(searchParams) })); };

test('MAIR-1506 F19 business journey: the pending tasks of two projects are listed and each opens in its own project', async () => {
  bffProject.on('get', '/projects-tasks', { body: answer([task(), task({ id: 'task-3', title: 'Commander les plants', projectId: 'project-7', projectName: 'Parc', dueDate: '' })]) });
  await open();
  await view.waitFor((html) => html.includes('Commander les plants'));
  assert.match(view.text(), /Place du marché[^]*15 oct\.? 2026[^]*Parc[^]*Sans échéance/);
  assert.deepEqual(reads(), ['?page=1&limit=20']);
  const links = [...view.html.matchAll(/href="(\/projets\?[^"]*)"/g)].map(([, href]) => href.replaceAll('&amp;', '&'));
  assert.deepEqual(links, ['/projets?project=project-12&task=task-87', '/projets?project=project-7&task=task-3']);
  // What the projects page reads from that address.
  assert.deepEqual(parseProjectDeepLink(new URL(links[1], 'https://front.test').search), { projectId: 'project-7', taskId: 'task-3' });
});

test('MAIR-1506 F19 the page of the address is the one read, an unusable one is the first', async () => {
  bffProject.on('get', '/projects-tasks', { body: answer([task()], { page: 2, total: 21 }) });
  harness.location.search = '?page=2';
  await open({ page: '2' });
  await view.waitFor((html) => html.includes('Consulter les riverains'));
  assert.deepEqual(reads(), ['?page=2&limit=20']);
  assert.equal(myTasksUrlSchema.page.accept('100000'), true);
  for (const page of ['0', '100001', 'deux']) assert.equal(myTasksUrlSchema.page.accept(page), false, page);
});

test('MAIR-1506 F19 an unavailable BFF is an error with a retry, never an empty list', async () => {
  bffProject.on('get', '/projects-tasks', { status: 503, body: f.apiError('UNAVAILABLE', 'Service unavailable'), outOfContract: true });
  await open();
  await view.waitFor((html) => html.includes('Impossible de charger vos tâches'));
  assert.match(view.text(), /Vos tâches ne peuvent pas être affichées pour le moment/);
  assert.doesNotMatch(view.text(), /Aucune tâche en attente|Service unavailable/);
  bffProject.on('get', '/projects-tasks', { body: answer([]) });
  await view.click((_props, text, tag) => tag === 'button' && text === 'Réessayer');
  await view.waitFor((html) => html.includes('Aucune tâche en attente'));
});

test('MAIR-1506 F19 the page belongs to the projects section, inside the shell, with its own loading state', () => {
  assert.equal(sectionForPath(MY_TASKS_ROUTE).id, 'projects');
  assert.equal(isFocusPath(MY_TASKS_ROUTE), false);
  assert.equal(metadata.title, 'Mes tâches');
  const html = renderToStaticMarkup(React.createElement(Loading));
  assert.match(html, /aria-busy="true"/);
  assert.match(html, /Chargement de vos tâches…/);
  assert.equal(taskHref({ projectId: 'a&b', id: 'c d' }), '/projets?project=a%26b&task=c+d');
});

test('MAIR-1506 F36 the closure and the reopening of a project read as such, with their author', () => {
  const entry = (kind, label) => f.activityItem({ kind, id: 'history-4', message: null, label });
  assert.deepEqual(describeActivity(entry('project_closed', 'Projet clôturé')), { action: 'Alice Martin a clôturé le projet', detail: '' });
  assert.deepEqual(describeActivity(entry('project_reopened', 'Projet rouvert')), { action: 'Alice Martin a rouvert le projet', detail: '' });
});

test('MAIR-1506 F36 an entry without a task title is still a sentence', () => {
  const untitled = (kind, taskId = 'task-1') => describeActivity(f.activityItem({ kind, id: 'history-4', taskId, taskTitle: null, message: null, label: 'Libellé' })).action;
  assert.equal(untitled('task_created'), 'Alice Martin a créé une tâche');
  assert.equal(untitled('task_updated'), 'Alice Martin a modifié une tâche');
  assert.equal(untitled('status_changed'), 'Alice Martin a changé l’état d’une tâche');
  assert.equal(untitled('unknown_kind', null), 'Alice Martin a modifié le projet');
});

test('MAIR-1506 F36 the activity tab of a closed project shows its closure and a task entry sharing its number', async () => {
  const warnings = [];
  const original = console.error;
  console.error = (...args) => warnings.push(args.join(' '));
  try {
    const { ProjectActivityTab } = requireTs('src/modules/projects/components/ProjectsWorkspace/components/ProjectPage/components/ProjectActivityTab/index.ts');
    const items = [
      f.activityItem({ kind: 'project_closed', id: 'history-4', message: null, label: 'Projet clôturé' }),
      f.activityItem({ kind: 'task_updated', id: 'history-4', taskId: 'task-1', taskTitle: 'Relevé', message: null, label: 'Priorité : Moyenne → Haute' }),
    ];
    const html = renderToStaticMarkup(React.createElement(ProjectActivityTab, { items, page: 1, pageSize: 20, total: 2, loading: false, onRetry() {}, onPageChange() {} }));
    assert.match(html, /Alice Martin a clôturé le projet/);
    assert.match(html, /Alice Martin a modifié la tâche « Relevé »/);
    assert.doesNotMatch(html, /la tâche une tâche/);
  } finally { console.error = original; }
  assert.deepEqual(warnings.filter((line) => /same key/.test(line)), []);
});
