const assert = require('node:assert/strict');
const { afterEach, beforeEach, test } = require('node:test');
require('./support/load-ts.cjs');

const { logoutAndRedirect } = require('../src/lib/logout.ts');
const { setBrowserFrontUrls } = require('../src/lib/front-urls.ts');
const { claimLoginNavigation } = require('../src/lib/bff-client.ts');

// MAIR-1267: the shell's sign-out ends the session the front owns through its own route, then opens Login. Login has
// no `/logout` page any more: it only opens sessions.
const originalFetch = global.fetch;
let requests;
let destinations;
beforeEach(() => {
  setBrowserFrontUrls({ LOGIN_FRONT_URL: 'https://login.test.example/' });
  requests = [];
  destinations = [];
  global.window = { location: { replace: (href) => destinations.push(href) } };
});
afterEach(() => {
  global.fetch = originalFetch;
  delete global.window;
});
const answer = (response) => { global.fetch = async (...args) => { requests.push(args); return typeof response === 'function' ? response() : response; }; };

test('MAIR-1267 a confirmed sign-out ends the session through the front route, then opens Login', async () => {
  answer(Response.json({ message: 'Session fermée.', session_revoked: true }));
  await logoutAndRedirect();
  assert.equal(requests.length, 1);
  const [path, init] = requests[0];
  assert.equal(path, '/api/auth/logout');
  assert.equal(init.method, 'POST');
  assert.equal(init.credentials, 'same-origin');
  assert.equal(new Headers(init.headers).get('content-type'), 'application/json');
  assert.equal(init.body, '{}');
  assert.deepEqual(destinations, ['https://login.test.example/']);
});

// MAIR-1285: the sign-out always ends on Login. The route clears both cookies even when the revocation fails, so a
// shared computer never keeps the session open behind a « retry ».
for (const [label, response] of [
  ['an unconfirmed closure', () => Response.json({ message: 'La fermeture de la session serveur n’a pas pu être confirmée.', session_revoked: false })],
  ['a refusal of the single BFF', () => Response.json({ message: 'La déconnexion n’a pas abouti.', session_revoked: false }, { status: 503 })],
  ['an unreadable answer', () => new Response('<html>', { headers: { 'Content-Type': 'text/html' } })],
]) {
  test(`MAIR-1285 ${label} still ends on Login`, async () => {
    answer(response);
    await logoutAndRedirect();
    assert.equal(requests.length, 1);
    assert.deepEqual(destinations, ['https://login.test.example/']);
  });
}

test('MAIR-1285 an unreachable front server still ends on Login', async () => {
  global.fetch = async () => { throw new TypeError('Failed to fetch'); };
  await logoutAndRedirect();
  assert.deepEqual(destinations, ['https://login.test.example/']);
});

test('invalid Login URL never calls the session route nor navigates', async () => {
  global.fetch = () => assert.fail('no request without a valid Login destination');
  setBrowserFrontUrls({ LOGIN_FRONT_URL: 'javascript:alert(1)' });
  await assert.rejects(logoutAndRedirect(), /Login frontend URL/);
  assert.deepEqual(destinations, []);
});

// MAIR-1285 (review): the sign-out and the 401 handler of the reads share one Login navigation per document, so a read
// refused while the sign-out is pending cannot open Login a second time (with a `redirect`).
test('MAIR-1285 a 401 answered while the sign-out is pending cannot open Login a second time', async () => {
  let release;
  global.fetch = async (...args) => { requests.push(args); await new Promise((resolve) => { release = resolve; }); return Response.json({ session_revoked: true }); };
  const pending = logoutAndRedirect();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(claimLoginNavigation(window.location), false, 'the pending sign-out holds the Login navigation');
  release();
  await pending;
  assert.deepEqual(destinations, ['https://login.test.example/']);
});

test('MAIR-1285 a sign-out after a 401 already opened Login still ends the session but does not navigate again', async () => {
  answer(Response.json({ session_revoked: true }));
  assert.equal(claimLoginNavigation(window.location), true);
  await logoutAndRedirect();
  assert.equal(requests.length, 1);
  assert.deepEqual(destinations, []);
});
