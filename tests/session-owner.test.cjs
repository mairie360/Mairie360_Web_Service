const assert = require('node:assert/strict');
const { afterEach, test } = require('node:test');
require('./support/load-ts.cjs');

const { trustedClientIpHeaders } = require('../src/lib/trusted-client-ip.ts');
const { sessionOwner, sessionResume } = require('../src/lib/session-owner.ts');

const NAMES = ['TRUST_INGRESS_IP_HEADERS', 'NODE_ENV', 'COOKIE_DOMAIN', 'MAIRIE360_FRONT_URL', 'MAIRIE360_BFF_URL', 'BFF_MAIRIE360_BASE_URL', 'LOGIN_FRONT_URL'];
const saved = Object.fromEntries(NAMES.map((name) => [name, process.env[name]]));
afterEach(() => {
  for (const [name, value] of Object.entries(saved)) if (value === undefined) delete process.env[name]; else process.env[name] = value;
});
const request = (headers) => ({ headers: new Headers(headers) });

test('MAIR-1267 client address headers are forwarded only when the ingress is trusted', () => {
  const forwarded = request({ 'x-forwarded-for': '203.0.113.7, 10.0.0.2', 'x-real-ip': '203.0.113.7', 'user-agent': 'browser' });
  delete process.env.TRUST_INGRESS_IP_HEADERS;
  assert.deepEqual(trustedClientIpHeaders(forwarded), {});
  process.env.TRUST_INGRESS_IP_HEADERS = '1';
  assert.deepEqual(trustedClientIpHeaders(forwarded), {}, 'only the exact opt-in value');
  process.env.TRUST_INGRESS_IP_HEADERS = 'true';
  assert.deepEqual(trustedClientIpHeaders(forwarded), { 'x-forwarded-for': '203.0.113.7, 10.0.0.2', 'x-real-ip': '203.0.113.7' });
  assert.deepEqual(trustedClientIpHeaders(request({ 'x-forwarded-for': '   ' })), {}, 'blank values are dropped');
  assert.deepEqual(trustedClientIpHeaders(request({})), {});
});

test('MAIR-1267 the session owner renews through the configured single BFF with the shared cookie domain', () => {
  process.env.MAIRIE360_BFF_URL = 'https://bff.mairie.test/';
  process.env.COOKIE_DOMAIN = ' .mairie.test ';
  process.env.NODE_ENV = 'production';
  process.env.MAIRIE360_FRONT_URL = 'https://mairie360.mairie.test';
  process.env.LOGIN_FRONT_URL = ' https://login.mairie.test ';
  assert.equal(sessionOwner.sessionBffUrl(), 'https://bff.mairie.test');
  assert.deepEqual(sessionOwner.cookieOptions(), { secure: true, domain: '.mairie.test' });
  assert.deepEqual(sessionOwner.allowedOrigins(), ['https://mairie360.mairie.test']);
  assert.equal(sessionOwner.trustedHeaders, trustedClientIpHeaders);
  assert.equal(sessionResume.session, sessionOwner);
  assert.equal(sessionResume.loginUrl(), 'https://login.mairie.test');
  assert.equal(sessionResume.frontUrl(), 'https://mairie360.mairie.test');
});

test('MAIR-1267 without configuration the session owner reaches nothing and accepts no origin', () => {
  for (const name of NAMES) delete process.env[name];
  assert.equal(sessionOwner.sessionBffUrl(), '');
  assert.deepEqual(sessionOwner.cookieOptions(), { secure: false, domain: undefined });
  assert.deepEqual(sessionOwner.allowedOrigins(), []);
  assert.equal(sessionResume.loginUrl(), '');
  assert.equal(sessionResume.frontUrl(), '');
});
