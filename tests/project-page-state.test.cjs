const assert = require('node:assert/strict');
const { test, afterEach } = require('node:test');
const { requireTs } = require('./support/typescript.cjs');
// The navigation journeys of this file follow « Paramètres » to the former settings front.
require('./support/former-settings.cjs').formerSettings();
const fixtures = require('./support/bff-fixtures.cjs');
const { setBrowserFrontUrls } = requireTs('src/lib/front-urls.ts');

// Helpers purs de la page projets (état des formulaires, navigation) : aucun appel réseau.

// Read at runtime from the environment (src/lib/front-urls.ts), as the Helm chart injects them.
process.env.PROJECT_FRONT_URL = 'https://projects.example/';
process.env.SETTINGS_FRONT_URL = 'https://settings.example/';
const state = requireTs('src/modules/projects/lib/projectPageState.ts');
const navigation = requireTs('src/lib/navigation.ts');

afterEach(() => {
  delete global.window;
  setBrowserFrontUrls({});
});

test('valeurs uniques triées en français et options de sélection', () => {
  assert.deepEqual(state.getUniqueValues([' Écoles', 'voirie', 'Voirie', 'ecoles', '', 'voirie ']), ['ecoles', 'Écoles', 'voirie', 'Voirie']);
  assert.deepEqual(state.createSelectOptions(['b', 'a']), [{ label: 'a', value: 'a' }, { label: 'b', value: 'b' }]);
});

test('personnes : identifiant prioritaire et reconstruction depuis une option', () => {
  const options = [{ label: 'Alice Martin', value: '2', avatarUrl: 'https://avatars.example/2.png' }, { label: 'Marie', value: '3', name: 'Marie Durand' }];
  assert.equal(state.getPersonValue({ id: '2', name: 'Alice' }), '2');
  assert.equal(state.getPersonValue({ name: 'Prestataire' }), 'Prestataire');
  assert.deepEqual(state.createPersonFromOptionValue('2', options), { id: '2', name: 'Alice Martin', avatarUrl: 'https://avatars.example/2.png' });
  assert.deepEqual(state.createPersonFromOptionValue('3', options), { id: '3', name: 'Marie Durand', avatarUrl: null });
  assert.deepEqual(state.createPersonFromOptionValue('Externe', options), { name: 'Externe' });
});

test('dates de formulaire et progression', () => {
  assert.equal(state.formatInputDate(new Date(2026, 0, 5)), '2026-01-05');
  assert.equal(state.calculateProjectProgress([]), 0);
  assert.equal(state.calculateProjectProgress([{ completed: true }, { completed: false }, { completed: true }]), 67);
});

test('formulaires vides et formulaire d’édition depuis un projet du BFF', () => {
  assert.deepEqual(state.createProjectFormState(), {
    title: '', description: '', status: 'todo', priority: 'medium', responsible: '', assignees: [], labels: [], dueDate: '', groupId: '', budgetVoted: '', budgetCommitted: '',
    progress: 0, totalTasks: 0, completedTasks: 0, archivedTasks: 0, taskItems: [],
  });
  assert.equal(state.createProjectFormState('review').status, 'review');

  const project = { ...fixtures.projectListItem({ dueDate: '2026-12-15' }), assignees: [fixtures.people.alice, fixtures.people.marie, fixtures.people.alice] };
  assert.deepEqual(state.createTaskFormState(project), { title: '', status: 'in-progress', priority: 'high', assignees: ['user-3'], labels: [], dueDate: '2026-12-15' });
  assert.deepEqual(state.createInitialTaskItems(project), []);

  const tasks = [fixtures.projectTask()];
  const form = state.projectToFormState({ ...project, taskItems: tasks });
  assert.deepEqual({ ...form, taskItems: form.taskItems.length }, {
    title: project.title, description: project.description, status: 'in-progress', priority: 'high', responsible: 'user-3',
    assignees: ['user-2', 'user-3'], labels: ['voirie', 'énergie'], dueDate: '2026-12-15', groupId: '', budgetVoted: '', budgetCommitted: '', progress: 50, totalTasks: 2, completedTasks: 1, archivedTasks: 0, taskItems: 1,
  });
});

test('MAIR-569: archived (done) tasks the BFF no longer lists still count in the edit form summary', () => {
  // bff-project 1.0.0 (MAIR-559): `taskItems` only lists the active tasks, `tasks.archived` counts the hidden done ones.
  assert.equal(state.calculateProjectProgress([{ completed: false }], 3), 75);
  assert.equal(state.calculateProjectProgress([], 2), 100);
  const project = fixtures.projectListItem({ progress: 75, tasks: { total: 4, completed: 3, active: 1, archived: 3 } });
  const form = state.projectToFormState({ ...project, taskItems: [fixtures.projectTask()] });
  assert.deepEqual([form.totalTasks, form.completedTasks, form.archivedTasks, form.progress], [4, 3, 3, 75]);
  assert.equal(state.archivedTasksLabel(1), '1 tâche archivée');
  assert.equal(state.archivedTasksLabel(3), '3 tâches archivées');
});

