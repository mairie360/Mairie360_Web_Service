const assert = require('node:assert/strict');
const path = require('node:path');
const { test, describe, before, after, beforeEach, afterEach } = require('node:test');
const { ROOT } = require('./support/load-ts.cjs');
const { FrontApp } = require('./support/front-app.cjs');
const { bootstrapResponse } = require('./support/fixtures.cjs');
const { ContractMockServer, unreachableUrl } = require('./support/contract-mock-server.ts');
const { OpenApiContract } = require('./support/openapi-contract.ts');
const { requestBff } = require('../src/lib/bff-client.ts');
const { toDashboardModuleData } = require('../src/modules/dashboard/lib/dashboard-view.ts');
const { setBrowserFrontUrls } = require('../src/lib/front-urls.ts');

// Parcours complet d'un appel du front : fetch same-origin du navigateur (src/lib/bff-client.ts) → route
// handler Next.js → BFF_Dashboard simulé par un vrai serveur HTTP local, piloté par contracts/openapi.json :
// ce fichier est reconstruit du paquet publié @mairie360/bff-mairie360-openapi (version X.X.X épinglée) et
// sert aussi de liste blanche au proxy. Le mock rejette les routes, méthodes et paramètres absents du contrat
// et valide les réponses de succès ; BFF_Dashboard est le seul service joignable, tout appel vers une autre
// origine fait échouer le test. Orval ne type que les succès : les erreurs simulées sont `outOfContract`.

const dashboardBff = new ContractMockServer('DASHBOARD_BFF', OpenApiContract.load(path.join(ROOT, 'contracts', 'openapi.json')));
const mocks = [dashboardBff];
const front = new FrontApp();
const TOKEN = 'contract-session-token';

before(async () => {
  await Promise.all(mocks.map((mock) => mock.start()));
  process.env.MAIRIE360_BFF_URL = dashboardBff.url;
  mocks.forEach((mock) => front.allow(mock.url));
  front.install();
});
after(async () => {
  front.uninstall();
  await Promise.all(mocks.map((mock) => mock.stop()));
});
beforeEach(() => {
  mocks.forEach((mock) => mock.reset());
  front.reset();
  front.cookies.accessToken = TOKEN;
});
afterEach(() => {
  assert.deepEqual([...front.violations, ...mocks.flatMap((mock) => mock.violations)], []);
});

const upstreamCalls = () => mocks.flatMap((mock) => mock.requests.map((call) => `${mock.service} ${call.method} ${call.template}`));
const rejection = (promise) => promise.then(() => assert.fail('la requête aurait dû échouer'), (error) => error.message);

