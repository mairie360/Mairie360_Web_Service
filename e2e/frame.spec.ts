import { expect, test } from '@playwright/test';
import { ACCESS_TOKEN_COOKIE, REFRESH_TOKEN_COOKIE, cookieHeader, mintAccessToken, sessionCookie, signInAs, users } from './support/session';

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

test('MAIR-1235 only the mounted sections are offered when no former front is configured', async ({ page, context, baseURL }) => {
  await signInAs(context, baseURL!, users.manager);
  await page.goto('/');

  await expect(page.getByText(/Bon(?:jour|soir) Perf/)).toBeVisible();
  // The stack configures no former front: the mounted sections are linked, never a dead entry.
  // MAIR-1423: all seven sections are mounted since the MAIR-1235 merge ended (messaging, e-learning, settings and
  // administration after the first three); the shell keeps « Paramètres » last, after « Administration ».
  const entries = page.locator('aside[aria-label="Navigation principale"] nav button');
  await expect(entries).toHaveText(['Tableau de bord', 'Projets', 'Calendrier', 'Messagerie', 'E-learning', 'Administration', 'Paramètres']);
});

test('MAIR-1235 going from one section to another keeps the shell in place', async ({ page, context, baseURL }) => {
  await signInAs(context, baseURL!, users.manager);
  await page.goto('/');
  await expect(page.getByText(/Bon(?:jour|soir) Perf/)).toBeVisible();

  // A marker on the document: a full page load would drop it, a client navigation keeps it.
  await page.evaluate(() => { (window as unknown as { __m360Shell?: string }).__m360Shell = 'kept'; });
  const navigation = page.locator('aside[aria-label="Navigation principale"]');
  await navigation.locator('nav button', { hasText: 'Projets' }).click();

  await expect(page).toHaveURL(/\/projets$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Projets' })).toBeVisible();
  await expect(navigation.locator('[aria-current="page"]')).toHaveText('Projets');
  await expect(page).toHaveTitle('Projets | Mairie360');
  expect(await page.evaluate(() => (window as unknown as { __m360Shell?: string }).__m360Shell)).toBe('kept');

  await navigation.locator('nav button', { hasText: 'Tableau de bord' }).click();
  await expect(page).toHaveURL(new RegExp(`^${baseURL!.replace(/\/$/, '')}/?$`));
  await expect(page.getByText(/Bon(?:jour|soir) Perf/)).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as { __m360Shell?: string }).__m360Shell)).toBe('kept');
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

// MAIR-1285: the session renewal and the sign-out the front owns, on the real authentication API behind the
// single BFF. A refresh cookie lives on `/api` (where the front's session routes are), the access cookie on `/`.
const AUTH_API_URL = process.env.E2E_AUTH_API_URL ?? 'http://localhost:3007';
const LOGIN = 'http://login.invalid/';

async function sessionCookies(context: import('@playwright/test').BrowserContext, baseURL: string) {
  const cookies = await context.cookies(new URL('/api/auth/logout', baseURL).href);
  const values = Object.fromEntries(cookies.map((cookie) => [cookie.name, cookie.value]));
  return { accessToken: values[ACCESS_TOKEN_COOKIE], refreshToken: values[REFRESH_TOKEN_COOKIE] };
}

test('MAIR-1285 an expired access token is renewed with the refresh token and the page opens', async ({ page, context, request, baseURL }) => {
  // A real refresh token: user 3 signs in on the authentication API (first_connect cleared in init-test.sql).
  const signIn = await request.post(`${AUTH_API_URL}/api/v1/auth/login`, {
    data: { email: 'membre-lecteur@mairie360.fr', password: 'password_template', device_info: 'e2e renewal' },
  });
  expect(signIn.status()).toBe(200);
  const { refresh_token: refreshToken } = await signIn.json();
  expect(typeof refreshToken).toBe('string');

  const expired = mintAccessToken(users.member, -60);
  await context.addCookies([
    sessionCookie(baseURL!, ACCESS_TOKEN_COOKIE, expired),
    sessionCookie(baseURL!, REFRESH_TOKEN_COOKIE, refreshToken, '/api'),
  ]);
  await page.goto('/');

  await expect(page.getByText(/Bon(?:jour|soir) Membre/)).toBeVisible();
  const renewed = await sessionCookies(context, baseURL!);
  expect(renewed.accessToken).toBeTruthy();
  expect(renewed.accessToken).not.toBe(expired);
  const { exp } = JSON.parse(Buffer.from(renewed.accessToken.split('.')[1], 'base64url').toString());
  expect(exp * 1000).toBeGreaterThan(Date.now());
  // The refresh token rotates on every renewal.
  expect(renewed.refreshToken).toBeTruthy();
  expect(renewed.refreshToken).not.toBe(refreshToken);
});

