const assert = require('node:assert/strict');
const { test, afterEach } = require('node:test');
require('./support/load-ts.cjs');
const { NextRequest } = require('next/server');
const { proxyBffRequest, forwardToBff } = require('../src/lib/bff-proxy.ts');
const originalFetch = global.fetch;
const originalBffUrl = process.env.MAIRIE360_BFF_URL;
const originalFallbackUrl = process.env.BFF_MAIRIE360_BASE_URL;
afterEach(() => {
  global.fetch = originalFetch;
  if (originalBffUrl === undefined) delete process.env.MAIRIE360_BFF_URL;
  else process.env.MAIRIE360_BFF_URL = originalBffUrl;
  if (originalFallbackUrl === undefined) delete process.env.BFF_MAIRIE360_BASE_URL;
  else process.env.BFF_MAIRIE360_BASE_URL = originalFallbackUrl;
});

test('proxy preserves query, cookie authority, data, and upstream status', async () => {
  process.env.MAIRIE360_BFF_URL = 'http://bff.example';
  let called;
  global.fetch = async (url, init) => { called = { url: String(url), init }; return Response.json({ id: '42', value: null }, { status: 201 }); };
  const request = new NextRequest('http://localhost/health?q=a%26b', { headers: { cookie: 'accessToken=test-session', Authorization: 'Bearer test-session' } });
  const response = await proxyBffRequest(request, { params: Promise.resolve({ path: ['health'] }) });
  assert.equal(response.status, 201); assert.deepEqual(await response.json(), { id: '42', value: null });
  assert.equal(new URL(called.url).search, '?q=a%26b'); assert.equal(called.init.headers.get('Authorization'), 'Bearer test-session');
  assert.equal(called.init.headers.get('cookie'), null); assert.equal(called.init.redirect, 'manual');
});
test('undeclared uploads are refused before network', async () => {
  global.fetch = () => assert.fail('unknown upload must not reach a service');
  const result = await forwardToBff(new NextRequest('http://localhost/upload', { method: 'POST', body: Uint8Array.from([0,255,128,13]) }), 'http://bff.example', '/files');
  assert.equal(result.status,404);
});
test('contract rejects unknown routes and methods before contacting the BFF', async () => {
  global.fetch = async () => { throw new Error('must not be called'); };
  const missing = await proxyBffRequest(new NextRequest('http://localhost/unknown'), { params: Promise.resolve({ path: ['unknown'] }) });
  assert.equal(missing.status, 404);
  const wrongMethod = await proxyBffRequest(new NextRequest('http://localhost/health', { method: 'DELETE' }), { params: Promise.resolve({ path: ['health'] }) });
  assert.equal(wrongMethod.status, 405); assert.match(wrongMethod.headers.get('Allow'), /GET/);
});
test('permission errors stay explicit without adopting BFF credential cookies', async () => {
  global.fetch = async () => Response.json({ message: 'Denied' }, { status: 403, headers: { 'Set-Cookie': 'accessToken=; Max-Age=0; Path=/; HttpOnly' } });
  const result = await forwardToBff(new NextRequest('http://localhost/health'), 'http://bff.example', '/health');
  assert.equal(result.status,403);assert.deepEqual(await result.json(),{message:'Denied'});assert.equal(result.headers.get('set-cookie'),null);
});
test('unavailable BFF produces a controlled error', async () => {
  global.fetch = async () => { throw new Error('connection refused'); };
  const result = await forwardToBff(new NextRequest('http://localhost/health'), 'http://bff.example', '/health');
  assert.equal(result.status, 502); assert.equal(result.headers.get('Cache-Control'), 'no-store');
});

for (const [name, value] of [
  ['missing', undefined],
  ['empty', ''],
  ['malformed', 'not-a-url'],
  ['unsupported protocol', 'file:///tmp/bff'],
  ['embedded credentials', 'http://user:password@example.test'],
]) {
  test(`${name} BFF URL returns an uncached 503 without an upstream call`, async () => {
    if (value === undefined) delete process.env.MAIRIE360_BFF_URL;
    else process.env.MAIRIE360_BFF_URL = value;
    delete process.env.BFF_MAIRIE360_BASE_URL;
    global.fetch = async () => { throw new Error('must not be called'); };

    const response = await proxyBffRequest(new NextRequest('http://localhost/health'), { params: Promise.resolve({ path: ['health'] }) });

    assert.equal(response.status, 503);
    assert.equal(response.headers.get('Cache-Control'), 'no-store');
    assert.deepEqual(await response.json(), { error: { message: 'Le service n’est pas configuré.' } });
  });
}
