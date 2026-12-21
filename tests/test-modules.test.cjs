// MAIR-1406: the staging promotion of mairie360/CICD runs the ZAP and k6 gates as one matrix job per module of
// `scripts/test-modules.sh <zap|k6>`, with TEST_MODULES=<module> handed to security_test.sh / performance_test.sh.
// These tests pin that contract without docker: the module list (format, one module per section of
// src/lib/sections.ts), the TEST_MODULES selection of both scripts, and the union of the module passes, which must
// scan / load everything the single pass over the whole front does.
require('./support/load-ts.cjs');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const { readFileSync, readdirSync, statSync } = require('node:fs');
const { join, relative, sep } = require('node:path');
const { test } = require('node:test');

const ROOT = join(__dirname, '..');
const LIB = join(ROOT, 'scripts', 'test-modules-lib.sh');
const read = (file) => readFileSync(join(ROOT, file), 'utf8');

/** Runs a bash snippet with the helper sourced, from the repo root. */
function bash(script, env = {}) {
  const result = spawnSync('bash', ['-c', `source ${JSON.stringify(LIB)}\n${script}`], { cwd: ROOT, encoding: 'utf8', env: { ...process.env, ...env } });
  return { status: result.status, stdout: result.stdout, stderr: result.stderr, lines: result.stdout.split('\n').filter(Boolean) };
}

function runModulesScript(...args) {
  const result = spawnSync(join(ROOT, 'scripts', 'test-modules.sh'), args, { cwd: ROOT, encoding: 'utf8' });
  return { status: result.status, stdout: result.stdout, stderr: result.stderr };
}

