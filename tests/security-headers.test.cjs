const assert = require('node:assert/strict');
const { test } = require('node:test');
const { forgedSessionJwt, signedSessionJwt } = require('./support/session-key.cjs');
require('./support/load-ts.cjs');
const { NextRequest } = require('next/server');
const { middleware } = require('../src/middleware.ts');
const { buildContentSecurityPolicy } = require('@mairie360/lib-components/shared');
const nextConfig = require('../next.config.ts').default;

// A session JWT signed by the test key (`JWT_PUBLIC_KEY`), built here so no token literal sits in the source.
const displayToken = signedSessionJwt({ exp: 4102444800 });
const pageRequest = () => new NextRequest('http://localhost:5000/', { headers: { cookie: `accessToken=${displayToken}` } });

test('every page gets a per-request nonce CSP forwarded to Next.js', async () => {
  const first = await middleware(pageRequest());
  const second = await middleware(pageRequest());
  assert.equal(first.status, 200);
  const csp = first.headers.get('content-security-policy');
  const nonce = first.headers.get('x-middleware-request-x-nonce');
  assert.ok(nonce);
  assert.match(csp, new RegExp(`script-src 'self' 'nonce-${nonce}' 'strict-dynamic'`));
  assert.match(csp, new RegExp(`style-src 'self' 'nonce-${nonce}';`));
  // MAIR-1307: no style attribute is left in the front, so the lib CSP refuses them all.
  assert.match(csp, /style-src-attr 'none'/);
  assert.match(csp, /form-action 'self'/);
  assert.match(csp, /frame-ancestors 'none'/);
  assert.equal(first.headers.get('x-middleware-request-content-security-policy'), csp);
  assert.notEqual(second.headers.get('x-middleware-request-x-nonce'), nonce);
});

test('development CSP allows eval for hot reload only', async () => {
  assert.doesNotMatch(buildContentSecurityPolicy('n'), /unsafe-eval/);
  assert.match(buildContentSecurityPolicy('n', true), /script-src [^;]*'unsafe-eval'/);
});

test('static security headers apply to every route and X-Powered-By is disabled', async () => {
  assert.equal(nextConfig.poweredByHeader, false);
  const [rule] = await nextConfig.headers();
  assert.equal(rule.source, '/:path*');
  assert.deepEqual(rule.headers.map(({ key }) => key).sort(), ['Cross-Origin-Embedder-Policy', 'Cross-Origin-Opener-Policy', 'Cross-Origin-Resource-Policy', 'Permissions-Policy', 'Referrer-Policy', 'X-Content-Type-Options', 'X-Frame-Options']);
});
