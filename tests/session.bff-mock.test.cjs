const assert = require('node:assert/strict');
const { test, before, after, beforeEach, afterEach } = require('node:test');
const { FrontHarness, jwtFor } = require('./support/calendar/front-harness.cjs');
const { loadTs, stubModule } = require('./support/calendar/load-ts.cjs');
const { react, renderHook } = require('./support/calendar/hook-runner.cjs');
const { installWindow, sessionResponse } = require('./support/calendar/calendar-fixtures.cjs');

// Adaptateurs de session (src/app/api/**) et hook useAuthSession -> BFF User simulé depuis son contrat
// (copie locale ../../BFFs/BFF_user si présente, sinon déclaration des opérations consommées).

stubModule('react', react);
const session = loadTs('lib/auth-session');

const front = new FrontHarness();
let window;
let hook;

before(() => front.start());
after(() => front.stop());
beforeEach(() => {
  front.reset();
  front.cookies.set('accessToken', jwtFor(1));
  window = installWindow();
});
afterEach(() => {
  hook?.unmount();
  hook = undefined;
  delete global.window;
  assert.deepEqual(front.allViolations(), []);
});

test('BFF User contract used by the mock', (t) => {
  t.diagnostic(front.userContractSource
    ? `contrat : ${front.userContractSource}`
    : 'contrat BFF User absent : opérations consommées déclarées sans schéma (définir BFF_USER_CONTRACT_DIR pour valider les réponses)');
  // The session reads are operations of the single BFF; the revocation belongs to the BFF of the Login front.
  for (const operation of ['GET /me', 'GET /session/me']) {
    assert.ok(front.singleBff.contract.operations().includes(operation), `${operation} is missing from the contract of the single BFF`);
  }
  assert.ok(front.loginBff.contract.operations().includes('POST /auth/logout'), 'POST /auth/logout is missing from the session contract of the Login front');
});

for (const [route, method, upstream] of [
  ['/api/user/me', 'GET', ['get', '/me']],
  ['/api/auth/me', 'GET', ['get', '/me']],
  ['/api/auth/session', 'GET', ['get', '/session/me']],
]) {
  test(`${method} ${route} is forwarded to BFF User ${upstream[1]} with the cookie as Bearer`, async () => {
    front.userBff.on(...upstream, { body: sessionResponse() });

    const response = await fetch(route);

    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), sessionResponse());
    assert.deepEqual(front.userBff.sequence(), [`${upstream[0].toUpperCase()} ${upstream[1]}`]);
    assert.equal(front.userBff.requests[0].headers.authorization, `Bearer ${front.cookies.get('accessToken')}`);
    assert.equal(front.calendarBff.requests.length, 0);
  });
}

test('explicit JSON logout delegates to Login and expires both owner-managed cookies', async () => {
  front.userBff.on('post', '/auth/logout', { body: { message: 'Logged out successfully', session_revoked:true }, headers: { 'Set-Cookie': 'accessToken=untrusted; Path=/; HttpOnly' } });

  const response = await fetch('/api/auth/logout', { method: 'POST',headers:{'Content-Type':'application/json'},body:'{}' });

  assert.equal(response.status, 200);
  assert.ok(response.headers.getSetCookie().some(x=>x.startsWith('accessToken=;')&&x.includes('Max-Age=0')));
  assert.ok(response.headers.getSetCookie().some(x=>x.startsWith('refreshToken=;')&&x.includes('Max-Age=0')&&x.includes('Path=/api')));
  assert.deepEqual(front.userBff.sequence(), ['POST /auth/logout']);
  assert.equal((await response.json()).session_revoked,true);
  assert.equal(response.headers.getSetCookie().length,2);
  assert.equal(front.ownerCalls.length,1);
});

test('session adapters only accept the methods they declare', async () => {
  const response = await fetch('/api/user/me', { method: 'DELETE' });

  assert.equal(response.status, 405);
  assert.equal(front.userBff.requests.length, 0);
});

test('useAuthSession resolves the user, groups and main role from GET /api/user/me', async () => {
  front.userBff.on('get', '/me', {
    body: sessionResponse({ user: { phone: ' 0102030405 ', status: 'active' }, roles: ['user', { id: 3, name: 'ROLE_Responsable' }], groups: [{ id: 1, name: ' Direction ', owner_id: 1 }, { id: 2, name: 'Culture', owner_id: 1 }] }),
  });

  hook = renderHook(() => session.useAuthSession());
  assert.equal(hook.result.current.user.name, 'Chargement…');
  const state = await hook.waitFor((current) => !current.loading);

  assert.deepEqual(front.browserRequests, [{ method: 'GET', path: '/api/user/me' }]);
  assert.deepEqual(state.user, {
    name: 'Admin Mairie', email: 'admin@mairie.test', phone: '0102030405', status: 'active', service: 'Direction, Culture',
    position: undefined, address: undefined, city: undefined, lastConnection: undefined, role: 'Responsable',
  });
  assert.deepEqual(state.roles, ['Responsable', 'User']);
  assert.equal(state.isAdmin, false);
  assert.equal(state.error, null);
});

