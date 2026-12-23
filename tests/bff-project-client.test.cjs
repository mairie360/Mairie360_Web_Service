const assert = require('node:assert/strict');
const { describe, test, before, after, beforeEach, afterEach } = require('node:test');
const { requireTs } = require('./support/typescript.cjs');
const { createFrontHarness } = require('./support/front-harness.cjs');
const { analyseNetworkCalls } = require('./support/network-calls.cjs');
const { unreachableUrl } = requireTs('tests/support/contract-mock-server.ts');
const fixtures = require('./support/bff-fixtures.cjs');

// Client BFF_Project du navigateur (src/modules/projects/lib/bffProjectClient.ts) testé de bout en bout sans stub de fetch
// applicatif : fonction du client → route catch-all Next.js → proxy contractuel → vrai serveur HTTP
// simulant BFF_Project à partir du contrat publié @mairie360/bff-mairie360-openapi. Le mock refuse tout chemin,
// méthode, paramètre ou corps absent du contrat et valide chaque réponse ; le harnais refuse tout autre
// appel réseau, BFF_Project étant le seul service que le front a le droit de joindre.

const harness = createFrontHarness();
const { bffProject } = harness;
let client;

before(async () => {
  await harness.start();
  client = requireTs('src/modules/projects/lib/bffProjectClient.ts');
});
after(() => harness.stop());
beforeEach(() => {
  harness.reset();
  harness.signIn(fixtures.jwt(fixtures.agents.marie.id));
});
afterEach(() => assert.deepEqual(harness.violations(), []));

const bearer = (agent = fixtures.agents.marie) => `Bearer ${fixtures.jwt(agent.id)}`;
const onlyCall = (template, method) => {
  const calls = bffProject.calls(template, method);
  assert.equal(calls.length, 1, `${method} ${template} doit être appelé une fois`);
  return calls[0];
};

function projectForm(overrides = {}) {
  return {
    title: '  Rénovation de l’éclairage public ',
    description: ' Remplacement des candélabres. ',
    status: 'todo',
    priority: 'high',
    responsible: '',
    assignees: ['user-3', ' user-2 ', 'user-3', ''],
    labels: ['voirie', ' voirie', 'énergie'],
    dueDate: '2026-12-15',
    groupId: 'group-1',
    progress: 0,
    totalTasks: 1,
    completedTasks: 0,
    // A person without id (free text) cannot be sent any more: assigneeIds must match ^user-\d+$.
    taskItems: [fixtures.projectTask({ title: ' Relevé ', assignees: [fixtures.people.alice, fixtures.people.alice], labels: ['voirie', 'voirie'] })],
    ...overrides,
  };
}

