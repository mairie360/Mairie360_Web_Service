const assert = require('node:assert/strict');
const { test, beforeEach, afterEach } = require('node:test');
const { NextRequest } = require('next/server');
const { requireTs } = require('./support/typescript.cjs');
const { currentUser } = requireTs('src/modules/projects/lib/current-user-proxy.ts');

const variables = ['MAIRIE360_FRONT_URL', 'MAIRIE360_BFF_URL', 'LOGIN_FRONT_URL', 'NODE_ENV'];
const initialFetch = global.fetch;
let previous;
let calls;
// JWT-shaped, so the lib accepts it as a session token (it never verifies the signature itself); built at run time
// so that no token-looking literal is committed.
const encode = value => Buffer.from(JSON.stringify(value)).toString('base64url');
const ACCESS = `${encode({ alg: 'EdDSA' })}.${encode({ sub: '12' })}.signature`;
const session = id => ({ user: { id, first_name: 'Agent', last_name: 'Municipal', email: 'private@example.test', status: 'ACTIVE' }, groups: [], roles: [] });
const request = (headers = {}, cookie = `accessToken=${ACCESS}; refreshToken=refresh-cookie`) =>
  new NextRequest('https://front.mairie.test/api/auth/current-user', { headers: { ...(cookie ? { Cookie: cookie } : {}), ...headers } });

beforeEach(() => {
  previous = Object.fromEntries(variables.map(name => [name, process.env[name]]));
  calls = [];
  process.env.MAIRIE360_FRONT_URL = 'https://front.mairie.test';
  process.env.MAIRIE360_BFF_URL = 'https://bff.mairie.test';
  process.env.LOGIN_FRONT_URL = 'https://login.mairie.test';
  global.fetch = async (target, init) => {
    calls.push({ target: String(target), init });
    return Response.json(session(12), { headers: { 'Set-Cookie': 'accessToken=from-bff; Path=/; HttpOnly' } });
  };
});
afterEach(() => {
  global.fetch = initialFetch;
  for (const [name, value] of Object.entries(previous)) if (value === undefined) delete process.env[name]; else process.env[name] = value;
});

test('MAIR-1235 the caller id comes from GET /me of the single BFF, never through Login, and only the id is exposed', async () => {
  const response = await currentUser(request({ origin: 'https://front.mairie.test', 'sec-fetch-site': 'same-origin' }));
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { id: '12' });
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.deepEqual(calls.map(call => call.target), ['https://bff.mairie.test/me']);
  const sent = new Headers(calls[0].init.headers);
  assert.equal(sent.get('authorization'), `Bearer ${ACCESS}`);
  assert.equal(sent.has('cookie'), false, 'the refresh token never leaves the front');
  assert.equal(calls[0].init.redirect, 'manual');
  assert.equal(calls[0].init.cache, 'no-store');
  assert.deepEqual(response.headers.getSetCookie(), [], 'a cookie set by the BFF never reaches the browser');
});

test('an absent or unsupported optional identity leaves the task manual', async () => {
  for (const id of [undefined, null, 0, -1, 1.5, 'opaque', '01', '9007199254740992', {}, []]) {
    global.fetch = async () => Response.json(session(id));
    const response = await currentUser(request());
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { id: null });
  }
  global.fetch = async () => Response.json(session('24'));
  assert.deepEqual(await (await currentUser(request())).json(), { id: '24' });
});

test('malformed successful sessions and failed reads reveal neither identities nor cookies', async () => {
  for (const body of [{ id: 12 }, { user: { id: 12 } }, { ...session(12), roles: null }, { ...session(12), user: { ...session(12).user, status: null } }]) {
    global.fetch = async () => Response.json(body);
    const response = await currentUser(request());
    assert.equal(response.status, 502);
    assert.deepEqual(await response.json(), { id: null });
  }
  for (const status of [403, 503, 302]) {
    global.fetch = async () => new Response('private', { status, headers: { 'Set-Cookie': 'accessToken=unverified' } });
    const response = await currentUser(request());
    assert.equal(response.status, status === 302 ? 502 : status);
    assert.equal(response.headers.has('set-cookie'), false);
  }
  global.fetch = async () => new Response('not JSON', { status: 200 });
  assert.equal((await currentUser(request())).status, 502);
  global.fetch = async () => { throw new Error('private network detail'); };
  assert.equal((await currentUser(request())).status, 502);
});

test('untrusted origins and a missing configuration never contact the BFF', async () => {
  for (const headers of [{ origin: 'https://foreign.test' }, { 'sec-fetch-site': 'cross-site' }]) {
    assert.equal((await currentUser(request(headers))).status, 403);
  }
  for (const url of ['', 'javascript:alert(1)', 'https://user:password@front.test']) {
    process.env.MAIRIE360_FRONT_URL = url;
    assert.equal((await currentUser(request())).status, 503);
  }
  process.env.MAIRIE360_FRONT_URL = 'https://front.mairie.test';
  delete process.env.MAIRIE360_BFF_URL;
  assert.equal((await currentUser(request())).status, 503);
  assert.equal(calls.length, 0);
});

test('a request without a session is refused by the BFF and stays anonymous', async () => {
  global.fetch = async (target, init) => {
    calls.push({ target: String(target), init });
    return Response.json({ message: 'Unauthorized' }, { status: 401 });
  };
  const response = await currentUser(request({}, ''));
  assert.equal(response.status, 401);
  assert.deepEqual(await response.json(), { id: null });
  assert.equal(new Headers(calls[0].init.headers).has('authorization'), false);
});
