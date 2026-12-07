// MAIR-1341: the probes of the pod call a static GET /api/health instead of rendering the page `/`.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const { ROOT } = require('./support/load-ts.cjs');

const { GET, dynamic } = require(path.join(ROOT, 'src/app/api/health/route.ts'));

test('MAIR-1341 GET /api/health answers 200 ok without calling anything', async () => {
  const originalFetch = global.fetch;
  const calls = [];
  global.fetch = async (...args) => { calls.push(args); throw new Error('no call expected'); };
  try {
    const response = await GET();
    assert.equal(response.status, 200);
    assert.equal(await response.text(), 'ok');
    assert.match(response.headers.get('content-type'), /^text\/plain/);
    assert.deepEqual(calls, []);
  } finally {
    global.fetch = originalFetch;
  }
});

test('MAIR-1341 the health route is static', () => {
  assert.equal(dynamic, 'force-static');
});

test('MAIR-1341 the middleware does not run on /api/health but still runs on the pages', () => {
  const source = fs.readFileSync(path.join(ROOT, 'src/middleware.ts'), 'utf8');
  const matcher = /matcher:\s*\[\s*"([^"]+)"/.exec(source)[1].replace(/\\\\/g, '\\');
  const runsOn = (pathname) => new RegExp(`^${matcher}$`).test(pathname);
  assert.equal(runsOn('/api/health'), false);
  assert.equal(runsOn('/'), true);
});
