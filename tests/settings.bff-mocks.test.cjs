const assert = require('node:assert/strict');
const { after, afterEach, before, beforeEach, describe, test } = require('node:test');
const path = require('node:path');
const { ROOT, requireSrc } = require('./support/settings/load-ts.cjs');
const { OpenApiContract } = require('./support/settings/openapi-contract.cjs');
const { ContractMockServer, unreachableUrl } = require('./support/settings/contract-mock-server.cjs');
const { createFront } = require('./support/settings/front-harness.cjs');
const fixtures = require('./support/settings/settings-fixtures.cjs');

// Chemin réseau complet du front : code navigateur (src/lib/settings-api.ts) → proxy contractuel de src/app → vrai
// client HTTP → faux BFF_Settings servi en HTTP réel. Son contrat est contracts/openapi.json, reconstruction exacte
// du paquet publié @mairie360/bff-mairie360-openapi à la version épinglée (package-contract.test.cjs) : le mock refuse
// toute route, méthode ou corps hors contrat et valide ses réponses. orval ne type que les succès (et les 404 des
// préférences) : les autres réponses d'erreur simulées sont marquées `outOfContract`. Un front n'appelle qu'un BFF : le harnais refuse tout appel
// navigateur hors origine et tout appel serveur vers un autre hôte que BFF_Settings.

const bffContract = OpenApiContract.load(path.join(ROOT, 'contracts', 'openapi.json'));
const bffSettings = new ContractMockServer('BFF_SETTINGS', bffContract, { metadataPaths: ['/openapi.json', '/swagger.json'] });
let unreachable = '';
const front = createFront({
  cookies: { accessToken: fixtures.ACCESS_TOKEN },
  upstreams: () => [bffSettings.url, unreachable],
});

const { loadSettings, saveProfile, saveAppearance, saveGeneral, saveNotifications, loadTwoFactor, startTwoFactor, confirmTwoFactor, regenerateBackupCodes, disableTwoFactor, loadPasskeys, passkeyOptions, registerPasskey, deletePasskey, searchEverywhere } = requireSrc('lib/settings-api.ts');

const BFF_URL_VARIABLES = ['MAIRIE360_BFF_URL', 'BFF_MAIRIE360_BASE_URL'];
const savedEnv = Object.fromEntries(BFF_URL_VARIABLES.map((name) => [name, process.env[name]]));

before(async () => {
  await bffSettings.start();
  unreachable = await unreachableUrl();
  front.install();
});
after(async () => {
  front.uninstall();
  await bffSettings.stop();
  for (const [name, value] of Object.entries(savedEnv)) {
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
  }
});
beforeEach(() => {
  bffSettings.reset();
  front.reset();
  for (const name of BFF_URL_VARIABLES) delete process.env[name];
  process.env.MAIRIE360_BFF_URL = bffSettings.url;
});
afterEach(() => {
  assert.deepEqual([...front.violations, ...bffSettings.violations], []);
});

const upstreamOrigins = () => [...new Set(front.upstreamCalls.map(({ url }) => url.origin))];

/** Appel émis par le navigateur vers l'origine du front, comme le ferait `fetch` dans la page. */
const browser = (pathname, init) => globalThis.fetch(pathname, init);

/** Erreur BFF_Settings `{ error: { message } }` : non typée par orval, donc hors contrat publié. */
const bffError = (status, message) => ({ status, body: fixtures.error(message), outOfContract: true });