/** `{ id, route }` of every section of src/lib/sections.ts, in navigation order (read as text: no TS import). */
const SECTIONS = [...read('src/lib/sections.ts').matchAll(/\{ id: '([^']+)', route: '([^']+)'/g)].map(([, id, route]) => ({ id, route }));

/** Every page route of the App Router (`src/app/**\/page.tsx`), dynamic catch-alls aside. */
function pageRoutes(directory = join(ROOT, 'src', 'app')) {
  const routes = [];
  for (const entry of readdirSync(directory)) {
    const path = join(directory, entry);
    if (statSync(path).isDirectory()) routes.push(...pageRoutes(path));
    else if (/^page\.(tsx|ts|jsx|js)$/.test(entry)) {
      const route = `/${relative(join(ROOT, 'src', 'app'), directory).split(sep).filter(Boolean).join('/')}`;
      if (!route.includes('[')) routes.push(route);
    }
  }
  return routes.sort();
}

const owner = (route) => SECTIONS.find((section) => section.route !== '/' && (route === section.route || route.startsWith(`${section.route}/`)))?.id ?? 'dashboard';

test('MAIR-1406: scripts/test-modules.sh prints one module per section, one name per line, for zap and k6', () => {
  assert.ok(SECTIONS.length >= 7, 'the sections of src/lib/sections.ts are found');
  for (const kind of ['zap', 'k6']) {
    const before = spawnSync('git', ['status', '--porcelain', '--', 'scripts', 'tests'], { cwd: ROOT, encoding: 'utf8' }).stdout;
    const { status, stdout, stderr } = runModulesScript(kind);
    assert.equal(status, 0, stderr);
    assert.equal(stderr, '');
    assert.match(stdout, /^([a-z0-9-]+\n)+$/, 'one [a-z0-9-]+ name per line, nothing else');
    assert.deepEqual(stdout.trim().split('\n'), SECTIONS.map((section) => section.id));
    assert.equal(spawnSync('git', ['status', '--porcelain', '--', 'scripts', 'tests'], { cwd: ROOT, encoding: 'utf8' }).stdout, before, 'no file left in the tree');
  }
  const routes = bash('for m in $(test_modules_list zap); do echo "$m $(test_modules_route "$m")"; done').lines;
  assert.deepEqual(routes, SECTIONS.map(({ id, route }) => `${id} ${route}`), 'each module carries the route of its section');
});

test('MAIR-1406: scripts/test-modules.sh refuses an unknown kind without printing a module', () => {
  for (const args of [['zaps'], [], ['zap', 'k6']]) {
    const { status, stdout } = runModulesScript(...args);
    assert.notEqual(status, 0, `${args.join(' ')} must fail`);
    assert.equal(stdout, '');
  }
});

test('MAIR-1406: TEST_MODULES selects the passes (unset = the single pass, all = every module, unknown = failure)', () => {
  const all = SECTIONS.map((section) => section.id);
  for (const kind of ['zap', 'k6']) {
    assert.deepEqual(bash(`test_modules_select ${kind} ""`).lines, [], 'empty: the single whole-front pass');
    assert.deepEqual(bash(`test_modules_select ${kind} "   "`).lines, []);
    assert.deepEqual(bash(`test_modules_select ${kind} all`).lines, all);
    assert.deepEqual(bash(`test_modules_select ${kind} projects`).lines, ['projects']);
    assert.deepEqual(bash(`test_modules_select ${kind} "admin,projects"`).lines, ['admin', 'projects']);
    assert.deepEqual(bash(`test_modules_select ${kind} "admin, projects admin"`).lines, ['admin', 'projects'], 'deduplicated, in order');
    const unknown = bash(`test_modules_select ${kind} "projects,nope"`);
    assert.equal(unknown.status, 1);
    assert.match(unknown.stderr, /unknown \w+ module: 'nope'/);
    assert.equal(bash(`test_modules_select ${kind} '*'`).status, 1, 'no glob expansion of the list');
  }
});

test('MAIR-1406: both scripts run exactly the passes TEST_MODULES names, each one named, and fail when one fails', () => {
  const fake = 'fake_pass() { echo "PASS[$1]"; [ "$1" != "${FAIL_MODULE:-none}" ]; }; test_modules_run zap fake_pass';
  const single = bash(fake, { TEST_MODULES: '' });
  assert.equal(single.status, 0);
  assert.deepEqual(single.lines.filter((line) => line.startsWith('PASS[')), ['PASS[]'], 'unset: one single pass, as before');

  const one = bash(fake, { TEST_MODULES: 'calendar' });
  assert.equal(one.status, 0);
  assert.deepEqual(one.lines.filter((line) => line.startsWith('PASS[')), ['PASS[calendar]']);

  const failing = bash(fake, { TEST_MODULES: 'projects,calendar,admin', FAIL_MODULE: 'calendar' });
  assert.equal(failing.status, 1);
  assert.deepEqual(failing.lines.filter((line) => line.startsWith('PASS[')), ['PASS[projects]', 'PASS[calendar]', 'PASS[admin]'], 'the other modules still run');
  assert.match(failing.stdout, /Failed zap modules: calendar\n/);

  assert.equal(bash(fake, { TEST_MODULES: 'nope' }).status, 1, 'an unknown module fails before any pass');
  assert.deepEqual(bash(fake, { TEST_MODULES: 'nope' }).lines.filter((line) => line.startsWith('PASS[')), []);

  // The scripts hand the selection to the helper, and every pass runs on a fresh stack.
  assert.match(read('security_test.sh'), /^test_modules_run zap zap_pass$/m);
  assert.match(read('performance_test.sh'), /^test_modules_run k6 k6_pass$/m);
  assert.match(read('scripts/test-modules-lib.sh'), /docker compose -f "\$compose_file" down -v/);
  assert.match(read('docker-compose-security.yml'), /- \$\{ZAP_RULES_FILE:-\.\/\.zap\/rules\.tsv\}:\/zap\/wrk\/rules\.tsv:ro/);
  assert.match(read('docker-compose-performance.yml'), /LOAD_TEST_MODULE: \$\{LOAD_TEST_MODULE:-\}/);
});

/** The `*` OUTOFSCOPE regexes of a module's ZAP pass (what zap-baseline.py turns into context exclusions). */
test('MAIR-1406: a pass whose stack cannot be removed stops the run, so no module reuses its database', () => {
  // A fake `docker`: every command passes except `down`, which fails on the module named by DOWN_FAILS.
  const fakeDocker = `docker() {
  case " $* " in
    *" down "*) echo "DOWN[$PASS_LABEL]"; [ "$PASS_LABEL" != "\${DOWN_FAILS:-none}" ] ;;
    *) return 0 ;;
  esac
}`;
  const pass = 'compose_pass() { PASS_LABEL="$1"; echo "PASS[$1]"; test_modules_compose_pass docker-compose-security.yml security-scan "$1"; }';
  const run = bash(`${fakeDocker}\n${pass}\ntest_modules_run zap compose_pass`, { TEST_MODULES: 'projects,calendar,admin', DOWN_FAILS: 'calendar' });
  assert.equal(run.status, 1);
  assert.deepEqual(run.lines.filter((line) => line.startsWith('PASS[')), ['PASS[projects]', 'PASS[calendar]'], 'admin must not start on the calendar stack');
  assert.deepEqual(run.lines.filter((line) => line.startsWith('DOWN[')), ['DOWN[projects]', 'DOWN[calendar]', 'DOWN[calendar]'], 'the removal is retried once');
  assert.match(run.stdout, /Stopping the zap passes after calendar/);

  const clean = bash(`${fakeDocker}\n${pass}\ntest_modules_run zap compose_pass`, { TEST_MODULES: 'projects,calendar' });
  assert.equal(clean.status, 0, clean.stdout);
});

function zapExclusions(module) {
  const result = bash(`test_modules_zap_rules ${module} .zap/rules.tsv`);
  assert.equal(result.status, 0, result.stderr);
  const shared = read('.zap/rules.tsv').trimEnd();
  assert.ok(result.stdout.startsWith(`${shared}\n`), `the pass of ${module} keeps every shared rule`);
  for (const line of result.stdout.split('\n').filter((entry) => entry && !entry.startsWith('#'))) {
    assert.ok(line.split('\t').length >= 3, `zap-baseline.py needs two tabs: ${line}`);
  }
  return result.stdout.split('\n').filter((line) => line.startsWith('*\tOUTOFSCOPE\t')).map((line) => new RegExp(line.split('\t')[2]));
}

test('MAIR-1406: the ZAP module passes together scan every URL of the single pass, each section page in its own module', () => {
  const origin = 'http://mairie360-front:5000';
  const modules = SECTIONS.map((section) => section.id);
  const excluded = Object.fromEntries(modules.map((module) => [module, zapExclusions(module)]));
  const inScope = (url) => modules.filter((module) => !excluded[module].some((regex) => regex.test(url)));

  const routes = pageRoutes();
  assert.ok(routes.includes('/') && routes.includes('/e-learning/lecture'), `the pages are found: ${routes.join(', ')}`);
  for (const route of routes) {
    for (const url of [`${origin}${route}`, `${origin}${route}${route === '/' ? '' : '/'}?tab=x`, `${origin}${route}#top`]) {
      const scanned = inScope(url);
      if (route === '/') assert.deepEqual(scanned, modules, `${url}: the spider's start page is in every pass`);
      else assert.deepEqual(scanned, [owner(route)], `${url}: scanned by its own section's module only`);
    }
  }
  if (!excluded.projects.length) assert.fail('the projects pass excludes the other sections');
  assert.deepEqual(excluded.dashboard.length, SECTIONS.length - 1, 'the dashboard pass excludes every other section page');

  // The shared URLs of the single pass (assets, route handlers, the BFF paths relayed by the proxy) stay in scope
  // of every module: the AJAX spider reaches the reads each page fetches.
  const contractPaths = Object.keys(JSON.parse(read('contracts/openapi.json')).paths).map((path) => path.replace(/\{[^}]+\}/g, '1'));
  assert.ok(contractPaths.length > 10, 'the contract paths are found');
  const apiRoutes = readdirSync(join(ROOT, 'src', 'app', 'api'), { recursive: true }).filter((file) => /route\.ts$/.test(file)).map((file) => `/api/${file.replace(/[\\/]?route\.ts$/, '').split(sep).join('/')}`);
  for (const path of [...contractPaths, ...apiRoutes, '/_next/static/chunks/app.js', '/favicon.ico', '/health', '/projects', '/projects-page']) {
    assert.deepEqual(inScope(`${origin}${path}`), modules, `${path} is scanned by every module`);
  }
});