describe('lecture des projets', () => {
  test('GET /projects-page transmet uniquement les filtres déclarés et normalise les dates', async () => {
    bffProject.on('get', '/projects-page', { body: fixtures.projectsPage(undefined, { pagination: { page: 2, limit: 10, total: 11, hasNextPage: false } }) });

    const page = await client.getProjectsPage({ q: 'éclairage', status: 'in-progress', priority: 'all', view: 'table', page: 2, limit: 10, dueBefore: '2026-12-31', dueAfter: '', });

    const call = onlyCall('/projects-page', 'get');
    assert.deepEqual(Object.fromEntries(call.url.searchParams), { q: 'éclairage', status: 'in-progress', priority: 'all', view: 'table', page: '2', limit: '10', dueBefore: '2026-12-31' });
    assert.equal(call.headers.authorization, bearer());
    assert.equal(call.headers.accept, 'application/json');
    assert.equal(page.projects[0].dueDate, '2026-12-15');
    assert.equal(page.projects[0].createdAt, '2026-09-01');
    assert.equal(page.access.role, 'Responsable');
  });

  test('MAIR-1226: GET /projects-page keeps the caller name so the shared header shows it', async () => {
    const body = fixtures.projectsPage([]);
    body.access = { ...body.access, user: { id: 'user-2', name: 'Anne Dupont' } };
    bffProject.on('get', '/projects-page', { body });

    const page = await client.getProjectsPage();

    assert.deepEqual(page.access.user, { id: 'user-2', name: 'Anne Dupont' });
    const { parseProjectsPageReceipt } = requireTs('src/modules/projects/lib/project-page-receipt.ts');
    assert.equal(parseProjectsPageReceipt(fixtures.projectsPage([])).access.user, undefined);
    assert.throws(() => parseProjectsPageReceipt({ ...body, access: { ...body.access, user: { id: 'user-2' } } }));
  });

  test('MAIR-569: GET /projects-page keeps the active and archived task counts of bff-project 1.0.0', async () => {
    const project = fixtures.projectListItem({ progress: 75, tasks: { total: 4, completed: 3, active: 1, archived: 3 } });
    bffProject.on('get', '/projects-page', { body: fixtures.projectsPage([project]) });

    const page = await client.getProjectsPage();

    // The receipt reader rebuilds every DTO from its declared fields: it used to drop `active` / `archived`.
    assert.deepEqual(page.projects[0].tasks, { total: 4, completed: 3, active: 1, archived: 3 });
    const { parseProjectsPageReceipt } = requireTs('src/modules/projects/lib/project-page-receipt.ts');
    const { active, ...withoutActive } = project.tasks;
    assert.equal(active, 1);
    assert.throws(
      () => parseProjectsPageReceipt(fixtures.projectsPage([{ ...project, tasks: withoutActive }])),
      { message: 'Les données reçues ne correspondent pas au contrat publié.' },
    );
  });

  test('sans cookie, aucun jeton de stockage actuel ou historique ne devient une Authorization', async () => {
    harness.cookies.clear();
    harness.storage.setItem('mairie360.auth.jwt', 'stale-session');
    harness.storage.setItem('mairie360.projects.jwt', ` ${fixtures.jwt(fixtures.agents.alice.id)} `);
    bffProject.on('get', '/projects-page', { body: fixtures.projectsPage([]) });

    await client.getProjectsPage();

    const call = onlyCall('/projects-page', 'get');
    assert.equal(call.url.search, '');
    assert.equal(call.headers.authorization, undefined);
    assert.equal(harness.storage.getItem('mairie360.auth.jwt'), 'stale-session');
    assert.equal(harness.storage.getItem('mairie360.projects.jwt'), ` ${fixtures.jwt(fixtures.agents.alice.id)} `);
  });

  test('un jeton stocké ne remplace jamais la session valide du cookie', async () => {
    harness.storage.setItem('mairie360.auth.jwt', 'Bearer explicit-session');
    bffProject.on('get', '/projects-page', { body: fixtures.projectsPage([]) });

    await client.getProjectsPage({ view: 'kanban' });

    assert.equal(onlyCall('/projects-page', 'get').headers.authorization, bearer());
    assert.equal(harness.location.reloads, 0);
    assert.equal(harness.cookies.has('accessToken'), true);
  });

  test('la lecture des projets ne lit ni ne migre le stockage hérité', async (t) => {
    harness.storage.setItem('mairie360.projects.jwt', fixtures.jwt(fixtures.agents.alice.id));
    const read = t.mock.method(harness.storage, 'getItem', () => { throw new Error('Storage inaccessible'); });
    const write = t.mock.method(harness.storage, 'setItem', () => { throw new Error('Storage inaccessible'); });
    bffProject.on('get', '/projects-page', { body: fixtures.projectsPage([]) });

    await client.getProjectsPage();

    assert.equal(onlyCall('/projects-page', 'get').headers.authorization, bearer());
    assert.equal(read.mock.callCount(), 0);
    assert.equal(write.mock.callCount(), 0);
  });

  test('une mutation ne transmet aucun jeton stocké en remplacement du cookie', async () => {
    harness.storage.setItem('mairie360.auth.jwt', 'expired-local-token');
    bffProject.on('post', '/projects/{projectId}/duplicate', { status: 201, body: fixtures.projectDetails() });

    await client.duplicateProject('project-1');

    assert.equal(onlyCall('/projects/{projectId}/duplicate', 'post').headers.authorization, bearer());
    assert.equal(harness.location.reloads, 0);
  });

  test('GET /projects/{projectId} encode l’identifiant et fusionne les tâches normalisées', async () => {
    bffProject.on('get', '/projects/{projectId}', ({ pathParams }) => ({ body: fixtures.projectDetails(fixtures.projectListItem({ id: pathParams.projectId })) }));

    const details = await client.getProjectDetails('projet 42');

    assert.equal(onlyCall('/projects/{projectId}', 'get').pathParams.projectId, 'projet 42');
    assert.equal(details.project.id, 'projet 42');
    assert.deepEqual(details.project.taskItems, details.taskItems);
    assert.deepEqual(details.taskItems.map((task) => [task.dueDate, task.createdAt, task.updatedAt]), [['2026-10-01', '2026-09-01', '2026-09-02'], ['2026-10-01', '2026-09-01', '2026-09-02']]);
    assert.deepEqual(client.mergeProjectDetails(details), { ...details.project, taskItems: details.taskItems });
  });

  test('une tâche sans updatedAt reste sans updatedAt', async () => {
    const task = fixtures.projectTask();
    delete task.updatedAt;
    bffProject.on('get', '/projects/{projectId}', { body: fixtures.projectDetails(fixtures.projectListItem(), [task]) });

    const details = await client.getProjectDetails('project-1');

    assert.equal(details.taskItems[0].updatedAt, undefined);
  });

  test('GET /projects/{projectId}/tasks/{taskId}/collaboration renvoie commentaires et historique', async () => {
    bffProject.on('get', '/projects/{projectId}/tasks/{taskId}/collaboration', { body: fixtures.taskCollaboration() });

    const collaboration = await client.getTaskCollaboration('project-1', 'task-1');

    assert.deepEqual(onlyCall('/projects/{projectId}/tasks/{taskId}/collaboration', 'get').pathParams, { projectId: 'project-1', taskId: 'task-1' });
    assert.deepEqual(collaboration, fixtures.taskCollaboration());
  });
});

