const assert = require('node:assert/strict');
const { afterEach, beforeEach, test } = require('node:test');
require('./support/load-ts.cjs');

const { logoutAndRedirect } = require('../src/lib/logout.ts');
const { setBrowserFrontUrls } = require('../src/lib/front-urls.ts');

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

for (const [label, response] of [
  ['an unconfirmed closure', () => Response.json({ message: 'La fermeture de la session serveur n’a pas pu être confirmée.', session_revoked: false })],
  ['a refusal of the single BFF', () => Response.json({ message: 'La déconnexion n’a pas abouti. Veuillez réessayer.' }, { status: 503 })],
  ['an unreadable answer', () => new Response('<html>', { headers: { 'Content-Type': 'text/html' } })],
]) {
  test(`MAIR-1267 ${label} throws and keeps the page`, async () => {
    answer(response);
    await assert.rejects(logoutAndRedirect(), /not confirmed/);
    assert.deepEqual(destinations, []);
  });
}

test('a transport failure throws and keeps the page', async () => {
  global.fetch = async () => { throw new TypeError('Failed to fetch'); };
  await assert.rejects(logoutAndRedirect(), TypeError);
  assert.deepEqual(destinations, []);
});

test('invalid Login URL never calls the session route nor navigates', async () => {
  global.fetch = () => assert.fail('no request without a valid Login destination');
  setBrowserFrontUrls({ LOGIN_FRONT_URL: 'javascript:alert(1)' });
  await assert.rejects(logoutAndRedirect(), /Login frontend URL/);
  assert.deepEqual(destinations, []);
});
