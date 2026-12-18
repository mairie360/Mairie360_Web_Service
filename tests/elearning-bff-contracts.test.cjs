const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const composePolicy = require('./support/compose-policy.cjs');
const { describe, test } = require('node:test');
const { root } = require('./support/elearning/load-typescript.cjs');
const { loadOrvalContract, resolveOrvalPackage } = require('./support/orval-contract.ts');
const { PUBLISHED_CONTRACT_PACKAGE, contractSnapshot } = require('./support/elearning/mocked-front.ts');
const fixtures = require('./support/elearning/elearning-fixtures.ts');

// Le front ne consomme qu'un BFF : BFF_Elearning, dans une version publiée X.Y.Z.
// - Le paquet @mairie360/bff-mairie360-openapi (version épinglée) pilote le mock des tests ;
// - contracts/openapi.json, allowlist du proxy et source de src/contracts/bff.d.ts, doit déclarer les mêmes opérations.
// Les opérations appelées sont relues dans src/lib/elearning-api.ts pour ne pas diverger de la liste ci-dessous.

const published = loadOrvalContract(PUBLISHED_CONTRACT_PACKAGE);
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

/** Opérations BFF E-learning appelées par le navigateur, toutes via src/lib/elearning-api.ts. */
const ELEARNING_OPERATIONS = [
  'GET /elearning/catalog',
  'GET /elearning/profile',
  'POST /elearning/courses/{courseId}/start',
  'POST /elearning/courses/{courseId}/contents/{contentId}/complete',
  'POST /elearning/courses/{courseId}/rating',
  'GET /elearning/courses/{courseId}/reviews',
  'POST /elearning/courses/{courseId}/reviews',
  'POST /elearning/admin/courses',
  'PATCH /elearning/admin/courses/{courseId}',
  'DELETE /elearning/admin/courses/{courseId}',
  'GET /elearning/training-time',
  'GET /elearning/certificates',
  'GET /elearning/courses/{courseId}/certificate',
  'GET /elearning/courses/{courseId}/chapters/{chapterId}/contents/{contentId}/file',
  'GET /elearning/admin/stats',
  'POST /elearning/admin/courses/{courseId}/reminders',
  'GET /elearning/admin/courses/{courseId}/learners',
  'GET /elearning/admin/agents',
  'POST /elearning/admin/courses/{courseId}/learners',
  'DELETE /elearning/admin/courses/{courseId}/learners/{userId}',
  // The presigned upload of a new PDF or video.
  'POST /elearning/admin/uploads',
];

const operations = (contract) => Object.entries(contract.document.paths)
  .flatMap(([template, methods]) => Object.keys(methods).map((method) => `${method.toUpperCase()} ${template}`)).sort();

function successSchema(contract, method, pathname, status) {
  const match = contract.match(method, pathname);
  assert.ok(match, `${method} ${pathname} absent de ${contract.title}`);
  const { documented, schema } = contract.responseSchema(match, status);
  assert.ok(documented && schema, `${status} ${method} ${pathname} non documenté dans ${contract.title}`);
  return schema;
}

/** Valide contre le paquet publié et contre la copie versionnée. */
function valid(method, pathname, status, body) {
  const json = JSON.parse(JSON.stringify(body));
  for (const contract of [published, contractSnapshot]) {
    assert.deepEqual(contract.validate(successSchema(contract, method, pathname, status), json), [], contract === published ? 'paquet publié' : 'contracts/openapi.json');
  }
}

