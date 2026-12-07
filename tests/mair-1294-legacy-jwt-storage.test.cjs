const assert = require('node:assert/strict');
const { readdirSync, readFileSync, statSync } = require('node:fs');
const { join, relative } = require('node:path');
const { test, afterEach } = require('node:test');
require('./support/load-ts.cjs');

const ROOT = join(__dirname, '..');
const { LEGACY_JWT_STORAGE_KEYS, forgetLegacyStoredJwt } = require('../src/lib/legacy-jwt-storage.ts');

const previousWindow = globalThis.window;
afterEach(() => {
  if (previousWindow === undefined) delete globalThis.window;
  else globalThis.window = previousWindow;
});

function sources(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sources(path);
    return /\.(ts|tsx)$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
  });
}

test('MAIR-1294 the legacy session JWT keys are removed and every other key is kept', () => {
  const store = new Map([['mairie360.auth.jwt', 'a'], ['mairie360.projects.jwt', 'b'], ['unrelated.preference', 'keep']]);
  globalThis.window = { localStorage: { removeItem: (key) => store.delete(key) } };
  forgetLegacyStoredJwt();
  assert.deepEqual([...store], [['unrelated.preference', 'keep']]);
  assert.deepEqual([...LEGACY_JWT_STORAGE_KEYS], ['mairie360.auth.jwt', 'mairie360.projects.jwt']);
});

test('MAIR-1294 the wipe never throws, with storage denied or on the server', () => {
  globalThis.window = { get localStorage() { throw new DOMException('denied', 'SecurityError'); } };
  assert.doesNotThrow(() => forgetLegacyStoredJwt());
  delete globalThis.window;
  assert.doesNotThrow(() => forgetLegacyStoredJwt());
});

test('MAIR-1294 no source reads or writes a session JWT in browser storage', () => {
  const offenders = [];
  for (const file of sources(join(ROOT, 'src'))) {
    const text = readFileSync(file, 'utf8');
    const path = relative(ROOT, file);
    if (path === 'src/lib/legacy-jwt-storage.ts') continue;
    if (/mairie360\.(auth|projects)\.jwt/.test(text)) offenders.push(`${path}: names a legacy JWT key`);
    if (/(local|session)Storage\.(getItem|setItem)\([^)]*(jwt|token)/i.test(text)) offenders.push(`${path}: stores a token`);
  }
  assert.deepEqual(offenders, []);
});
