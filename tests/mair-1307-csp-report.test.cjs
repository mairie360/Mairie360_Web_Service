const assert = require('node:assert/strict');
const { afterEach, beforeEach, test } = require('node:test');
require('./support/load-ts.cjs');

const { POST } = require('../src/app/api/csp-report/route.ts');
const { CSP_REPORT_DRAIN_BYTES, CSP_REPORT_MAX_BYTES, summarizeCspReports } = require('../src/lib/csp-report.ts');

// MAIR-1307: the CSP refuses inline style attributes and reports violations to this front's own
// /api/csp-report. The route is public: it reads a capped body, logs one sanitized line per violation
// (directive, blocked origin or keyword, page path) and answers 204.
const originalWarn = console.warn;
let lines;
beforeEach(() => { lines = []; console.warn = (...args) => lines.push(args.join(' ')); });
afterEach(() => { console.warn = originalWarn; });

const post = (body, type) => POST(new Request('https://mairie.test/api/csp-report', {
  method: 'POST', headers: type ? { 'content-type': type } : {}, body: typeof body === 'string' ? body : JSON.stringify(body),
}));

test('MAIR-1307 a report-uri report (application/csp-report) is logged without query string nor personal data', async () => {
  const response = await post({ 'csp-report': {
    'document-uri': 'https://mairie.test/parametres?email=camille%40mairie.fr#profil',
    'violated-directive': 'style-src-attr',
    'effective-directive': 'style-src-attr',
    'blocked-uri': 'inline',
    'source-file': 'https://mairie.test/_next/static/chunks/app.js?token=secret',
    'script-sample': 'color: red; /* camille@mairie.fr */',
  } }, 'application/csp-report');
  assert.equal(response.status, 204);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.equal(await response.text(), '');
  assert.deepEqual(lines, ['[csp-report] directive=style-src-attr blocked=inline document=/parametres']);
});

test('MAIR-1307 Reporting API batches (application/reports+json) keep only the origin of a blocked URL', async () => {
  const response = await post([
    { type: 'csp-violation', url: 'https://mairie.test/projets/12?q=x', body: { documentURL: 'https://mairie.test/projets/12?q=x', effectiveDirective: 'img-src', blockedURL: 'https://tracker.example/pixel.gif?user=42' } },
    { type: 'deprecation', body: { id: 'x' } },
    { type: 'csp-violation', body: { documentURL: 'https://mairie.test/', effectiveDirective: 'script-src-elem', blockedURL: 'eval' } },
  ], 'application/reports+json');
  assert.equal(response.status, 204);
  assert.deepEqual(lines, [
    '[csp-report] directive=img-src blocked=https://tracker.example document=/projets/12',
    '[csp-report] directive=script-src-elem blocked=eval document=/',
  ]);
});

test('MAIR-1307 forged fields cannot inject a log line or leak a value', () => {
  const [summary] = summarizeCspReports({ 'csp-report': {
    'document-uri': 'https://mairie.test/a\r\n[csp-report] directive=fake',
    'violated-directive': 'style-src\r\nINJECTED',
    'blocked-uri': 'not a url\nwith camille@mairie.fr',
  } });
  assert.deepEqual(summary, { directive: 'style-src', blocked: 'other', documentPath: '/a[csp-report]%20directive=fake' });
  assert.ok(!/[\r\n]/.test(Object.values(summary).join('')));
  assert.deepEqual(summarizeCspReports({ 'csp-report': {} }), [{ directive: 'unknown', blocked: 'none', documentPath: 'unknown' }]);
  assert.deepEqual(summarizeCspReports([null, 'x', { type: 'csp-violation' }]), []);
  assert.deepEqual(summarizeCspReports({ 'csp-report': { 'blocked-uri': 'data:image/png;base64,AAAA' } })[0].blocked, 'data');
  assert.equal(summarizeCspReports(Array.from({ length: 50 }, () => ({ 'csp-report': {} }))).length, 10);
});

test('MAIR-1307 refuses other content types, oversized and malformed bodies without logging', async () => {
  assert.equal((await post({ 'csp-report': {} }, 'text/plain')).status, 415);
  assert.equal((await post({ 'csp-report': {} })).status, 415);
  const big = JSON.stringify({ 'csp-report': { 'document-uri': `https://mairie.test/${'a'.repeat(CSP_REPORT_MAX_BYTES)}` } });
  // Streamed without Content-Length: the cap is enforced on the bytes read.
  const stream = new ReadableStream({ start(controller) { controller.enqueue(new TextEncoder().encode(big)); controller.close(); } });
  const streamed = await POST(new Request('https://mairie.test/api/csp-report', { method: 'POST', headers: { 'content-type': 'application/csp-report' }, body: stream, duplex: 'half' }));
  assert.equal(streamed.status, 413);
  assert.equal((await POST(new Request('https://mairie.test/api/csp-report', { method: 'POST', headers: { 'content-type': 'application/csp-report', 'content-length': String(CSP_REPORT_MAX_BYTES + 1) }, body: 'x' }))).status, 413);
  assert.equal((await post('{not json', 'application/csp-report')).status, 400);
  assert.deepEqual(lines, []);
});

// MAIR-1307 (review): cancelling an open upload closes the connection under the answer, so an oversized body is read
// to its end and dropped, and only an upload past the drain cap is cancelled.
const chunkedUpload = (bytes) => {
  let sent = 0; let cancelled = false; let finished = false;
  const chunk = new Uint8Array(4096).fill(0x61);
  const body = new ReadableStream({
    pull(controller) {
      if (sent >= bytes) { finished = true; controller.close(); return; }
      controller.enqueue(chunk); sent += chunk.byteLength;
    },
    cancel() { cancelled = true; },
  });
  const request = new Request('https://mairie.test/api/csp-report', { method: 'POST', headers: { 'content-type': 'application/csp-report' }, body, duplex: 'half' });
  return { request, state: () => ({ cancelled, finished }) };
};

test('MAIR-1307 an oversized chunked report is drained, not cancelled, before its 413', async () => {
  const upload = chunkedUpload(CSP_REPORT_MAX_BYTES * 4);
  assert.equal((await POST(upload.request)).status, 413);
  assert.deepEqual(upload.state(), { cancelled: false, finished: true });
  assert.deepEqual(lines, []);
});

test('MAIR-1307 an upload past the drain cap is cancelled with its 413', async () => {
  const upload = chunkedUpload(CSP_REPORT_DRAIN_BYTES * 2);
  assert.equal((await POST(upload.request)).status, 413);
  assert.deepEqual(upload.state(), { cancelled: true, finished: false });
});

test('MAIR-1307 the report path is a route of this front, outside the BFF contract and the page guard', () => {
  const contract = require('../contracts/openapi.json');
  assert.ok(!Object.keys(contract.paths).some((path) => path === '/api/csp-report' || path.startsWith('/api/')));
  const { config } = require('../src/middleware.ts');
  const page = new RegExp(`^${config.matcher[0]}$`);
  assert.ok(!page.test('/api/csp-report'), 'the guard does not ask a session for a report');
  assert.ok(page.test('/parametres'));
});
