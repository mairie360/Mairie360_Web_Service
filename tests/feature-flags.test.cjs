const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const { describe, test } = require('node:test');
require('./support/load-ts.cjs');
const composePolicy = require('./support/compose-policy.cjs');

// MAIR-1463: the flags are read on the server from FEATURE_FLAGS (never NEXT_PUBLIC_*), handed to the client by the
// root layout, and a page of a disabled feature answers Next's 404.
const { NO_FEATURE_FLAGS, isFeatureEnabled, isValidFeatureName, parseFeatureFlags, readFeatureFlags } = require('../src/lib/feature-flags.ts');

function loadRequireFeature() {
  // Next owns the compile-time server-only marker; the real `next/navigation` is kept.
  const originalLoad = Module._load;
  Module._load = function (request, ...rest) { return request === 'server-only' ? {} : originalLoad.call(this, request, ...rest); };
  try { return require('../src/lib/require-feature.ts'); } finally { Module._load = originalLoad; }
}

const silent = () => undefined;

describe('MAIR-1463 parseFeatureFlags', () => {
  test('without configuration every flag is disabled', () => {
    for (const value of [undefined, null, '', '   ', ',', ' , ,']) assert.deepEqual(parseFeatureFlags(value, silent), { all: false, names: [] }, String(value));
    assert.equal(parseFeatureFlags(undefined), NO_FEATURE_FLAGS);
  });

  test('`*` alone enables every flag', () => {
    assert.deepEqual(parseFeatureFlags('*'), { all: true, names: [] });
    assert.deepEqual(parseFeatureFlags('  *  '), { all: true, names: [] });
    // `*` inside a list is not a flag name: it is ignored like any invalid entry.
    const warnings = [];
    assert.deepEqual(parseFeatureFlags('*,project-budget', message => warnings.push(message)), { all: false, names: ['project-budget'] });
    assert.deepEqual(warnings, ['FEATURE_FLAGS: ignored invalid flag name "*".']);
  });

  test('a list keeps the trimmed, valid, distinct names and warns once per invalid entry, naming only the entry', () => {
    const warnings = [];
    const flags = parseFeatureFlags(' project-budget ,, calendar-sync,Project-Budget, mair-1463, 2fa, budget_v2, project-budget, -x, x-, a--b', message => warnings.push(message));
    assert.deepEqual(flags, { all: false, names: ['calendar-sync', 'project-budget'] });
    assert.deepEqual(warnings, ['Project-Budget', 'mair-1463', '2fa', 'budget_v2', '-x', 'x-', 'a--b'].map(entry => `FEATURE_FLAGS: ignored invalid flag name "${entry}".`));
  });

  test('a flag is named after its feature in lowercase kebab-case, never after a ticket', () => {
    for (const name of ['budget', 'project-budget', 'e2e', 'v2-planning', 'calendar-sync-2']) assert.equal(isValidFeatureName(name), true, name);
    for (const name of ['', 'Budget', 'mair-1463', 'MAIR-1463', '1st-flag', 'flag_name', 'flag name', 'flag--name', '-flag', 'flag-', 'é-flag']) assert.equal(isValidFeatureName(name), false, name);
  });
});

describe('MAIR-1463 readFeatureFlags and isFeatureEnabled', () => {
  test('the server reads FEATURE_FLAGS at every call, never at build time', () => {
    const saved = process.env.FEATURE_FLAGS;
    try {
      delete process.env.FEATURE_FLAGS;
      assert.deepEqual(readFeatureFlags(), { all: false, names: [] });
      process.env.FEATURE_FLAGS = 'project-budget';
      assert.deepEqual(readFeatureFlags(), { all: false, names: ['project-budget'] });
      process.env.FEATURE_FLAGS = '*';
      assert.deepEqual(readFeatureFlags(), { all: true, names: [] });
      assert.deepEqual(readFeatureFlags({ FEATURE_FLAGS: 'calendar-sync' }), { all: false, names: ['calendar-sync'] });
    } finally {
      if (saved === undefined) delete process.env.FEATURE_FLAGS; else process.env.FEATURE_FLAGS = saved;
    }
  });

  test('a feature is enabled when listed or when every flag is, and an unknown or invalid name is disabled', () => {
    const listed = parseFeatureFlags('project-budget');
    assert.equal(isFeatureEnabled(listed, 'project-budget'), true);
    assert.equal(isFeatureEnabled(listed, 'calendar-sync'), false);
    assert.equal(isFeatureEnabled(parseFeatureFlags('*'), 'calendar-sync'), true);
    assert.equal(isFeatureEnabled(parseFeatureFlags('*'), 'mair-1463'), false);
    assert.equal(isFeatureEnabled(NO_FEATURE_FLAGS, 'project-budget'), false);
    assert.equal(isFeatureEnabled(undefined, 'project-budget'), false);
    assert.equal(isFeatureEnabled(null, 'project-budget'), false);
  });

  test('the shape handed to the client is plain JSON', () => {
    const flags = parseFeatureFlags('calendar-sync,project-budget');
    assert.deepEqual(JSON.parse(JSON.stringify(flags)), flags);
  });
});

