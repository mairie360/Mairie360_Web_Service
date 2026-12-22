import { expect, test } from '@playwright/test';
import {
  ACCESS_TOKEN_COOKIE,
  REFRESH_TOKEN_COOKIE,
  revokeOnAuthApi,
  sessionCookie,
  signInOnAuthApi,
  type RealSession,
} from './support/session';

// MAIR-1437: the life of a session of the single front, past the injected one of the other specs. The stack of
// docker-compose-e2e.yml gives the authentication API a short JWT_TIMEOUT (10 s), so a real access token expires
// during the journey. Every journey signs user 3 in on the real authentication API and plays with the cookies it
// issued: expiry then renewal, revocation, and the sign-out of the shell. The texts asserted are the French ones.

const EMAIL = 'membre-lecteur@mairie360.fr';
const LOGIN_HOST = 'http://login.invalid/';
// The authentication API's JWT_TIMEOUT in docker-compose-e2e.yml, plus a margin for the clock.
const TOKEN_LIFETIME_MS = 10_000;

test.describe.configure({ mode: 'serial' });

async function openSession(
  context: import('@playwright/test').BrowserContext,
  request: import('@playwright/test').APIRequestContext,
  baseURL: string,
): Promise<RealSession> {
  const session = await signInOnAuthApi(request, EMAIL);
  await context.addCookies([
    sessionCookie(baseURL, ACCESS_TOKEN_COOKIE, session.accessToken),
    sessionCookie(baseURL, REFRESH_TOKEN_COOKIE, session.refreshToken, '/api'),
  ]);
  return session;
}

async function accessCookie(context: import('@playwright/test').BrowserContext, baseURL: string) {
  const cookies = await context.cookies(new URL('/', baseURL).href);
  return cookies.find((cookie) => cookie.name === ACCESS_TOKEN_COOKIE)?.value;
}

test('MAIR-1437 an expired access token is renewed in place: no detour through Login and a new cookie', async ({ page, context, request, baseURL }) => {
  const session = await openSession(context, request, baseURL!);
  const toLogin: string[] = [];
  page.on('request', (candidate) => {
    if (candidate.url().startsWith(LOGIN_HOST)) toLogin.push(candidate.url());
  });

  await page.waitForTimeout(TOKEN_LIFETIME_MS + 2_000);
  await page.goto('/projets');

  await expect(page).toHaveURL(/\/projets/);
  await expect(page.getByRole('main')).toBeVisible();
  expect(toLogin).toEqual([]);
  const renewed = await accessCookie(context, baseURL!);
  expect(renewed).toBeTruthy();
  expect(renewed).not.toBe(session.accessToken);
});

test('MAIR-1437 a revoked session sends the agent to Login, which gets the page to come back to', async ({ page, context, request, baseURL }) => {
  const session = await openSession(context, request, baseURL!);
  await revokeOnAuthApi(request, session);

  const login = page.waitForRequest((candidate) => candidate.url().startsWith(LOGIN_HOST));
  await page.goto('/projets').catch(() => undefined);
  const url = new URL((await login).url());

  // The destination to come back to is the section asked for (the parameter is `next` or `redirect`).
  const back = url.searchParams.get('next') ?? url.searchParams.get('redirect') ?? '';
  expect(decodeURIComponent(back)).toContain('/projets');
});

test('MAIR-1437 « Se déconnecter » clears the cookies and the old access token is refused by the BFF', async ({ page, context, request, baseURL }) => {
  const session = await openSession(context, request, baseURL!);
  await page.goto('/');
  await expect(page.getByText(/Bon(?:jour|soir) Membre/)).toBeVisible();

  await page.locator('header').getByRole('button', { name: /Membre/ }).click();
  await page.getByRole('menuitem', { name: 'Se déconnecter' }).click();
  const login = page.waitForRequest((candidate) => candidate.url().startsWith(LOGIN_HOST));
  await page.getByRole('alertdialog').getByRole('button', { name: 'Se déconnecter' }).click();
  await login;

  const left = await context.cookies(new URL('/api/auth/logout', baseURL!).href);
  expect(left.find((cookie) => cookie.name === ACCESS_TOKEN_COOKIE)).toBeUndefined();
  expect(left.find((cookie) => cookie.name === REFRESH_TOKEN_COOKIE)).toBeUndefined();

  // The session is revoked server-side: the former cookie opens nothing, through the BFF (`GET /session/me`).
  const replay = await request.get('/session/me', {
    headers: { Cookie: `${ACCESS_TOKEN_COOKIE}=${session.accessToken}`, Accept: 'application/json' },
    maxRedirects: 0,
  });
  expect(replay.status()).toBe(401);
});
