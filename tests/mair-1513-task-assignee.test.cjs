const assert = require('node:assert/strict');
const { test, before, after, beforeEach, afterEach } = require('node:test');
const { requireTs } = require('./support/typescript.cjs');
const { installReactRuntime, mount } = require('./support/server-view.cjs');

// MAIR-1513: an Admin, a Maire or a Responsable sees the tasks of other people in « Mes tâches » (and in the
// dashboard tile, see server-initial-data.test.cjs): each now says whose it is. Real pages, real proxy, contract-driven mock of the BFF.

installReactRuntime({ pathname: '/projets/mes-taches' });
const { createFrontHarness } = require('./support/front-harness.cjs');
const f = require('./support/bff-fixtures.cjs');
const { default: MyTasksPage } = requireTs('src/app/projets/mes-taches/page.tsx');

const harness = createFrontHarness();
const { bffProject } = harness;
const marie = { id: 'user-42', name: 'Marie Dupont' };
const task = (overrides = {}) => ({
  id: 'task-87', title: 'Consulter les riverains', status: 'in-progress', statusLabel: 'En cours', statusName: 'En cours', priority: 'high', priorityLabel: 'Haute',
  dueDate: '2026-10-15T00:00:00Z', projectId: 'project-12', projectName: 'Place du marché', assignedToMe: false, assignee: marie, ...overrides,
});
let view;

before(() => harness.start());
after(() => harness.stop());
beforeEach(() => { harness.reset(); harness.location.search = ''; harness.signIn(f.jwt(f.agents.marie.id)); });
afterEach(() => { view?.unmount(); view = undefined; assert.deepEqual(harness.violations(), []); });

test('MAIR-1513 business journey: a manager reads in « Mes tâches » who each task is assigned to', async () => {
  const tasks = [task(), task({ id: 'task-3', title: 'Commander les plants', assignee: null }), task({ id: 'task-4', title: 'Vérifier la sono', assignedToMe: true, assignee: { id: 'user-2', name: 'Paul Roux' } })];
  bffProject.on('get', '/projects-tasks', { body: { tasks, pagination: { page: 1, limit: 20, total: 3, hasNextPage: false } } });
  view = mount(await MyTasksPage({ searchParams: Promise.resolve({}) }));
  await view.waitFor((html) => html.includes('Vérifier la sono'));
  assert.match(view.text(), /Assignée à[^]*Consulter les riverains[^]*Marie Dupont[^]*Commander les plants[^]*Non assignée[^]*Vérifier la sono[^]*Vous/);
  assert.doesNotMatch(view.text(), /vos (projets|tâches)/i);
});