describe('MAIR-1463 requireFeature', () => {
  const { requireFeature } = loadRequireFeature();

  test('a page of a disabled feature answers Next\'s 404, an enabled one renders', () => {
    assert.throws(() => requireFeature('project-budget', NO_FEATURE_FLAGS), error => error.digest === 'NEXT_HTTP_ERROR_FALLBACK;404');
    assert.throws(() => requireFeature('project-budget', parseFeatureFlags('calendar-sync')), error => error.digest === 'NEXT_HTTP_ERROR_FALLBACK;404');
    assert.equal(requireFeature('project-budget', parseFeatureFlags('project-budget')), undefined);
    assert.equal(requireFeature('project-budget', parseFeatureFlags('*')), undefined);
  });

  test('without flags given, it reads FEATURE_FLAGS of the server', () => {
    const saved = process.env.FEATURE_FLAGS;
    try {
      delete process.env.FEATURE_FLAGS;
      assert.throws(() => requireFeature('project-budget'), error => error.digest === 'NEXT_HTTP_ERROR_FALLBACK;404');
      process.env.FEATURE_FLAGS = '*';
      assert.equal(requireFeature('project-budget'), undefined);
    } finally {
      if (saved === undefined) delete process.env.FEATURE_FLAGS; else process.env.FEATURE_FLAGS = saved;
    }
  });
});

describe('MAIR-1463 wiring', () => {
  const root = path.join(__dirname, '..');
  const read = file => fs.readFileSync(path.join(root, file), 'utf8');

  test('the root layout reads the flags on the server and hands them to the client provider', () => {
    const layout = read('src/app/layout.tsx');
    assert.match(layout, /const featureFlags = readFeatureFlags\(\);/);
    assert.match(layout, /<FeatureFlagsProvider flags=\{featureFlags\}>/);
  });

  test('no flag goes through a NEXT_PUBLIC_ variable', () => {
    const walk = dir => fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => entry.isDirectory() ? walk(path.join(dir, entry.name)) : [path.join(dir, entry.name)]);
    const offenders = walk(path.join(root, 'src')).filter(file => /\.(tsx?|jsx?)$/.test(file) && /NEXT_PUBLIC_[A-Z_]*FEATURE/.test(fs.readFileSync(file, 'utf8')));
    assert.deepEqual(offenders, []);
    assert.doesNotMatch(read('next.config.ts'), /FEATURE_FLAGS/);
  });

  test('the components of the flags load outside Next.js', () => {
    assert.equal(typeof require('../src/components/FeatureFlagsProvider/index.ts').FeatureFlagsProvider, 'function');
    assert.equal(typeof require('../src/components/FeatureFlagsProvider/index.ts').useFeature, 'function');
    assert.equal(typeof require('../src/components/Feature/index.ts').Feature, 'function');
  });

  test('every local and test stack enables every feature on the front', () => {
    const stacks = fs.readdirSync(root).filter(file => /^docker-compose.*\.ya?ml$/.test(file)).sort();
    assert.deepEqual(stacks, ['docker-compose-accessibility.yml', 'docker-compose-e2e.yml', 'docker-compose-gdpr-simulation.yml', 'docker-compose-performance.yml', 'docker-compose-security.yml', 'docker-compose.yml']);
    for (const stack of stacks) {
      const front = composePolicy.compose(stack)['mairie360-front'];
      assert.ok(front, `${stack} runs the front`);
      assert.equal(composePolicy.environment(front).FEATURE_FLAGS, '*', stack);
    }
    assert.match(read('design-match/start.mjs'), /FEATURE_FLAGS: '\*'/);
  });
});
