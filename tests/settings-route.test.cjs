const assert = require('node:assert/strict');
const { test, beforeEach, afterEach } = require('node:test');
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
const { requireSrc } = require('./support/settings/load-ts.cjs');
const { loadRootLayout } = require('./support/root-layout.cjs');
const fixtures = require('./support/settings/settings-fixtures.cjs');

// MAIR-1235: the route of the settings section in the single front (`/parametres`). Its server page reads the
// settings once with the session cookie of the request, through the contract-gated proxy, and hands them to the
// client page; its loading boundary announces the section; a legacy `/profile` bookmark lands on it.

const cookieBag = {};
const { default: Page, metadata, dynamic } = loadRootLayout(() => requireSrc('app/parametres/page.tsx'), cookieBag);
const originalFetch = global.fetch;
const keys = ['MAIRIE360_FRONT_URL', 'MAIRIE360_BFF_URL', 'LOGIN_FRONT_URL', 'COMMUNE_NAME', 'NODE_ENV'];
const previous = Object.fromEntries(keys.map((key) => [key, process.env[key]]));
let calls;

beforeEach(() => {
  process.env.MAIRIE360_FRONT_URL = 'https://mairie.test';
  process.env.MAIRIE360_BFF_URL = 'https://bff.mairie.test';
  process.env.LOGIN_FRONT_URL = 'https://login.mairie.test';
  process.env.COMMUNE_NAME = 'Saint-Pierre';
  for (const key of Object.keys(cookieBag)) delete cookieBag[key];
  cookieBag.accessToken = ['e30', Buffer.from(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 600 })).toString('base64url'), 'signature'].join('.');
  calls = [];
});
afterEach(() => {
  global.fetch = originalFetch;
  for (const [key, value] of Object.entries(previous)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

function bff(body, status = 200) {
  global.fetch = async (url, init) => {
    calls.push({ url: new URL(url), init });
    return Response.json(body, { status });
  };
}

test('MAIR-1235 the section names itself and is rendered on demand', () => {
  assert.equal(metadata.title, 'Paramètres');
  assert.equal(dynamic, 'force-dynamic');
});

test('MAIR-1235 the server page reads the settings once, with the session as a Bearer token, and hands them to the client page', async () => {
  bff(fixtures.bootstrap());

  const tree = await Page();

  assert.deepEqual(calls.map((call) => `${call.url.origin}${call.url.pathname}`), ['https://bff.mairie.test/settings/bootstrap']);
  const headers = new Headers(calls[0].init.headers);
  assert.equal(headers.get('authorization'), `Bearer ${cookieBag.accessToken}`);
  assert.equal(headers.get('cookie'), null, 'the session cookie never reaches the BFF as a cookie');
  assert.equal(tree.props.initialData.profile.first_name, fixtures.bootstrap().profile.first_name);
  assert.equal(tree.props.commune, 'Saint-Pierre');
  assert.equal(typeof tree.key, 'string');
  assert.notEqual((await Page()).key, tree.key, 'each document render gives the client page its own lifetime');
});

test('MAIR-1235 a refused read, or a missing or expired session, leaves the client page to read on its own', async () => {
  bff({ error: { message: 'Indisponible' } }, 502);
  assert.equal((await Page()).props.initialData, null);

  bff(fixtures.bootstrap());
  calls = [];
  cookieBag.accessToken = ['e30', Buffer.from(JSON.stringify({ exp: 1 })).toString('base64url'), 'signature'].join('.');
  assert.equal((await Page()).props.initialData, null);
  assert.equal(calls.length, 0);
});

test('MAIR-1235 the loading boundary of the route announces the settings', () => {
  const Loading = requireSrc('app/parametres/loading.tsx').default;
  const html = renderToStaticMarkup(React.createElement(Loading));
  assert.match(html, /aria-busy="true"/);
  assert.match(html, /role="status"[^>]*>Chargement des paramètres…/);
  assert.doesNotMatch(html, /<main\b/, 'the shell owns the main area');
});

test('MAIR-1235 a legacy /profile bookmark opens the settings section of this front', () => {
  const { NextRequest } = require('next/server');
  const { middleware } = requireSrc('middleware.ts');
  const response = middleware(new NextRequest('https://mairie.test/profile', { headers: { cookie: `accessToken=${cookieBag.accessToken}` } }));
  assert.ok([307, 308].includes(response.status));
  assert.equal(response.headers.get('location'), 'https://mairie.test/parametres');
});
