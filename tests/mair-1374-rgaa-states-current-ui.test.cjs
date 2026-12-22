const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { test } = require('node:test');
const yaml = require('./support/yaml.cjs');

const root = join(__dirname, '..');
const read = (path) => readFileSync(join(root, path), 'utf8');
const { states } = yaml.load(read('rgaa.yaml'));
const state = (id) => states.find((candidate) => candidate.id === id);
const waits = (id) => state(id).steps.filter((step) => step.wait_for).map((step) => step.wait_for);

// MAIR-1374: five states of the dev RGAA check timed out because the UI had moved under them.
test('the empty-result states wait for the text the projects empty state renders', () => {
  const rendered = /NO_MATCHING_PROJECT = '([^']+)'/.exec(
    read('src/modules/projects/components/ProjectsWorkspace/components/ProjectsEmptyState/ProjectsEmptyState.tsx'),
  )[1];
  for (const id of ['search-no-result', 'empty-board']) {
    assert.ok(waits(id).some((wait) => wait.text === rendered), `${id} must wait for "${rendered}"`);
  }
});

test('the user menu state waits for the « Se déconnecter » entry of the Header', () => {
  assert.ok(waits('user-menu').some((wait) => wait.text === 'Se déconnecter'));
});

test('a task link opens the page of the task (MAIR-1402), not a highlighted card', () => {
  assert.ok(!waits('deep-link-task').some((wait) => String(wait.selector ?? '').includes('aria-current')));
  assert.ok(waits('deep-link-task').some((wait) => wait.text === 'Aucun commentaire.'));
});

test('the course state completes the chapter with its own « Marquer le chapitre comme terminé » action', () => {
  const [click] = state('course-content-completed').steps;
  assert.equal(click.click.name, 'Marquer le chapitre comme terminé');
  assert.ok(waits('course-content-completed').some((wait) => wait.name === 'Marquer le chapitre comme non terminé'));
});
