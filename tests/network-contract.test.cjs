const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const composePolicy = require('./support/compose-policy.cjs');
const { test, describe } = require('node:test');
const ts = require('typescript');
const policy = require('./support/source-policy.cjs');
const { ROOT, SRC } = require('./support/load-ts.cjs');
const { ROUTES } = require('./support/front-app.cjs');
const { OpenApiContract } = require('./support/openapi-contract.ts');
const { loadOrvalContract, resolveOrvalPackage } = require('./support/orval-contract.ts');

// Static analysis of the sources. The single front consumes one BFF (the single BFF) and one contract: the
// published @mairie360/bff-mairie360-openapi package in an exact version, of which contracts/openapi.json is the rebuild:
// - browser → front: the generated functions of the package (`bffMairie360.<operation>`) are the only calls, with no hand-written path;
// - server → BFF: the only data route handler is the catch-all proxy, which only forwards to the single BFF;
// - `fetch` is only called by these entry points, and no other network API is used.
// The mock-server tests (tests/bff.mock-servers.test.cjs) check the same scope at run time.

const dashboardContract = OpenApiContract.load(path.join(ROOT, 'contracts', 'openapi.json'));
const CONTRACT_PACKAGE = '@mairie360/bff-mairie360-openapi';
// Raw `fetch` outside the lib session transport: the projects section's explicit sign-out (POST to the local
// /api/auth/logout) and its relay of Login's `/me`, both carried over from the projects front.
// The calendar section does the same for its sign-out, and reads the session identity on the local /api/user/me;
// the messaging section for its sign-out.
// The shell's sign-out (MAIR-1267) calls the front's own session route, like the sign-out of each section.
const FETCH_OWNERS = ['lib/logout.ts',
  // The transfers with the object storage (course files, files of the messages): the PUT and the GET of the
  // presigned URLs the BFF signed, without the session cookie (the CSP only opens connect-src to
  // ELEARNING_STORAGE_ORIGIN).
  'lib/object-storage.ts',
  'modules/administration/lib/auth-session.ts', 'modules/administration/lib/logout.ts', 'modules/calendar/lib/auth-session.ts', 'modules/calendar/lib/logout.ts', 'modules/elearning/lib/auth-session.ts',
  'modules/messages/lib/logout.ts', 'modules/projects/lib/auth-token.ts',
  // The settings section: its sign-out.
  'modules/settings/lib/logout.ts'];
// axios only carries the generated operations: the shared client, and the projects section's own client and
// server-side first read (same generated client, their own transport).
// The messaging WebSocket client is the only socket: it opens the contract's `GET /ws` on this origin.
// Each socket client and the generated URL of its contract operation (MAIR-1399: the bell's stream).
const SOCKET_URLS = { 'modules/messages/lib/message-socket.ts': 'getGetWsUrl', 'lib/notifications/notification-socket.ts': 'getGetNotificationsWsUrl' };
const SOCKET_OWNERS = Object.keys(SOCKET_URLS);
const AXIOS_OWNERS = ['lib/bff-client.ts', 'modules/administration/lib/bff-client.ts', 'modules/calendar/lib/bff-client.ts', 'modules/calendar/lib/server-calendar-page.ts', 'modules/elearning/lib/bff-client.ts', 'modules/messages/lib/bff-client.ts', 'modules/messages/lib/server-messaging-page.ts', 'modules/projects/lib/bffProjectClient.ts', 'modules/projects/lib/server-projects-page.ts', 'modules/settings/lib/bff-client.ts'];
// `/me` here is the path of the Login front's relay, not a path of this front's proxy.
// `lib/session-routes.ts` names the two session operations it forwards under their former /api addresses.
// The settings relay reads Login's `/me` too, and `preferences.ts` lists the home page values Core stores
// (`/dashboard`, `/projects`…): values of a preference, never requested.
const FOREIGN_PATH_LITERALS = ['lib/session-routes.ts', 'modules/settings/components/SettingsPage/components/PreferencesPanel/preferences.ts'];

function sourceFiles(dir = SRC) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(file);
    return /\.tsx?$/.test(entry.name) && !entry.name.endsWith('.d.ts') ? [file] : [];
  });
}

const sources = sourceFiles().map((file) => ({
  file: path.relative(SRC, file).split(path.sep).join('/'),
  ast: ts.createSourceFile(file, fs.readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true, file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS),
}));

