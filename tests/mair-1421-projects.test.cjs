const assert = require('node:assert/strict');
const { test, before, after, beforeEach, afterEach } = require('node:test');
const { requireTs } = require('./support/typescript.cjs');
const { installReactRuntime, mount } = require('./support/server-view.cjs');

// MAIR-1421 (acceptance of the projects on dev): the completed tasks Project API archived stay viewable, in a closed
// project too (F34, F36), and a typed search reads the projects page once per pause in the typing, not per letter.

installReactRuntime({ pathname: '/projets' });
const React = require('react');
const { createFrontHarness } = require('./support/front-harness.cjs');
const f = require('./support/bff-fixtures.cjs');
const Page = require('./support/framed-projects.cjs').projectsSection();
const { PROJECT_FILTER_DEBOUNCE_MS, PROJECT_SEARCH_DEBOUNCE_MS } = requireTs('src/modules/projects/components/ProjectsWorkspace/use-projects-controller.ts');
const { describeActivity } = requireTs('src/modules/projects/components/ProjectsWorkspace/components/ProjectPage/activity-text.ts');
const { getProjectReadErrorMessage, BffProjectError, PROJECT_UNAVAILABLE_MESSAGE } = requireTs('src/modules/projects/lib/bffProjectClient.ts');

const harness = createFrontHarness();
const { bffProject } = harness;
const readOnlyTask = { canView: true, canEdit: false, canDelete: false, canUpdateStatus: false, canComment: false };
const closed = f.projectListItem({
  status: 'done', tasks: { total: 2, completed: 2, active: 0, archived: 2 },
  permissions: { ...f.projectListItem().permissions, canEdit: false, canCreateTask: false, canAssignMembers: false, canClose: false, canReopen: true },
});
const archived = [
  f.projectTask({ id: 'task-7', title: 'Dépose des anciens candélabres', status: 'done', completed: true, permissions: readOnlyTask }),
  f.projectTask({ id: 'task-8', title: 'Réception du chantier', status: 'done', completed: true, permissions: readOnlyTask }),
];
let view;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const pageCalls = () => bffProject.calls('/projects-page', 'get').map((call) => Object.fromEntries(call.url.searchParams));
const sectionReads = () => bffProject.calls('/projects/{projectId}/archived-tasks', 'get').filter((call) => call.url.searchParams.get('limit') === '20');

before(() => harness.start());
after(() => harness.stop());
beforeEach(() => { harness.reset(); harness.location.search = ''; harness.signIn(f.jwt(f.agents.marie.id)); });
afterEach(() => { view?.unmount(); view = undefined; assert.deepEqual(harness.violations(), []); });

async function renderPage(projects) {
  bffProject.on('get', '/projects-page', { body: f.projectsPage(projects) });
  view = mount(React.createElement(Page));
  await view.waitFor((html) => !html.includes('Chargement des projets'));
}

test('MAIR-1421 F36: a closed project lists its completed tasks at once, read-only, from GET /projects/{id}/archived-tasks', async () => {
  bffProject.on('get', '/projects/{projectId}', { body: f.projectDetails(closed, []) });
  bffProject.on('get', '/projects/{projectId}/archived-tasks', ({ url }) => ({
    body: url.searchParams.get('limit') === '20' ? { tasks: archived, pagination: { page: 1, limit: 20, total: 2, hasNextPage: false } } : f.archivedTasks(archived),
  }));
  await renderPage([closed]);
  await view.act(() => view.props('KanbanBoard').onProjectOpen(closed));
  await view.waitFor((html) => html.includes('Réception du chantier') && html.includes('Dépose des anciens candélabres'));

  assert.match(view.text(), /Tâches terminées \(2\)/);
  assert.match(view.text(), /Projet clôturé : ces tâches se consultent en lecture seule\./);
  assert.equal(sectionReads().length, 1);
  assert.equal(sectionReads()[0].pathParams.projectId, closed.id);
  assert.equal(sectionReads()[0].url.searchParams.get('page'), '1');

  // A completed task opens on its page, without any action that would change it.
  await view.act(() => view.props('CompletedTasks').onOpenTask(archived[1]));
  await view.waitFor(() => view.find('TaskPage').length === 1);
  const page = view.props('TaskPage');
  assert.equal(page.task.id, 'task-8');
  assert.equal(page.blocked, true);
  for (const action of ['onEdit', 'onMove', 'onDuplicate', 'onDelete']) assert.equal(page[action], undefined, `${action} is not offered`);
});

