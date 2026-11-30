import { expect, test } from '@playwright/test';
import { cookieHeader, signInAs, users } from './support/session';

// Journeys of the single front itself (MAIR-1235), on the real stack of docker-compose-e2e.yml (the
// single BFF and the five business APIs): one shell around the sections, fed by the session read of
// the BFF, a contract of the whole platform behind one proxy, and Login for a missing session.
// The texts asserted are the French ones displayed on screen.

test('MAIR-1235 the shared shell shows the signed-in account and the current section', async ({ page, context, baseURL }) => {
  await signInAs(context, baseURL!, users.manager);
  await page.goto('/');

  await expect(page.getByText(/Bon(?:jour|soir) Perf/)).toBeVisible();
  // One shell, with the account of the session (GET /me through the proxy) in the header.
  await expect(page.locator('[data-m360-component="AccessibleShell"]')).toHaveCount(1);
  await expect(page.locator('header').getByRole('button', { name: /Perf/ })).toBeVisible();
  const navigation = page.locator('aside[aria-label="Navigation principale"]');
  await expect(navigation.locator('[aria-current="page"]')).toHaveText('Tableau de bord');
  await expect(page).toHaveTitle('Tableau de bord | Mairie360');
});

test('MAIR-1235 a section that is not mounted and has no configured front is not offered', async ({ page, context, baseURL }) => {
  await signInAs(context, baseURL!, users.manager);
  await page.goto('/');

  await expect(page.getByText(/Bon(?:jour|soir) Perf/)).toBeVisible();
  // The stack configures no former front: only the mounted section is linked, never a dead entry.
  const entries = page.locator('aside[aria-label="Navigation principale"] nav button');
  await expect(entries).toHaveText(['Tableau de bord']);
});

test('MAIR-1235 the one proxy serves the session and the data of every module of the single BFF', async ({ request }) => {
  const headers = { Cookie: cookieHeader(users.manager), Accept: 'application/json' };

  const me = await request.get('/me', { headers, maxRedirects: 0 });
  expect(me.status()).toBe(200);
  expect((await me.json()).user).toMatchObject({ first_name: 'Perf' });

  // One read per module of the contract, all through the same origin.
  for (const path of ['/dashboard/bootstrap', '/projects-page', '/calendar/bootstrap', '/messaging/bootstrap', '/elearning/catalog', '/settings/bootstrap']) {
    const response = await request.get(path, { headers, maxRedirects: 0 });
    expect(response.status(), path).toBe(200);
    expect(response.headers()['cache-control'], path).toBe('no-store');
  }
});

test('MAIR-1235 the page routes of the sections are not data paths, and the BFF serves no sign-in route', async ({ request }) => {
  const headers = { Cookie: cookieHeader(users.manager), Accept: 'application/json' };

  for (const path of ['/projets/7', '/auth/login', '/auth/refresh']) {
    const response = await request.get(path, { headers, maxRedirects: 0 });
    expect(response.status(), path).toBe(404);
  }
});

test('MAIR-1235 a visit without a session is handed to Login, keeping the page to come back to', async ({ request, baseURL }) => {
  // The guard first hands the page to this front's own resume entry point, with the page asked for.
  const guarded = await request.get('/', { maxRedirects: 0 });
  expect(guarded.status()).toBe(307);
  const resume = new URL(guarded.headers().location);
  expect(resume.origin).toBe(new URL(baseURL!).origin);
  expect(resume.pathname).toBe('/api/auth/resume');
  expect(resume.searchParams.get('next')).toBe('/');

  // Without any session to resume, that entry point sends the agent to the Login front.
  const handoff = await request.get(`${resume.pathname}${resume.search}`, { maxRedirects: 0 });
  expect([302, 303, 307]).toContain(handoff.status());
  expect(new URL(handoff.headers().location).origin).toBe('http://login.invalid');
});

test('MAIR-1235 a data read without a session answers 401 instead of a cross-origin redirect', async ({ request }) => {
  const response = await request.get('/dashboard/bootstrap', { headers: { Accept: 'application/json' }, maxRedirects: 0 });

  expect(response.status()).toBe(401);
});
