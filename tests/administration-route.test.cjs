const assert = require('node:assert/strict');
const { test, beforeEach, afterEach } = require('node:test');
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
const { loadTs } = require('./support/administration/front-harness.cjs');

// MAIR-1235: the route of the administration section in the single front (`/administration`). Its server page reads
// the session and, for an administrator, the console with the session cookie of the request; any other confirmed
// account is sent back to the dashboard; its loading boundary announces the section.

const cookieBag = {};
const redirected = [];
const stubs = {
  'next/headers': { cookies: async () => ({ get: (key) => (cookieBag[key] === undefined ? undefined : { value: cookieBag[key] }) }) },
  'next/navigation': { redirect: (href) => { redirected.push(href); throw new Error(`redirect(${href})`); }, usePathname: () => '/administration', useRouter: () => ({ push() {}, replace() {}, refresh() {} }) },
  'server-only': {},
};
const [{ default: Page, metadata, dynamic }, { default: Loading }] = loadTs(['src/app/page.tsx', 'src/app/loading.tsx'], { stubs });
const originalFetch = global.fetch;
const keys = ['MAIRIE360_FRONT_URL', 'MAIRIE360_BFF_URL', 'LOGIN_FRONT_URL', 'COMMUNE_NAME'];
const previous = Object.fromEntries(keys.map((key) => [key, process.env[key]]));
let calls;

const me = (role) => ({
  user: { id: 7, first_name: 'Claire', last_name: 'Martin', email: 'claire.martin@mairie.test', status: 'active', role },
  groups: [], roles: [{ id: 1, name: role }],
});
const emptyPage = { users: [], page: 1, page_size: 6, total: 0, total_pages: 0 };

beforeEach(() => {
  process.env.MAIRIE360_FRONT_URL = 'https://mairie.test';
  process.env.MAIRIE360_BFF_URL = 'https://bff.mairie.test';
  process.env.LOGIN_FRONT_URL = 'https://login.mairie.test';
  process.env.COMMUNE_NAME = 'Saint-Pierre';
  for (const key of Object.keys(cookieBag)) delete cookieBag[key];
  cookieBag.accessToken = ['e30', Buffer.from(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 600 })).toString('base64url'), 'signature'].join('.');
  calls = []; redirected.length = 0;
});
afterEach(() => {
  global.fetch = originalFetch;
  for (const [key, value] of Object.entries(previous)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

function bff(role, status = 200) {
  global.fetch = async (url, init) => {
    const target = new URL(url);
    calls.push({ path: target.pathname, authorization: new Headers(init.headers).get('authorization'), cookie: new Headers(init.headers).get('cookie') });
    if (status !== 200) return Response.json({ error: { message: 'Indisponible' } }, { status });
    if (target.pathname === '/me') return Response.json(me(role));
    if (target.pathname === '/admin/users') return Response.json(emptyPage);
    if (target.pathname === '/admin/roles') return Response.json({ roles: [] });
    return Response.json({ groups: [] });
  };
}

test('MAIR-1235 the section names itself and is rendered on demand', () => {
  assert.equal(metadata.title, 'Administration');
  assert.equal(dynamic, 'force-dynamic');
});

test('MAIR-1235 an administrator gets the session and the console, read with the session as a Bearer token', async () => {
  bff('Admin');

  const tree = await Page({ searchParams: Promise.resolve({ tab: 'roles' }) });

  assert.equal(calls[0].path, '/me');
  assert.ok(calls.some((call) => call.path === '/admin/users') && calls.some((call) => call.path === '/admin/roles') && calls.some((call) => call.path === '/admin/groups'));
  assert.ok(calls.every((call) => call.authorization === `Bearer ${cookieBag.accessToken}` && call.cookie === null), 'the session cookie never reaches the BFF as a cookie');
  assert.equal(tree.props.initialState.session.isAdmin, true);
  assert.ok(tree.props.initialState.console);
  assert.equal(tree.props.initialSearch, 'tab=roles');
  assert.equal(tree.props.commune, 'Saint-Pierre');
  assert.equal(typeof tree.key, 'string');
  assert.deepEqual(redirected, []);
});

test('MAIR-1235 another confirmed account is sent back to the dashboard, and the console is never read for it', async () => {
  bff('User');
  await assert.rejects(Page({ searchParams: Promise.resolve({}) }), /redirect\(\/\)/);
  assert.deepEqual(redirected, ['/']);
  assert.deepEqual(calls.map((call) => call.path), ['/me']);
});

test('MAIR-1235 an unreadable or expired session is not a refusal: the client page checks the profile again', async () => {
  bff('Admin', 502);
  const unavailable = await Page({ searchParams: Promise.resolve({}) });
  assert.ok(unavailable.props.initialState.session.error);
  assert.equal(unavailable.props.initialState.console, null);

  bff('Admin');
  calls = [];
  cookieBag.accessToken = ['e30', Buffer.from(JSON.stringify({ exp: 1 })).toString('base64url'), 'signature'].join('.');
  const expired = await Page({});
  assert.ok(expired.props.initialState.session.error);
  assert.equal(calls.length, 0);
  assert.deepEqual(redirected, []);
});

test('MAIR-1235 the loading boundary of the route announces the administration', () => {
  const html = renderToStaticMarkup(React.createElement(Loading));
  assert.match(html, /aria-busy="true"/);
  assert.match(html, /aria-label="Chargement de l’administration"/);
  assert.match(html, /role="status"[^>]*>Chargement du profil et de la console…/);
});
