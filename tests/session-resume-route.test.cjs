const assert = require('node:assert/strict');
const { test, beforeEach, afterEach } = require('node:test');
require('./support/elearning/load-typescript.cjs');
const { FrontRuntime, FRONT_ORIGIN } = require('./support/elearning/front-runtime.ts');

// MAIR-1267: the front renews its own session through the single BFF; Login is only the sign-in page.
const loginOrigin = 'http://localhost:5003';
const bffOrigin = 'http://bff.mairie360.test';
const variables = ['LOGIN_FRONT_URL', 'NODE_ENV', 'COOKIE_DOMAIN', 'MAIRIE360_BFF_URL', 'BFF_MAIRIE360_BASE_URL'];
const previous = Object.fromEntries(variables.map(name => [name, process.env[name]]));
let runtime;
const access = () => 'e30.' + Buffer.from(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 900 })).toString('base64url') + '.signature';
beforeEach(() => {
  process.env.LOGIN_FRONT_URL = loginOrigin;
  process.env.MAIRIE360_BFF_URL = bffOrigin;
  delete process.env.BFF_MAIRIE360_BASE_URL;
  process.env.NODE_ENV = 'test';
  delete process.env.COOKIE_DOMAIN;
  runtime = new FrontRuntime(() => []);
  runtime.refreshToken = 'refresh-before';
  runtime.accessToken = 'previous-access';
  runtime.install();
});
afterEach(() => {
  // A successful renewal is shared for a few seconds per refresh token: each test starts from its own session.
  require('@mairie360/lib-components/next').forgetUserSession(bffOrigin, 'refresh-before');
  runtime.restore();
  for (const [name, value] of Object.entries(previous)) value === undefined ? delete process.env[name] : process.env[name] = value;
});
function owner(handle) {
  runtime.owner = { origin: bffOrigin, calls: [], handle };
}
const calls = () => assert.deepEqual(runtime.owner.calls, [{ method: 'POST', path: '/auth/refresh' }]);
const route = () => {
  assert.equal(runtime.frontCalls[0].route, 'src/app/api/auth/resume/route.ts');
  assert.deepEqual(runtime.violations, []);
  assert.deepEqual(runtime.upstreamCalls, []);
};

test('MAIR-1267 the public resume GET renews through the single BFF and returns the browser to its local document', async () => {
  const current = access();
  owner(async request => {
    // Server to server: the refresh token travels in the body, never as a cookie or a bearer.
    assert.equal(request.headers.get('cookie'), null);
    assert.equal(request.headers.get('authorization'), null);
    assert.deepEqual(await request.json(), { refresh_token: 'refresh-before' });
    return Response.json({ refresh_token: 'refresh-after' }, { headers: { Authorization: `Bearer ${current}` } });
  });
  const response = await fetch('/api/auth/resume?next=' + encodeURIComponent('/?panel=profile&view=compact'));
  assert.equal(response.status, 303);
  assert.equal(response.headers.get('location'), FRONT_ORIGIN + '/?panel=profile&view=compact');
  assert.equal(response.headers.get('cache-control'), 'no-store');
  const cookies = response.headers.getSetCookie();
  assert.equal(cookies.length, 2);
  assert.match(cookies[0], /accessToken=.+; Path=\/;.*HttpOnly; SameSite=strict/);
  assert.match(cookies[1], /refreshToken=refresh-after; Path=\/api;.*HttpOnly; SameSite=strict/);
  assert.equal(runtime.accessToken, current);
  assert.equal(runtime.refreshToken, 'refresh-after');
  assert.doesNotMatch(response.headers.get('location'), /refresh-|signature|previous-access/);
  calls(); route();
});

