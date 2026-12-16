const assert = require('node:assert/strict');
const { readdirSync, readFileSync } = require('node:fs');
const { join } = require('node:path');
const { test } = require('node:test');
const yaml = require('./support/yaml.cjs');

// MAIR-1235: the single BFF (Mairie360_BFF MAIR-1234) reads every business route from the single API
// (mairie360-api, MAIR-1233) and the sessions from the authentication API (auth-api, MAIR-1237). The
// stacks used to run the five former APIs: once bff-mairie360:dev moved to the merged routes
// (/chats/..., /admin/elearning/...), every messaging call of the k6 run failed.
// The BFF still takes one URL per former API and exits at startup when one is missing (MAIR-553).

const ROOT = join(__dirname, '..');
const FILES = readdirSync(ROOT).filter((name) => /^docker-compose.*\.ya?ml$/.test(name));
const API_URLS = ['CORE_API_URL', 'PROJECT_API_URL', 'CALENDAR_API_URL', 'MESSAGE_API_URL', 'ELEARNING_API_URL'];
const FORMER_APIS = ['core-api', 'project-api', 'calendar-api', 'message-api', 'elearning-api'];
const load = (file) => yaml.load(readFileSync(join(ROOT, file), 'utf8')).services;

test('MAIR-1235 every stack of the front is listed', () => {
  assert.deepEqual(FILES.sort(), [
    'docker-compose-accessibility.yml', 'docker-compose-e2e.yml', 'docker-compose-gdpr-simulation.yml',
    'docker-compose-performance.yml', 'docker-compose-security.yml', 'docker-compose.yml',
  ]);
});