function calls(ast, name) {
  const found = [];
  const visit = (node) => {
    if (ts.isCallExpression(node)) {
      const callee = node.expression;
      const calleeName = ts.isIdentifier(callee) ? callee.text : ts.isPropertyAccessExpression(callee) ? callee.name.text : undefined;
      if (calleeName === name) found.push(node);
    }
    ts.forEachChild(node, visit);
  };
  visit(ast);
  return found;
}

function literal(node) {
  return node && (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) ? node.text : undefined;
}

function where(ast, node) {
  const { line } = ast.getLineAndCharacterOfPosition(node.getStart());
  return `${path.relative(SRC, ast.fileName)}:${line + 1}`;
}

/** Méthode HTTP d'un appel `requestBff(path, { method })` : GET par défaut, littérale sinon. */
function requestMethod(init) {
  if (!init) return 'GET';
  if (!ts.isObjectLiteralExpression(init)) return undefined;
  const property = init.properties.find((candidate) => ts.isPropertyAssignment(candidate) && policy.propertyName(candidate.name) === 'method');
  if (!property) return init.properties.some(ts.isSpreadAssignment) ? undefined : 'GET';
  return literal(property.initializer)?.toUpperCase();
}

// First segment of every contract path (`dashboard`, `projects`, `me`…): none may be written by hand in the sources.
const CONTRACT_ROOTS = new Set(Object.keys(dashboardContract.document.paths).map((template) => template.split('/')[1]));
const GENERATED = fs.readFileSync(path.join(ROOT, 'node_modules', CONTRACT_PACKAGE, 'endpoints', 'bffMairie360.ts'), 'utf8');
const GENERATED_OPERATIONS = new Set([...GENERATED.matchAll(/^const (\w+) = \(/gm)].map(([, name]) => name));
const browserCalls = sources.flatMap(({ file, ast }) => (file === 'lib/bff-client.ts' ? [] : policy.nodes(ast, (node) => ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression) && node.expression.expression.getText() === 'bffMairie360').map((node) => ({ file, ast, node }))));

