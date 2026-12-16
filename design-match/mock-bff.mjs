// MAIR-1388: simulated single BFF of the version comparison (mairie360/CICD actions/design-match). It answers the
// front from the shared dataset (dataset.mjs) under the scenario the engine asks for before each frame, and the
// smallest contract answer for any other operation. No dependency: node and contracts/openapi.json only.
//
//   POST /__design-match/scenario {"scenario": "<name>"}   serve that scenario until the next one
//   GET  /__design-match/cookies                           the session cookie of the browser (plan cookiesUrl)
//   GET  /__design-match/ready                             200 once the front answers (plan server.ready)
//
// The session token is a JWT signed here with a key pair drawn at start (EdDSA, issuer and audience of the
// authentication service): since lib-components 3 the front's guard checks its signature against JWT_PUBLIC_KEY,
// which start.mjs hands the front. The key lives only for the run: nothing here is a credential.

import { generateKeyPairSync, sign } from 'node:crypto';
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { createSampler, matchTemplate } from './contract-sample.mjs';
import { scenarios } from './dataset.mjs';

const contract = JSON.parse(readFileSync(fileURLToPath(new URL('../contracts/openapi.json', import.meta.url)), 'utf8'));
const sampler = createSampler(contract);

const base64url = value => Buffer.from(JSON.stringify(value)).toString('base64url');
const sessionKey = generateKeyPairSync('ed25519');
/** The public half of the run's session key (PEM), for the front's JWT_PUBLIC_KEY. */
export const sessionPublicKey = sessionKey.publicKey.export({ type: 'spki', format: 'pem' });
/** Session of Claire Martin (user 1, Admin), valid long after the frozen clock and the run, signed with the run's key. */
export const sessionToken = () => {
  const input = `${base64url({ alg: 'EdDSA', typ: 'JWT' })}.${base64url({ sub: '1', role: 'Admin', iss: 'mairie360-core', aud: 'mairie360', exp: 4102444800 })}`;
  return `${input}.${sign(null, Buffer.from(input), sessionKey.privateKey).toString('base64url')}`;
};
/** The front runs its production build (start.mjs), whose session cookie is host-only and Secure (MAIR-1287). */
export const SESSION_COOKIE = '__Host-accessToken';

/** The answer of `method path` under `scenario`: { status, body, delay }. */
export function answerFor(scenarioName, method, pathname) {
  const scenario = scenarios[scenarioName];
  if (!scenario) return { status: 400, body: { error: { code: 'BAD_REQUEST', message: `Unknown scenario ${scenarioName}.`, details: [] } } };
  const template = matchTemplate(contract, method, pathname);
  if (!template) return { status: 404, body: { error: { code: 'NOT_FOUND', message: 'Route not found', details: [] } } };
  const key = `${method.toUpperCase()} ${template}`;
  const delay = scenario.delay ?? 0;
  if (scenario.errors?.includes(key)) {
    return { status: 503, delay, body: { error: { code: 'SERVICE_UNAVAILABLE', message: 'The service is unavailable.', details: [] } } };
  }
  const listed = scenario.answers && key in scenario.answers ? scenario.answers[key] : scenarios.default.answers[key];
  const body = listed !== undefined ? listed : sampler.answer(method, template);
  return { status: body === undefined ? 204 : 200, body, delay };
}

const send = (response, status, body) => {
  if (body === undefined) { response.writeHead(status); response.end(); return; }
  const payload = JSON.stringify(body);
  response.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  response.end(payload);
};

/** Starts the simulated BFF; `frontReady()` tells whether the front answers (for /__design-match/ready). */
export function startMockBff({ port = 4010, host = '127.0.0.1', frontReady = async () => true, log = () => {} } = {}) {
  let current = 'default';
  const pending = new Set();
  const server = createServer((request, response) => {
    const url = new URL(request.url, 'http://mock.invalid');
    if (url.pathname === '/__design-match/scenario' && request.method === 'POST') {
      let raw = '';
      request.on('data', chunk => { raw += chunk; });
      request.on('end', () => {
        const name = (() => { try { return JSON.parse(raw).scenario; } catch { return undefined; } })();
        if (!scenarios[name]) { send(response, 400, { error: `unknown scenario ${name}` }); return; }
        current = name;
        // A held read of the previous scenario must not answer into the next frame.
        for (const timer of pending) clearTimeout(timer);
        pending.clear();
        log(`scenario ${name}`);
        send(response, 204);
      });
      return;
    }
    if (url.pathname === '/__design-match/cookies') { send(response, 200, [{ name: SESSION_COOKIE, value: sessionToken(), path: '/', secure: true }]); return; }
    if (url.pathname === '/__design-match/ready') {
      frontReady().then(ok => send(response, ok ? 200 : 503, { ready: ok }), () => send(response, 503, { ready: false }));
      return;
    }
    request.resume();
    const { status, body, delay } = answerFor(current, request.method, url.pathname);
    if (!delay) { send(response, status, body); return; }
    const timer = setTimeout(() => { pending.delete(timer); send(response, status, body); }, delay);
    pending.add(timer);
  });
  // The messaging WebSocket is not simulated: the upgrade is refused and the page shows its offline state.
  server.on('upgrade', (_request, socket) => socket.destroy());
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, () => resolve({ url: `http://${host}:${server.address().port}`, close: () => new Promise(done => { for (const timer of pending) clearTimeout(timer); server.closeAllConnections?.(); server.close(done); }) }));
  });
}