describe('page calls (src/lib/settings-api.ts) against the published BFF_Settings contract mock', () => {
  test('loadSettings reads GET /settings/bootstrap with the accessToken cookie as Bearer', async () => {
    const body = fixtures.bootstrap({ sessions: [fixtures.session('s-1'), fixtures.session('s-2', { revoked_at: '2026-09-16T08:00:00Z' })] });
    bffSettings.on('GET', '/settings/bootstrap', { body });

    assert.deepEqual(await loadSettings(), body);

    assert.deepEqual(front.browserCalls, [{ method: 'GET', path: '/settings/bootstrap' }]);
    assert.deepEqual(upstreamOrigins(), [new URL(bffSettings.url).origin]);
    const [received] = bffSettings.requests;
    assert.equal(bffSettings.requests.length, 1);
    assert.equal(received.template, '/settings/bootstrap');
    assert.equal(received.headers.authorization, `Bearer ${fixtures.ACCESS_TOKEN}`);
    assert.equal(received.headers.accept, 'application/json');
    assert.equal(received.headers.cookie, undefined);
    assert.deepEqual(received.undeclaredQuery, []);
    assert.equal(received.body, undefined);
  });

  test('MAIR-807: the second factor calls reach their BFF_Settings operations with the agent session', async () => {
    const ops = fixtures.SETTINGS_OPERATIONS;
    for (const key of ['GET /settings/2fa', 'POST /settings/2fa/setup', 'POST /settings/2fa/confirm', 'POST /settings/2fa/backup-codes', 'POST /settings/2fa/disable']) {
      const [method, template] = key.split(' ');
      bffSettings.on(method, template, ops[key].reply);
    }
    assert.deepEqual(await loadTwoFactor(), ops['GET /settings/2fa'].reply.body);
    assert.deepEqual(await startTwoFactor(), ops['POST /settings/2fa/setup'].reply.body);
    assert.deepEqual(await confirmTwoFactor('123456'), ops['POST /settings/2fa/confirm'].reply.body);
    assert.deepEqual(await regenerateBackupCodes('123456'), ops['POST /settings/2fa/backup-codes'].reply.body);
    assert.equal(await disableTwoFactor({ password: 'secret', code: '123456' }), undefined);
    assert.deepEqual(front.browserCalls.map(call => `${call.method} ${call.path}`), ['GET /settings/2fa', 'POST /settings/2fa/setup', 'POST /settings/2fa/confirm', 'POST /settings/2fa/backup-codes', 'POST /settings/2fa/disable']);
    assert.deepEqual(bffSettings.calls('/settings/2fa/disable', 'POST')[0].body, { password: 'secret', code: '123456' });
    assert.ok(bffSettings.requests.every(request => request.headers.authorization === `Bearer ${fixtures.ACCESS_TOKEN}`));
  });

  test('MAIR-811: the passkey calls reach their BFF_Settings operations', async () => {
    const ops = fixtures.SETTINGS_OPERATIONS;
    bffSettings.on('GET', '/settings/passkeys', ops['GET /settings/passkeys'].reply);
    bffSettings.on('POST', '/settings/passkeys/options', ops['POST /settings/passkeys/options'].reply);
    bffSettings.on('POST', '/settings/passkeys', ops['POST /settings/passkeys'].reply);
    bffSettings.on('DELETE', '/settings/passkeys/{id}', ops['DELETE /settings/passkeys/{id}'].reply);
    assert.deepEqual(await loadPasskeys(), ops['GET /settings/passkeys'].reply.body);
    assert.deepEqual(await passkeyOptions({ current_password: 'secret' }), ops['POST /settings/passkeys/options'].reply.body);
    assert.deepEqual(await registerPasskey({ label: 'Téléphone', credential: { id: 'cred' } }), ops['POST /settings/passkeys'].reply.body);
    assert.equal(await deletePasskey(12), undefined);
    assert.deepEqual(front.browserCalls.map(call => `${call.method} ${call.path}`), ['GET /settings/passkeys', 'POST /settings/passkeys/options', 'POST /settings/passkeys', 'DELETE /settings/passkeys/12']);
  });

  test('MAIR-1286 the passkey creation sends its proof to the BFF, and a wrong proof is told apart from a refusal', async () => {
    const ops = fixtures.SETTINGS_OPERATIONS;
    bffSettings.on('POST', '/settings/passkeys/options', ops['POST /settings/passkeys/options'].reply);
    await passkeyOptions({ current_password: 'secret' });
    await passkeyOptions({ code: '123456' });
    assert.deepEqual(bffSettings.calls('/settings/passkeys/options', 'POST').map(call => call.body), [{ current_password: 'secret' }, { code: '123456' }]);
    assert.ok(bffSettings.requests.every(request => request.headers.authorization === `Bearer ${fixtures.ACCESS_TOKEN}`));

    bffSettings.on('POST', '/settings/passkeys/options', bffError(422, 'Unprocessable'));
    await assert.rejects(passkeyOptions({ current_password: 'wrong' }), (error) => error.status === 422);
    bffSettings.on('POST', '/settings/passkeys/options', bffError(403, 'Forbidden'));
    await assert.rejects(passkeyOptions({ current_password: 'secret' }), (error) => error.status === 403);
  });

  test('MAIR-1230: the header search reads GET /search through the contract proxy with the agent session', async () => {
    bffSettings.on('GET', '/search', fixtures.SETTINGS_OPERATIONS['GET /search'].reply);

    assert.deepEqual(await searchEverywhere('  agenda ', new AbortController().signal), fixtures.searchResult());

    assert.deepEqual(front.browserCalls, [{ method: 'GET', path: '/search?q=agenda' }]);
    assert.deepEqual(upstreamOrigins(), [new URL(bffSettings.url).origin]);
    const [received] = bffSettings.requests;
    assert.equal(bffSettings.requests.length, 1);
    assert.equal(received.template, '/search');
    assert.equal(received.url.searchParams.get('q'), 'agenda', 'the term is sent trimmed');
    assert.equal(received.headers.authorization, `Bearer ${fixtures.ACCESS_TOKEN}`);
    assert.equal(received.headers.cookie, undefined);
    assert.deepEqual(received.undeclaredQuery, []);
  });

  test('MAIR-1230: a refused search rejects (the header says the search is unavailable) and an aborted one never reaches the BFF', async () => {
    bffSettings.on('GET', '/search', bffError(503, 'Recherche indisponible'));
    await assert.rejects(searchEverywhere('agenda', new AbortController().signal), (error) => error.status === 503);

    const controller = new AbortController();
    controller.abort();
    bffSettings.reset();
    await assert.rejects(searchEverywhere('agenda', controller.signal), { name: 'AbortError' });
    assert.deepEqual(bffSettings.requests, []);
  });

  test('loadSettings keeps sessions marked unavailable by the BFF', async () => {
    const body = fixtures.bootstrap({ sessions: [], sources: { sessions: 'unavailable' } });
    bffSettings.on('GET', '/settings/bootstrap', { body });

    assert.deepEqual(await loadSettings(), body);
  });

  test('saveProfile sends a SettingsProfilePatch with PATCH /settings/profile and returns the saved profile', async () => {
    const edited = fixtures.profile({ last_name: 'Le Gall-Martin', phone: null });
    const saved = fixtures.profile({ last_name: 'LE GALL-MARTIN', phone: null });
    bffSettings.on('PATCH', '/settings/profile', { body: saved });

    assert.deepEqual(await saveProfile(edited), saved);

    assert.deepEqual(front.browserCalls, [{ method: 'PATCH', path: '/settings/profile' }]);
    const [received] = bffSettings.calls('/settings/profile', 'PATCH');
    assert.deepEqual(received.body, edited);
    assert.equal(received.headers['content-type'], 'application/json');
    assert.equal(received.headers.authorization, `Bearer ${fixtures.ACCESS_TOKEN}`);
  });

  for (const [name, call, section, patch, saved] of [
    ['appearance', saveAppearance, 'appearance', { theme: 'dark' }, fixtures.appearance({ theme: 'dark' })],
    ['general', saveGeneral, 'general', { home_page: '/projects' }, fixtures.general({ home_page: '/projects' })],
    ['notifications', saveNotifications, 'notifications', { messages: false }, fixtures.notifications({ messages: false })],
  ]) {
    test(`save ${name} uses the generated PATCH and returns its snapshot`, async () => {
      bffSettings.on('PATCH', `/settings/${section}`, { body: saved });
      assert.deepEqual(await call(patch), saved);
      assert.deepEqual(front.browserCalls, [{ method: 'PATCH', path: `/settings/${section}` }]);
      assert.deepEqual(bffSettings.requests[0].body, patch);
    });
  }

  test('saveProfile forwards current_password with the new e-mail (MAIR-511)', async () => {
    const saved = fixtures.profile({ email: 'anne.nouvelle@mairie.test' });
    bffSettings.on('PATCH', '/settings/profile', { body: saved });

    assert.deepEqual(await saveProfile({ email: 'anne.nouvelle@mairie.test', current_password: 'current-secret' }), saved);

    const [received] = bffSettings.calls('/settings/profile', 'PATCH');
    assert.deepEqual(received.body, { email: 'anne.nouvelle@mairie.test', current_password: 'current-secret' });
  });

  test('a refusal exposes the status, code and details of the ErrorResponse envelope without changing the message', async () => {
    const { BffRequestError } = requireSrc('lib/bff-client.ts');
    const details = [{ path: 'body.current_password', message: 'Required when email is changed' }, { message: 'Context only' }, { path: 'ignored' }, 'junk'];
    bffSettings.on('PATCH', '/settings/profile', { status: 400, body: { error: { code: 'BAD_REQUEST', message: 'Validation failed', details } }, outOfContract: true });

    const error = await saveProfile({ email: 'anne.nouvelle@mairie.test' }).catch((reason) => reason);
    assert.ok(error instanceof BffRequestError);
    assert.equal(error.name, 'BffRequestError');
    assert.equal(error.message, 'Validation failed');
    assert.equal(error.status, 400);
    assert.equal(error.code, 'BAD_REQUEST');
    assert.deepEqual(error.details, [{ path: 'body.current_password', message: 'Required when email is changed' }, { path: undefined, message: 'Context only' }]);

    bffSettings.on('PATCH', '/settings/profile', { status: 503, raw: 'down', contentType: 'text/plain', outOfContract: true });
    const unreadable = await saveProfile({ first_name: 'Anne' }).catch((reason) => reason);
    assert.ok(unreadable instanceof BffRequestError);
    assert.deepEqual([unreadable.status, unreadable.code, unreadable.details], [503, undefined, []]);
  });

  // Statuts d'erreur renvoyés par BFF_Settings (session invalide, corps refusé, Core indisponible ou non configuré).
  for (const [name, call, method, template, statuses] of [
    ['loadSettings', () => loadSettings(), 'GET', '/settings/bootstrap', [401, 502, 503]],
    ['saveProfile', () => saveProfile({ first_name: 'Anne' }), 'PATCH', '/settings/profile', [400, 401, 502, 503]],
  ]) {
    for (const status of statuses) {
      test(`${name} rejects with the BFF message on a ${status}`, async () => {
        bffSettings.on(method, template, bffError(status, `Refus ${status} du BFF.`));

        // A 401 is first renewed by the front itself (MAIR-1267); without a refresh cookie its renewal refuses.
        await assert.rejects(call(), { message: status === 401 ? 'La session n’a pas pu être renouvelée.' : `Refus ${status} du BFF.` });
        assert.equal(bffSettings.calls(template, method).length, 1);
      });
    }
  }

  test('an unreadable 5xx response uses an agent-readable fallback', async () => {
    bffSettings.on('PATCH', '/settings/profile', { status: 502, raw: 'Bad Gateway', contentType: 'text/plain', outOfContract: true });

    await assert.rejects(saveProfile({ first_name: 'Anne' }), { message: 'Le service est momentanément indisponible. Veuillez réessayer plus tard.' });
  });

  test('a blank 4xx business message uses an agent-readable fallback', async () => {
    bffSettings.on('PATCH', '/settings/profile', { status: 400, body: { error: { message: ' ' } }, outOfContract: true });

    await assert.rejects(saveProfile({ first_name: 'Anne' }), { message: 'La demande n’a pas pu aboutir. Veuillez réessayer.' });
  });

  test('a BFF that drops the connection becomes a controlled 502', async () => {
    bffSettings.on('GET', '/settings/bootstrap', { dropConnection: true });

    await assert.rejects(loadSettings(), { message: 'Le service est indisponible.' });
  });

  test('an unreachable BFF becomes a controlled 502 without any other network call', async () => {
    process.env.MAIRIE360_BFF_URL = unreachable;

    await assert.rejects(loadSettings(), { message: 'Le service est indisponible.' });
    assert.deepEqual(upstreamOrigins(), [new URL(unreachable).origin]);
    assert.equal(bffSettings.requests.length, 0);
  });

  test('BFF_MAIRIE360_BASE_URL is used when MAIRIE360_BFF_URL is not set', async () => {
    delete process.env.MAIRIE360_BFF_URL;
    process.env.BFF_MAIRIE360_BASE_URL = `${bffSettings.url}/`;
    bffSettings.on('GET', '/settings/bootstrap', { body: fixtures.bootstrap() });

    await loadSettings();
    assert.equal(bffSettings.requests.length, 1);
  });

  for (const [name, value] of [
    ['missing', undefined],
    ['empty', ''],
    ['malformed', 'not-a-url'],
    ['unsupported protocol', 'file:///tmp/bff'],
    ['embedded credentials', 'http://user:password@example.test'],
  ]) {
    test(`${name} BFF URL returns an uncached 503 without an upstream call`, async () => {
      if (value === undefined) delete process.env.MAIRIE360_BFF_URL;
      else process.env.MAIRIE360_BFF_URL = value;
      delete process.env.BFF_MAIRIE360_BASE_URL;

      const response = await browser('/settings/bootstrap');

      assert.equal(response.status, 503);
      assert.equal(response.headers.get('cache-control'), 'no-store');
      assert.deepEqual(await response.json(), { error: { message: 'Le service n’est pas configuré.' } });
      assert.deepEqual(front.upstreamCalls, []);
      assert.equal(bffSettings.requests.length, 0);
    });
  }
});