test('useAuthSession prefers the explicit user role', async () => {
  front.userBff.on('get', '/me', { body: sessionResponse({ user: { role: 'Administrateur' }, roles: [] }) });

  hook = renderHook(() => session.useAuthSession());
  const state = await hook.waitFor((current) => !current.loading);

  assert.equal(state.role, 'Admin');
  assert.equal(state.isAdmin, true);
});

test('useAuthSession navigates to Login on final401 without automatic revocation', async () => {
  front.userBff.on('get', '/me', { status: 401 });
  front.userBff.on('post', '/auth/logout', { body: { message: 'Logged out successfully' } });
  window.localStorage.setItem('mairie360.auth.jwt', 'stale');
  window.localStorage.setItem('mairie360.projects.jwt', 'old-project-session');
  window.localStorage.setItem('calendar.draft', 'unfinished event');
  window.localStorage.setItem('unrelated.preference', 'keep');

  hook = renderHook(() => session.useAuthSession());
  await hook.waitFor(() => window.location.assigned.length === 1);

  assert.deepEqual(front.userBff.sequence(), ['GET /me']);
  assert.equal(front.ownerCalls.length,0);
  assert.equal(window.location.reloads,0);
  assert.equal(new URL(window.location.assigned[0]).searchParams.get('redirect'),window.location.href);
  assert.equal(new URL(window.location.assigned[0]).searchParams.has('returnUrl'),false);
  assert.equal(window.localStorage.getItem('mairie360.auth.jwt'), null);
  assert.equal(window.localStorage.getItem('mairie360.projects.jwt'), null);
  assert.equal(window.localStorage.getItem('calendar.draft'), 'unfinished event');
  assert.equal(window.localStorage.getItem('unrelated.preference'), 'keep');
  assert.equal(hook.result.current.loading, true);
});

test('useAuthSession reports an unavailable profile', async () => {
  front.userBff.on('get', '/me', { status: 502, body: { error:{code:'BAD_GATEWAY',message:'Core API indisponible',details:[]} } });

  hook = renderHook(() => session.useAuthSession());
  const state = await hook.waitFor((current) => !current.loading);

  assert.equal(state.error, 'Les informations du profil sont indisponibles.');
  assert.equal(state.role, 'Guest');
});

test('useAuthSession reports an unreachable user service', async () => {
  const nativeFetch = global.fetch;
  global.fetch = async () => { throw new TypeError('Failed to fetch'); };
  try {
    hook = renderHook(() => session.useAuthSession());
    const state = await hook.waitFor((current) => !current.loading);
    assert.equal(state.error, 'Le service utilisateur est indisponible.');
  } finally {
    global.fetch = nativeFetch;
  }
});

test('role helpers normalise FR/EN aliases and fall back to Guest', () => {
  assert.equal(session.normalizeAppRole(' Maire '), 'Maire');
  assert.equal(session.normalizeAppRole('mayor'), 'Maire');
  assert.equal(session.normalizeAppRole('role_invité'), 'Guest');
  assert.equal(session.normalizeAppRole(42), null);
  assert.deepEqual(session.resolveAppRoles(['manager', { name: 'admin' }, 'unknown']), ['Admin', 'Responsable']);
  assert.deepEqual(session.resolveAppRoles([{ name: 7 }]), ['Guest']);
});

for(const value of [undefined, 'javascript:alert(1)']) test('missing or invalid Login destination leaves a visible profile error instead of an endless loader: '+String(value),async()=>{
  loadTs('lib/front-urls').setBrowserFrontUrls({CALENDAR_FRONT_URL:front.origin,...(value?{LOGIN_FRONT_URL:value}:{})});
  front.userBff.on('get','/me',{status:401});hook=renderHook(()=>session.useAuthSession());
  const state=await hook.waitFor(current=>!current.loading);assert.match(state.error,/connexion est temporairement indisponible/);
  assert.deepEqual(window.location.assigned,[]);assert.equal(window.location.reloads,0);assert.equal(front.userBff.calls('/auth/logout').length,0);
});