for (const file of FILES) {
  test(`MAIR-1235: ${file} runs the single BFF against the single API and the authentication API`, () => {
    const services = load(file);
    const bff = services['bff-mairie360'];
    assert.ok(bff, 'bff-mairie360 service');
    for (const variable of API_URLS) {
      assert.equal(bff.environment[variable], 'http://mairie360-api:3000', variable);
    }
    // MAIR-1267: the front renews and ends its session through the BFF, which relays the authentication API.
    assert.equal(bff.environment.AUTH_API_URL, 'http://auth:3000', 'AUTH_API_URL');
    for (const api of ['mairie360-api', 'auth']) {
      assert.ok(services[api], `${api} runs in the stack`);
      assert.equal(bff.depends_on[`${api}-ready`]?.condition, 'service_completed_successfully', `bff-mairie360 waits for ${api}`);
      assert.match(services[`${api}-ready`].command, new RegExp(`http://${api}:3000/ready`), `${api}-ready polls /ready`);
    }
    assert.match(services['mairie360-api'].image, /ghcr\.io\/mairie360\/mairie360-api:/);
    assert.match(services.auth.image, /ghcr\.io\/mairie360\/auth-api:/);
    assert.equal(services['mairie360-api'].environment.AUTH_API_URL, 'http://auth:3000');
    assert.deepEqual(FORMER_APIS.filter((api) => services[api] || services[`${api}-ready`]), [], 'no former API');
    assert.deepEqual(Object.keys(bff.environment).filter((name) => name.endsWith('_BFF_URL')), []);
    assert.deepEqual(Object.keys(services).filter((name) => /^bff-/.test(name) && !name.startsWith('bff-mairie360')), []);
  });

  test(`MAIR-1235: ${file} gives each API its least-privilege role, created by the migrations`, () => {
    const services = load(file);
    const liquibase = services.liquibase.command;
    for (const [api, role] of [['mairie360-api', 'mairie360_api'], ['auth', 'auth_api']]) {
      const { DB_USER, DB_PASSWORD } = services[api].environment;
      assert.equal(DB_USER, role, `${api} DB_USER`);
      assert.match(liquibase, new RegExp(`-D${role}_password=${DB_PASSWORD}(\\s|$)`), `liquibase creates ${role}`);
    }
    // Only the authentication API holds the signing key; both share the internal token.
    assert.match(services.auth.environment.JWT_PRIVATE_KEY, /^\$\{JWT_PRIVATE_KEY:\?/);
    assert.equal(services['mairie360-api'].environment.JWT_PRIVATE_KEY, undefined);
    assert.equal(services.auth.environment.INTERNAL_API_TOKEN, services['mairie360-api'].environment.INTERNAL_API_TOKEN);
  });

  // MAIR-1314 (Mairie360_API): the business API hands the erasure of an account to the compliance service and refuses
  // to start without COMPLIANCE_API_URL and COMPLIANCE_API_TOKEN; without them every stack stopped at mairie360-api.
  test(`MAIR-1314: ${file} runs the compliance service the business API needs to start`, () => {
    const services = load(file);
    const api = services['mairie360-api'];
    const compliance = services.compliance;
    assert.ok(compliance, 'compliance service');
    assert.match(compliance.image, /ghcr\.io\/mairie360\/compliance-api:\$\{UPSTREAM_TAG:-dev\}/);
    assert.equal(api.environment.COMPLIANCE_API_URL, 'http://compliance:3004');
    assert.match(api.environment.COMPLIANCE_API_TOKEN, /^\$\{COMPLIANCE_API_TOKEN:\?/);
    assert.equal(compliance.environment.COMPLIANCE_API_TOKEN, api.environment.COMPLIANCE_API_TOKEN, 'one shared secret');
    assert.equal(compliance.environment.SCAN_INTERVAL_SECONDS, '0', 'no scheduled scan of the rows of the run');
    assert.equal(compliance.environment.DB_USER, 'compliance_api');
    assert.match(services.liquibase.command, new RegExp(`-Dcompliance_api_password=${compliance.environment.DB_PASSWORD}(\\s|$)`));
    assert.equal(api.depends_on['compliance-ready']?.condition, 'service_completed_successfully', 'the API waits for it');
    assert.match(services['compliance-ready'].command, /http:\/\/compliance:3004\/ready/);
  });
}

// MAIR-1101: the APIs rate-limit each account per second unless RATE_LIMIT_PER_SECOND is 0 (RATE_LIMIT_ENABLED only
// turns the per-route limiter off). k6 runs every virtual user as the same account, so the APIs answered 429 under
// load and /dashboard/bootstrap, then the page, took about one second each (k6 page threshold crossed).
test('MAIR-1101: the performance stack lifts the per-second rate limit of every API the BFF reads', () => {
  const services = load('docker-compose-performance.yml');
  for (const api of ['mairie360-api', 'auth']) {
    assert.equal(services[api].environment.RATE_LIMIT_ENABLED, 'false', `${api} RATE_LIMIT_ENABLED`);
    assert.equal(services[api].environment.RATE_LIMIT_PER_SECOND, '0', `${api} RATE_LIMIT_PER_SECOND`);
  }
});

test('MAIR-1235 stack_secrets.sh exports the secrets the two APIs refuse to start without', () => {
  const script = readFileSync(join(ROOT, 'stack_secrets.sh'), 'utf8');
  for (const name of ['JWT_PRIVATE_KEY', 'JWT_PUBLIC_KEY', 'TOTP_ENCRYPTION_KEY', 'INTERNAL_API_TOKEN', 'COMPLIANCE_API_TOKEN', 'ACCESS_TOKEN']) {
    assert.match(script, new RegExp(`^export (.* )?${name}( |$)`, 'm'), name);
  }
});

for (const file of FILES) {
  test(`MAIR-1293: ${file} hands the front the public key that verifies session JWTs`, () => {
    const front = load(file)['mairie360-front'];
    assert.ok(front, 'mairie360-front service');
    assert.match(String(front.environment.JWT_PUBLIC_KEY), /^\$\{JWT_PUBLIC_KEY:\?/, 'required, from stack_secrets.sh');
  });
}
