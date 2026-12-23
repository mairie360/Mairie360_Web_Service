import { generateKeyPairSync, sign } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { cookieHeader, mintAccessToken, signInAs, users } from './support/session';

// Critical journeys of the Dashboard front (MAIR-603), on the real stack of docker-compose-e2e.yml
// (BFF Dashboard, Core, Project and Calendar APIs, seeded database): a fresh agent goes through the
// welcome tour once, the widgets of an agent show their own project and task, an agent outside that
// project does not see them, and a forged session is refused. The texts asserted are the French ones displayed on screen.

const PROJECT_API = process.env.E2E_PROJECT_API_URL ?? 'http://localhost:3001';
const stamp = Date.now().toString(36);
const projectName = `Projet E2E ${stamp}`;
const taskName = `Tâche E2E ${stamp}`;

test.beforeAll(async ({ playwright }) => {
  // The dashboard only reads: its data is created in Project API, as the Projects front would.
  const api = await playwright.request.newContext({
    baseURL: PROJECT_API,
    extraHTTPHeaders: { Authorization: `Bearer ${mintAccessToken(users.manager)}`, Accept: 'application/json' },
  });
  const project = await api.post('/api/v1/projects/', { data: { name: projectName, description: 'Projet du parcours de bout en bout.', group_id: 1 } });
  expect(project.ok(), await project.text()).toBeTruthy();
  const { project_id: projectId } = await project.json();
  const due = new Date(Date.now() + 2 * 24 * 3600 * 1000).toISOString();
  const task = await api.post(`/api/v1/projects/${projectId}/tasks/`, {
    data: { name: taskName, assigned_to: Number(users.manager.id), due_date: due, fields: [] },
  });
  expect(task.ok(), await task.text()).toBeTruthy();
  await api.dispose();
});

