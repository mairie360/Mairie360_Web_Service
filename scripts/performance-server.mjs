import { createServer, request as proxyRequest } from 'node:http';
import { spawn } from 'node:child_process';
import { generateKeyPairSync, sign } from 'node:crypto';
import { readFileSync, openSync, closeSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const fixtureFile = fileURLToPath(new URL('../tests/fixtures/performance.json', import.meta.url));
export const fixture = JSON.parse(readFileSync(fixtureFile, 'utf8'));
const delay = milliseconds => new Promise(resolve => setTimeout(resolve, milliseconds));
// The front verifies the session cookie's EdDSA signature (JWT_PUBLIC_KEY): the laboratory signs its session like the
// authentication API, with a key pair of its own run, and hands the front the public half.
const sessionKeys = generateKeyPairSync('ed25519');
const sessionPublicKey = sessionKeys.publicKey.export({ type: 'spki', format: 'pem' }).toString();
function laboratorySessionJwt() {
  const encode = value => Buffer.from(JSON.stringify(value)).toString('base64url');
  const input = `${encode({ alg: 'EdDSA', typ: 'JWT' })}.${encode({ sub: '1', iss: 'mairie360-core', aud: 'mairie360', exp: 4102444800 })}`;
  return `${input}.${sign(null, Buffer.from(input), sessionKeys.privateKey).toString('base64url')}`;
}

/** Loopback-only laboratory fixture. Production frontend code is unchanged. */
export async function startPerformancePreview(source, { port = 0, log = 'performance-server.log' } = {}) {
  const reservation = createServer();
  await new Promise(resolve => reservation.listen(0, '127.0.0.1', resolve));
  const nextPort = reservation.address().port;
  await new Promise(resolve => reservation.close(resolve));
  let child;
  const reads = [];
  // /me is the published Admin BFF route; the older browser facade fixture
  // carries exactly this same contract-shaped profile. Never invent a profile.
  const routes = fixture.module === 'Administrator'
    ? { ...fixture.routes, '/me': fixture.routes['/api/auth/me'] } : fixture.routes;
  const server = createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    if (!url.pathname.startsWith('/_next/') && !/\.[a-z0-9]+$/i.test(url.pathname)) console.log('LAB', req.method, url.pathname);
    if (url.pathname === '/qa/session') {
      const token = laboratorySessionJwt();
      res.writeHead(302, { 'Location': fixture.module === 'Calendars' ? '/?view=month&date=2026-10-15' : '/', 'Cache-Control': 'no-store', ...(fixture.module === 'Login' ? {} : { 'Set-Cookie': `mairie360_lab_session=${token}; Path=/; HttpOnly; SameSite=Lax` }) });
      res.end(); return;
    }
    if (routes[url.pathname]) {
      reads.push({ path: url.pathname, transport: req.headers.authorization ? 'server-bff' : 'browser' });
      await delay(100);
      if (req.method !== 'GET') { res.writeHead(405); res.end(); return; }
      res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify(routes[url.pathname])); return;
    }
    if (fixture.module === 'Messages' && url.pathname === '/stream') {
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', 'X-Mairie360-Stream-Account': encodeURIComponent(String(fixture.routes['/messaging/bootstrap'].currentUser.id)) });
      res.write(': keep-alive\n\n');
      const timer = setInterval(() => res.write(': keep-alive\n\n'), 10000);
      req.once('close', () => clearInterval(timer)); return;
    }
    const labCookie = (req.headers.cookie ?? '').split(';').map(value => value.trim()).find(value => value.startsWith('mairie360_lab_session='));
    // The front runs in production, where its access cookie is `__Host-accessToken`; the plain name is kept for the
    // baseline build of a base branch that predates it.
    const labToken = labCookie ? labCookie.slice('mairie360_lab_session='.length) : '';
    const proxyHeaders = { ...req.headers, cookie: labToken ? `__Host-accessToken=${labToken}; accessToken=${labToken}` : '' };
    if (url.pathname !== '/' && !url.pathname.startsWith('/_next/') && !/\.[a-z0-9]+$/i.test(url.pathname)) { res.writeHead(404, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ error: { message: 'No laboratory fixture for this route' } })); return; }
    const upstream = proxyRequest({ hostname: '127.0.0.1', port: nextPort, path: req.url, method: req.method, headers: proxyHeaders }, response => {
      res.writeHead(response.statusCode, response.headers); response.pipe(res);
    });
    upstream.once('error', () => { if (!res.headersSent) res.writeHead(502); res.end(); });
    req.pipe(upstream);
  });
  await new Promise(resolve => server.listen(port, '127.0.0.1', resolve));
  const origin = `http://${process.env.PERFORMANCE_BROWSER_HOST ?? 'localhost'}:${server.address().port}`;
  const environment = { ...process.env, NODE_ENV: 'production', NEXT_TELEMETRY_DISABLED: '1', COOKIE_DOMAIN: '' };
  delete environment.NODE_AUTH_TOKEN;
  for (const prefix of ['LOGIN', 'PROJECT', 'CALENDAR', 'MESSAGE', 'ELEARNING', 'ADMINISTRATION', 'DASHBOARD', 'SETTINGS', 'MAIRIE360']) environment[`${prefix}_FRONT_URL`] = origin;
  // Exercise actual server reads against the same delayed loopback fixture.
  // Without these runtime values an SSR benchmark would measure the client fallback.
  environment.MAIRIE360_BFF_URL = origin;
  environment.JWT_PUBLIC_KEY = sessionPublicKey;
  const fd = openSync(log, 'w');
  child = spawn(process.execPath, [path.join(source, 'node_modules/next/dist/bin/next'), 'start', '--hostname', '127.0.0.1', '--port', String(nextPort)], { cwd: source, env: environment, stdio: ['ignore', fd, fd] });
  closeSync(fd);
  const close = async () => {
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
    if (child.exitCode !== null) return;
    const exit = new Promise(resolve => child.once('exit', resolve));
    child.kill('SIGTERM');
    const timer = setTimeout(() => child.kill('SIGKILL'), 5000);
    await exit; clearTimeout(timer);
  };
  try {
    let ready = false;
    for (let attempt = 0; attempt < 120; attempt++) {
      if (child.exitCode !== null) throw new Error('Production server stopped before readiness; inspect its log.');
      try { await fetch(`http://127.0.0.1:${nextPort}/favicon.ico`); ready = true; break; } catch { await delay(250); }
    }
    if (!ready) throw new Error('Production server did not become ready.');
    return { origin, close, reads: () => reads.map(read => ({ ...read })) };
  } catch (error) { await close(); throw error; }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const preview = await startPerformancePreview(path.resolve(process.env.PERFORMANCE_SOURCE ?? '.'), { port: Number(process.env.PERFORMANCE_PORT ?? 0) });
  console.log(`${fixture.module}: ${preview.origin}/qa/session`);
  for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, async () => { await preview.close(); process.exit(); });
}
