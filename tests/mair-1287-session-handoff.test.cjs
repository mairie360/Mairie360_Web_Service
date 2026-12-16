const assert = require('node:assert/strict');
const { test, beforeEach, afterEach } = require('node:test');
require('./support/elearning/load-typescript.cjs');
const { FrontRuntime, FRONT_ORIGIN } = require('./support/elearning/front-runtime.ts');

// MAIR-1287: the session cookies are host-only, so Login hands the session over with a one-time code that this front
// exchanges through the single BFF before it sets its own cookies.
const loginOrigin = 'http://localhost:5003';
const bffOrigin = 'http://bff.mairie360.test';
const variables = ['LOGIN_FRONT_URL', 'NODE_ENV', 'COOKIE_DOMAIN', 'MAIRIE360_BFF_URL', 'BFF_MAIRIE360_BASE_URL'];
const previous = Object.fromEntries(variables.map(name => [name, process.env[name]]));
const CODE = 'handoff-code-0123456789abcdef';
let runtime;
const access = () => 'e30.' + Buffer.from(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 900 })).toString('base64url') + '.signature';
beforeEach(() => {
  process.env.LOGIN_FRONT_URL = loginOrigin;
  process.env.MAIRIE360_BFF_URL = bffOrigin;
  delete process.env.BFF_MAIRIE360_BASE_URL;
  process.env.NODE_ENV = 'test';
  delete process.env.COOKIE_DOMAIN;
  runtime = new FrontRuntime(() => []);
  runtime.install();
});
afterEach(() => {
  runtime.restore();
  for (const [name, value] of Object.entries(previous)) value === undefined ? delete process.env[name] : process.env[name] = value;
});
const handoff = (query, site = 'same-site') => fetch('/api/auth/handoff?' + new URLSearchParams(query), { headers: site ? { 'Sec-Fetch-Site': site } : {} });

test('MAIR-1287 the handoff route exchanges the one-time code through the BFF and sets this front\'s own cookies', async () => {
  const current = access();
  runtime.owner = { origin: bffOrigin, calls: [], handle: async (request) => {
    assert.equal(request.headers.get('cookie'), null);
    assert.equal(request.headers.get('authorization'), null);
    assert.deepEqual(await request.json(), { code: CODE });
    return Response.json({ refresh_token: 'refresh-after' }, { headers: { Authorization: `Bearer ${current}` } });
  } };
  const response = await handoff({ code: CODE, next: '/projets?vue=kanban' });
  assert.equal(response.status, 303);
  assert.equal(response.headers.get('location'), FRONT_ORIGIN + '/projets?vue=kanban');
  assert.equal(response.headers.get('referrer-policy'), 'no-referrer', 'the code never leaks as a referrer');
  assert.equal(response.headers.get('cache-control'), 'no-store');
  const cookies = response.headers.getSetCookie();
  assert.equal(cookies.length, 2);
  assert.match(cookies[0], /^accessToken=.+; Path=\/;.*HttpOnly; SameSite=strict/);
  assert.match(cookies[1], /^refreshToken=refresh-after; Path=\/api;.*HttpOnly; SameSite=strict/);
  assert.doesNotMatch(cookies.join('\n'), /Domain=/i, 'host-only cookies');
  assert.deepEqual(runtime.owner.calls, [{ method: 'POST', path: '/auth/exchange' }]);
  assert.equal(runtime.frontCalls[0].route, 'src/app/api/auth/handoff/route.ts');
  assert.deepEqual(runtime.violations, []);
});

test('MAIR-1287 a handoff link opened from elsewhere, malformed or already spent never opens a session', async () => {
  runtime.owner = { origin: bffOrigin, calls: [], handle: async () => Response.json({ error: { message: 'spent' } }, { status: 401 }) };
  for (const site of ['cross-site', 'none', null]) {
    assert.equal((await handoff({ code: CODE, next: '/' }, site)).status, 403, String(site));
  }
  assert.equal((await handoff({ code: 'short', next: '/' })).status, 400);
  assert.equal((await handoff({ code: CODE, next: 'https://evil.example/' })).status, 400);
  assert.deepEqual(runtime.owner.calls, [], 'nothing reaches the BFF before the request is checked');

  const spent = await handoff({ code: CODE, next: '/parametres' });
  assert.equal(spent.status, 303);
  const login = new URL(spent.headers.get('location'));
  assert.equal(login.origin, loginOrigin);
  assert.equal(login.searchParams.get('redirect'), FRONT_ORIGIN + '/parametres');
  assert.deepEqual(spent.headers.getSetCookie(), []);
});

test('MAIR-1287 in production the session cookies are host-only, read back under the same names', () => {
  const { ownSessionCookieNames, accessCookieHeader } = require('../src/lib/session-cookie-names.ts');
  process.env.NODE_ENV = 'production';
  assert.deepEqual(ownSessionCookieNames(), { access: '__Host-accessToken', refresh: '__Secure-refreshToken' });
  assert.equal(accessCookieHeader('a.b.c'), '__Host-accessToken=a.b.c');
  const { accessCookieName, liveAccessToken } = require('../server/ws-relay.cjs');
  assert.equal(accessCookieName({ NODE_ENV: 'production' }), '__Host-accessToken');
  // The relay only relays a live JWT (MAIR-1306), so both cookies are JWT-shaped.
  const jwt = (sub) => ['eyJhbGciOiJFZERTQSJ9', Buffer.from(JSON.stringify({ sub, exp: Math.floor(Date.now() / 1000) + 600 })).toString('base64url'), 'c2ln'].join('.');
  const own = jwt('own');
  assert.equal(liveAccessToken(`accessToken=${jwt('shared')}; __Host-accessToken=${own}`, Date.now(), '__Host-accessToken'), own, 'a shared cookie of a former front is ignored');
  process.env.NODE_ENV = 'test';
  assert.deepEqual(ownSessionCookieNames(), { access: 'accessToken', refresh: 'refreshToken' });
  assert.equal(accessCookieName({ NODE_ENV: 'test' }), 'accessToken');
});
