const assert = require('node:assert/strict');
const { test, before, after, beforeEach, afterEach } = require('node:test');
const { requireTs } = require('./support/typescript.cjs');
const { createFrontHarness } = require('./support/front-harness.cjs');
const f = require('./support/bff-fixtures.cjs');
const session = require('./support/session-owner.cjs');
const h = createFrontHarness();
let client;
before(async () => { await h.start(); client = requireTs('src/modules/projects/lib/bffProjectClient.ts'); });
after(() => h.stop());
beforeEach(() => { h.reset(); h.signIn('expired-access'); h.cookies.set('refreshToken', 'initial-refresh'); });
afterEach(() => assert.deepEqual(h.violations(), []));
// MAIR-1267: the front renews its own session through the single BFF, which relays the authentication API.
const rotated = () => { h.bffProject.on('post', '/auth/refresh', session.renewed()); };
const renewals = () => h.bffProject.calls('/auth/refresh', 'post');
const business = () => h.bffProject.on('get', '/projects-page', request => request.headers.authorization === 'Bearer renewed-access'
  ? { body: f.projectsPage([]) }
  : h.errorReply(401, f.apiError('UNAUTHORIZED', 'Session expirée')));

test('MAIR-1267 expired access renews through the single BFF and retries the published read with its cookies', async () => {
  rotated(); business();
  await client.getProjectsPage({ view: 'table', q: 'éclairage' });
  assert.deepEqual(h.browserCalls.map(x => x.path), ['/projects-page', '/api/auth/refresh', '/projects-page']);
  assert.deepEqual(h.ownerCalls.map(x => [x.url.pathname, x.init.method]), [['/auth/refresh', 'POST']]);
  const renewal = renewals()[0];
  assert.deepEqual(renewal.body, { refresh_token: 'initial-refresh' });
  assert.equal(renewal.headers.authorization, undefined);
  assert.deepEqual(h.bffProject.requests.filter(x => x.template === '/projects-page').map(x => x.headers.authorization), ['Bearer expired-access', 'Bearer renewed-access']);
  assert.ok(h.bffProject.requests.filter(x => x.template === '/projects-page').every(x => x.url.search === '?view=table&q=%C3%A9clairage'));
  assert.deepEqual([...h.cookies], [['accessToken', 'renewed-access'], ['refreshToken', 'renewed-refresh']]);
  assert.deepEqual(h.location.assigned, []);
});

test('refresh without an access cookie never sends a stale browser bearer', async () => {
  h.cookies.delete('accessToken'); rotated(); business();
  await client.getProjectsPage();
  const reads = h.bffProject.calls('/projects-page', 'get');
  assert.equal(reads[0].headers.authorization, undefined);
  assert.equal(reads[1].headers.authorization, 'Bearer renewed-access');
});

test('MAIR-1267 simultaneous reads share one renewal at the single BFF and receive the same rotated pair', async () => {
  rotated(); business();
  await Promise.all([client.getProjectsPage(), client.getProjectsPage(), client.getProjectsPage()]);
  assert.equal(renewals().length, 1);
  assert.equal(h.ownerCalls.length, 1);
  assert.equal(h.bffProject.calls('/projects-page', 'get').length, 6);
});

test('a published write retries once with the exact same body after a rejected access token', async () => {
  rotated();
  const body = { title: 'Tâche municipale', description: '', responsibleId: 'user-3', assigneeIds: ['user-3'], labels: [], dueDate: '2026-12-15', priority: 'medium', status: 'todo' };
  h.bffProject.on('post', '/projects/{projectId}/tasks', request => request.headers.authorization === 'Bearer renewed-access'
    ? { status: 201, body: f.projectTask({ title: body.title }) }
    : h.errorReply(401, f.apiError('UNAUTHORIZED', 'Session expirée')));
  await client.createProjectTask('project-1', body);
  const writes = h.bffProject.calls('/projects/{projectId}/tasks', 'post');
  assert.equal(writes.length, 2);
  assert.deepEqual(writes.map(x => x.body), [body, body]);
  assert.equal(renewals().length, 1);
});

test('a rejected refresh navigates once with the current validated return and never invokes logout', async () => {
  business();
  h.storage.setItem('mairie360.auth.jwt', 'legacy-auth-fixture');
  h.storage.setItem('unrelated.preference', 'keep');
  h.replyFromOwner(() => session.responses.refused(401));
  const result = await Promise.allSettled([client.getProjectsPage(), client.getProjectsPage()]);
  assert.ok(result.every(x => x.status === 'rejected' && x.reason.status === 401));
  assert.equal(h.location.assigned.length, 1);
  const loginTarget = new URL(h.location.assigned[0]);
  assert.equal(loginTarget.searchParams.get('redirect'), h.location.href);
  assert.equal(loginTarget.searchParams.has('returnUrl'), false);
  assert.equal(h.storage.getItem('mairie360.auth.jwt'), null);
  assert.equal(h.storage.getItem('unrelated.preference'), 'keep');
  assert.ok(h.ownerCalls.every(x => x.url.pathname === '/auth/refresh'));
  assert.equal(h.cookies.get('refreshToken'), 'initial-refresh');
});

