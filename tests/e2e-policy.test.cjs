'use strict';

// MAIR-603: the end-to-end journeys the prod promotion runs (mairie360/CICD actions/e2e/fronts,
// MAIR-602) stay runnable: specs in e2e/, a Playwright pin equal to the browser image of the
// stack, a runner script that refuses to pass without journeys, and nothing of it in the image.

const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const yaml = require('./support/yaml.cjs');

const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const readJson = (file) => JSON.parse(read(file));

test('e2e/ holds at least one journey, its own Playwright pin and the config the stack drives', () => {
  const specs = fs.readdirSync(path.join(root, 'e2e')).filter((name) => name.endsWith('.spec.ts'));
  assert.ok(specs.length > 0, 'at least one e2e/*.spec.ts');

  const manifest = readJson('e2e/package.json');
  const pinned = manifest.devDependencies['@playwright/test'];
  assert.match(pinned, /^\d+\.\d+\.\d+$/, 'exact @playwright/test version');
  assert.equal(manifest.scripts.test, 'playwright test');
  assert.ok(fs.existsSync(path.join(root, 'e2e/package-lock.json')), 'e2e/package-lock.json for npm ci in the runner');

  const config = read('e2e/playwright.config.ts');
  assert.match(config, /process\.env\.E2E_BASE_URL/);
  assert.match(config, /process\.env\.E2E_REPORT_DIR/);
  assert.match(config, /\['json', \{ outputFile: `\$\{reportDir\}\/results\.json` \}\]/, 'json report read by the promotion summary');
  assert.match(config, /trace: 'retain-on-failure'/);
  assert.match(config, /video: 'retain-on-failure'/);
});

test('docker-compose-e2e.yml runs the journeys with the browser image of the pinned Playwright', () => {
  const compose = yaml.load(read('docker-compose-e2e.yml'));
  const pinned = readJson('e2e/package.json').devDependencies['@playwright/test'];
  const runner = compose.services.playwright;
  // The tag follows the pinned @playwright/test; a digest after it (Renovate pinDigests) is allowed.
  const image = /^mcr\.microsoft\.com\/playwright:v(\d+\.\d+\.\d+)-noble(?:@sha256:[0-9a-f]{64})?$/.exec(runner.image);
  assert.ok(image, `unexpected Playwright image ${runner.image}`);
  assert.equal(image[1], pinned);
  // The browser reaches the front as localhost (a secure context) from the front's own network.
  assert.equal(runner.environment.E2E_BASE_URL, 'http://localhost:5000');
  assert.equal(runner.network_mode, 'service:mairie360-front');
  assert.equal(runner.environment.E2E_REPORT_DIR, '/report');
  assert.deepEqual(runner.depends_on, { 'mairie360-front': { condition: 'service_healthy' } });
  assert.ok(runner.volumes.includes('./e2e:/src/e2e:ro'), 'specs mounted read-only');
  assert.ok(runner.volumes.includes('./e2e-report:/report'), 'report kept on the host');
  assert.ok(!runner.build && !runner.secrets, 'the runner is a published image without secrets');
  // The front's public URL is the origin its guards accept on writes: the one the browser uses.
  assert.equal(compose.services['mairie360-front'].environment.MAIRIE360_FRONT_URL, 'http://localhost:5000/');
  assert.ok(compose.services['mairie360-front'].ports.includes('127.0.0.1:${E2E_FRONT_PORT:-5000}:5000'));
});

test('MAIR-1423 the e2e front is configured like a deployment: a cookie domain for the session it owns', () => {
  // The image runs with NODE_ENV=production: the lib refuses (503) to renew, resume or end a session without
  // COOKIE_DOMAIN, so the « visit without a session is handed to Login » journey could never reach Login.
  const front = yaml.load(read('docker-compose-e2e.yml')).services['mairie360-front'].environment;
  assert.equal(front.COOKIE_DOMAIN, 'localhost', 'the domain of the origin the browser of the journeys uses');
  assert.equal(new URL(front.MAIRIE360_FRONT_URL).hostname, front.COOKIE_DOMAIN);
  assert.equal(front.LOGIN_FRONT_URL, 'http://login.invalid/');
});