test('MAIR-1267 the public resume GET sends a refusal of the single BFF to Login without adopting or clearing cookies', async () => {
  owner(async () => Response.json({ error: { code: 'UNAUTHORIZED', message: 'Expired.', details: [] } }, { status: 401, headers: { 'Set-Cookie': 'refreshToken=; Path=/api; Max-Age=0' } }));
  const response = await fetch('/api/auth/resume?next=' + encodeURIComponent('/?panel=profile'));
  assert.equal(response.status, 303);
  const destination = new URL(response.headers.get('location'));
  assert.equal(destination.origin, loginOrigin);
  assert.equal(destination.pathname, '/');
  assert.equal(destination.searchParams.get('redirect'), FRONT_ORIGIN + '/?panel=profile');
  assert.deepEqual(response.headers.getSetCookie(), []);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.equal(runtime.refreshToken, 'refresh-before');
  assert.equal(runtime.accessToken, 'previous-access');
  assert.doesNotMatch(destination.href, /refresh-before|previous-access/);
  calls(); route();
});

test('an unavailable single BFF leaves the public resume GET as an uncached JSON error without navigating to Login', async () => {
  owner(async () => Response.json({ error: { code: 'SERVICE_UNAVAILABLE', message: 'Unavailable.', details: [] } }, { status: 503 }));
  const response = await fetch('/api/auth/resume?next=%2F');
  assert.equal(response.status, 503);
  assert.equal(response.headers.get('location'), null);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.deepEqual(response.headers.getSetCookie(), []);
  assert.deepEqual(await response.json(), { message: 'La session est temporairement indisponible.' });
  assert.equal(runtime.refreshToken, 'refresh-before');
  calls(); route();
});

// MAIR-1423: in production (Secure cookies) a visit without any session reaches Login only when COOKIE_DOMAIN is set;
// without it the front answers 503 (the e2e stack of the prod promotion lacked it).
test('MAIR-1423 in production, a resume without any session is handed to Login once COOKIE_DOMAIN is set', async () => {
  process.env.NODE_ENV = 'production';
  process.env.COOKIE_DOMAIN = '.mairie.test';
  runtime.refreshToken = undefined;
  runtime.accessToken = undefined;
  owner(async () => assert.fail('no refresh token: nothing to renew'));
  const response = await fetch('/api/auth/resume?next=%2Fprojets');
  assert.equal(response.status, 303);
  const destination = new URL(response.headers.get('location'));
  assert.equal(destination.origin, loginOrigin);
  assert.equal(destination.searchParams.get('redirect'), FRONT_ORIGIN + '/projets');
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.deepEqual(runtime.owner.calls, []);
  route();
});

test('MAIR-1287 in production the resume needs no COOKIE_DOMAIN: host-only cookies, so without a session it opens Login', async () => {
  // lib-components 3: the session cookies are host-only (`__Host-` / `__Secure-`), so no cookie domain is needed
  // and the former « no COOKIE_DOMAIN → 503 » guard of MAIR-1423 is gone.
  process.env.NODE_ENV = 'production';
  runtime.refreshToken = undefined;
  runtime.accessToken = undefined;
  owner(async () => assert.fail('a resume without a refresh token renews nothing'));
  const response = await fetch('/api/auth/resume?next=%2Fprojets');
  assert.equal(response.status, 303);
  const destination = new URL(response.headers.get('location'));
  assert.equal(destination.origin, loginOrigin);
  assert.equal(destination.searchParams.get('redirect'), FRONT_ORIGIN + '/projets');
  assert.deepEqual(runtime.owner.calls, []);
  route();
});

for (const next of ['https://outside.example/','//outside.example/', '/api/auth/refresh']) test(`the public resume GET rejects the unsafe document target ${next} before owner renewal`, async () => {
  owner(async () => assert.fail('an invalid document target cannot renew a session'));
  const response = await fetch('/api/auth/resume?next=' + encodeURIComponent(next));
  assert.equal(response.status, 400);
  assert.equal(response.headers.get('location'), null);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.deepEqual(response.headers.getSetCookie(), []);
  assert.equal(runtime.refreshToken, 'refresh-before');
  assert.deepEqual(runtime.owner.calls, []);
  route();
});