test('MAIR-1421 F34: in an open project the completed tasks are read only once their section is opened', async () => {
  const open = { ...f.projectListItem(), tasks: { total: 3, completed: 2, active: 1, archived: 2 } };
  bffProject.on('get', '/projects/{projectId}', { body: f.projectDetails(open, [f.projectTask()]) });
  bffProject.on('get', '/projects/{projectId}/archived-tasks', { body: { tasks: archived, pagination: { page: 1, limit: 20, total: 2, hasNextPage: false } } });
  await renderPage([open]);
  await view.act(() => view.props('KanbanBoard').onProjectOpen(open));
  await view.waitFor(() => view.find('CompletedTasks').length === 1);
  await view.settle();
  assert.equal(view.props('CompletedTasks').open, false);
  assert.equal(sectionReads().length, 0);

  await view.act(() => view.props('TaskBoard').onShowArchived());
  await view.waitFor((html) => html.includes('Réception du chantier'));
  assert.equal(view.props('CompletedTasks').open, true);
  assert.equal(sectionReads().length, 1);
});

test('MAIR-1421 slow filters: a typed search reads the projects page once, after a pause in the typing', async () => {
  assert.ok(PROJECT_SEARCH_DEBOUNCE_MS > PROJECT_FILTER_DEBOUNCE_MS);
  await renderPage([f.projectListItem()]);
  const initialReads = pageCalls().length;
  for (const value of ['é', 'éc', 'écl', 'écla', 'éclairage']) {
    await view.act(() => view.props('ProjectFiltersBar').onSearchChange(value));
    await sleep(120);
  }
  assert.equal(pageCalls().length, initialReads, 'no read while the agent is typing');
  await view.waitFor(() => pageCalls().length === initialReads + 1);
  await sleep(PROJECT_SEARCH_DEBOUNCE_MS + 100);

  assert.equal(pageCalls().length, initialReads + 1, 'one read for the whole word');
  assert.equal(pageCalls().at(-1).q, 'éclairage');
});

test('MAIR-1421 slow filters: a list choice still reads after the short delay', async () => {
  await renderPage([f.projectListItem()]);
  const initialReads = pageCalls().length;
  await view.act(() => view.props('ProjectFiltersBar').onStatusChange('done'));
  await view.waitFor(() => pageCalls().length === initialReads + 1);
  assert.equal(pageCalls().at(-1).status, 'done');
});

test('MAIR-1421 a project refused (403) or unknown (404) reads « Ce projet n’existe pas ou vous n’y avez pas accès. »', () => {
  assert.equal(getProjectReadErrorMessage(new BffProjectError('Access denied', 403, 'FORBIDDEN')), PROJECT_UNAVAILABLE_MESSAGE);
  assert.equal(getProjectReadErrorMessage(new BffProjectError('Resource not found', 404, 'NOT_FOUND')), PROJECT_UNAVAILABLE_MESSAGE);
  assert.match(PROJECT_UNAVAILABLE_MESSAGE, /^Ce projet n’existe pas ou vous n’y avez pas accès\./);
  assert.notEqual(getProjectReadErrorMessage(new BffProjectError('Le service projets est indisponible', 503, 'UNAVAILABLE')), PROJECT_UNAVAILABLE_MESSAGE);
});

test('MAIR-1421 F31: the project activity shows the French label of a task change, old → new, as Project API words it', () => {
  const item = f.activityItem({ kind: 'task_updated', id: 'history-4', taskId: 'task-1', taskTitle: 'Relevé', message: null, label: 'Priorité : Moyenne → Haute', changes: { priority: { from: 'medium', to: 'high' } } });
  assert.deepEqual(describeActivity(item), { action: 'Alice Martin a modifié la tâche « Relevé »', detail: 'Priorité : Moyenne → Haute' });
  const moved = { ...item, kind: 'status_changed', label: 'Statut : À faire → En cours', changes: { status: { from: 'todo', to: 'in_progress' } } };
  assert.equal(describeActivity(moved).detail, 'Statut : À faire → En cours');
});
