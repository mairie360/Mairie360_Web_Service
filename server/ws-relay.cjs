'use strict';

/**
 * Relay of the WebSockets of the single BFF: browser `GET /ws` (messaging) and `GET /notifications/ws` (the header
 * bell, MAIR-1399) on the front origin → the same path of the single BFF.
 *
 * A Next.js route handler cannot accept an HTTP upgrade, so the Node server around Next (`server.cjs`) hands every
 * upgrade of these contract paths to this relay. It follows the frozen contract (Message_API
 * `docs/en/realtime-websocket.md`): it checks the handshake, the `Origin` and the `accessToken` cookie before any
 * upstream call, forwards no cookie but `Authorization: Bearer <accessToken>`, upgrades the browser only once the BFF
 * accepted, then passes frames, pings and closes through. A refusal is a real HTTP status with the front's error body.
 */
const { STATUS_CODES } = require('node:http');

const MAX_FRAME_BYTES = 4096;
/** Socket paths of the contract this relay serves, each relayed to the same path of the single BFF. */
const RELAYED_PATHS = Object.freeze(['/ws', '/notifications/ws']);
const HANDSHAKE_TIMEOUT_MS = 10_000;
// Sockets held at once (handshakes in progress included): every one costs an upstream connection to the BFF.
const MAX_SOCKETS = 1000;
const MAX_SOCKETS_PER_CLIENT = 20;
const TOO_MANY = 'Trop de connexions en temps réel sont ouvertes. Réessayez dans quelques instants.';
const UPSTREAM_UNAVAILABLE = 1013;
const SESSION_EXPIRED = 'Votre session a expiré. Veuillez vous reconnecter.';
const UNAVAILABLE = 'La réception en temps réel est temporairement indisponible.';
const cookieValue = value => typeof value === 'string' && /^[\x21\x23-\x2b\x2d-\x3a\x3c-\x5b\x5d-\x7e]+$/.test(value);

/** Origin of a configured public URL, or `undefined` when it is missing or not an http(s) URL. */
function publicOrigin(value) {
  try {
    const url = new URL(String(value ?? '').trim());
    return ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password ? url.origin : undefined;
  } catch { return undefined; }
}

/** The BFF's `/ws` as a `ws:`/`wss:` URL, or `undefined` when the BFF URL is not configured. */
function upstreamSocketUrl(baseUrl, path) {
  try {
    const url = new URL(`${String(baseUrl ?? '').trim().replace(/\/+$/, '')}${path}`);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) return undefined;
    url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
    return url.toString();
  } catch { return undefined; }
}

/**
 * Name of this front's access cookie: host-only `__Host-accessToken` on HTTPS (production), the plain name otherwise,
 * as the session handlers of the lib set it.
 */
function accessCookieName(env = process.env) {
  return env.NODE_ENV === 'production' ? '__Host-accessToken' : 'accessToken';
}

/**
 * This front's access cookie when it is a JWT (three base64url segments, a JSON payload with a numeric `exp`) that
 * has not expired. Anything else is refused before any upstream call: the session cookie is always such a JWT, and
 * relaying arbitrary values would let a client make the BFF verify junk at will.
 */
function liveAccessToken(cookieHeader, now = Date.now(), name = accessCookieName()) {
  const token = String(cookieHeader ?? '').split(';').map(part => part.trim())
    .find(part => part.startsWith(name + '='))?.slice(name.length + 1);
  if (!cookieValue(token)) return undefined;
  const segments = token.split('.');
  if (segments.length !== 3 || !segments.every(segment => /^[A-Za-z0-9_-]+$/.test(segment))) return undefined;
  try {
    const { exp } = JSON.parse(Buffer.from(segments[1], 'base64url').toString('utf8'));
    return typeof exp === 'number' && exp * 1000 > now ? token : undefined;
  } catch { return undefined; }
}

/**
 * The client's address for the per-client cap, or `undefined` when it is not known. Behind the ingress every socket
 * comes from the ingress pod, so only its `X-Real-IP` (or the last `X-Forwarded-For` hop, the one the ingress added)
 * tells the agents apart, and only when the deployment says the ingress owns those headers
 * (`TRUST_INGRESS_IP_HEADERS=true`, like the HTTP proxy): a browser could forge them otherwise. Without that opt-in
 * the TCP peer may be the ingress itself, so only the global cap applies (a per-client cap would then hold every
 * agent of the instance together).
 */
