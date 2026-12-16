const assert = require('node:assert/strict');
const { test, before, after, beforeEach, afterEach } = require('node:test');
const { requireTs } = require('./support/typescript.cjs');
const { createFrontHarness } = require('./support/front-harness.cjs');
const session = require('./support/session-owner.cjs');
const h = createFrontHarness();
before(() => h.start());
after(() => h.stop());
beforeEach(() => { h.reset(); h.signIn('current-access'); h.cookies.set('refreshToken', 'current-refresh'); });
afterEach(() => assert.deepEqual(h.violations(), []));

test('pending explicit logout retains recovery until it ends on Login', async () => {
  const auth = requireTs('src/modules/projects/lib/auth-token.ts');
  let finish;
  let entered;
  const ready = new Promise(resolve => { entered = resolve; });
  h.replyFromOwner(() => new Promise(resolve => { finish = resolve; entered(); }));
  const pending = auth.logoutAndReload();
  await ready;
  try {
    auth.navigateToLogin();
    assert.deepEqual(h.location.assigned, []);
  } finally {
    finish(session.responses.refused(503, 'Not confirmed'));
    await pending;
  }
  assert.equal(h.location.assigned.length, 1);
  assert.equal(h.ownerCalls.length, 1);
});

// MAIR-1285: a refused revocation still clears the session and ends on Login.
test('MAIR-1285 a refused logout still ends on Login and clears the session cookies', async () => {
  const auth = requireTs('src/modules/projects/lib/auth-token.ts');
  h.replyFromOwner(() => session.responses.refused(503, 'Unavailable'));
  await auth.logoutAndReload();
  assert.equal(h.location.assigned.length, 1);
  assert.equal(h.cookies.has('accessToken'), false);
  assert.equal(h.cookies.has('refreshToken'), false);
  assert.equal(h.ownerCalls.length, 1);
});

test('MAIR-1285 an answer of the single BFF other than 204 still ends on Login', async () => {
  h.storage.setItem('mairie360.auth.jwt', 'legacy-fixture');
  h.replyFromOwner(() => Response.json({ session_revoked: true }));
  await requireTs('src/modules/projects/lib/auth-token.ts').logoutAndReload();
  assert.equal(h.storage.getItem('mairie360.auth.jwt'), null);
  assert.equal(h.location.assigned.length, 1);
});