/** load-test.js evaluated without k6: the k6 modules are stubbed and every request is recorded. */
function loadTest(module) {
  const requests = [];
  const response = { status: 200, json: () => ({}) };
  const record = (method) => (url, ...rest) => {
    const params = rest.find((value) => value && typeof value === 'object' && 'tags' in value);
    requests.push({ method, url, endpoint: params?.tags?.endpoint });
    return response;
  };
  const http = { get: record('GET'), post: record('POST'), put: record('PUT'), patch: record('PATCH'), del: record('DELETE') };
  const source = read('load-test.js')
    .replace(/^import .*$/gm, '')
    .replace(/^export (const|function) /gm, '$1 ');
  // eslint-disable-next-line no-new-func
  const factory = new Function('http', 'check', 'sleep', 'group', '__ENV', '__VU', '__ITER',
    `${source}\nreturn { options, reads, writes, setup, MODULES, SECTION_READS, SECTION_WRITES };`);
  return (vu = 0, iter = 0) => ({
    ...factory(http, () => true, () => {}, (_name, fn) => fn(), { LOAD_TEST_MODULE: module, BASE_URL: 'http://front', ACCESS_TOKEN: 't' }, vu, iter),
    requests,
  });
}

test('MAIR-1406: LOAD_TEST_MODULE=<module> makes the k6 script load that module only', () => {
  const whole = loadTest('')();
  assert.deepEqual(Object.keys(whole.options.scenarios), ['reads', 'writes'], 'empty: today\'s two scenarios');
  assert.deepEqual(Object.keys(whole.MODULES), runModulesScript('k6').stdout.trim().split('\n'), 'the modules of the script are the ones of scripts/test-modules.sh k6');
  assert.throws(() => loadTest('nope')(), /LOAD_TEST_MODULE 'nope' is not a module/);

  for (const section of SECTIONS) {
    const run = loadTest(section.id);
    const { options, MODULES } = run();
    // Every VU of the pass reads the page of its own section only.
    for (let vu = 0; vu < 4; vu += 1) run(vu, 1).reads({ token: 't' });
    const pages = new Set(run().requests.filter((request) => request.endpoint === 'page').map((request) => new URL(request.url).pathname));
    assert.deepEqual([...pages], [section.route], `${section.id} reads its page only`);
    // Same scenarios as the whole run; the dashboard has no write journey, so no `writes` scenario.
    assert.deepEqual(Object.keys(options.scenarios), MODULES[section.id].writes.length ? ['reads', 'writes'] : ['reads']);
    assert.deepEqual(options.scenarios.reads, whole.options.scenarios.reads);
    for (const name of Object.keys(options.thresholds)) assert.deepEqual(options.thresholds[name], whole.options.thresholds[name]);
  }
});