test('mair_1176 the first visit shows the welcome tour once, then never again', async ({ page, context, baseURL }) => {
  await signInAs(context, baseURL!, users.manager);
  await page.goto('/');

  // A fresh account has not done the tour: the five slides open over the dashboard.
  const tour = page.getByRole('dialog');
  await expect(tour.getByRole('heading', { name: 'Bienvenue dans Mairie360' })).toBeVisible();
  await expect(tour).toContainText('1 sur 5');
  for (const title of ['Tableau de bord', 'Projets et calendrier', 'Restez informé', 'Formez-vous à votre rythme']) {
    await tour.getByRole('button', { name: 'Suivant' }).click();
    await expect(tour.getByRole('heading', { name: title })).toBeVisible();
  }
  await expect(tour).toContainText('5 sur 5');
  const recorded = page.waitForResponse((response) => response.url().endsWith('/dashboard/onboarding') && response.request().method() === 'PUT');
  await tour.getByRole('button', { name: 'Commencer' }).click();
  expect((await recorded).status()).toBe(204);

  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByText(/Bon(?:jour|soir) Perf/)).toBeVisible();

  // Done is remembered by the server: the next visit opens the dashboard alone.
  await page.reload();
  await expect(page.getByText(/Bon(?:jour|soir) Perf/)).toBeVisible();
  await expect(page.getByText('Projets récents', { exact: true }).first()).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('the widgets show the agent’s own project and pending task', async ({ page, context, baseURL }) => {
  await signInAs(context, baseURL!, users.manager);
  await page.goto('/');

  await expect(page.getByText(/Bon(?:jour|soir) Perf/)).toBeVisible();
  for (const title of ['Projets récents', 'Tâches en attente', 'Événements à venir']) {
    await expect(page.getByText(title, { exact: true }).first()).toBeVisible();
  }
  await expect(page.getByRole('button', { name: new RegExp(projectName) })).toBeVisible();
  await expect(page.getByText(taskName)).toBeVisible();
  await expect(page.getByText('Certaines données sont temporairement indisponibles.')).toHaveCount(0);
});

test('MAIR-1506 F19 « Voir les tâches » lists the pending tasks across the projects, each opening in its project', async ({ page, context, baseURL }) => {
  await signInAs(context, baseURL!, users.manager);
  await page.goto('/');
  await page.getByRole('link', { name: 'Voir les tâches' }).click();

  await expect(page).toHaveURL(new URL('/projets/mes-taches', baseURL!).href);
  await expect(page.getByRole('heading', { level: 1, name: 'Mes tâches' })).toBeVisible();
  const row = page.getByRole('row').filter({ hasText: taskName });
  await expect(row).toContainText(projectName);
  await row.getByRole('link', { name: taskName }).click();
  await expect(page).toHaveURL(/\/projets\?project=/);
  await expect(page.getByRole('article', { name: taskName })).toBeVisible();
});

test('MAIR-1513 a manager sees whose a task is, in the tile and in « Mes tâches », and the agent only their own', async ({ page, context, baseURL, playwright }) => {
  // Nora (e2e/seed/notifications.sql) is in the group of the project: the manager gives her its most urgent task.
  const name = `Tâche de Nora ${stamp}`;
  const api = await playwright.request.newContext({
    baseURL: PROJECT_API,
    extraHTTPHeaders: { Authorization: `Bearer ${mintAccessToken(users.manager)}`, Accept: 'application/json' },
  });
  const project = await api.post('/api/v1/projects/', { data: { name: `Projet de Nora ${stamp}`, description: 'Projet du parcours des tâches assignées.', group_id: 1 } });
  expect(project.ok(), await project.text()).toBeTruthy();
  const { project_id: projectId } = await project.json();
  const member = await api.post(`/api/v1/projects/${projectId}/users/`, { data: { user_id: Number(users.notified.id) } });
  expect(member.ok(), await member.text()).toBeTruthy();
  const task = await api.post(`/api/v1/projects/${projectId}/tasks/`, {
    data: { name, assigned_to: Number(users.notified.id), due_date: new Date(Date.now() + 3600 * 1000).toISOString(), fields: [] },
  });
  expect(task.ok(), await task.text()).toBeTruthy();
  await api.dispose();

  await signInAs(context, baseURL!, users.manager);
  await page.goto('/');
  await expect(page.getByRole('button', { name: new RegExp(`${name}.*Assignée à Nora Cloche`) })).toBeVisible();
  // The manager's own task says nothing more.
  await expect(page.getByRole('button', { name: new RegExp(taskName) })).not.toContainText('Assignée à');

  await page.getByRole('link', { name: 'Voir les tâches' }).click();
  await expect(page.getByRole('columnheader', { name: 'Assignée à' })).toBeVisible();
  await expect(page.getByRole('row').filter({ hasText: name }).getByRole('cell', { name: 'Nora Cloche', exact: true })).toBeVisible();
  await expect(page.getByRole('row').filter({ hasText: taskName }).getByRole('cell', { name: 'Vous', exact: true })).toBeVisible();
  // On a phone the table scrolls in its container, not the page.
  await page.setViewportSize({ width: 390, height: 800 });
  await expect(page.getByRole('row').filter({ hasText: name })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

  // Nora only gets her own tasks: no column that would read « Vous » on every row.
  await page.setViewportSize({ width: 1280, height: 800 });
  await context.clearCookies();
  await signInAs(context, baseURL!, users.notified);
  await page.goto('/projets/mes-taches');
  await expect(page.getByRole('row').filter({ hasText: name })).toBeVisible();
  await expect(page.getByRole('columnheader', { name: 'Assignée à' })).toHaveCount(0);
});

test('MAIR-1255 the tile headers show the titles alone, without counters', async ({ page, context, baseURL }) => {
  await signInAs(context, baseURL!, users.manager);
  await page.goto('/');

  // Wait for the data first, so the absence of counters is checked on a loaded page.
  await expect(page.getByRole('button', { name: new RegExp(projectName) })).toBeVisible();
  // No count after the titles any more, although beforeAll created a project the agent sees.
  for (const title of ['Projets récents', 'Tâches en attente', 'Événements à venir']) {
    await expect(page.getByRole('heading', { name: title, exact: true })).toHaveText(title);
  }
  await expect(page.getByText(/· \d+ projets?|· \d+ en /)).toHaveCount(0);
});

test('an agent outside the project does not see it in their widgets', async ({ page, context, baseURL }) => {
  await signInAs(context, baseURL!, users.member);
  await page.goto('/');

  await expect(page.getByText(/Bon(?:jour|soir) Membre/)).toBeVisible();
  await expect(page.getByText('Projets récents', { exact: true }).first()).toBeVisible();
  // The widgets must have loaded the member's data (none of their own: the empty states), or the
  // negative checks below would also pass on a page whose sources failed or are still loading.
  await expect(page.getByText('Aucun projet récent.', { exact: true })).toBeVisible();
  await expect(page.getByText('Aucune tâche en attente.', { exact: true })).toBeVisible();
  await expect(page.getByText('Certaines données sont temporairement indisponibles.')).toHaveCount(0);
  await expect(page.getByRole('button', { name: new RegExp(projectName) })).toHaveCount(0);
  await expect(page.getByText(taskName)).toHaveCount(0);
});

test('MAIR-1378 a calendar that does not answer: a one-line banner under the welcome, the tile retries by itself', async ({ page, context, baseURL }) => {
  await signInAs(context, baseURL!, users.manager);
  await page.goto('/');
  await expect(page.getByRole('button', { name: new RegExp(projectName) })).toBeVisible();

  // The next read of the page (a return to the tab) gets the calendar unavailable, the rest as the BFF answers it.
  await page.route('**/dashboard/bootstrap', async (route) => {
    const response = await route.fetch();
    const body = await response.json();
    await route.fulfill({ response, json: { ...body, events: [], sources: { ...body.sources, calendar: 'unavailable' } } });
  });
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));

  const banner = page.getByRole('status').filter({ hasText: 'Certaines données sont temporairement indisponibles.' });
  await expect(banner).toContainText('Les événements à venir ne peuvent pas être affichés pour le moment.');
  // Under the welcome, above the tiles, and no page-level button: the events tile offers « Réessayer ».
  const welcome = await page.getByRole('heading', { level: 1 }).boundingBox();
  const bannerBox = await banner.boundingBox();
  expect(bannerBox!.y).toBeGreaterThan(welcome!.y);
  await expect(page.getByRole('button', { name: 'Actualiser les données indisponibles' })).toHaveCount(0);
  const events = page.getByRole('region', { name: 'Événements à venir' });
  await expect(events.getByText('Événements indisponibles.')).toBeVisible();
  await expect(events.getByText('Le calendrier ne répond pas.')).toBeVisible();
  await expect(page.getByRole('button', { name: new RegExp(projectName) })).toBeVisible();

  await page.unroute('**/dashboard/bootstrap');
  await events.getByRole('button', { name: 'Réessayer' }).click();
  await expect(page.getByText('Tableau de bord à jour').first()).toBeVisible();
  await expect(page.getByText('Certaines données sont temporairement indisponibles.')).toHaveCount(0);
});

test('a forged session is refused by the BFF', async ({ request }) => {
  // Core's `kid` and claims, but signed with another Ed25519 key: the front relays it, BFF Dashboard
  // must refuse it.
  const [header, payload] = mintAccessToken(users.manager).split('.');
  const { privateKey } = generateKeyPairSync('ed25519');
  const signature = sign(null, Buffer.from(`${header}.${payload}`), privateKey).toString('base64url');
  const response = await request.get('/dashboard/bootstrap', {
    headers: { Cookie: `__Host-accessToken=${header}.${payload}.${signature}`, Accept: 'application/json' },
    maxRedirects: 0,
  });
  expect(response.status()).toBe(401);
  // The genuine session of the same agent is accepted.
  const genuine = await request.get('/dashboard/bootstrap', {
    headers: { Cookie: cookieHeader(users.manager), Accept: 'application/json' },
    maxRedirects: 0,
  });
  expect(genuine.status()).toBe(200);
});

test('without a session, the dashboard is not served', async ({ request }) => {
  const response = await request.get('/', { maxRedirects: 0 });
  expect(response.status()).toBe(307);
});