function clientAddress(request, trustIngressHeaders) {
  if (!trustIngressHeaders) return undefined;
  const realIp = String(request.headers['x-real-ip'] ?? '').trim();
  if (realIp) return realIp;
  const hops = String(request.headers['x-forwarded-for'] ?? '').split(',').map(hop => hop.trim()).filter(Boolean);
  return hops.length ? hops[hops.length - 1] : undefined;
}

/** A positive integer from the environment, or the default. */
function positiveInt(value, fallback) {
  const parsed = Number.parseInt(String(value ?? ''), 10);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}

/** RFC 6455 §4.2.1: a `GET` asking for `Upgrade: websocket`, version 13, with a 16-byte base64 key. */
function isWebSocketHandshake(request) {
  const header = name => String(request.headers[name] ?? '');
  return request.method === 'GET'
    // Exactly `websocket`, as the ws server requires it: a list such as `websocket, h2c` is refused here, before upstream.
    && header('upgrade').trim().toLowerCase() === 'websocket'
    && header('connection').split(',').some(value => value.trim().toLowerCase() === 'upgrade')
    && header('sec-websocket-version').trim() === '13'
    && /^[A-Za-z0-9+/]{22}==$/.test(header('sec-websocket-key').trim());
}

/** Answers a refused handshake on the raw socket with the front's error body, then closes it. */
function refuse(socket, status, message, extraHeaders = []) {
  if (socket.destroyed) return;
  const body = JSON.stringify({ error: { message } });
  socket.end([
    `HTTP/1.1 ${status} ${STATUS_CODES[status]}`,
    'Content-Type: application/json; charset=utf-8',
    'Cache-Control: no-store',
    ...extraHeaders,
    'Connection: close',
    `Content-Length: ${Buffer.byteLength(body)}`,
    '', body,
  ].join('\r\n'));
  socket.destroySoon?.();
}

/** A close code this hop may send to the browser for an upstream close (abnormal ends become `1013`). */
function clientCloseCode(code) {
  if ([1000, 1001, 1003, 1007, 1008, 1009, 1011, 1012, 1013, 1014].includes(code) || (code >= 3000 && code <= 4999)) return code;
  return UPSTREAM_UNAVAILABLE;
}

/** A close code this hop may send upstream for a browser close (`1000` for anything else). */
function upstreamCloseCode(code) {
  return code === 1000 || code === 1001 || (code >= 3000 && code <= 4999) ? code : 1000;
}

/** Passes frames, pings and closes between the two sockets until one of them ends. */
function bridge(client, upstream, open) {
  let closed = false;
  open.add(client);
  client.once('close', () => open.delete(client));
  const closeBoth = (target, code, reason) => {
    if (closed) return;
    closed = true;
    if (target.readyState === target.OPEN || target.readyState === target.CONNECTING) target.close(code, reason);
  };
  upstream.on('message', (data, isBinary) => { if (client.readyState === client.OPEN) client.send(data, { binary: isBinary }); });
  client.on('message', (data, isBinary) => { if (upstream.readyState === upstream.OPEN) upstream.send(data, { binary: isBinary }); });
  // Transparent liveness: the BFF's ping reaches the browser, the browser's pong goes back to the BFF.
  upstream.on('ping', data => { if (client.readyState === client.OPEN) client.ping(data); });
  client.on('pong', data => { if (upstream.readyState === upstream.OPEN) upstream.pong(data); });
  upstream.on('close', (code, reason) => closeBoth(client, clientCloseCode(code), clientCloseCode(code) === code ? reason : 'upstream unavailable'));
  client.on('close', (code, reason) => closeBoth(upstream, upstreamCloseCode(code), upstreamCloseCode(code) === code ? reason : ''));
  upstream.on('error', () => closeBoth(client, UPSTREAM_UNAVAILABLE, 'upstream unavailable'));
  client.on('error', () => closeBoth(upstream, 1000, ''));
}

/**
 * Builds the upgrade handler. `handleUpgrade(request, socket, head)` returns `false` for another path (left to Next)
 * and handles the contract's socket paths (`RELAYED_PATHS`) otherwise. The caps count the sockets of both paths: a
 * page of the messaging holds two (its conversations and the bell). The settings are read on every handshake, like
 * the proxy's.
 */