describe('page data: /dashboard/bootstrap through the contract-gated proxy', () => {
  test('a browser401 from the real proxy delegates once to Login without a second BFF', async (t) => {
    const destinations=[];
    global.window={location:{href:'https://dashboard.test.example/',replace:href=>destinations.push(href)}};
    t.after(()=>{delete global.window;});
    setBrowserFrontUrls({LOGIN_FRONT_URL:'https://login.test.example/'});
    dashboardBff.on('get','/dashboard/bootstrap',{status:401,body:{error:{message:'Session refusée'}},outOfContract:true});
    // MAIR-1267: the front's own renewal refuses a session without a refresh cookie, and the page returns to Login.
    assert.equal(await rejection(requestBff('/dashboard/bootstrap')),'La session n’a pas pu être renouvelée.');
    assert.equal(await rejection(requestBff('/dashboard/bootstrap')),'La session n’a pas pu être renouvelée.');
    assert.deepEqual(destinations,['https://login.test.example/?redirect=https%3A%2F%2Fdashboard.test.example%2F']);
    assert.deepEqual(upstreamCalls(),['DASHBOARD_BFF GET /dashboard/bootstrap','DASHBOARD_BFF GET /dashboard/bootstrap']);
    assert.deepEqual(front.calls.filter(call=>call.side==='browser').map(call=>`${call.method} ${call.url.pathname}`), ['GET /dashboard/bootstrap','POST /api/auth/refresh','GET /dashboard/bootstrap','POST /api/auth/refresh']);
  });

  test('returns the BFF payload and only reaches the declared operation with the session token', async () => {
    dashboardBff.on('get', '/dashboard/bootstrap', { body: bootstrapResponse() });

    const data = await requestBff('/dashboard/bootstrap');

    assert.deepEqual(data, bootstrapResponse());
    assert.deepEqual(upstreamCalls(), ['DASHBOARD_BFF GET /dashboard/bootstrap']);
    const [call] = dashboardBff.requests;
    assert.equal(call.headers.authorization, `Bearer ${TOKEN}`);
    assert.equal(call.headers.cookie, undefined);
    assert.equal(call.headers.accept, 'application/json');
    assert.deepEqual(call.undeclaredQuery, []);
    assert.deepEqual(front.calls.map(({ side, method, url }) => `${side} ${method} ${url.origin === front.origin ? '' : 'bff'}${url.pathname}`), [
      'browser GET /dashboard/bootstrap',
      'server GET bff/dashboard/bootstrap',
    ]);
    // La page consomme la réponse contractuelle sans erreur de mapping.
    assert.equal(toDashboardModuleData(data).projects.length, 2);
  });

  test('ignores a browser Authorization header in favor of the HttpOnly cookie', async () => {
    dashboardBff.on('get', '/dashboard/bootstrap', { body: bootstrapResponse() });
    await requestBff('/dashboard/bootstrap', { headers: { Authorization: 'Bearer explicit' } });
    assert.equal(dashboardBff.requests[0].headers.authorization, `Bearer ${TOKEN}`);
  });

  test('forwards no Authorization header without a session cookie', async () => {
    delete front.cookies.accessToken;
    dashboardBff.on('get', '/dashboard/bootstrap', { status: 401, body: { error: { message: 'Session invalide.' } }, outOfContract: true });
    assert.equal(await rejection(requestBff('/dashboard/bootstrap')), 'La session n’a pas pu être renouvelée.');
    assert.equal(dashboardBff.requests[0].headers.authorization, undefined);
  });

  for (const [status, message] of [
    // A 401 is first renewed by the front: the page shows the answer of its renewal (no refresh cookie here).
    [401, 'La session n’a pas pu être renouvelée.'], [502, 'Le service USER_BFF est indisponible.'], [503, 'Le service USER_BFF n’est pas configuré.'],
  ]) {
    test(`surfaces the ${status} error message of the BFF`, async () => {
      dashboardBff.on('get', '/dashboard/bootstrap', { status, body: { error: { message: status === 401 ? 'Votre session a expiré.' : message } }, outOfContract: true });
      assert.equal(await rejection(requestBff('/dashboard/bootstrap')), message);
    });
  }

  test('reads a flat { message } error body and uses an agent-readable fallback without JSON', async () => {
    dashboardBff.on('get', '/dashboard/bootstrap', { status: 401, body: { message: 'Jeton expiré' }, outOfContract: true });
    assert.equal(await rejection(requestBff('/dashboard/bootstrap')), 'La session n’a pas pu être renouvelée.');
    dashboardBff.on('get', '/dashboard/bootstrap', { status: 503, raw: 'upstream down', contentType: 'text/plain', outOfContract: true });
    assert.equal(await rejection(requestBff('/dashboard/bootstrap')), 'Le service est momentanément indisponible. Veuillez réessayer plus tard.');
  });

  test('uses an agent-readable fallback for a blank 4xx business message', async () => {
    dashboardBff.on('get', '/dashboard/bootstrap', { status: 400, body: { error: { message: ' ' } }, outOfContract: true });
    assert.equal(await rejection(requestBff('/dashboard/bootstrap')), 'La demande n’a pas pu aboutir. Veuillez réessayer.');
  });

  test('flags a BFF response that breaks the contract', async () => {
    const { sources: _sources, ...invalid } = bootstrapResponse();
    dashboardBff.on('get', '/dashboard/bootstrap', { body: invalid });
    await requestBff('/dashboard/bootstrap');
    assert.deepEqual(dashboardBff.violations, ['[DASHBOARD_BFF] réponse 200 GET /dashboard/bootstrap $.sources: propriété requise manquante']);
    dashboardBff.violations.length = 0;
  });

  test('reports an unreachable BFF as a controlled 502', async () => {
    const offline = await unreachableUrl();
    front.allow(offline);
    process.env.MAIRIE360_BFF_URL = offline;
    try {
      assert.equal(await rejection(requestBff('/dashboard/bootstrap')), 'Le service est indisponible.');
    } finally {
      process.env.MAIRIE360_BFF_URL = dashboardBff.url;
    }
  });
});

describe('connectivity operations declared in the contract', () => {
  // /check_apis is typed since the dev contract (CheckApisResponse: status + one entry per aggregated BFF).
  const bodies = { '/health': { status: 'ok' }, '/check_apis': { status: 'OK', core_api: 'Connected', project_api: 'Connected', calendar_api: 'Connected', message_api: 'Connected', elearning_api: 'Connected', auth_api: 'Connected' } };
  for (const operation of ['/health', '/check_apis']) {
    test(`GET ${operation} is forwarded`, async () => {
      dashboardBff.on('get', operation, { status: 200, body: bodies[operation] });
      const response = await front.browserFetch(operation);
      assert.equal(response.status, 200);
      assert.equal(response.headers.get('cache-control'), 'no-store');
      assert.deepEqual(upstreamCalls(), [`DASHBOARD_BFF GET ${operation}`]);
    });
  }
});