test('MAIR-1285 a sign-out the authentication API refuses still clears the session and opens Login', async ({ page, context, baseURL }) => {
  await signInAs(context, baseURL!, users.manager);
  // A refresh token the authentication API does not know: the revocation is refused.
  await context.addCookies([sessionCookie(baseURL!, REFRESH_TOKEN_COOKIE, 'unknown-refresh-token', '/api')]);
  await page.goto('/');
  await expect(page.getByText(/Bon(?:jour|soir) Perf/)).toBeVisible();

  await page.locator('header').getByRole('button', { name: /Perf/ }).click();
  await page.getByRole('menuitem', { name: 'Se déconnecter' }).click();
  const login = page.waitForRequest((candidate) => candidate.url().startsWith(LOGIN));
  await page.getByRole('alertdialog').getByRole('button', { name: 'Se déconnecter' }).click();
  await login;

  const left = await sessionCookies(context, baseURL!);
  expect(left.accessToken).toBeUndefined();
  expect(left.refreshToken).toBeUndefined();
});

// MAIR-1388 (epic MAIR-1386): the front draws what the artifacts draw. On every section, in the real browser: the
// 16 px root of the artifacts, the lib's font on the body, and fields at the height of the lib's control scale.
const SECTIONS = ['/', '/projets', '/calendrier', '/messagerie', '/e-learning', '/administration', '/parametres'];

for (const route of SECTIONS) {
  test(`MAIR-1388 ${route} keeps the 16 px root, the lib font and the lib field height`, async ({ page, context, baseURL }) => {
    await signInAs(context, baseURL!, users.manager);
    await page.goto(route);
    // One main: the shell's (a section's loading state renders none of its own, MAIR-1388).
    await expect(page.locator('main')).toHaveCount(1);
    await expect(page.locator('main')).toBeVisible();
    await page.waitForLoadState('networkidle');

    const measured = await page.evaluate(() => {
      const style = (element: Element) => getComputedStyle(element);
      const fields = [...document.querySelectorAll('main [data-m360-component~="Field"] input:not([type=checkbox]):not([type=radio]):not([type=file]):not([type=hidden])')]
        .filter(field => field.getBoundingClientRect().height > 0);
      // lib-components <= 2.15 still forced 44 px on every input of `main` (a tag rule MAIR-1387 removed).
      const legacyFieldRule = [...document.styleSheets].some(sheet => {
        try { return [...sheet.cssRules].some(rule => rule.cssText.includes('body.mairie-ui main :is(input')); } catch { return false; }
      });
      return {
        root: style(document.documentElement).fontSize,
        body: style(document.body).fontSize,
        font: style(document.body).fontFamily,
        control: parseFloat(style(document.documentElement).getPropertyValue('--mairie-control-m')),
        fields: fields.map(field => field.getBoundingClientRect().height),
        legacyFieldRule,
      };
    });

    expect(measured.root).toBe('16px');
    expect(measured.body).toBe('16px');
    expect(measured.font).toMatch(/Geist/);
    if (measured.legacyFieldRule) {
      test.info().annotations.push({ type: 'pending', description: 'field height: lib-components with MAIR-1387 not adopted yet' });
      return;
    }
    for (const height of measured.fields) expect(height).toBeLessThanOrEqual(measured.control);
  });
}