test('MAIR-1406: the k6 modules together play every journey and keep every threshold of the single pass', () => {
  const whole = loadTest('')();
  const { MODULES, SECTION_READS, SECTION_WRITES } = whole;
  const names = (list) => list.map((fn) => fn.name).sort();
  assert.deepEqual(names(Object.values(MODULES).flatMap((module) => module.reads)), names(SECTION_READS));
  assert.deepEqual(names(Object.values(MODULES).flatMap((module) => module.writes)), names(SECTION_WRITES));

  const kept = new Set(SECTIONS.flatMap((section) => Object.keys(loadTest(section.id)().options.thresholds)));
  assert.deepEqual([...kept].sort(), Object.keys(whole.options.thresholds).sort(), 'no threshold is lost by the split');

  // Each journey only tags endpoints its module keeps a threshold for (read from the script's source).
  const script = read('load-test.js');
  for (const [module, { reads, writes, endpoints }] of Object.entries(MODULES)) {
    const allowed = new Set(['page', 'health', ...endpoints]);
    for (const journey of [...reads, ...writes]) {
      const body = new RegExp(`^function ${journey.name}\\(data\\) \\{([^]*?)\\n\\}`, 'm').exec(script)?.[1];
      assert.ok(body, `${journey.name} is found`);
      const tags = [...body.matchAll(/endpoint: '([\w-]+)'/g)].map((match) => match[1]);
      if (/session: '/.test(body)) tags.push('session');
      for (const tag of tags) assert.ok(allowed.has(tag), `${journey.name} tags ${tag}, which the ${module} pass has no threshold for`);
      for (const tag of tags) assert.ok(whole.options.thresholds[`http_req_duration{endpoint:${tag}}`], `${tag} has a threshold`);
    }
  }
});

/** The claims of a JWT, decoded without checking it (the stack checks the signature). */
const claimsOf = (token) => JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString('utf8'));

/** The replacer rules of the ZAP service of docker-compose-security.yml, `{ index: { key: value } }`. */
function zapReplacerRules() {
  const compose = read('docker-compose-security.yml');
  const command = /- "(-config replacer\.full_list\(0\)[^\n]*)"\n/.exec(compose)?.[1];
  assert.ok(command, 'the -z option of zap-baseline.py is found');
  const rules = {};
  for (const [, index, key, value] of command.replace(/\\\\/g, '\\').matchAll(/-config replacer\.full_list\((\d+)\)\.(\w+)=(\S+)/g)) {
    (rules[index] ??= {})[key] = value;
  }
  return rules;
}

