const assert = require('node:assert/strict');
const path = require('node:path');
const { test } = require('node:test');
const { ROOT } = require('./support/load-ts.cjs');
const { browserPaths, bySpecificity } = require('../src/lib/contract-paths.ts');

const contract = require(path.join(ROOT, 'contracts', 'openapi.json'));
const METHODS = ['get', 'post', 'put', 'patch', 'delete'];
const isParameter = (segment) => /^\{[^}]+\}$/.test(segment);
const segments = (template) => template.split('/').filter(Boolean);

/** The template the proxy picks for a request path: the first one of the list that matches (lib-components). */
function firstMatch(paths, requestPath) {
  const parts = segments(requestPath);
  return Object.keys(paths).find((template) => {
    const expected = segments(template);
    return expected.length === parts.length && expected.every((segment, index) => isParameter(segment) || segment === parts[index]);
  });
}

test('MAIR-1235 a literal path is listed before the parameterised path that would also match it', () => {
  const ordered = Object.keys(bySpecificity({ '/projects/{projectId}': 1, '/projects/bulk-delete': 2, '/a/{b}/c': 3, '/a/b/{c}': 4, '/health': 5 }));
  assert.ok(ordered.indexOf('/projects/bulk-delete') < ordered.indexOf('/projects/{projectId}'));
  assert.ok(ordered.indexOf('/a/b/{c}') < ordered.indexOf('/a/{b}/c'));
  assert.equal(ordered.length, 5);
});

test('MAIR-1235 the order keeps every path and its operations, and the contract order between equals', () => {
  const ordered = bySpecificity(contract.paths);
  assert.deepEqual(Object.keys(ordered).sort(), Object.keys(contract.paths).sort());
  for (const [template, operations] of Object.entries(contract.paths)) assert.equal(ordered[template], operations);
  assert.deepEqual(Object.keys(bySpecificity({ '/b': 1, '/a': 2, '/{x}': 3, '/c': 4 })), ['/b', '/a', '/c', '/{x}']);
});

test('MAIR-1235 every operation of the contract is the one the proxy resolves for its own path', () => {
  const ordered = bySpecificity(contract.paths);
  const mismatched = [];
  for (const [template, operations] of Object.entries(contract.paths)) {
    // A literal segment stays as is; a parameter takes a value no literal sibling uses.
    const requestPath = `/${segments(template).map((segment) => (isParameter(segment) ? '42' : segment)).join('/')}`;
    const resolved = firstMatch(ordered, requestPath);
    for (const method of METHODS.filter((name) => operations[name])) {
      if (!ordered[resolved]?.[method]) mismatched.push(`${method.toUpperCase()} ${template} resolved to ${resolved}`);
    }
  }
  assert.deepEqual(mismatched, []);
});

test('MAIR-1235 in the raw contract order POST /projects/bulk-delete would be taken for /projects/{projectId}', () => {
  // The reason of the ordering: this is the declaration order of the single BFF's contract.
  assert.equal(firstMatch(contract.paths, '/projects/bulk-delete'), '/projects/{projectId}');
  assert.equal(contract.paths['/projects/{projectId}'].post, undefined);
  assert.equal(firstMatch(bySpecificity(contract.paths), '/projects/bulk-delete'), '/projects/bulk-delete');
});

test('MAIR-1267 the session renewal and end of the contract stay out of the paths the browser may reach', () => {
  assert.ok(contract.paths['/auth/refresh']?.post && contract.paths['/auth/logout']?.post, 'the single BFF declares both');
  const reachable = browserPaths(contract.paths);
  assert.equal(reachable['/auth/refresh'], undefined);
  assert.equal(reachable['/auth/logout'], undefined);
  assert.deepEqual(Object.keys(reachable).sort(), Object.keys(contract.paths).filter((template) => !template.startsWith('/auth/')).sort());
});
