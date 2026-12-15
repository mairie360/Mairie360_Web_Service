import { expect, test } from '@playwright/test';
import { cookieHeader, signInAs, users } from './support/session';

// Critical journeys of the e-learning section (MAIR-603), on the real stack of docker-compose-e2e.yml
// (the single BFF, Core and E-learning APIs, seeded database with one course): an
// enrolled agent starts the course and completes its content; an agent who is not enrolled does
// not see it and is refused when starting it. The texts asserted are the French ones displayed.

const COURSE = 'Isolated stack onboarding';
const COURSE_ID = '1';

test.describe('enrolled agent', () => {
  test.describe.configure({ mode: 'serial' });

  test.beforeEach(async ({ page, context, baseURL }) => {
    await signInAs(context, baseURL!, users.learner);
    await page.goto('/e-learning');
    await expect(page.getByRole('heading', { level: 1, name: 'E-learning' })).toBeVisible();
  });

  test('starts the course from its sheet and reaches the course screen', async ({ page }) => {
    // MAIR-1146: the whole tile opens the sheet; MAIR-1147: « Commencer » is in the sheet footer.
    await page.getByRole('button', { name: COURSE }).click();
    const sheet = page.getByRole('dialog', { name: COURSE });
    await expect(sheet).toContainText('Non commencée');
    const started = page.waitForResponse((r) => r.request().method() === 'POST' && new URL(r.url()).pathname.endsWith(`/courses/${COURSE_ID}/start`));
    await sheet.getByRole('button', { name: 'Commencer' }).click();
    expect((await started).ok()).toBeTruthy();
    // MAIR-1148: the course screen is a page of its own, without the shell of the front.
    await expect(page).toHaveURL(/\/e-learning\/lecture\?(.*&)?play=1(&|$)/);
    await expect(page.getByRole('heading', { level: 1, name: COURSE })).toBeVisible();
    await expect(page.locator('aside[aria-label="Navigation principale"]')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Quitter la formation' })).toBeVisible();
  });

  test('completes the content and reaches full progress', async ({ page }) => {
    // A `?play=` link to the catalogue opens the course screen.
    await page.goto(`/e-learning?play=${COURSE_ID}`);
    await expect(page).toHaveURL(/\/e-learning\/lecture\?/);
    await expect(page.getByRole('heading', { level: 1, name: COURSE })).toBeVisible();

    const completed = page.waitForResponse((r) => r.request().method() === 'POST' && /\/contents\/[^/]+\/complete$/.test(new URL(r.url()).pathname));
    // MAIR-1382: a chapter holding one required content is completed from the footer action.
    await page.getByRole('region', { name: 'Actions du chapitre' }).getByRole('button', { name: 'Marquer comme terminé' }).click();
    expect((await completed).ok()).toBeTruthy();
    await expect(page.getByRole('progressbar', { name: 'Progression' })).toHaveAttribute('aria-valuenow', '100');
  });
});

test.describe('agent not enrolled', () => {
  test('does not see the course in the catalog', async ({ page, context, baseURL }) => {
    await signInAs(context, baseURL!, users.member);
    await page.goto('/e-learning');
    await expect(page.getByRole('heading', { level: 1, name: 'E-learning' })).toBeVisible();
    await expect(page.getByRole('button', { name: COURSE })).toHaveCount(0);
  });

  test('is refused when starting the course directly', async ({ request }) => {
    const response = await request.post(`/elearning/courses/${COURSE_ID}/start`, {
      headers: { Cookie: cookieHeader(users.member), Accept: 'application/json' },
      maxRedirects: 0,
    });
    expect([403, 404]).toContain(response.status());
  });
});

test('without a session, the catalog is not served', async ({ request }) => {
  const response = await request.get('/e-learning', { maxRedirects: 0 });
  expect(response.status()).toBe(307);
});

// MAIR-1224: the administrator enrols an agent from the page header (course chosen first), then reads
// the learners back from the course sheet. Last in the file: it enrols user 3, whom the journeys above
// expect not enrolled.
test.describe('administrator', () => {
  test('enrols an agent from the header and reads the learners back from the course sheet', async ({ page, context, baseURL }) => {
    await signInAs(context, baseURL!, users.trainer);
    await page.goto('/e-learning');
    await expect(page.getByRole('heading', { level: 1, name: 'E-learning' })).toBeVisible();
    await page.getByRole('button', { name: 'Inscrire des agents' }).click();
    const drawer = page.getByRole('dialog', { name: 'Inscrire des agents' });
    await drawer.getByRole('combobox', { name: /Formation/ }).selectOption({ label: COURSE });
    await drawer.getByRole('checkbox', { name: /Membre Lecteur/ }).check();
    const enrolled = page.waitForResponse((r) => r.request().method() === 'POST' && new URL(r.url()).pathname.endsWith(`/admin/courses/${COURSE_ID}/learners`));
    await drawer.getByRole('button', { name: 'Inscrire l’agent' }).click();
    expect((await enrolled).ok()).toBeTruthy();
    await expect(drawer).toBeHidden();

    // The tile also carries « Agents inscrits à … » and the edit actions: match the tile name exactly.
    await page.getByRole('button', { name: COURSE, exact: true }).click();
    await page.getByRole('dialog', { name: COURSE }).getByRole('button', { name: 'Agents inscrits', exact: true }).click();
    const learners = page.getByRole('dialog', { name: `Agents inscrits à « ${COURSE} »` });
    await expect(learners).toContainText('Membre Lecteur');
  });
});