test('navigation: front URLs read at runtime, navigation only to a known target', () => {
  // MAIR-1235: the projects section is mounted in the single front, so its destination is its route.
  assert.equal(navigation.getNavigationHref('projects'), '/projets');
  assert.equal(navigation.getNavigationHref('settings'), 'https://settings.example/');
  assert.equal(navigation.getNavigationHref('profile'), 'https://settings.example/');
  assert.equal(navigation.getNavigationHref('inconnu'), null);
  assert.deepEqual(Object.keys(navigation.getActiveFrontHrefs()),
    ['dashboard', 'projects', 'messages', 'training', 'calendar', 'admin', 'settings', 'profile']);
  assert.equal(navigation.getActiveFrontHrefs().profile, 'https://settings.example/');

  const assigned = [];
  global.window = { location: { assign: (href) => assigned.push(href) } };
  setBrowserFrontUrls({ SETTINGS_FRONT_URL: 'https://settings.example/' });
  navigation.navigateToPage('profile');
  navigation.navigateToPage('inconnu');
  assert.deepEqual(assigned, ['https://settings.example/']);
});

test('profile navigation omits invalid Settings destinations', () => {
  const previous = process.env.SETTINGS_FRONT_URL;
  try {
    process.env.SETTINGS_FRONT_URL = 'https://settings.example/profile';
    assert.equal(navigation.getNavigationHref('profile'), null);
    process.env.SETTINGS_FRONT_URL = 'javascript:alert(1)';
    assert.equal(navigation.getNavigationHref('profile'), null);
  } finally {
    process.env.SETTINGS_FRONT_URL = previous;
  }
});

test('active shell destinations reject credential-bearing and non-web URLs', () => {
  // A section that is not mounted yet is still reached by the URL of its former front.
  const { SECTIONS } = requireTs('src/lib/sections.ts');
  const unmounted = SECTIONS.find((section) => !section.mounted && section.id !== 'settings');
  if (!unmounted) return;
  const previous = process.env[unmounted.urlKey];
  try {
    process.env[unmounted.urlKey] = 'https://user:pass@front.example/';
    assert.equal(navigation.getActiveFrontHrefs()[unmounted.id], undefined);
    process.env[unmounted.urlKey] = 'javascript:alert(1)';
    assert.equal(navigation.getNavigationHref(unmounted.id), null);
  } finally {
    if (previous === undefined) delete process.env[unmounted.urlKey];
    else process.env[unmounted.urlKey] = previous;
  }
});

test('métadonnées des cartes projet : initiales, dates et numéro affiché', () => {
  const meta = requireTs('src/modules/projects/components/ProjectsWorkspace/project-card-meta.ts');
  assert.deepEqual(Object.keys(meta.projectStatusBadge), ['todo', 'in-progress', 'review', 'on-hold', 'done']);
  assert.equal(meta.formatProjectDate('2026-12-15'), '15/12/2026');
  assert.equal(meta.formatProjectDate('2026-12-15', false), '15/12');
  assert.equal(meta.getProjectNumber({ id: '42' }), 'PRJ-42');
  assert.equal(meta.getProjectNumber({ id: 'project-2026-0815' }), 'PRJ-0815');
  assert.equal(meta.getProjectNumber({ id: 'projet' }), 'PRJ-01');
});

test('jeton stocké : normalisation, effacement et stockage inaccessible', () => {
  const token = requireTs('src/modules/projects/lib/auth-token.ts');
  assert.equal(token.getStoredAuthorizationHeader(), null);
  token.storeAuthJwtToken('ignoré hors navigateur');
  token.clearStoredAuthJwtToken();

  const values = new Map([['mairie360.projects.jwt', 'legacy']]);
  global.window = { localStorage: { getItem: (key) => values.get(key) ?? null, setItem: (key, value) => values.set(key, value), removeItem: (key) => values.delete(key) } };
  token.storeAuthJwtToken('   ');
  assert.equal(token.getStoredAuthorizationHeader(), 'Bearer legacy');
  assert.equal(token.formatBearerToken('bearer déjà-formaté'), 'bearer déjà-formaté');
  token.clearStoredAuthJwtToken();
  assert.deepEqual([...values], []);

  const denied = () => { throw new Error('SecurityError'); };
  global.window = { localStorage: { getItem: denied, setItem: denied, removeItem: denied } };
  assert.equal(token.getStoredAuthJwtToken(), null);
  assert.doesNotThrow(() => token.storeAuthJwtToken('jeton'));
  assert.doesNotThrow(() => token.clearStoredAuthJwtToken());
});

test('missing deadlines remain distinct from malformed or impossible dates', () => {
  const { formatProjectDate } = requireTs('src/modules/projects/components/ProjectsWorkspace/project-card-meta.ts');
  for (const withYear of [true, false]) {
    for (const date of ['', ' ', '\t\n']) {
      assert.equal(formatProjectDate(date, withYear), 'Sans échéance');
    }
    for (const date of ['not-a-date', '2026-1-05', '2026-01-5', '2026-01-05 extra',
      '2026-01-05T00:00:00.000Z', ' 2026-01-05 ', '2026-00-01', '2026-13-01',
      '2026-01-00', '2026-01-32', '2026-04-31', '2026-02-29', '2100-02-29', '0000-01-01']) {
      assert.equal(formatProjectDate(date, withYear), 'Échéance invalide', date);
    }
  }
});

test('valid deadline formatting preserves calendar dates without time-zone conversion', () => {
  const { formatProjectDate } = requireTs('src/modules/projects/components/ProjectsWorkspace/project-card-meta.ts');
  for (const [date, full, short] of [
    ['2026-01-01', '01/01/2026', '01/01'],
    ['2026-04-30', '30/04/2026', '30/04'],
    ['2026-12-31', '31/12/2026', '31/12'],
    ['2024-02-29', '29/02/2024', '29/02'],
    ['2000-02-29', '29/02/2000', '29/02'],
    ['0001-01-01', '01/01/0001', '01/01'],
  ]) {
    assert.equal(formatProjectDate(date), full);
    assert.equal(formatProjectDate(date, false), short);
  }
});