test('MAIR-1412: stack_secrets.sh signs the user session and an administrator session of the same account', () => {
  const result = spawnSync('bash', ['-c', 'source ./stack_secrets.sh >/dev/null && printf "%s\\n%s\\n" "$ACCESS_TOKEN" "$ADMIN_ACCESS_TOKEN"'], { cwd: ROOT, encoding: 'utf8', env: { ...process.env, JWT_PRIVATE_KEY: '', JWT_PUBLIC_KEY: '' } });
  assert.equal(result.status, 0, result.stderr);
  const [user, admin] = result.stdout.trim().split('\n').map(claimsOf);
  assert.equal(user.sub, '2');
  assert.equal(user.role, 'user', 'the session of every pass but admin is unchanged');
  assert.equal(admin.sub, '2', 'init-test.sql gives user 2 the Admin role');
  assert.equal(admin.role, 'Admin', 'the shell only offers Administration to an Admin claim');
  for (const claims of [user, admin]) {
    assert.equal(claims.iss, 'mairie360-core');
    assert.equal(claims.aud, 'mairie360');
  }
});

test('MAIR-1412: the admin ZAP pass gets the administrator session, every other module the user session', () => {
  const env = { ACCESS_TOKEN: 'user-token', ADMIN_ACCESS_TOKEN: 'admin-token' };
  const session = (module) => {
    const result = bash(`test_modules_zap_session "${module}" && echo "$ZAP_ACCESS_TOKEN $ZAP_ADMIN_SECTION_RULE"`, env);
    assert.equal(result.status, 0, result.stderr);
    return result.stdout.trim();
  };
  for (const { id } of SECTIONS) {
    assert.equal(session(id), id === 'admin' ? 'admin-token false' : 'user-token false', `${id} pass`);
  }
  assert.equal(session(''), 'user-token true', 'the single pass: user session, administrator one on its admin section');
  assert.equal(bash('test_modules_zap_session nope', env).status, 1, 'an unknown module has no session');
  assert.equal(bash('test_modules_zap_session admin', { ACCESS_TOKEN: '', ADMIN_ACCESS_TOKEN: '' }).status, 1, 'no session without stack_secrets.sh');

  // security_test.sh picks the session of each pass before starting its stack.
  assert.match(read('security_test.sh'), /zap_pass\(\) \{\n  local module="\$1" rules_dir status\n(  #.*\n)*  test_modules_zap_session "\$module" \|\| return 1\n/);
});

test('MAIR-1412: ZAP sends the session of the pass, and the administrator one on the admin section of the single pass only', () => {
  const rules = zapReplacerRules();
  assert.deepEqual(Object.keys(rules), ['0', '1']);
  for (const rule of Object.values(rules)) {
    assert.equal(rule.matchtype, 'REQ_HEADER');
    assert.equal(rule.matchstr, 'Cookie');
    assert.equal(rule.regex, 'false');
  }
  assert.equal(rules[0].enabled, 'true');
  assert.equal(rules[0].url, undefined, 'rule 0: every request');
  assert.match(rules[0].replacement, /^__Host-accessToken=\$\{ZAP_ACCESS_TOKEN:\?/);
  assert.match(rules[1].enabled, /^\$\{ZAP_ADMIN_SECTION_RULE:\?/);
  assert.match(rules[1].replacement, /^__Host-accessToken=\$\{ADMIN_ACCESS_TOKEN:\?/);
  assert.doesNotMatch(read('docker-compose-security.yml'), /replacement=__Host-accessToken=\$\{ACCESS_TOKEN/, 'no pass reads ACCESS_TOKEN directly');

  // The replacer matches the whole URL against the rule's `url` (java.util.regex `matches()`).
  const url = new RegExp(`^(?:${rules[1].url})$`);
  const origin = 'http://mairie360-front:5000';
  for (const path of ['/', '/?_rsc=1', '/administration', '/administration?tab=users', '/administration/', '/administration?_rsc=x']) {
    assert.ok(url.test(`${origin}${path}`), `${path} gets the administrator session in the single pass`);
  }
  for (const path of ['/projets', '/calendrier?x=1', '/messagerie', '/e-learning/lecture', '/parametres', '/administrationx', '/admin/users',
    '/api/auth/refresh', '/_next/static/chunks/app.js', '/favicon.ico', '/dashboard/bootstrap', '/me']) {
    assert.ok(!url.test(`${origin}${path}`), `${path} keeps the user session in the single pass`);
  }
});
