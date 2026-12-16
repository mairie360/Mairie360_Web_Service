const assert = require('node:assert/strict');
const { afterEach, beforeEach, test } = require('node:test');
require('./support/load-ts.cjs');

const { setBrowserFrontUrls } = require('../src/lib/front-urls.ts');
const { claimLoginNavigation } = require('../src/lib/bff-client.ts');

// MAIR-1285 (review): every section keeps its own Login guard, but the reads of the shared client (the dashboard
// onboarding PUT, the global search) answer their 401 through the guard of `src/lib/bff-client.ts`. A section that
// signs out or opens Login must take that shared guard too, or a late 401 of a shared read sends the agent to Login a
// second time, with a `redirect`, over the destination the sign-out chose.
const sections = [
  ['calendar', () => require('../src/modules/calendar/lib/logout.ts').logoutAndReload],
  ['messages', () => require('../src/modules/messages/lib/logout.ts').logoutAndReload],
  ['administration', () => require('../src/modules/administration/lib/logout.ts').logoutAndReload],
  ['settings', () => require('../src/modules/settings/lib/logout.ts').logoutAndRedirect],
  ['e-learning', () => require('../src/modules/elearning/lib/auth-session.ts').logout],
  ['projects', () => require('../src/modules/projects/lib/auth-token.ts').logoutAndReload],
];

const originalFetch = global.fetch;
let destinations;
let assignFails;
function browserAt(href) {
  const url = new URL(href);
  return {
    href: url.href, origin: url.origin, pathname: url.pathname, search: url.search, hash: url.hash,
    assign(target) { if (assignFails) throw new Error('navigation refused'); destinations.push(target); },
    replace(target) { destinations.push(target); },
    reload() { destinations.push('reload'); },
  };
}
beforeEach(() => {
  setBrowserFrontUrls({ LOGIN_FRONT_URL: 'https://login.test.example/', MAIRIE360_FRONT_URL: 'https://app.test.example/' });
  destinations = [];
  assignFails = false;
  const storage = new Map();
  global.window = {
    location: browserAt('https://app.test.example/calendrier'),
    localStorage: { getItem: (key) => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value), removeItem: (key) => storage.delete(key) },
    sessionStorage: { getItem: () => null, setItem() {}, removeItem() {} },
  };
  global.fetch = async () => Response.json({ session_revoked: true });
});
afterEach(() => {
  global.fetch = originalFetch;
  delete global.window;
});

for (const [section, signOut] of sections) {
  test(`MAIR-1285 the ${section} sign-out holds the shared Login guard`, async () => {
    await signOut()();
    assert.equal(destinations.length, 1);
    assert.equal(new URL(destinations[0]).origin, 'https://login.test.example');
    assert.equal(claimLoginNavigation(window.location), false, 'a late 401 of a shared read cannot navigate again');
  });
}

for (const [section, module] of [
  ['administration', () => require('../src/modules/administration/lib/logout.ts')],
  ['settings', () => require('../src/modules/settings/lib/logout.ts')],
  ['e-learning', () => require('../src/modules/elearning/lib/auth-session.ts')],
]) {
  test(`MAIR-1285 a failed ${section} navigation to Login gives the shared guard back`, () => {
    assignFails = true;
    assert.equal(module().navigateToLogin(), false);
    assert.equal(claimLoginNavigation(window.location), true, 'the shared client may still open Login on a later 401');
  });
}

// MAIR-1285 (review): the guard is taken before the sign-out request, not once it has answered. A shared read refused
// while `/api/auth/logout` is pending would otherwise open Login first and unload the page before the sign-out chose
// its destination.
for (const [section, signOut] of sections) {
  test(`MAIR-1285 a shared 401 while the ${section} sign-out is pending cannot navigate`, async () => {
    let release;
    global.fetch = async () => { await new Promise((resolve) => { release = resolve; }); return Response.json({ session_revoked: true }); };
    const pending = signOut()();
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(claimLoginNavigation(window.location), false, 'the pending sign-out holds the shared guard');
    assert.deepEqual(destinations, []);
    release();
    await pending;
    assert.equal(destinations.length, 1);
    assert.equal(new URL(destinations[0]).origin, 'https://login.test.example');
  });

  test(`MAIR-1285 a ${section} sign-out without a Login destination gives the shared guard back`, async () => {
    setBrowserFrontUrls({ LOGIN_FRONT_URL: 'javascript:alert(1)', MAIRIE360_FRONT_URL: 'https://app.test.example/' });
    await assert.rejects(signOut()());
    assert.deepEqual(destinations, []);
    assert.equal(claimLoginNavigation(window.location), true, 'the shared client may still open Login on a later 401');
  });
}