test('MAIR-1469 every test stack gives the production front the cookie domain of its own public origin', () => {
  const stacks = fs.readdirSync(root).filter((name) => /^docker-compose-.+\.yml$/.test(name));
  const fronts = stacks.map((name) => [name, yaml.load(read(name)).services['mairie360-front']?.environment]).filter(([, front]) => front);
  assert.deepEqual(fronts.map(([name]) => name).sort(), ['accessibility', 'e2e', 'gdpr-simulation', 'performance', 'security'].map((name) => `docker-compose-${name}.yml`));
  for (const [name, front] of fronts) assert.equal(front.COOKIE_DOMAIN, new URL(front.MAIRIE360_FRONT_URL).hostname, name);
});

test('the seeded users cover a manager and a member with the User role only', () => {
  const seed = read('init-test.sql');
  assert.match(seed, /VALUES \(2, 'Perf', 'Tester'/);
  assert.match(seed, /VALUES \(3, 'Membre', 'Lecteur'/);
  assert.match(seed, /SELECT 3, r\.id FROM roles r WHERE lower\(r\.name\) = 'user'/);
});

test('e2e_test.sh refuses to run without journeys instead of passing silently', () => {
  const empty = fs.mkdtempSync(path.join(os.tmpdir(), 'mairie360-front-e2e-'));
  try {
    const result = spawnSync('bash', [path.join(root, 'e2e_test.sh')], { cwd: empty, encoding: 'utf8' });
    assert.equal(result.status, 1);
    assert.match(result.stdout, /No Playwright spec found in e2e\//);
  } finally {
    fs.rmSync(empty, { recursive: true, force: true });
  }
});

test('the journeys stay out of the production image and of the Next.js type check', () => {
  const patterns = read('.dockerignore').split(/\r?\n/).map((line) => line.trim());
  for (const item of ['e2e', 'e2e-report', 'docker-compose-e2e.yml', 'e2e_test.sh']) assert.ok(patterns.includes(item), item);
  const tsconfig = readJson('tsconfig.json');
  assert.ok(tsconfig.exclude.includes('e2e'));
  const scripts = readJson('package.json').scripts;
  assert.equal(scripts.e2e, 'npm --prefix e2e test');
  assert.match(scripts['e2e:install'], /npm --prefix e2e ci/);
});

// MAIR-603 review: a broken seed, a backend that never answers or an interrupted run must stop
// the stack with a clear error instead of hanging or leaving stale data for the next run.
test('the e2e stack fails fast and stays on loopback', () => {
  const text = read('docker-compose-e2e.yml');
  const compose = yaml.load(text);
  assert.doesNotMatch(text, /psql (?!-v ON_ERROR_STOP=1)/, 'every psql seed stops on the first error');
  assert.doesNotMatch(text, /until curl -fsS http/, 'no unbounded readiness probe');
  for (const [name, service] of Object.entries(compose.services)) {
    if (typeof service.command === 'string' && service.command.includes('until curl')) {
      assert.match(service.command, /if \[ \$\$i -ge 90 \]; then .*exit 1; fi/, `${name} gives up after 90 attempts`);
    }
    for (const port of service.ports ?? []) assert.match(port, /^127\.0\.0\.1:/, `${name} publishes ${port} on loopback only`);
  }
});

test('e2e_test.sh starts from a clean stack and always tears it down', () => {
  const script = read('e2e_test.sh');
  const firstDown = script.indexOf('down -v --remove-orphans');
  assert.ok(firstDown > 0 && firstDown < script.indexOf(' up -d'), 'stale stack removed before up');
  assert.match(script, /trap 'teardown; exit 130' INT TERM/);
  assert.match(script, /trap 'teardown' EXIT/);
  assert.match(script, /if ! teardown; then[\s\S]*EXIT_CODE=1/, 'a failed teardown fails the run');
});

test('the e2e stack is its own Compose project and starts from a successful reset', () => {
  const compose = yaml.load(read('docker-compose-e2e.yml'));
  assert.equal(compose.name, 'mairie360-front-e2e', 'down -v must never reach the dev stack of the same folder');
  const script = read('e2e_test.sh');
  assert.match(script, /^export COMPOSE_PROJECT_NAME="mairie360-front-e2e"$/m, 'the caller environment cannot redirect down -v');
  assert.ok(script.indexOf('export COMPOSE_PROJECT_NAME') < script.indexOf('docker compose -f'), 'set before the first Compose command');
  assert.match(script, /if ! docker compose -f "\$COMPOSE_FILE" down -v --remove-orphans; then[\s\S]*?exit 1\nfi/,
    'a failed initial reset stops the run');
});