test('a renewal outage is retryable and preserves the session without navigation', async () => {
  business(); h.replyFromOwner(() => session.responses.refused(503, 'Indisponible'));
  await assert.rejects(client.getProjectsPage(), { status: 503 });
  assert.deepEqual(h.location.assigned, []);
  assert.equal(h.cookies.get('refreshToken'), 'initial-refresh');
  assert.equal(h.bffProject.calls('/projects-page', 'get').length, 1);
});

test('a malformed successful renewal is an error, never a false logout or business replay', async () => {
  // An answer without the new access token, or without a rotated refresh token, opens no session.
  business(); h.replyFromOwner(() => Response.json({ refresh_token: 'initial-refresh' }));
  await assert.rejects(client.getProjectsPage(), { status: 502 });
  assert.equal(h.bffProject.calls('/projects-page', 'get').length, 1);
  assert.deepEqual(h.location.assigned, []);
});

test('a second business 401 stops after one retry and returns to Login', async () => {
  rotated(); h.bffProject.on('get', '/projects-page', h.errorReply(401, f.apiError('UNAUTHORIZED', 'Session expirée')));
  await assert.rejects(client.getProjectsPage(), { status: 401 });
  assert.equal(h.bffProject.calls('/projects-page', 'get').length, 2);
  assert.equal(renewals().length, 1);
  assert.equal(h.location.assigned.length, 1);
});

test('foreign-origin mutations and undeclared metadata are refused without network', async () => {
  const { POST } = requireTs('src/app/api/auth/logout/route.ts');
  const { NextRequest } = require('next/server');
  const response = await POST(new NextRequest('http://projects.test/api/auth/logout', { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'https://foreign.test', 'Sec-Fetch-Site': 'cross-site' }, body: '{}' }));
  assert.equal(response.status, 403);
  // MAIR-1267: the single BFF declares the session operations, but only this front's server reaches them.
  for (const path of ['/openapi.json', '/swagger.json', '/auth/refresh', '/auth/logout']) assert.equal((await fetch(path, { method: path.startsWith('/auth') ? 'POST' : 'GET' })).status, 404);
  assert.deepEqual(h.ownerCalls, []); assert.deepEqual(h.bffProject.requests, []);
});

test('Login navigation rejects invalid configuration and never forwards a foreign return origin', () => {
  const { navigateToLogin } = requireTs('src/modules/projects/lib/auth-token.ts');
  const { setBrowserFrontUrls } = requireTs('src/lib/front-urls.ts');
  setBrowserFrontUrls({ LOGIN_FRONT_URL: 'javascript:alert(1)', PROJECT_FRONT_URL: 'https://projects.mairie.test' });
  navigateToLogin(); assert.deepEqual(h.location.assigned, []);
  // MAIR-1235: the section answers on the origin of the page itself, so a configured former front (here a foreign
  // one) no longer decides the return address: it is the current page of the single origin, or nothing.
  setBrowserFrontUrls({ LOGIN_FRONT_URL: 'https://login.mairie.test', PROJECT_FRONT_URL: 'https://foreign.mairie.test' });
  navigateToLogin();
  assert.equal(h.location.assigned.length, 1);
  const destination = new URL(h.location.assigned[0]);
  assert.equal(destination.origin, 'https://login.mairie.test');
  const back = destination.searchParams.get('redirect');
  assert.ok(back === null || new URL(back).origin === new URL(h.location.href).origin, 'never a foreign return origin');
  assert.doesNotMatch(h.location.assigned[0], /foreign\.mairie\.test/);
});

test('MAIR-1267 the renewal needs no Login configuration: the front owns its session', async () => {
  rotated(); business(); process.env.LOGIN_FRONT_URL = '';
  await client.getProjectsPage();
  assert.equal(renewals().length, 1);
  assert.equal(h.cookies.get('accessToken'), 'renewed-access');
});

test('MAIR-1267 a missing single BFF configuration cannot trigger a renewal to a caller-selected host', async () => {
  business(); h.bffProject.on('post', '/auth/refresh', session.renewed());
  const response = await fetch('/api/auth/refresh', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
  assert.equal(response.status, 200);
  delete process.env.MAIRIE360_BFF_URL;
  h.cookies.set('refreshToken', 'another-refresh');
  const refused = await fetch('/api/auth/refresh', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
  assert.equal(refused.status, 503);
  assert.equal(renewals().length, 1);
});