describe('every network call of the front targets an operation of an OpenAPI contract', () => {
  test('the page actually loads its data through the generated client', () => {
    assert.ok(browserCalls.length > 0, 'no bffMairie360 call found: the test would verify nothing');
  });

  test('the access-only server relay performs only the published bootstrap read', () => {
    assert.deepEqual(browserCalls.filter(entry => entry.file === 'modules/dashboard/lib/server-dashboard.ts')
      .map(entry => entry.node.expression.name.text), ['getDashboardBootstrap']);
  });

  test('MAIR-1235 the shared shell reads its account with the one published session read', () => {
    assert.deepEqual(browserCalls.filter(entry => entry.file === 'lib/server-session.ts')
      .map(entry => entry.node.expression.name.text), ['getMe']);
  });

  test('every called operation exists in the generated client and no path literal is written outside it', () => {
    assert.deepEqual(browserCalls.filter(({ node }) => !GENERATED_OPERATIONS.has(node.expression.name.text)).map(({ ast, node }) => where(ast, node)), []);
    const literals = sources.filter(({ file }) => !['lib/bff-client.ts', 'lib/bff-proxy.ts', 'middleware.ts', ...FOREIGN_PATH_LITERALS].includes(file) && !/\.test\.(tsx?|jsx?)$/.test(file))
      .flatMap(({ file, ast }) => policy.nodes(ast, (node) => ts.isStringLiteralLike(node) && CONTRACT_ROOTS.has(/^\/([^/?#]+)/.exec(node.text)?.[1])).map((node) => `${file}: ${node.text}`));
    assert.deepEqual(literals, []);
    // `requestBff` is the transport of a generated client: only the files that build one call it.
    assert.deepEqual(sources.filter(({ file, ast }) => calls(ast, 'requestBff').length > 0 && !AXIOS_OWNERS.includes(file)).map(({ file }) => file), []);
  });

  test('the shared session transport owns raw fetch', () => {
    const owners = sources.filter(({ ast }) => calls(ast, 'fetch').length > 0).map(({ file }) => file).sort();
    assert.deepEqual(owners, FETCH_OWNERS);
  });

  test('no other network API is used', () => {
    // axios only carries the generated operations through the fetch of the BFF client.
    const problems = sources.flatMap(({ file, ast }) => policy.networkReferences(ast).filter(api => !AXIOS_OWNERS.includes(file) || !/axios/.test(api))
      .filter(api => !(SOCKET_OWNERS.includes(file) && api === 'WebSocket')).map(api => `${file} : ${api}`));
    assert.deepEqual(problems, []);
    // The socket address is the generated URL of the contract operation, never a hand-written path.
    for (const [file, getter] of Object.entries(SOCKET_URLS)) {
      const socket = sources.find((source) => source.file === file);
      assert.ok(socket, file);
      assert.equal(calls(socket.ast, getter).length, 1, file);
    }
  });

  test('the client only builds same-origin requests', () => {
    const client = sources.find(({ file }) => file === 'lib/bff-client.ts');
    assert.ok(policy.imports(client.ast).includes('@mairie360/lib-components/browser'));
    const [call] = calls(client.ast, 'sessionFetch');
    assert.ok(policy.parameterReference(call.arguments[0]));
    assert.ok(ts.isObjectLiteralExpression(call.arguments[1]));
    const credentials = call.arguments[1].properties.find(node => ts.isPropertyAssignment(node) && policy.propertyName(node.name) === 'credentials');
    assert.ok(credentials && ts.isStringLiteralLike(credentials.initializer));
    assert.equal(credentials.initializer.text, 'same-origin');
  });
});

describe('coverage scope', () => {
  // La couverture de node:test ne compte que les fichiers chargés : chaque module TypeScript de src est
  // donc chargé ici (les composants .tsx, rendus par Next.js, restent hors périmètre).
  test('every TypeScript module of src loads outside Next.js', t => {
    const Module = require('node:module');
    const originalLoad = Module._load;
    // Next owns the compile-time server-only marker; the real module is still loaded.
    Module._load = function(request, ...rest) {
      return request === 'server-only' ? {} : originalLoad.call(this, request, ...rest);
    };
    t.after(() => { Module._load = originalLoad; });
    const modules = sources.filter(({ file }) => file.endsWith('.ts'));
    assert.ok(modules.length > 0);
    for (const { file } of modules) assert.doesNotThrow(() => require(path.join(SRC, file)), file);
  });
});

describe('the proxy exposes exactly the contract', () => {
  const catchAll = ROUTES.find(({ segments }) => segments.join('/') === '[...path]');
  const exported = new Set(Object.keys(require(catchAll.file)));

  test('every operation of contracts/openapi.json is reachable through the catch-all route', () => {
    const unreachable = Object.entries(dashboardContract.document.paths).flatMap(([template, operations]) =>
      Object.keys(operations).map((method) => method.toUpperCase()).filter((method) => !exported.has(method)).map((method) => `${method} ${template}`));
    assert.deepEqual(unreachable, []);
  });

  test('no static route shadows a contract path', () => {
    const shadowed = ROUTES.filter(({ segments }) => !segments.some((segment) => segment.startsWith('[')))
      .map(({ segments }) => `/${segments.join('/')}`)
      .filter((pathname) => ['get', 'post', 'put', 'patch', 'delete'].some((method) => dashboardContract.match(method, pathname)));
    assert.deepEqual(shadowed, []);
  });

  test('MAIR-1235 the contract snapshot is the contract of the single BFF, with its seven modules', () => {
    assert.equal(dashboardContract.title, 'bff_mairie360');
    const paths = Object.keys(dashboardContract.document.paths);
    for (const expected of ['/health', '/check_apis', '/me', '/search', '/dashboard/bootstrap', '/projects-page', '/calendar/bootstrap', '/messaging/bootstrap', '/elearning/catalog', '/settings/bootstrap', '/admin/users']) {
      assert.ok(paths.includes(expected), `${expected} is declared`);
    }
    // The single BFF serves no sign-in route (the Login front signs in on the auth service), only the renewal and
    // the end of the session this front owns (MAIR-1267), both POST.
    // The session operations the front's server calls itself (renewal, end, and the Login handoff of MAIR-1287).
    assert.deepEqual(paths.filter((template) => template.startsWith('/auth')).sort(), ['/auth/exchange', '/auth/logout', '/auth/refresh']);
    assert.deepEqual(['/auth/refresh', '/auth/logout', '/auth/exchange'].map((template) => Object.keys(dashboardContract.document.paths[template])), [['post'], ['post'], ['post']]);
  });

  test('MAIR-1235 no page route of a section shadows a contract path', () => {
    const { SECTIONS } = require(path.join(SRC, 'lib', 'sections.ts'));
    assert.deepEqual(SECTIONS.map(({ route }) => route), ['/', '/projets', '/calendrier', '/messagerie', '/e-learning', '/parametres', '/administration']);
    const shadowed = SECTIONS.filter(({ route }) => route !== '/' && (CONTRACT_ROOTS.has(route.slice(1))
      || ['get', 'post', 'put', 'patch', 'delete'].some((method) => dashboardContract.match(method, route))));
    assert.deepEqual(shadowed.map(({ route }) => route), []);
  });
});

describe('MAIR-1230 global search of the shared header', () => {
  test('MAIR-1230 the contract declares GET /search with the query the lib source sends', () => {
    const operation = dashboardContract.document.paths['/search'];
    assert.deepEqual(Object.keys(operation), ['get']);
    assert.deepEqual(operation.get.parameters.map(({ name, in: where, required }) => `${where} ${name}${required ? '' : '?'}`), ['query q', 'query limit?']);
  });

  test('MAIR-1230 the page hands the lib BFF source to the shell, on its default same-origin /search path', () => {
    const page = sources.find(({ file }) => file === 'components/AppFrame/AppFrame.tsx');
    const created = calls(page.ast, 'createBffSearchSource');
    assert.equal(created.length, 1);
    assert.equal(created[0].arguments.length, 0, 'the default source calls the proxied /search of this front');
    assert.match(page.ast.text, /searchSource=\{frameSearchSource\}/);
    // The lib owns the request: no front file writes the /search path by hand.
    const literals = sources.filter(({ file }) => !/\.test\.tsx?$/.test(file)).flatMap(({ file, ast }) => policy.nodes(ast, (node) => ts.isStringLiteralLike(node) && /^\/search\b/.test(node.text)).map(() => file));
    assert.deepEqual(literals, []);
  });
});

describe('one front, one BFF, one OpenAPI contract', () => {
  test('contracts/ holds a single OpenAPI contract and its paths', () => {
    assert.deepEqual(fs.readdirSync(path.join(ROOT, 'contracts')).sort(), ['contract-paths.json', 'openapi.json']);
  });

  test('MAIR-1307 MAIR-1341 the contract-gated proxy, the session entry points, the CSP report receiver and the probe route are the only route handlers', () => {
    assert.deepEqual(ROUTES.map(({ segments }) => `/${segments.join('/')}`).sort(), ['/[...path]', '/api/auth/current-user', '/api/auth/handoff', '/api/auth/logout', '/api/auth/me', '/api/auth/refresh', '/api/auth/resume', '/api/auth/role', '/api/auth/session', '/api/csp-report', '/api/health', '/api/user/me']);
  });

  test('requests are only forwarded to the the single BFF URL', () => {
    const forwards = sources.flatMap(({ file, ast }) => calls(ast, 'forwardToBff').map(node => ({ file, baseUrl: node.arguments[1] })));
    assert.deepEqual(forwards.map(row => row.file), ['lib/bff-proxy.ts', 'lib/server-bff.ts', 'lib/session-routes.ts', 'lib/session-routes.ts', 'lib/session-routes.ts', 'modules/administration/lib/initial-administration.ts', 'modules/elearning/lib/initial-catalog.ts', 'modules/settings/lib/server-settings.ts']);
    assert.ok(forwards.every(row => policy.configuredUrl(row.baseUrl)));
    const bffVariables = [...new Set(sources.flatMap(({ ast }) => policy.envNames(ast).filter(name => name?.includes('BFF'))))].sort();
    assert.deepEqual(bffVariables, ['BFF_MAIRIE360_BASE_URL', 'MAIRIE360_BFF_URL']);
  });

  test('the only OpenAPI package is the published the single BFF contract, pinned to an accepted exact version', async () => {
    const { isAcceptedContractVersion } = await import('../scripts/contract-version.mjs');
    const { dependencies = {}, devDependencies = {} } = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
    const all = { ...dependencies, ...devDependencies };
    assert.deepEqual(Object.keys(all).filter((name) => /openapi/i.test(name)), [CONTRACT_PACKAGE]);
    // Release X.Y.Z, or 0.0.0-dev.<sha40> / 0.0.0-staging.<sha40> / 0.0.0-dev-<sha7> of a single BFF main commit (scripts/contract-version.mjs).
    assert.ok(isAcceptedContractVersion(all[CONTRACT_PACKAGE]), 'exact published version expected (X.Y.Z, 0.0.0-dev.<sha> or 0.0.0-staging.<sha>), no range');
    assert.equal(resolveOrvalPackage(CONTRACT_PACKAGE).version, all[CONTRACT_PACKAGE]);
  });

  test('MAIR-998 the security, performance and accessibility stacks run the single BFF on the moving tag of the stage', () => {
    for (const stack of ['docker-compose-security.yml', 'docker-compose-performance.yml', 'docker-compose-accessibility.yml']) {
      const images = composePolicy.bffImageRefs(composePolicy.compose(stack)).filter(image => image.startsWith('ghcr.io/mairie360/bff-mairie360:')).map(image => image.slice(image.indexOf(':') + 1));
      assert.deepEqual(images, ['${UPSTREAM_TAG:-dev}'], stack);
    }
  });

  test('the contract version policy accepts releases, dev and staging packages', async () => {
    const { isAcceptedContractVersion } = await import('../scripts/contract-version.mjs');
    assert.equal(isAcceptedContractVersion('0.0.0-staging.bccf2c39bac5e676c872b2089120d0e3b21ee617'), true);
    // MAIR-1267: the single BFF (Rust) publishes its contract in the format of the APIs, dash and short sha.
    assert.equal(isAcceptedContractVersion('0.0.0-dev-8abf149'), true);
    assert.equal(isAcceptedContractVersion('0.0.0-staging-8abf149'), true);
    assert.equal(isAcceptedContractVersion('2.0.0-dev.31'), true);
    assert.equal(isAcceptedContractVersion('2.0.0-rc.31'), true);
    for (const rejected of ['^1.1.0', '1.1', '0.0.0-staging.bccf2c3', '0.0.0-dev.bccf2c3', '0.0.0-dev-8abf14', '0.0.0-dev-8abf1499bd0084a5afffcdf1c9ec6fc5dccecae5', '0.0.0-dev-8ABF149', '2.0.0-dev', '2.0.0-dev.x', '2.0.0-beta.1', '2.0.0-dev.31-1', 'latest']) {
      assert.equal(isAcceptedContractVersion(rejected), false, rejected);
    }
  });

  test('MAIR-1244 the contract version policy accepts the preview of a BFF pull request', async () => {
    const { isAcceptedContractVersion } = await import('../scripts/contract-version.mjs');
    assert.equal(isAcceptedContractVersion('0.0.0-pr-42-8abf149'), true);
    for (const rejected of ['0.0.0-pr-0-8abf149', '0.0.0-pr-42-8abf14', '0.0.0-pr-42-8ABF149', '0.0.0-pr-42.8abf149', '0.0.0-pr-x-8abf149', '^0.0.0-pr-42-8abf149', 'pr']) {
      assert.equal(isAcceptedContractVersion(rejected), false, rejected);
    }
  });

  test('response types come from the published package, not from a local copy', () => {
    assert.equal(fs.existsSync(path.join(SRC, 'contracts')), false);
    const contractImports = sources.filter(({ file }) => !/\.test\.(tsx?|jsx?)$/.test(file)).flatMap(({ file, ast }) => ast.statements.filter(ts.isImportDeclaration)
      .map((statement) => statement.moduleSpecifier.text).filter((specifier) => /openapi/i.test(specifier)).map((specifier) => ({ file, specifier })));
    assert.ok(contractImports.length > 0);
    // Types and operations come from the one published package; nothing at run time reads the full rebuilt snapshot.
    assert.deepEqual(contractImports.filter(({ specifier }) => specifier.endsWith('contracts/openapi.json')), []);
    // Only the proxy and the guard read its paths (contracts/contract-paths.json).
    const pathReaders = sources.filter(({ file }) => !/\.test\.(tsx?|jsx?)$/.test(file)).flatMap(({ file, ast }) => ast.statements.filter(ts.isImportDeclaration)
      .filter((statement) => statement.moduleSpecifier.text.endsWith('contracts/contract-paths.json')).map(() => file)).sort();
    assert.deepEqual(pathReaders, ['lib/bff-proxy.ts', 'middleware.ts']);
    const others = contractImports.filter(({ specifier }) => !specifier.endsWith('contracts/openapi.json'));
    assert.deepEqual(others.filter(({ specifier }) => ![`${CONTRACT_PACKAGE}/endpoints/bffMairie360`, `${CONTRACT_PACKAGE}/model`].includes(specifier)).map(({ file, specifier }) => `${file} ${specifier}`), []);
  });

  test('contracts/openapi.json is the reconstruction of the installed published package', () => {
    const published = loadOrvalContract(CONTRACT_PACKAGE).document;
    const { version } = resolveOrvalPackage(CONTRACT_PACKAGE);
    assert.deepEqual(dashboardContract.document, { openapi: '3.1.0', info: { title: published.info.title, version }, paths: published.paths, components: published.components });
  });
});
