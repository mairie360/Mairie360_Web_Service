const assert = require('node:assert/strict');
const { test, beforeEach, afterEach } = require('node:test');
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
const { loadTs } = require('./support/calendar/load-ts.cjs');
const { loadRootLayout } = require('./support/root-layout.cjs');
const fixture = require('./support/calendar/calendar-fixtures.cjs');

// MAIR-1235: the route of the calendar section in the single front (`/calendrier`). Its server page reads the
// first period with the session cookie of the request, through the contract-gated proxy, and hands it to the
// client page; its loading boundary announces the section.

const cookieBag = {};
const { default: Page, metadata, dynamic } = loadRootLayout(() => loadTs('app/calendrier/page.tsx'), cookieBag);
const originalFetch = global.fetch;
const keys = ['MAIRIE360_FRONT_URL', 'MAIRIE360_BFF_URL', 'LOGIN_FRONT_URL', 'COMMUNE_NAME'];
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
  assert.equal(metadata.title, 'Calendrier');
  assert.equal(dynamic, 'force-dynamic');
});

test('MAIR-1235 the server page reads the first period once, with the session as a Bearer token, and hands it to the client page', async () => {
  bff(fixture.bootstrap());

  const tree = await Page({ searchParams: Promise.resolve({ view: 'month', date: '2026-10-09' }) });

  assert.equal(calls.length, 1);
  const [{ url, init }] = calls;
  assert.equal(url.origin, 'https://bff.mairie.test');
  assert.equal(url.pathname, '/calendar/bootstrap');
  assert.deepEqual([...url.searchParams.keys()].sort(), ['from', 'to']);
  assert.equal(new Headers(init.headers).get('authorization'), `Bearer ${cookieBag.accessToken}`);
  assert.equal(new Headers(init.headers).get('cookie'), null, 'the session cookie never reaches the BFF as a cookie');
  assert.equal(tree.props.initial.status, 'confirmed');
  assert.equal(tree.props.commune, 'Saint-Pierre');
  assert.equal(typeof tree.key, 'string');
});

test('MAIR-1235 a refused or unreachable first read leaves the client page to read on its own', async () => {
  bff({ error: { message: 'Indisponible' } }, 502);
  const refused = await Page({ searchParams: Promise.resolve({}) });
  assert.equal(refused.props.initial.status, 'unavailable');

  global.fetch = async () => { throw new Error('network down'); };
  const unreachable = await Page({});
  assert.equal(unreachable.props.initial.status, 'unavailable');
});

test('MAIR-1235 without a session, or with an expired one, the server page reads nothing', async () => {
  bff(fixture.bootstrap());
  cookieBag.accessToken = ['e30', Buffer.from(JSON.stringify({ exp: 1 })).toString('base64url'), 'signature'].join('.');

  const tree = await Page({ searchParams: Promise.resolve({}) });

  assert.equal(tree.props.initial.status, 'unavailable');
  assert.equal(calls.length, 0);
});

test('MAIR-1235 two document renders give the client page two lifetimes', async () => {
  bff(fixture.bootstrap());
  const first = await Page({ searchParams: Promise.resolve({}) });
  const second = await Page({ searchParams: Promise.resolve({}) });
  assert.notEqual(first.key, second.key);
});

test('MAIR-1235 the loading boundary of the route announces the calendar', () => {
  const Loading = loadTs('app/calendrier/loading.tsx').default;
  const html = renderToStaticMarkup(React.createElement(Loading));
  assert.match(html, /aria-busy="true"/);
  assert.match(html, /aria-label="Chargement du calendrier"/);
  assert.match(html, /role="status"[^>]*>Chargement du calendrier…/);
  // MAIR-1380 (artifact `calendrier/mois/chargement`): the title and its buttons stay, « Créer » waits for the data,
  // the month grid and both side panels are skeletons.
  assert.match(html, /Calendrier &amp; Événements/);
  assert.match(html, /Actualiser/);
  assert.doesNotMatch(html, />Créer</);
  assert.match(html, /data-calendar-skeleton="month"/);
  assert.match(html, /Chargement des chiffres du mois/);
  assert.equal((html.match(/role="status"/g) ?? []).length, 1);
});
