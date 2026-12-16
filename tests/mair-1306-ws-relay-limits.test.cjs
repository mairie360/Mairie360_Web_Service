const assert = require('node:assert/strict');
const http = require('node:http');
const { after, afterEach, before, beforeEach, test } = require('node:test');
const { WebSocket, WebSocketServer } = require('ws');
const contract = require('../contracts/openapi.json');
const { createWsRelay, clientAddress, liveAccessToken } = require('../server/ws-relay.cjs');

// MAIR-1306: the front's /ws relay caps the sockets it holds (in total and per client) and refuses a cookie that is
// not a JWT, before any connection to the BFF: a client outside a browser cannot make it open upstream connections
// at will.

const jwt = (payload) => ['eyJhbGciOiJFZERTQSJ9', Buffer.from(JSON.stringify(payload)).toString('base64url'), 'c2lnbmF0dXJl'].join('.');
const LIVE = jwt({ sub: '2', exp: Math.floor(Date.now() / 1000) + 3600 });
const FRONT = 'http://app.mairie.test';

let bff; let bffServer; let front; let frontUrl; let relay; let trust = false; const upgrades = [];
const limits = { total: 3, perClient: 2 };

const listen = (server) => new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve(`127.0.0.1:${server.address().port}`)));

before(async () => {
  bffServer = http.createServer((_request, response) => { response.writeHead(400); response.end(); });
  bff = new WebSocketServer({ noServer: true });
  bffServer.on('upgrade', (request, socket, head) => {
    upgrades.push(request.headers);
    bff.handleUpgrade(request, socket, head, () => undefined);
  });
  const bffAddress = await listen(bffServer);
  relay = createWsRelay({
    WebSocket, WebSocketServer, paths: () => contract.paths, bffUrl: () => `http://${bffAddress}`, frontUrl: () => FRONT,
    handshakeTimeout: 1_000, maxSockets: limits.total, maxSocketsPerClient: limits.perClient, trustIngressHeaders: () => trust,
  });
  front = http.createServer((_request, response) => { response.writeHead(204); response.end(); });
  front.on('upgrade', (request, socket, head) => { if (!relay(request, socket, head)) socket.destroy(); });
  frontUrl = `ws://${await listen(front)}`;
});
after(async () => {
  front.closeAllConnections(); bffServer.closeAllConnections();
  await new Promise(resolve => front.close(resolve));
  await new Promise(resolve => bffServer.close(resolve));
});
beforeEach(() => { upgrades.length = 0; trust = false; });
afterEach(async () => {
  relay.closeAll(1000, 'test over');
  for (const client of bff.clients) client.terminate();
  // Wait until every socket of the test is released.
  for (let i = 0; i < 50 && relay.held().total > 0; i += 1) await new Promise(resolve => setTimeout(resolve, 20));
});

/** Opens the front's /ws like a browser; resolves with the refusal or the open socket. */
function connect({ cookie = `accessToken=${LIVE}`, realIp } = {}) {
  return new Promise((resolve) => {
    const headers = { Origin: FRONT, Cookie: cookie };
    if (realIp) headers['X-Real-IP'] = realIp;
    const socket = new WebSocket(`${frontUrl}/ws`, { headers });
    socket.once('unexpected-response', (_request, response) => {
      let body = '';
      response.on('data', chunk => { body += chunk; });
      response.on('end', () => resolve({ status: response.statusCode, retryAfter: response.headers['retry-after'], body: JSON.parse(body) }));
    });
    socket.once('open', () => resolve({ socket }));
    socket.once('error', error => resolve({ error }));
  });
}

test('MAIR-1306 a cookie that is not a JWT gets 401 before any upstream call', async () => {
  for (const value of ['opaque-token', 'a.b', 'a.%%%.c', 'x.eyJzdWIiOiIyIn0.y', 'a.bm90LWpzb24.c']) {
    const answer = await connect({ cookie: `accessToken=${value}` });
    assert.equal(answer.status, 401, value);
    assert.equal(answer.body.error.message, 'Votre session a expiré. Veuillez vous reconnecter.');
  }
  assert.equal(upgrades.length, 0, 'no junk value ever reaches the BFF');
  assert.equal(liveAccessToken(`accessToken=${LIVE}`), LIVE, 'a live JWT still goes through');
});

test('MAIR-1306 past the per-client cap, a new socket gets 429 without reaching the BFF', async () => {
  trust = true;
  const first = await connect({ realIp: '198.51.100.1' }); const second = await connect({ realIp: '198.51.100.1' });
  assert.ok(first.socket && second.socket);
  const third = await connect({ realIp: '198.51.100.1' });
  assert.equal(third.status, 429);
  assert.equal(third.retryAfter, '30');
  assert.match(third.body.error.message, /Trop de connexions/);
  assert.equal(upgrades.length, 2, 'the refused socket opened no upstream connection');
});

test('MAIR-1306 a closed socket frees its place', async () => {
  trust = true;
  const first = await connect({ realIp: '198.51.100.1' }); await connect({ realIp: '198.51.100.1' });
  first.socket.close(1000);
  for (let i = 0; i < 50 && relay.held().total > 1; i += 1) await new Promise(resolve => setTimeout(resolve, 20));
  const again = await connect({ realIp: '198.51.100.1' });
  assert.ok(again.socket, 'the place freed by the closed socket is reused');
});

test('MAIR-1306 the global cap holds whatever the client, and refused handshakes are not counted', async () => {
  trust = true;
  assert.ok((await connect({ realIp: '198.51.100.1' })).socket);
  assert.ok((await connect({ realIp: '198.51.100.2' })).socket);
  assert.ok((await connect({ realIp: '198.51.100.3' })).socket);
  const over = await connect({ realIp: '198.51.100.4' });
  assert.equal(over.status, 429);
  assert.equal(upgrades.length, 3);
  assert.equal(relay.held().total, 3);
});

test('MAIR-1306 behind the ingress, each client has its own cap; without the opt-in the header is ignored', async () => {
  trust = true;
  assert.ok((await connect({ realIp: '198.51.100.1' })).socket);
  assert.ok((await connect({ realIp: '198.51.100.1' })).socket);
  assert.ok((await connect({ realIp: '198.51.100.2' })).socket, 'another client is not held by the first one');
  assert.deepEqual([...relay.held().perClient.values()].sort(), [1, 2]);

  assert.equal(clientAddress({ headers: { 'x-real-ip': '198.51.100.9' }, socket: { remoteAddress: '10.42.0.7' } }, false), undefined);
  assert.equal(clientAddress({ headers: { 'x-forwarded-for': '203.0.113.1, 198.51.100.9' }, socket: {} }, true), '198.51.100.9',
    'the last hop is the one the ingress added, the first one is the client\'s claim');
});

test('MAIR-1306 without the ingress opt-in, agents behind the same ingress are not held together', async () => {
  // Every socket comes from the same address (the test client stands for the ingress pod): only the global cap applies.
  assert.ok((await connect({ realIp: '198.51.100.1' })).socket);
  assert.ok((await connect({ realIp: '198.51.100.1' })).socket);
  assert.ok((await connect({ realIp: '198.51.100.1' })).socket, 'a third socket from the same peer is accepted');
  assert.equal((await connect()).status, 429, 'the global cap still holds');
  assert.equal(relay.held().perClient.size, 0);
});