describe('écritures sur les projets', () => {
  test('POST /projects envoie un CreateProjectBody conforme construit depuis le formulaire', async () => {
    bffProject.on('post', '/projects', { status: 201, body: fixtures.projectDetails() });

    const details = await client.createProject(client.createProjectBodyFromForm(projectForm()));

    const call = onlyCall('/projects', 'post');
    assert.equal(call.headers['content-type'], 'application/json');
    assert.deepEqual(call.body, {
      title: 'Rénovation de l’éclairage public',
      description: 'Remplacement des candélabres.',
      status: 'todo',
      priority: 'high',
      responsibleId: 'user-3',
      assigneeIds: ['user-3', 'user-2'],
      labels: ['voirie', 'énergie'],
      dueDate: '2026-12-15',
      groupId: 'group-1',
      taskItems: [{ title: 'Relevé', status: 'todo', priority: 'medium', assigneeIds: ['user-2'], labels: ['voirie'], dueDate: '2026-10-01T00:00:00.000Z' }],
    });
    assert.equal(details.project.dueDate, '2026-12-15');
  });

  test('PATCH /projects/{projectId} place le responsable choisi en tête des participants', async () => {
    bffProject.on('patch', '/projects/{projectId}', { body: fixtures.projectDetails() });

    await client.updateProject('project-1', client.updateProjectBodyFromForm(projectForm({ responsible: ' user-1 ', assignees: ['user-2'], taskItems: [] })));

    const { body } = onlyCall('/projects/{projectId}', 'patch');
    assert.equal(body.responsibleId, 'user-1');
    assert.deepEqual(body.assigneeIds, ['user-1', 'user-2']);
    assert.deepEqual(body.taskItems, []);
    assert.equal(body.groupId, 'group-1');
  });

  test('MAIR-880: PATCH /projects/{projectId} omits the group of a project created without one', async () => {
    bffProject.on('patch', '/projects/{projectId}', { body: fixtures.projectDetails() });

    await client.updateProject('project-1', client.updateProjectBodyFromForm(projectForm({ groupId: '', taskItems: [] })));

    // The contract refuses `groupId: null`: an empty group keeps the stored one unchanged.
    assert.equal('groupId' in onlyCall('/projects/{projectId}', 'patch').body, false);
  });

  test('MAIR-880: a PATCH answered 204 (project moved out of the caller\'s groups) resolves to null', async () => {
    // Orval only types the 200 body; the 204 is documented in the operation description of the published contract.
    bffProject.on('patch', '/projects/{projectId}', { status: 204, outOfContract: true });

    assert.equal(await client.updateProject('project-1', { groupId: 'group-7' }), null);
  });

  test('MAIR-880: GET /project-groups lists the groups a project can be linked to', async () => {
    bffProject.on('get', '/project-groups', { body: fixtures.projectGroups([{ id: 'group-1', name: 'Services techniques' }, { id: 'group-7', name: 'Urbanisme' }]) });

    assert.deepEqual(await client.getProjectGroups(), [{ id: 'group-1', name: 'Services techniques' }, { id: 'group-7', name: 'Urbanisme' }]);
    onlyCall('/project-groups', 'get');
  });

  test('POST /projects/{projectId}/duplicate part sans corps', async () => {
    bffProject.on('post', '/projects/{projectId}/duplicate', { status: 201, body: fixtures.projectDetails(fixtures.projectListItem({ id: 'project-2' })) });

    const details = await client.duplicateProject('project-1');

    const call = onlyCall('/projects/{projectId}/duplicate', 'post');
    assert.equal(call.body, undefined);
    assert.equal(call.headers['content-type'], undefined);
    assert.equal(details.project.id, 'project-2');
  });

  test('PATCH /projects/{projectId}/close envoie le statut de clôture', async () => {
    bffProject.on('patch', '/projects/{projectId}/close', { body: fixtures.projectDetails(fixtures.projectListItem({ status: 'review' })) });

    const details = await client.closeProject('project-1', 'review');

    assert.deepEqual(onlyCall('/projects/{projectId}/close', 'patch').body, { status: 'review' });
    assert.equal(details.project.status, 'review');
  });

  test('MAIR-1084: PATCH /projects/{projectId}/close puts a project on hold', async () => {
    bffProject.on('patch', '/projects/{projectId}/close', { body: fixtures.projectDetails(fixtures.projectListItem({ status: 'on-hold' })) });

    const details = await client.closeProject('project-1', 'on-hold');

    assert.deepEqual(onlyCall('/projects/{projectId}/close', 'patch').body, { status: 'on-hold' });
    assert.equal(details.project.status, 'on-hold');
  });

  test('MAIR-1085: the edit sends the budgets in cents, an empty one as null, an untouched form none', async () => {
    bffProject.on('patch', '/projects/{projectId}', { body: fixtures.projectDetails(fixtures.projectListItem({ budgetVoted: 1250050, budgetCommitted: null })) });

    const details = await client.updateProject('project-1', client.updateProjectBodyFromForm(projectForm({ budgetVoted: '12 500,5', budgetCommitted: '' })));

    const body = onlyCall('/projects/{projectId}', 'patch').body;
    assert.equal(body.budgetVoted, 1250050);
    assert.equal(body.budgetCommitted, null);
    assert.equal(details.project.budgetVoted, 1250050);
    const untouched = client.updateProjectBodyFromForm(projectForm());
    assert.equal('budgetVoted' in untouched || 'budgetCommitted' in untouched, false);
    assert.equal('budgetVoted' in client.createProjectBodyFromForm(projectForm({ budgetVoted: '10' })), false, 'the creation sends no budget');
  });

  test('MAIR-1086: the milestones are created, updated and deleted under their project', async () => {
    bffProject.on('post', '/projects/{projectId}/milestones', ({ body }) => ({ status: 201, body: fixtures.milestone({ id: 'milestone-2', ...body }) }));
    bffProject.on('patch', '/projects/{projectId}/milestones/{milestoneId}', ({ body }) => ({ body: fixtures.milestone({ ...body }) }));
    bffProject.on('delete', '/projects/{projectId}/milestones/{milestoneId}', { status: 204 });

    const created = await client.createProjectMilestone('project-1', { title: 'Réception', dueDate: '2027-03-01' });
    const reached = await client.updateProjectMilestone('project-1', 'milestone-1', { reached: true });
    assert.equal(await client.deleteProjectMilestone('project-1', 'milestone-1'), undefined);

    assert.deepEqual(onlyCall('/projects/{projectId}/milestones', 'post').body, { title: 'Réception', dueDate: '2027-03-01' });
    assert.deepEqual(onlyCall('/projects/{projectId}/milestones/{milestoneId}', 'patch').body, { reached: true });
    assert.deepEqual(onlyCall('/projects/{projectId}/milestones/{milestoneId}', 'delete').pathParams, { projectId: 'project-1', milestoneId: 'milestone-1' });
    assert.equal(created.id, 'milestone-2');
    assert.equal(reached.reached, true);
  });

  test('MAIR-1089: GET /projects/{projectId}/activity pages the activity, POST /projects/bulk-delete answers per project', async () => {
    bffProject.on('get', '/projects/{projectId}/activity', { body: fixtures.projectActivity([fixtures.activityItem()], { limit: 5 }) });
    bffProject.on('post', '/projects/bulk-delete', ({ body }) => ({ body: { results: body.projectIds.map((projectId, index) => ({ projectId, status: index ? 'forbidden' : 'deleted' })) } }));

    const activity = await client.getProjectActivity('project-1', { page: 1, limit: 5 });
    const results = await client.bulkDeleteProjects(['project-1', 'project-2']);

    assert.equal(onlyCall('/projects/{projectId}/activity', 'get').url.search, '?page=1&limit=5');
    assert.equal(activity.items[0].kind, 'comment');
    assert.deepEqual(onlyCall('/projects/bulk-delete', 'post').body, { projectIds: ['project-1', 'project-2'] });
    assert.deepEqual(results, [{ projectId: 'project-1', status: 'deleted' }, { projectId: 'project-2', status: 'forbidden' }]);
  });

  test('MAIR-1421 F34: the completed tasks of a project are read page by page, normalized like the detail ones', async () => {
    const done = fixtures.projectTask({ id: 'task-7', title: 'Réception du chantier', status: 'done', completed: true, dueDate: '2026-12-15T00:00:00.000Z' });
    bffProject.on('get', '/projects/{projectId}/archived-tasks', { body: { tasks: [done], pagination: { page: 2, limit: 20, total: 21, hasNextPage: false } } });

    const page = await client.getArchivedTasks('project-1', { page: 2, limit: 20 });

    assert.equal(onlyCall('/projects/{projectId}/archived-tasks', 'get').url.search, '?page=2&limit=20');
    assert.deepEqual(page.tasks.map((task) => [task.id, task.dueDate]), [['task-7', '2026-12-15']]);
    assert.deepEqual(page.pagination, { page: 2, limit: 20, total: 21, hasNextPage: false });
  });

  test('MAIR-1506 F19: the pending tasks of every project are read page by page, their due date as a day', async () => {
    const pending = { id: 'task-87', title: 'Consulter les riverains', status: 'todo', statusLabel: 'À faire', priority: 'high', priorityLabel: 'Haute', dueDate: '2026-10-15T00:00:00Z', projectId: 'project-12', projectName: 'Place du marché', assignedToMe: true, assignee: { id: 'user-2', name: 'Paul Roux' } };
    bffProject.on('get', '/projects-tasks', { body: { tasks: [pending, { ...pending, id: 'task-3', dueDate: '' }], pagination: { page: 2, limit: 20, total: 22, hasNextPage: false } } });

    const page = await client.getMyTasks({ page: 2, limit: 20 });

    assert.equal(onlyCall('/projects-tasks', 'get').url.search, '?page=2&limit=20');
    assert.deepEqual(page.tasks.map((task) => [task.id, task.projectId, task.dueDate]), [['task-87', 'project-12', '2026-10-15'], ['task-3', 'project-12', '']]);
    assert.equal(page.pagination.total, 22);
  });

  test('MAIR-1088: the team is added to, given roles and removed from under its project', async () => {
    const team = (role) => ({ members: [{ ...fixtures.people.marie, role: 'manager', load: { tasksOpen: 1, tasksTotal: 2 } }, { ...fixtures.people.admin, role, load: { tasksOpen: 0, tasksTotal: 0 } }] });
    bffProject.on('post', '/projects/{projectId}/members', ({ body }) => ({ status: 201, body: team(body.role ?? 'contributor') }));
    bffProject.on('patch', '/projects/{projectId}/members/{userId}', ({ body }) => ({ body: team(body.role) }));
    bffProject.on('delete', '/projects/{projectId}/members/{userId}', { status: 204 });

    const added = await client.addProjectMember('project-1', 'user-1', 'reader');
    const changed = await client.updateProjectMemberRole('project-1', 'user-1', 'manager');
    assert.equal(await client.removeProjectMember('project-1', 'user-1'), undefined);
    await client.addProjectMember('project-1', 'user-1');

    assert.deepEqual(bffProject.calls('/projects/{projectId}/members', 'post').map((call) => call.body), [{ userId: 'user-1', role: 'reader' }, { userId: 'user-1' }]);
    assert.deepEqual(onlyCall('/projects/{projectId}/members/{userId}', 'patch').body, { role: 'manager' });
    assert.deepEqual(onlyCall('/projects/{projectId}/members/{userId}', 'delete').pathParams, { projectId: 'project-1', userId: 'user-1' });
    assert.equal(added[1].role, 'reader');
    assert.equal(changed[1].role, 'manager');
  });

  test('MAIR-1089: POST /projects/{projectId}/comments answers the activity item', async () => {
    bffProject.on('post', '/projects/{projectId}/comments', ({ body }) => ({ status: 201, body: fixtures.activityItem({ message: body.message }) }));

    const item = await client.addProjectComment('project-1', 'Réunion fixée.');

    assert.deepEqual(onlyCall('/projects/{projectId}/comments', 'post').body, { message: 'Réunion fixée.' });
    assert.equal(item.message, 'Réunion fixée.');
  });

  test('DELETE /projects/{projectId} résout sur un 204 sans corps', async () => {
    bffProject.on('delete', '/projects/{projectId}', { status: 204 });

    assert.equal(await client.deleteProject('project-1'), undefined);
    onlyCall('/projects/{projectId}', 'delete');
  });
});