describe('single published BFF contract', () => {
  test('src/lib/elearning-api.ts calls exactly the consumed operations through the generated client', () => {
    const source = read('src/modules/elearning/lib/elearning-api.ts');
    const generated = read('node_modules/@mairie360/bff-mairie360-openapi/endpoints/bffMairie360.ts');
    const calls = [...source.matchAll(/bffElearning\.(\w+)\(/g)].map(([, name]) => {
      // The generated function names the operation: its URL template and method come from the package.
      const body = generated.match(new RegExp(`const ${name} = \\([\\s\\S]*?axiosInstance\\.(\\w+)\\(\\s*\`([^\`]+)\``));
      assert.ok(body, `${name} is not a generated operation`);
      return `${body[1].toUpperCase()} ${body[2].replace(/\$\{(\w+)\}/g, '{$1}')}`;
    });
    assert.deepEqual([...new Set(calls)].sort(), [...ELEARNING_OPERATIONS].sort());
    assert.deepEqual(ELEARNING_OPERATIONS.filter((operation) => !operations(published).includes(operation)), []);
    assert.doesNotMatch(source, /["'`]\/elearning\b/);
  });
});

describe('fixtures conform to the published contract', () => {
  test('BFF E-learning success responses', () => {
    valid('get', '/elearning/catalog', 200, fixtures.catalogResponse());
    valid('get', '/elearning/catalog', 200, fixtures.catalogResponse([], fixtures.currentUser({ isAdmin: true, role: 'Admin' })));
    valid('get', '/elearning/profile', 200, fixtures.profileResponse());
    valid('post', '/elearning/courses/c/start', 200, { course: fixtures.course('c', { statusValue: 'in-progress', progress: 10 }) });
    valid('post', '/elearning/courses/c/contents/x/complete', 200, fixtures.contentCompleteResponse());
    valid('post', '/elearning/courses/c/rating', 200, fixtures.ratingResponse());
    valid('get', '/elearning/courses/c/reviews', 200, { reviews: [{ id: '2', author: 'Claire Martin', rating: 4, comment: 'Formation claire et utile.', updatedAt: '2026-12-11T10:00:00Z' }] });
    valid('post', '/elearning/courses/c/reviews', 200, { id: '2', author: 'Claire Martin', rating: 4, comment: 'Formation claire et utile.', updatedAt: '2026-12-11T10:00:00Z' });
    valid('post', '/elearning/admin/courses', 201, fixtures.adminCourseResponse(fixtures.course('nouveau')));
    valid('patch', '/elearning/admin/courses/c', 200, fixtures.adminCourseResponse(fixtures.course('c')));
    valid('get', '/elearning/training-time', 200, fixtures.trainingTimeResponse(2026));
    valid('get', '/elearning/admin/stats', 200, fixtures.adminStatsResponse());
    valid('post', '/elearning/admin/courses/c/reminders', 200, { sent: 2 });
    valid('get', '/elearning/courses/c/chapters/h/contents/x/file', 200, { url: 'https://storage.example/signed' });
    valid('delete', '/elearning/admin/courses/c', 200, { deleted: true, courseId: 'c' });
  });

  test('errors use the ErrorResponse envelope; orval only types success statuses', () => {
    for (const contract of [published, contractSnapshot]) {
      assert.deepEqual(contract.validate(contract.schema('ErrorResponse'), fixtures.apiError('NOT_FOUND', 'Formation introuvable.')), []);
      // Scenario codes are mapped to the published enum.
      assert.deepEqual(contract.validate(contract.schema('ErrorResponse'), fixtures.apiError('COURSE_NOT_FOUND', 'Formation introuvable.')), []);
    }
    assert.equal(published.responseSchema(published.match('get', '/elearning/catalog'), 401).documented, false);
  });
});

describe('contract validator', () => {
  test('reports wrong types, missing properties and enum violations', () => {
    const invalid = fixtures.catalogResponse([fixtures.course('c', { statusValue: 'paused', progress: 150 })]);
    delete invalid.catalog.emptyLabel;
    const errors = contractSnapshot.validate(successSchema(contractSnapshot, 'get', '/elearning/catalog', 200), invalid);
    assert.ok(errors.some((error) => error.includes('$.catalog.emptyLabel: propriété requise manquante')), errors.join('\n'));
    assert.ok(errors.some((error) => error.includes('statusValue: valeur "paused" hors enum')), errors.join('\n'));
    assert.ok(errors.some((error) => error.includes('progress: 150 > maximum 100')), errors.join('\n'));
  });

  test('rejects operations absent from the contract', () => {
    assert.match(published.validateRequest('PUT', new URL('http://bff/elearning/catalog')).errors[0], /n'existe pas dans le contrat bff_mairie360/);
    assert.equal(published.match('get', '/elearning/admin/courses'), undefined);
    // The single BFF serves no sign-in; it only declares the renewal and end of the session the front owns.
    assert.equal(published.match('post', '/auth/login'), undefined);
    assert.equal(published.match('get', '/auth/logout'), undefined);
  });
});