function createWsRelay({
  WebSocket, WebSocketServer, paths, bffUrl, frontUrl, now = Date.now, handshakeTimeout = HANDSHAKE_TIMEOUT_MS, log = () => undefined,
  maxSockets = positiveInt(process.env.WS_MAX_CONNECTIONS, MAX_SOCKETS),
  maxSocketsPerClient = positiveInt(process.env.WS_MAX_CONNECTIONS_PER_CLIENT, MAX_SOCKETS_PER_CLIENT),
  trustIngressHeaders = () => process.env.TRUST_INGRESS_IP_HEADERS === 'true',
}) {
  const server = new WebSocketServer({ noServer: true, maxPayload: MAX_FRAME_BYTES, perMessageDeflate: false, clientTracking: false });
  const open = new Set();
  // Sockets held per client address, from the accepted handshake until the browser socket closes.
  const held = new Map();
  let total = 0;

  /** Counts the socket until it closes, or answers `false` when a cap is reached (`client` undefined: global only). */
  function hold(socket, client) {
    const mine = client === undefined ? 0 : held.get(client) ?? 0;
    if (total >= maxSockets || mine >= maxSocketsPerClient) return false;
    total += 1;
    if (client !== undefined) held.set(client, mine + 1);
    socket.once('close', () => {
      total -= 1;
      if (client === undefined) return;
      const left = (held.get(client) ?? 1) - 1;
      if (left > 0) held.set(client, left); else held.delete(client);
    });
    return true;
  }

  function handleUpgrade(request, socket, head) {
    let pathname;
    try { pathname = new URL(request.url ?? '/', 'http://front.invalid').pathname; } catch { return false; }
    if (!RELAYED_PATHS.includes(pathname)) return false;
    const path = pathname;
    socket.on('error', () => socket.destroy());

    if (!isWebSocketHandshake(request)) { refuse(socket, 400, 'Cette demande doit ouvrir une connexion WebSocket.'); return true; }
    const target = upstreamSocketUrl(bffUrl(), path);
    const ownOrigin = publicOrigin(frontUrl());
    if (!paths()?.[path]?.get || !target || !ownOrigin) { refuse(socket, 503, 'La réception en temps réel n’est pas configurée.'); return true; }
    if (request.headers.origin !== ownOrigin) { refuse(socket, 403, 'Cette demande doit provenir de cet outil Mairie360.'); return true; }
    const token = liveAccessToken(request.headers.cookie, now());
    if (!token) { refuse(socket, 401, SESSION_EXPIRED); return true; }
    if (!hold(socket, clientAddress(request, trustIngressHeaders()))) {
      refuse(socket, 429, TOO_MANY, ['Retry-After: 30']);
      return true;
    }

    // Only the bearer goes upstream: no cookie, no browser header.
    const upstream = new WebSocket(target, {
      headers: { Authorization: `Bearer ${token}` }, handshakeTimeout, maxPayload: MAX_FRAME_BYTES,
      perMessageDeflate: false, followRedirects: false, autoPong: false,
    });
    let settled = false;
    let bridged = false;
    // Until the browser is upgraded, its socket owns the upstream connection: if it goes away (it left, or the upgrade
    // failed and ws destroyed it), the upstream one is closed too.
    const browserLeft = () => { settled = true; if (!bridged) upstream.terminate(); };
    socket.once('close', browserLeft);
    upstream.once('unexpected-response', (_request, response) => {
      response.resume();
      if (settled) return;
      settled = true;
      upstream.terminate();
      refuse(socket, response.statusCode === 401 ? 401 : 502, response.statusCode === 401 ? SESSION_EXPIRED : UNAVAILABLE);
    });
    upstream.once('error', error => {
      if (settled) return;
      settled = true;
      log(`websocket upstream unavailable (${path})`, error);
      refuse(socket, 502, UNAVAILABLE);
    });
    upstream.once('open', () => {
      if (settled) { upstream.close(1000); return; }
      settled = true;
      server.handleUpgrade(request, socket, head, client => {
        bridged = true;
        socket.off('close', browserLeft);
        bridge(client, upstream, open);
      });
    });
    return true;
  }

  /** Closes every relayed browser socket (and through it its upstream), e.g. `1001` on shutdown. */
  handleUpgrade.closeAll = (code = 1001, reason = 'going away') => { for (const client of open) client.close(code, reason); };
  /** Sockets currently held, in total and per client address (tests, diagnostics). */
  handleUpgrade.held = () => ({ total, perClient: new Map(held) });
  return handleUpgrade;
}

module.exports = { RELAYED_PATHS, createWsRelay, liveAccessToken, accessCookieName, clientAddress, isWebSocketHandshake, upstreamSocketUrl, publicOrigin, clientCloseCode, upstreamCloseCode };