describe('écritures sur les tâches', () => {
  const draft = {
    title: ' Commander les lampes ',
    status: 'todo',
    responsible: fixtures.people.marie,
    assignees: [fixtures.people.alice, fixtures.people.alice],
    priority: 'low',
    labels: ['achat', ''],
    dueDate: '2026-11-01',
  };

  test('POST /projects/{projectId}/tasks envoie un CreateTaskBody issu du brouillon', async () => {
    bffProject.on('post', '/projects/{projectId}/tasks', { status: 201, body: fixtures.projectTask({ id: 'task-3' }) });

    const task = await client.createProjectTask('project-1', client.taskBodyFromDraft(draft));

    assert.deepEqual(onlyCall('/projects/{projectId}/tasks', 'post').body, {
      title: 'Commander les lampes', status: 'todo', priority: 'low', responsibleId: 'user-3',
      assigneeIds: ['user-3', 'user-2'], labels: ['achat'], dueDate: '2026-11-01',
    });
    assert.equal(task.dueDate, '2026-10-01');
  });

  test('MAIR-1087: the start date is sent as typed, an emptied one as null, and read back as a day', async () => {
    bffProject.on('patch', '/projects/{projectId}/tasks/{taskId}', { body: fixtures.projectTask({ startDate: '2026-09-15T00:00:00.000Z' }) });

    assert.equal(client.taskBodyFromDraft({ ...draft, startDate: '2026-09-15' }).startDate, '2026-09-15');
    assert.equal(client.taskBodyFromDraft({ ...draft, startDate: '' }).startDate, null);
    assert.equal('startDate' in client.taskBodyFromDraft(draft), false);
    const task = await client.updateProjectTask('project-1', 'task-1', { startDate: '2026-09-15' });

    assert.deepEqual(onlyCall('/projects/{projectId}/tasks/{taskId}', 'patch').body, { startDate: '2026-09-15' });
    assert.equal(task.startDate, '2026-09-15');
  });

  test('un brouillon sans responsable prend le premier participant', () => {
    const body = client.taskBodyFromDraft({ ...draft, responsible: { name: '' } });
    assert.equal(body.responsibleId, 'user-2');
    assert.deepEqual(body.assigneeIds, ['user-2']);
  });

  test('PATCH /projects/{projectId}/tasks/{taskId} et /status ciblent la tâche encodée', async () => {
    bffProject.on('patch', '/projects/{projectId}/tasks/{taskId}', { body: fixtures.projectTask({ title: 'Renommée' }) });
    bffProject.on('patch', '/projects/{projectId}/tasks/{taskId}/status', { body: fixtures.projectTask({ status: 'done' }) });

    const renamed = await client.updateProjectTask('project-1', 'tâche 1', { title: 'Renommée' });
    const done = await client.updateProjectTaskStatus('project-1', 'task-1', 'done');

    const update = onlyCall('/projects/{projectId}/tasks/{taskId}', 'patch');
    assert.equal(update.url.pathname, '/projects/project-1/tasks/t%C3%A2che%201');
    assert.deepEqual(update.body, { title: 'Renommée' });
    assert.deepEqual(onlyCall('/projects/{projectId}/tasks/{taskId}/status', 'patch').body, { status: 'done' });
    assert.equal(renamed.title, 'Renommée');
    assert.equal(done.completed, true);
  });

  test('DELETE /projects/{projectId}/tasks/{taskId} et POST /comments', async () => {
    bffProject.on('delete', '/projects/{projectId}/tasks/{taskId}', { status: 204 });
    bffProject.on('post', '/projects/{projectId}/tasks/{taskId}/comments', ({ body }) => ({ status: 201, body: fixtures.taskComment({ message: body.message }) }));

    assert.equal(await client.deleteProjectTask('project-1', 'task-1'), undefined);
    const comment = await client.addTaskComment('project-1', 'task-2', 'Devis validé.');

    onlyCall('/projects/{projectId}/tasks/{taskId}', 'delete');
    assert.deepEqual(onlyCall('/projects/{projectId}/tasks/{taskId}/comments', 'post').pathParams, { projectId: 'project-1', taskId: 'task-2' });
    assert.equal(comment.message, 'Devis validé.');
  });
});

