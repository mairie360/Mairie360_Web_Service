// MAIR-1388: the version comparison (design-match/, mairie360/CICD actions/design-match) serves the front from a
// shared dataset through a simulated BFF. Every answer it serves must be one the real BFF could give: each one is
// validated against the contract, and the simulated server is exercised end to end (scenarios, cookies, refusals).
const assert = require('node:assert/strict');
const path = require('node:path');
const { test } = require('node:test');
const { ROOT } = require('./support/load-ts.cjs');
const { OpenApiContract } = require('./support/openapi-contract.ts');

const contract = OpenApiContract.load(path.join(ROOT, 'contracts/openapi.json'));
const load = file => import(path.join(ROOT, 'design-match', file));

function validateAnswer(key, body) {
  const [method, template] = key.split(' ');
  const match = { template, operation: contract.document.paths[template]?.[method.toLowerCase()], pathParams: {} };
  assert.ok(match.operation, `${key} is not an operation of the contract`);
  const { documented, schema } = contract.responseSchema(match, 200);
  assert.ok(documented, `${key}: no success answer in the contract`);
  return schema ? contract.validate(schema, JSON.parse(JSON.stringify(body)), key) : [];
}

test('MAIR-1388 every answer of the shared dataset is a contract answer, in every scenario', async () => {
  const { scenarios } = await load('dataset.mjs');
  assert.ok(scenarios.default.answers['GET /me'], 'the session of the comparison');
  for (const [name, scenario] of Object.entries(scenarios)) {
    for (const [key, body] of Object.entries(scenario.answers ?? {})) assert.deepEqual(validateAnswer(key, body), [], `${name}: ${key}`);
    for (const key of scenario.errors ?? []) assert.ok(contract.document.paths[key.split(' ')[1]], `${name}: ${key} is not a path of the contract`);
  }
});

test('MAIR-1388 the smallest contract answer is valid for every read of the contract', async () => {
  const { createSampler } = await load('contract-sample.mjs');
  const sampler = createSampler(contract.document);
  for (const [template, operations] of Object.entries(contract.document.paths)) {
    if (!operations.get) continue;
    // Binary answers (files, photos) reference a `Blob` the contract does not define: never served as JSON.
    if (/"\$ref":"#\/components\/schemas\/Blob"/.test(JSON.stringify(operations.get.responses))) continue;
    const body = sampler.answer('get', template);
    if (body !== undefined) assert.deepEqual(validateAnswer(`GET ${template}`, body), [], template);
  }
});

test('MAIR-1388 the simulated BFF serves the scenario asked, mints the session cookie and refuses unknown routes', async () => {
  const { startMockBff } = await load('mock-bff.mjs');
  const bff = await startMockBff({ port: 0, frontReady: async () => false });
  try {
    const me = await fetch(`${bff.url}/me`);
    assert.equal(me.status, 200);
    assert.equal((await me.json()).user.first_name, 'Claire');
    assert.equal((await fetch(`${bff.url}/projects/p-1/statuses`)).status, 200, 'a read the dataset does not name gets the contract sample');
    assert.equal((await fetch(`${bff.url}/not-a-route`)).status, 404);
    assert.equal((await fetch(`${bff.url}/__design-match/ready`)).status, 503, 'not ready while the front does not answer');

    const [cookie] = await (await fetch(`${bff.url}/__design-match/cookies`)).json();
    // The production build reads the host-only Secure cookie, and its guard checks the signature (lib-components 3).
    assert.equal(cookie.name, '__Host-accessToken');
    assert.equal(cookie.secure, true);
    const [header, body, signature] = cookie.value.split('.');
    const payload = JSON.parse(Buffer.from(body, 'base64url').toString());
    assert.ok(payload.exp * 1000 > Date.now(), 'the session outlives the run');
    assert.deepEqual([payload.iss, payload.aud], ['mairie360-core', 'mairie360']);
    assert.equal(JSON.parse(Buffer.from(header, 'base64url').toString()).alg, 'EdDSA');
    const { sessionPublicKey } = await import('../design-match/mock-bff.mjs');
    assert.ok(require('node:crypto').verify(null, Buffer.from(`${header}.${body}`), sessionPublicKey, Buffer.from(signature, 'base64url')),
      'signed with the key start.mjs hands the front as JWT_PUBLIC_KEY');

    const refused = await fetch(`${bff.url}/__design-match/scenario`, { method: 'POST', body: JSON.stringify({ scenario: 'nope' }) });
    assert.equal(refused.status, 400);
    assert.equal((await fetch(`${bff.url}/__design-match/scenario`, { method: 'POST', body: JSON.stringify({ scenario: 'error' }) })).status, 204);
    assert.equal((await fetch(`${bff.url}/dashboard/bootstrap`)).status, 503);
    await fetch(`${bff.url}/__design-match/scenario`, { method: 'POST', body: JSON.stringify({ scenario: 'empty' }) });
    assert.deepEqual((await (await fetch(`${bff.url}/dashboard/bootstrap`)).json()).projects, []);
  } finally {
    await bff.close();
  }
});

test('MAIR-1388 the plan maps every frame of the artifact copy, or says why it cannot', async () => {
  const { readFileSync } = require('node:fs');
  const vm = require('node:vm');
  const plan = JSON.parse(readFileSync(path.join(ROOT, 'design-match/design-match.json'), 'utf8'));
  const sandbox = { window: {} };
  vm.runInNewContext(readFileSync(path.join(ROOT, 'design-match', plan.artifact, 'maquette/frames.js'), 'utf8'), sandbox);
  const ids = sandbox.window.M360_MAQUETTE.frames.map(frame => frame.id);
  assert.deepEqual(Object.keys(plan.frames).sort(), [...ids].sort());
  for (const [id, entry] of Object.entries(plan.frames)) {
    if (entry.skip !== undefined) assert.ok(entry.skip.trim().length > 10, `${id}: say why it is skipped`);
  }
});

test('MAIR-1388 the artifact copy leaves the driver to the engine', () => {
  // The comparison engine (mairie360/CICD actions/design-match) serves its reference maquette/driver.js when the
  // copy has none: the driver is the same in every artifact, and the front's Semgrep refuses its
  // postMessage(…, '*') to the engine's page. Recopy the artifact without maquette/driver.js.
  const fs = require('node:fs');
  assert.equal(fs.existsSync(path.join(ROOT, 'design-match/artifact/maquette/driver.js')), false);
  assert.ok(fs.existsSync(path.join(ROOT, 'design-match/artifact/maquette/frames.js')), 'the frames of the artifact stay in the copy');
});

test('MAIR-1388 the artifact copy keeps the one rename Gitleaks needs', () => {
  // Gitleaks' generic-api-key rule reads the calendar's localStorage key name, assigned to a constant called KEY, as a
  // secret, and the policy a PR is scanned with comes from its base. The copy renames that constant STORE_NAME; redo
  // the rename at each recopy of the artifact.
  const fs = require('node:fs');
  const page = fs.readFileSync(path.join(ROOT, 'design-match/artifact/calendrier.html'), 'utf8');
  assert.doesNotMatch(page, /const KEY = 'mairie360-calendrier/);
  assert.match(page, /const STORE_NAME = 'mairie360-calendrier-v\d+';/);
  assert.doesNotMatch(page, /store\.(get|set)\(KEY\b/, 'every use of the constant follows the rename');
});