describe('same-origin proxy exposes exactly the published BFF_Settings contract', () => {
  // The contract of the single BFF also declares the operations of the other sections: this suite replays the
  // ones the settings section calls (`/settings/…` and the global search).
  for (const { method, template } of bffContract.operations().filter((operation) => /^\/(settings|search)(\/|$)/.test(operation.template))) {
    test(`${method} ${template} reaches the BFF unchanged`, async () => {
      const operation = fixtures.SETTINGS_OPERATIONS[`${method} ${template}`];
      assert.ok(operation, `ajouter ${method} ${template} à SETTINGS_OPERATIONS (tests/support/settings-fixtures.cjs)`);
      bffSettings.on(method, template, operation.reply);

      // A path parameter gets a concrete value (`path`); a 201 / 204 answer keeps its status and (empty) body.
      // A raw body (the profile photo) goes as bytes, everything else as JSON.
      const response = await browser(operation.path ?? template, operation.sendRaw
        ? { method, headers: { 'Content-Type': 'application/octet-stream' }, body: operation.sendRaw }
        : operation.send
          ? { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(operation.send) }
          : { method });

      assert.equal(response.status, operation.reply.status ?? 200);
      assert.equal(response.headers.get('cache-control'), 'no-store');
      if (operation.reply.raw !== undefined) {
        assert.equal(response.headers.get('content-type'), operation.reply.contentType);
        assert.deepEqual(Buffer.from(await response.arrayBuffer()), operation.reply.raw);
      } else if (operation.reply.body === undefined) assert.equal(await response.text(), '');
      else assert.deepEqual(await response.json(), operation.reply.body);
      assert.deepEqual(bffSettings.requests.map((received) => `${received.method} ${received.template}`), [`${method} ${template}`]);
      assert.deepEqual(bffSettings.requests[0].body, operation.send);
      if (operation.sendRaw) assert.deepEqual(bffSettings.requests[0].bytes, operation.sendRaw);
    });
  }

  test('HEAD is relayed for GET operations', async () => {
    bffSettings.on('GET', '/health', { body: { status: 'ok' } });

    const response = await browser('/health', { method: 'HEAD' });

    assert.equal(response.status, 200);
    assert.equal(await response.text(), '');
    assert.deepEqual(bffSettings.requests.map((received) => received.method), ['HEAD']);
  });

  test('undeclared BFF metadata documents never reach the backend', async () => {
    for (const document of ['/openapi.json', '/swagger.json']) {
      const response = await browser(document);
      assert.equal(response.status, 404);
    }
    assert.deepEqual(bffSettings.requests, []);
  });
  test('the 404 of a preference not yet supported by Core is relayed', async () => {
    // The dev package references the shared ErrorResponse model: no error status is documented per operation.
    bffSettings.on('PATCH', '/settings/notifications', { status: 404, body: fixtures.error('Route absente du contrat', 404), outOfContract: true });

    const response = await browser('/settings/notifications', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: '{"email":true}' });

    assert.equal(response.status, 404);
    assert.deepEqual(await response.json(), fixtures.error('Route absente du contrat', 404));
  });

  for (const [label, pathname, method, status] of [
    ['a path absent from the contract', '/settings/security', 'GET', 404],
    ['a Core API path', '/api/v1/user/me/', 'GET', 404],
    ['a deeper path than the contract', '/settings/bootstrap/extra', 'GET', 404],
    ['a method not declared for the path', '/settings/profile', 'GET', 405],
    ['a write on a read-only path', '/settings/bootstrap', 'DELETE', 405],
    ['a POST instead of PATCH', '/settings/profile', 'POST', 405],
    ['an encoded slash', '/settings%2Fbootstrap', 'GET', 400],
  ]) {
    test(`${label} (${method} ${pathname}) answers ${status} without any BFF call`, async () => {
      const response = await browser(pathname, { method });

      assert.equal(response.status, status);
      if (status === 405) assert.match(response.headers.get('allow'), /^[A-Z, ]+$/);
      assert.deepEqual(front.upstreamCalls, []);
    });
  }
});