describe('requests outside the contract never leave the front', () => {
  const cases = [
    ['unknown path', '/documents', {}, 404, 'Route inconnue.'],
    // MAIR-1235: the page routes of the sections are no data paths of the contract.
    ['section route used as a data path', '/projets/7', {}, 404, 'Route inconnue.'],
    ['path deeper than a declared operation', '/dashboard/bootstrap/extra', {}, 404, 'Route inconnue.'],
    ['undeclared method', '/dashboard/bootstrap', { method: 'POST', body: '{}' }, 405, 'Méthode non autorisée.'],
    ['encoded slash smuggled into a segment', '/dashboard%2Fbootstrap', {}, 400, 'Chemin invalide.'],
  ];
  for (const [name, pathname, init, status, message] of cases) {
    test(`${name} (${init.method ?? 'GET'} ${pathname}) → ${status}`, async () => {
      const response = await front.browserFetch(pathname, init);
      assert.equal(response.status, status);
      assert.deepEqual(await response.json(), { error: { message } });
      if (status === 405) assert.equal(response.headers.get('allow'), 'GET, HEAD');
      assert.deepEqual(front.calls.filter(({ side }) => side === 'server'), []);
      assert.deepEqual(upstreamCalls(), []);
    });
  }

  test('a call to an undeclared origin is refused and reported', async () => {
    await assert.rejects(fetch('https://tracker.example/collect'), /n'est pas un service déclaré/);
    assert.deepEqual(front.violations, ['appel réseau vers une origine non autorisée : GET https://tracker.example/collect']);
    front.violations.length = 0;
  });

  test('undeclared metadata never reaches the BFF', async () => {
    for (const document of ['/openapi.json', '/swagger.json']) {
      for (const method of ['GET', 'DELETE']) assert.equal((await front.browserFetch(document, { method })).status, 404);
    }
    assert.deepEqual(front.calls.filter(({ side }) => side === 'server'), []);
    assert.deepEqual(upstreamCalls(), []);
  });
});

describe('mair_1176 welcome tour: PUT /dashboard/onboarding through the contract-gated proxy', () => {
  test('mair_1176 the generated operation reaches the declared PUT with the session token and resolves on 204', async () => {
    const { bffMairie360 } = require('../src/lib/bff-client.ts');
    dashboardBff.on('put', '/dashboard/onboarding', { status: 204 });

    await bffMairie360.putDashboardOnboarding();

    assert.deepEqual(upstreamCalls(), ['DASHBOARD_BFF PUT /dashboard/onboarding']);
    const [call] = dashboardBff.requests;
    assert.equal(call.headers.authorization, `Bearer ${TOKEN}`);
    assert.equal(call.headers.cookie, undefined);
    assert.deepEqual(front.calls.map(({ side, method, url }) => `${side} ${method} ${url.origin === front.origin ? '' : 'bff'}${url.pathname}`), [
      'browser PUT /dashboard/onboarding',
      'server PUT bff/dashboard/onboarding',
    ]);
  });

  test('mair_1176 a BFF failure surfaces its message to the caller', async () => {
    const { bffMairie360 } = require('../src/lib/bff-client.ts');
    dashboardBff.on('put', '/dashboard/onboarding', { status: 502, body: { error: { message: 'The CORE_API service is unavailable.' } }, outOfContract: true });

    assert.equal(await rejection(bffMairie360.putDashboardOnboarding()), 'The CORE_API service is unavailable.');
  });
});

describe('MAIR-1230 global search: GET /search through the contract-gated proxy', () => {
  const searchAnswer = {
    groups: [{ module: 'projects', items: [{ kind: 'task', id: 9, title: 'Voter le budget', excerpt: null, parent_id: 7, updated_at: '2026-11-20T09:00:00Z' }] }],
    unavailable: ['calendar'],
  };
  const searchSource = () => require('../src/components/AppFrame/AppFrame.tsx').frameSearchSource;

  test('MAIR-1230 the header search source reaches the declared GET /search with the session and parses the answer', async () => {
    dashboardBff.on('get', '/search', { body: searchAnswer });

    const result = await searchSource()('  budget ', new AbortController().signal);

    assert.deepEqual(result, searchAnswer);
    assert.deepEqual(upstreamCalls(), ['DASHBOARD_BFF GET /search']);
    const [call] = dashboardBff.requests;
    assert.equal(call.headers.authorization, `Bearer ${TOKEN}`);
    assert.equal(call.headers.cookie, undefined);
    assert.deepEqual(front.calls.map(({ side, method, url }) => `${side} ${method} ${url.origin === front.origin ? '' : 'bff'}${url.pathname}${url.search}`), [
      'browser GET /search?q=budget',
      'server GET bff/search?q=budget',
    ]);
  });

  test('MAIR-1230 a BFF error rejects the search, so the header shows it as unavailable', async () => {
    dashboardBff.on('get', '/search', { status: 502, body: { error: { message: 'The PROJECT_API service is unavailable.' } }, outOfContract: true });

    await assert.rejects(searchSource()('budget', new AbortController().signal), /Search failed with status 502/);
  });

  test('MAIR-1230 the proxy only forwards the declared GET: other methods are refused before the BFF', async () => {
    const response = await front.browserFetch('/search?q=budget', { method: 'POST', body: '{}' });
    assert.equal(response.status, 405);
    assert.match(response.headers.get('allow') ?? '', /GET/);
    assert.deepEqual(upstreamCalls(), []);
  });
});
