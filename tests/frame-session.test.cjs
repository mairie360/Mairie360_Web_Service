'use strict';
// MAIR-1235 / MAIR-916: the root layout reads the session once per document (`GET /me`) and hands the shared shell
// the account and the modules its role opens, so the navigation of every section only offers those.
const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');
const path = require('node:path');
require('./support/load-ts.cjs');

const SERVER_BFF = path.join(__dirname, '..', 'src', 'lib', 'server-bff.ts');
let client = null;
const previousLoad = Module._load;
Module._load = function (request, parent, ...rest) {
  if (request === 'server-only') return {};
  if (request === './server-bff' || request === SERVER_BFF) return { createServerBffClient: async () => client };
  return previousLoad.call(this, request, parent, ...rest);
};
const { loadFrameSession, sessionModules } = require('../src/lib/server-session.ts');
Module._load = previousLoad;

const me = (body) => ({ getMe: async () => ({ data: body }) });

test('MAIR-916 the shell gets the account and the modules the role of the session opens', async () => {
  client = me({ user: { first_name: ' Claire ', last_name: 'Martin', role: 'Agent' }, groups: [], roles: [], modules: ['dashboard', 'calendar'] });
  assert.deepEqual(await loadFrameSession(), {
    user: { first_name: 'Claire', last_name: 'Martin', name: 'Claire Martin', role: 'Agent' },
    modules: ['dashboard', 'calendar'],
  });
});

test('MAIR-916 a session without a module list leaves every entry to the shell', async () => {
  client = me({ user: { first_name: 'Claire' }, groups: [], roles: [] });
  assert.deepEqual(await loadFrameSession(), { user: { first_name: 'Claire' } });
});

test('an empty module list is kept: the role opens no module', async () => {
  client = me({ user: { first_name: 'Claire' }, groups: [], roles: [], modules: [] });
  assert.deepEqual((await loadFrameSession()).modules, []);
});

test('no session, no BFF or a refused read gives the shell nothing', async () => {
  client = null;
  assert.deepEqual(await loadFrameSession(), {});
  client = { getMe: async () => { throw new Error('Read unavailable'); } };
  assert.deepEqual(await loadFrameSession(), {});
  client = me({ user: {}, groups: [], roles: [], modules: 'dashboard' });
  assert.deepEqual(await loadFrameSession(), {});
});

test('only string module ids are kept', () => {
  assert.deepEqual(sessionModules(['dashboard', 4, null, 'admin']), ['dashboard', 'admin']);
  assert.equal(sessionModules(undefined), undefined);
  assert.equal(sessionModules({ dashboard: true }), undefined);
});