describe('the front talks to a single BFF', () => {
  test('a whole page session (bootstrap, then profile save) only contacts BFF_Settings', async () => {
    bffSettings
      .on('GET', '/settings/bootstrap', { body: fixtures.bootstrap() })
      .on('PATCH', '/settings/profile', { body: fixtures.profile({ first_name: 'Anne' }) });

    const { profile } = await loadSettings();
    await saveProfile({ ...profile, first_name: 'Anne' });

    assert.deepEqual(upstreamOrigins(), [new URL(bffSettings.url).origin]);
    assert.deepEqual(front.upstreamCalls.map(({ route }) => route), ['app/[...path]/route.ts', 'app/[...path]/route.ts']);
  });


  test('MAIR-1267 explicit logout needs no Login configuration: the front owns its session', async () => {
    const previous = process.env.LOGIN_FRONT_URL;
    delete process.env.LOGIN_FRONT_URL;
    try {
      // Without a refresh cookie there is nothing to end at the authentication API: the cookies are expired and the
      // closure reported unconfirmed, without any upstream call.
      const response = await browser('/api/auth/logout', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
      assert.equal(response.status, 200);
      assert.equal((await response.json()).session_revoked, false);
      assert.deepEqual(front.upstreamCalls, []);
    } finally {
      if (previous === undefined) delete process.env.LOGIN_FRONT_URL; else process.env.LOGIN_FRONT_URL = previous;
    }
  });

  test('MAIR-1267 explicit logout with an unavailable single BFF configuration contacts no service', async () => {
    const saved = { MAIRIE360_BFF_URL: process.env.MAIRIE360_BFF_URL, BFF_MAIRIE360_BASE_URL: process.env.BFF_MAIRIE360_BASE_URL };
    delete process.env.MAIRIE360_BFF_URL;
    delete process.env.BFF_MAIRIE360_BASE_URL;
    try {
      const response = await browser('/api/auth/logout', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
      assert.equal(response.status, 503);
      assert.deepEqual(front.upstreamCalls, []);
    } finally {
      for (const [name, value] of Object.entries(saved)) if (value === undefined) delete process.env[name]; else process.env[name] = value;
    }
  });});

describe('network guard of the test harness', () => {
  test('a browser call to another origin is reported', async () => {
    await assert.rejects(browser(`${bffSettings.url}/settings/bootstrap`), TypeError);

    assert.deepEqual(front.violations, [`navigateur : GET ${bffSettings.url}/settings/bootstrap sort de l'origine du front`]);
    assert.equal(bffSettings.requests.length, 0);
    front.violations.length = 0;
  });

  test('a server call to a host that is not BFF_Settings is reported', async () => {
    process.env.MAIRIE360_BFF_URL = 'http://203.0.113.10:4008';

    await assert.rejects(loadSettings(), { message: 'Le service est indisponible.' });

    assert.equal(front.violations.length, 1);
    assert.match(front.violations[0], /ne vise pas BFF_Settings/);
    front.violations.length = 0;
  });
});