describe('erreurs du BFF', () => {
  test('les redirections opaques des lectures rechargent la page protégée sans inspecter ni suivre leur destination', async (t) => {
    const previousLocation = global.window.location;
    const location = { reloads: 0, reload() { this.reloads++; } };
    global.window.location = location;
    t.after(() => { global.window.location = previousLocation; });
    const requests = [];
    t.mock.method(global, 'fetch', async (path, init) => {
      requests.push({ path, init });
      return Object.defineProperties({ type: 'opaqueredirect' }, {
        status: { get() { throw new Error('opaque status must not be read'); } },
        ok: { get() { throw new Error('opaque status must not be read'); } },
        headers: { get() { throw new Error('opaque Location must not be read'); } },
        json: { get() { throw new Error('opaque body must not be read'); } },
      });
    });

    const results = await Promise.allSettled([
      client.getProjectsPage({ q: 'éclairage' }),
      client.getProjectDetails('project-1'),
      client.getTaskCollaboration('project-1', 'task-1'),
    ]);

    assert.ok(results.every(result => result.status === 'rejected' && result.reason.name === 'BffProjectNavigationRequiredError'));
    assert.equal(location.reloads, 1);
    assert.equal(requests.length, 3);
    assert.ok(requests.every(({ init }) => init.redirect === 'manual'));
    assert.deepEqual(harness.browserCalls, []);
  });

  test('une redirection opaque après mutation ne réémet pas automatiquement cette mutation', async (t) => {
    const previousLocation = global.window.location;
    const location = { reloads: 0, reload() { this.reloads++; } };
    global.window.location = location;
    t.after(() => { global.window.location = previousLocation; });
    const requests = [];
    t.mock.method(global, 'fetch', async (path, init) => {
      requests.push({ path, init });
      return { type: 'opaqueredirect' };
    });

    await assert.rejects(client.duplicateProject('project-1'), { name: 'BffProjectNavigationRequiredError' });

    assert.equal(location.reloads, 1);
    assert.equal(requests.length, 1);
    assert.equal(requests[0].path, '/projects/project-1/duplicate');
    assert.equal(requests[0].init.method, 'POST');
    assert.equal(requests[0].init.redirect, 'manual');
    assert.equal(requests[0].init.body, undefined);
  });

  test('une réponse opaque annulée ne déclenche aucune navigation', async (t) => {
    const controller = new AbortController();
    t.mock.method(global, 'fetch', async () => {
      controller.abort();
      return { type: 'opaqueredirect' };
    });

    await assert.rejects(client.getProjectsPage({}, controller.signal), { name: 'AbortError' });

    assert.equal(harness.location.reloads, 0);
    assert.deepEqual(harness.browserCalls, []);
  });

  test('un refus réseau générique ne devient ni une session expirée ni une navigation', async (t) => {
    t.mock.method(global, 'fetch', async () => { throw new TypeError('Network unavailable'); });

    await assert.rejects(client.getProjectsPage(), { name: 'TypeError', message: 'Network unavailable' });

    assert.equal(harness.location.reloads, 0);
    assert.deepEqual(harness.browserCalls, []);
  });

  test('les erreurs ApiError documentées deviennent des BffProjectError typées', async () => {
    const cases = [
      [400, () => client.createProject(client.createProjectBodyFromForm(projectForm())), 'post', '/projects', fixtures.apiError('BAD_REQUEST', 'Titre requis', [{ path: 'title' }])],
      [403, () => client.addTaskComment('project-1', 'task-1', 'Hors équipe'), 'post', '/projects/{projectId}/tasks/{taskId}/comments', fixtures.apiError('FORBIDDEN', 'Accès refusé')],
      [404, () => client.getProjectDetails('inconnu'), 'get', '/projects/{projectId}', fixtures.apiError('NOT_FOUND', 'Projet introuvable')],
      [501, () => client.duplicateProject('project-1'), 'post', '/projects/{projectId}/duplicate', fixtures.apiError('NOT_IMPLEMENTED', 'Fonction indisponible')],
      [502, () => client.getProjectsPage(), 'get', '/projects-page', fixtures.apiError('BAD_GATEWAY', 'Service amont indisponible')],
    ];
    for (const [status, call, method, template, body] of cases) {
      bffProject.on(method, template, harness.errorReply(status, body));
      await assert.rejects(call(), (error) => {
        assert.ok(error instanceof client.BffProjectError);
        assert.deepEqual([error.status, error.code, error.message, error.details], [status, body.error.code, body.error.message, body.error.details]);
        assert.equal(client.getBffProjectErrorMessage(error), body.error.message);
        return true;
      });
    }
    assert.equal(harness.location.reloads, 0);
  });

  test('un corps d’erreur illisible donne un message compréhensible sans jargon technique', async () => {
    // Page HTML d'un reverse proxy devant le BFF : volontairement hors contrat (le contrat impose ApiError).
    bffProject.on('get', '/projects-page', { status: 502, raw: '<html>Bad Gateway</html>', contentType: 'text/html', outOfContract: true });

    await assert.rejects(client.getProjectsPage(), { name: 'BffProjectError', status: 502, code: undefined, message: 'Le service des projets est temporairement indisponible.' });
  });

  test('une erreur 400 sans message exploitable ne montre pas de code HTTP brut', async () => {
    bffProject.on('get', '/projects-page', { status: 400, raw: '', outOfContract: true });

    await assert.rejects(client.getProjectsPage(), { name: 'BffProjectError', status: 400, code: undefined, message: 'La demande n’a pas pu aboutir.' });
  });

  test('un BFF injoignable produit l’erreur 502 contrôlée du proxy', async () => {
    const closed = await unreachableUrl();
    harness.allowUpstream(closed);
    process.env.MAIRIE360_BFF_URL = closed;

    await assert.rejects(client.getProjectDetails('project-1'), { status: 502, message: 'Le service est indisponible.' });
    assert.deepEqual(bffProject.requests, []);
  });

  test('un 401 renvoie vers Login avec le retour validé sans révoquer la session', async () => {
    harness.storage.setItem('mairie360.auth.jwt', 'stale-session');
    harness.storage.setItem('mairie360.projects.jwt', 'old-project-session');
    harness.storage.setItem('projects.draft', 'unsaved project');
    harness.storage.setItem('ui.theme', 'dark');
    bffProject.on('get', '/projects-page', harness.errorReply(401, fixtures.apiError('UNAUTHORIZED', 'Session expirée')));

    await assert.rejects(client.getProjectsPage(), { status: 401, code: 'UNAUTHORIZED', message: 'Votre session a expiré.' });

    assert.equal(bffProject.requests.length, 1);
    assert.equal(harness.storage.getItem('mairie360.auth.jwt'), null);
    assert.equal(harness.storage.getItem('mairie360.projects.jwt'), null);
    assert.equal(harness.storage.getItem('projects.draft'), 'unsaved project');
    assert.equal(harness.storage.getItem('ui.theme'), 'dark');
    assert.equal(harness.cookies.has('accessToken'), true);
    assert.equal(harness.location.reloads, 0);
    assert.deepEqual(harness.location.assigned, ['https://login.mairie.test/?redirect=' + encodeURIComponent(harness.location.href)]);
    assert.deepEqual(harness.ownerCalls, []);
    assert.deepEqual(harness.browserCalls.map(({ method, path }) => `${method} ${path}`), ['GET /projects-page', 'POST /api/auth/refresh']);
  });

  test('une requête annulée rejette avec AbortError', async () => {
    bffProject.on('get', '/projects-page', { body: fixtures.projectsPage([]) });
    const controller = new AbortController();
    controller.abort();

    await assert.rejects(client.getProjectsPage({}, controller.signal), { name: 'AbortError' });
    assert.deepEqual(bffProject.requests, []);
  });

  test('getBffProjectErrorMessage couvre les erreurs natives et inconnues', () => {
    assert.equal(client.getBffProjectErrorMessage(new Error('réseau')), 'réseau');
    assert.equal(client.getBffProjectErrorMessage('boom'), 'Une erreur inconnue est survenue.');
  });
});

