const assert = require('node:assert/strict');
const { afterEach, test } = require('node:test');
require('./support/load-ts.cjs');

const frontUrls = require('../src/lib/front-urls.ts');
const { FrontUrlsProvider } = require('../src/lib/front-urls-provider.tsx');
const { SECTIONS, isFocusPath, sectionByUrlKey, sectionForPath } = require('../src/lib/sections.ts');
const { getActiveFrontHrefs, getLoginFrontHref, validatedFrontHref } = require('../src/lib/navigation.ts');

// Front URLs are read at runtime (src/lib/front-urls.ts): from the server environment the Helm chart injects,
// and in the browser from what the root layout hands to FrontUrlsProvider. Every section answers on its own route
// of the single origin; Login and the fronts that are not sections keep their URL.

// FILES_FRONT_URL is a front URL key that no section owns: it always keeps its configured value.
const KEYS = ['LOGIN_FRONT_URL', 'MAIRIE360_FRONT_URL', 'DASHBOARD_FRONT_URL', 'FILES_FRONT_URL', 'SETTINGS_FRONT_URL'];
const saved = Object.fromEntries(KEYS.map((key) => [key, process.env[key]]));

afterEach(() => {
  delete global.window;
  frontUrls.setBrowserFrontUrls({});
  for (const [key, value] of Object.entries(saved)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

test('the server reads the URLs from the runtime environment, trimmed, and skips empty ones', () => {
  process.env.FILES_FRONT_URL = '  https://files.test.example/  ';
  process.env.LOGIN_FRONT_URL = ' ';

  const urls = frontUrls.readFrontUrls();
  assert.equal(urls.FILES_FRONT_URL, 'https://files.test.example/');
  assert.equal(Object.hasOwn(urls, 'LOGIN_FRONT_URL'), false);
  assert.equal(frontUrls.frontUrl('FILES_FRONT_URL'), 'https://files.test.example/');
  assert.equal(frontUrls.frontUrl('LOGIN_FRONT_URL'), undefined);
});

test('MAIR-1235 a section answers on its route of the single origin, whatever its former URL says', () => {
  process.env.MAIRIE360_FRONT_URL = ' https://mairie.test.example/ ';
  process.env.DASHBOARD_FRONT_URL = 'https://old-dashboard.test.example/';

  assert.equal(frontUrls.frontUrl('DASHBOARD_FRONT_URL'), 'https://mairie.test.example/');
  assert.equal(frontUrls.readFrontUrls().DASHBOARD_FRONT_URL, 'https://mairie.test.example/');
});

test('MAIR-1235 without the single origin a section has no URL rather than its former front', () => {
  delete process.env.MAIRIE360_FRONT_URL;
  process.env.DASHBOARD_FRONT_URL = 'https://old-dashboard.test.example/';

  assert.equal(frontUrls.frontUrl('DASHBOARD_FRONT_URL'), undefined);
  assert.equal(Object.hasOwn(frontUrls.readFrontUrls(), 'DASHBOARD_FRONT_URL'), false);
});

test('MAIR-1235 in the browser a section is resolved from the page origin', () => {
  process.env.MAIRIE360_FRONT_URL = 'https://server-only.test.example/';
  global.window = { location: { origin: 'https://browser.test.example' } };

  assert.equal(frontUrls.frontUrl('DASHBOARD_FRONT_URL'), 'https://browser.test.example/');
});

test('the browser only sees what the root layout handed to FrontUrlsProvider', () => {
  process.env.FILES_FRONT_URL = 'https://server-only.test.example/';
  global.window = {};
  assert.equal(frontUrls.frontUrl('FILES_FRONT_URL'), undefined);

  const children = Symbol('children');
  assert.equal(FrontUrlsProvider({ urls: { FILES_FRONT_URL: 'https://files.test.example/' }, children }), children);
  assert.equal(frontUrls.frontUrl('FILES_FRONT_URL'), 'https://files.test.example/');
});

test('the provider leaves the browser store alone when rendered on the server', () => {
  FrontUrlsProvider({ urls: { FILES_FRONT_URL: 'https://ignored.test.example/' }, children: null });
  global.window = {};
  assert.equal(frontUrls.frontUrl('FILES_FRONT_URL'), undefined);
});

test('MAIR-1235 the section registry lists the seven sections once, in navigation order, on the routes of the mockup', () => {
  assert.deepEqual(SECTIONS.map(({ id, route }) => `${id} ${route}`), [
    'dashboard /', 'projects /projets', 'calendar /calendrier', 'messages /messagerie',
    'training /e-learning', 'settings /parametres', 'admin /administration',
  ]);
  assert.equal(new Set(SECTIONS.map(({ urlKey }) => urlKey)).size, SECTIONS.length);
  assert.equal(new Set(SECTIONS.map(({ shellClassName }) => shellClassName)).size, SECTIONS.length);
  assert.ok(SECTIONS.every(({ title }) => title.trim()));
  assert.equal(sectionByUrlKey('DASHBOARD_FRONT_URL').id, 'dashboard');
  assert.equal(sectionByUrlKey('LOGIN_FRONT_URL'), undefined);
});

test('MAIR-1235 a pathname belongs to its section, anything else to the dashboard', () => {
  for (const pathname of ['/', '', null, undefined, '/inconnu', '/projets-archives']) assert.equal(sectionForPath(pathname).id, 'dashboard', String(pathname));
  for (const section of SECTIONS.filter(({ route }) => route !== '/')) {
    assert.equal(sectionForPath(section.route).id, section.id);
    assert.equal(sectionForPath(`${section.route}/detail`).id, section.id);
  }
});

test('MAIR-1235 the shell links every section by its route, whatever former front is configured, and Login by its URL', () => {
  process.env.MAIRIE360_FRONT_URL = 'https://mairie.test.example/';
  process.env.SETTINGS_FRONT_URL = 'https://settings.test.example/';
  process.env.LOGIN_FRONT_URL = 'https://login.test.example/';

  const hrefs = getActiveFrontHrefs();
  for (const section of SECTIONS) assert.equal(hrefs[section.id], section.route, section.id);
  assert.equal(hrefs.dashboard, '/');
  assert.equal(hrefs.profile, hrefs.settings);
  assert.equal(getLoginFrontHref(), 'https://login.test.example/');
});

test('the course screen of the e-learning is the only focused task', () => {
  assert.equal(isFocusPath('/e-learning/lecture'), true);
  assert.equal(isFocusPath('/e-learning/lecture/4'), true);
  for (const pathname of ['/e-learning', '/', null, '/projets/lecture']) assert.equal(isFocusPath(pathname), false, String(pathname));
});

test('a front URL that is not a plain http(s) origin is never exposed', () => {
  for (const unsafe of ['javascript:alert(1)', 'https://user:secret@front.test.example/', 'not a url', '', undefined]) {
    assert.equal(validatedFrontHref(unsafe), undefined, String(unsafe));
  }
  assert.equal(validatedFrontHref(' https://front.test.example/path '), 'https://front.test.example/path');
});