describe('frontière contractuelle du proxy', () => {
  test('les routes, méthodes et segments hors contrat sont refusés sans atteindre le BFF', async () => {
    const unknown = await fetch('/projects/project-1/archive', { method: 'POST' });
    const wrongMethod = await fetch('/projects/project-1', { method: 'PUT', body: '{}' });
    const traversal = await fetch('/projects/a%2F..%2Fadmin');

    assert.deepEqual([unknown.status, wrongMethod.status, traversal.status], [404, 405, 400]);
    assert.deepEqual(wrongMethod.headers.get('Allow').split(', ').sort(), ['DELETE', 'GET', 'HEAD', 'PATCH']);
    assert.deepEqual(bffProject.requests, []);
  });

  test('un appel direct vers une autre origine est refusé par le harnais', async () => {
    await assert.rejects(fetch('https://bff-project.example/projects-page'), TypeError);
    assert.deepEqual(harness.violations(), ['appel réseau hors contrat : GET https://bff-project.example/projects-page']);
    harness.reset();
  });

  test('chaque opération BFF_Project appelée par le client a été exercée contre le mock', () => {
    const consumed = [...new Set(analyseNetworkCalls().bffCalls.map(({ method, target }) => `${method} ${bffProject.contract.match(method, target.path).template}`))].sort();
    assert.deepEqual(harness.exercisedOperations(), consumed);
  });
});
