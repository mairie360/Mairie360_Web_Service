const assert = require('node:assert/strict');
const { test } = require('node:test');
require('./support/load-ts.cjs');

// MAIR-1399: the notifications of the single BFF as rows of the lib bell, and the client of `GET /notifications/ws`.
const {
  localHref, notificationItem, notificationCategory, parseNotificationFrame, withNewest, without,
} = require('../src/lib/notifications/notification-items.ts');
const {
  receiveNotifications, notificationSocketUrl, notificationReconnectDelay, NOTIFICATION_SOCKET_MAX_FAILURES,
} = require('../src/lib/notifications/notification-socket.ts');

const notification = (overrides = {}) => ({
  id: 7, type: 'task_assigned', label: 'Claire Martin vous a assigné la tâche « Réparer le banc »',
  href: '/projets?project=3&task=7', actor: { id: 2, name: 'Claire Martin' }, createdAt: '2026-12-07T09:00:00Z', ...overrides,
});

test('MAIR-1399 a notification is an unread row of the lib list, opening its page of this front', () => {
  assert.deepEqual(notificationItem(notification()), {
    id: '7', title: 'Claire Martin vous a assigné la tâche « Réparer le banc »', category: 'projects', read: false,
    href: '/projets?project=3&task=7', clickable: true, date: '2026-12-07T09:00:00Z',
  });
  assert.deepEqual(Object.keys(notificationCategory).sort(), ['event_invited', 'login_alert', 'mention', 'task_assigned', 'training_reminder']);
  assert.equal(notificationItem(notification({ type: 'mention' })).category, 'messages');
  assert.equal(notificationItem(notification({ type: 'event_invited' })).category, 'calendar');
  assert.equal(notificationItem(notification({ type: 'login_alert' })).category, 'other');
  const without_link = notificationItem(notification({ href: null }));
  assert.equal(without_link.href, undefined);
  assert.equal(without_link.clickable, undefined);
});

test('MAIR-1399 only a page of this origin is a link: never another origin, a protocol-relative URL or a script', () => {
  for (const href of ['/projets?project=3', '/e-learning?course=4', '/parametres?tab=sessions']) assert.equal(localHref(href), href);
  for (const href of ['//evil.example/x', 'https://evil.example', 'javascript:alert(1)', '/\\evil.example', '/a b', '', null, undefined, 7]) {
    assert.equal(localHref(href), undefined, String(href));
  }
});

test('MAIR-1399 a new notification goes first once, and consumed ones leave the list', () => {
  const a = notificationItem(notification({ id: 1 }));
  const b = notificationItem(notification({ id: 2 }));
  assert.deepEqual(withNewest([a, b], b).map((item) => item.id), ['2', '1']);
  assert.deepEqual(withNewest([a], b).map((item) => item.id), ['2', '1']);
  assert.deepEqual(without([a, b], ['1', '9']).map((item) => item.id), ['2']);
});

test('MAIR-1399 only the two frames of the contract are acted on, and only when well-formed', () => {
  assert.deepEqual(parseNotificationFrame('{"type":"UNREAD_COUNT","unreadCount":4}'), { type: 'UNREAD_COUNT', unreadCount: 4 });
  const frame = parseNotificationFrame(JSON.stringify({ type: 'NOTIFICATION', unreadCount: 5, notification: notification() }));
  assert.equal(frame.type, 'NOTIFICATION');
  assert.equal(frame.notification.id, 7);
  for (const data of [
    'not json', '[]', 'null', 42, '{"type":"UNREAD_COUNT"}', '{"type":"UNREAD_COUNT","unreadCount":-1}', '{"type":"UNREAD_COUNT","unreadCount":1.5}',
    '{"type":"OTHER","unreadCount":1}', '{"type":"NOTIFICATION","unreadCount":1}',
    JSON.stringify({ type: 'NOTIFICATION', unreadCount: 1, notification: notification({ type: 'unknown' }) }),
    JSON.stringify({ type: 'NOTIFICATION', unreadCount: 1, notification: notification({ type: 'toString' }) }),
    JSON.stringify({ type: 'NOTIFICATION', unreadCount: 1, notification: notification({ type: { toString: null } }) }),
    JSON.stringify({ type: 'NOTIFICATION', unreadCount: 1, notification: notification({ id: '7' }) }),
    JSON.stringify({ type: 'NOTIFICATION', unreadCount: 1, notification: notification({ label: 'x'.repeat(5000) }) }),
  ]) assert.equal(parseNotificationFrame(data), null, String(data).slice(0, 80));
});

test('MAIR-1399 the stream opens the contract path on the page origin, wss over HTTPS', () => {
  assert.equal(notificationSocketUrl({ protocol: 'https:', host: 'app.mairie.test' }), 'wss://app.mairie.test/notifications/ws');
  assert.equal(notificationSocketUrl({ protocol: 'http:', host: 'localhost:5000' }), 'ws://localhost:5000/notifications/ws');
});

test('MAIR-1399 the reconnection waits grow from one second to thirty, with jitter', () => {
  assert.equal(notificationReconnectDelay(0, () => 0.5), 1000);
  assert.equal(notificationReconnectDelay(3, () => 0.5), 8000);
  assert.equal(notificationReconnectDelay(10, () => 0.5), 30000);
  assert.equal(notificationReconnectDelay(0, () => 0), 800);
  assert.equal(notificationReconnectDelay(0, () => 1), 1200);
});

/** Scripted sockets: each `open(url)` takes the next script, which drives the socket once its handlers are set. */
function sockets(scripts) {
  const opened = [];
  const open = (url) => {
    const script = scripts.shift() ?? ((socket) => socket.closeWith(1006));
    const socket = {
      url, closedWith: undefined, onopen: null, onmessage: null, onclose: null, onerror: null,
      close(code) { this.closedWith = code; queueMicrotask(() => this.onclose?.({ code })); },
      accept() { this.onopen?.({}); },
      frame(data) { this.onmessage?.({ data }); },
      closeWith(code) { this.onerror?.({}); this.onclose?.({ code }); },
    };
    opened.push(socket);
    queueMicrotask(() => script(socket));
    return socket;
  };
  return { open, opened };
}

function run(scripts, { session } = {}) {
  const events = []; const waits = []; let connected = 0; let checks = 0;
  const controller = new AbortController();
  const { open, opened } = sockets(scripts);
  const done = receiveNotifications({
    signal: controller.signal, location: { protocol: 'https:', host: 'app.mairie.test' }, open,
    onEvent: (event) => events.push(event), onConnected: () => { connected += 1; },
    checkSession: async () => { checks += 1; if (session) await session(); },
    wait: async (milliseconds) => { waits.push(milliseconds); }, random: () => 0.5,
  });
  return { done, events, waits, opened, controller, connected: () => connected, checks: () => checks };
}

test('MAIR-1399 frames reach the bell, every open asks for a fresh read, and aborting closes the socket', async () => {
  let socket;
  const stream = run([(s) => { socket = s; s.accept(); s.frame('{"type":"UNREAD_COUNT","unreadCount":2}'); s.frame('garbage'); }]);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(stream.connected(), 1);
  assert.deepEqual(stream.events, [{ type: 'UNREAD_COUNT', unreadCount: 2 }]);
  stream.controller.abort();
  assert.equal(await stream.done, 'aborted');
  assert.equal(socket.closedWith, 1000);
});

test('MAIR-1399 a dropped stream reconnects, and an ended session is checked once by a REST read', async () => {
  const stream = run([
    (s) => { s.accept(); s.closeWith(1006); },
    (s) => { s.accept(); s.closeWith(4001); },
    (s) => s.closeWith(4008),
  ]);
  assert.equal(await stream.done, 'evicted');
  assert.equal(stream.connected(), 2);
  assert.equal(stream.checks(), 1);
  assert.equal(stream.opened.length, 3);
  assert.ok(stream.opened.every((socket) => socket.url === 'wss://app.mairie.test/notifications/ws'));
});

test('MAIR-1399 the stream gives up after five failures without an open: the bell then polls', async () => {
  const stream = run([]);
  assert.equal(await stream.done, 'unavailable');
  assert.equal(stream.opened.length, NOTIFICATION_SOCKET_MAX_FAILURES);
  assert.equal(stream.checks(), 1);
  assert.deepEqual(stream.waits, [1000, 2000, 4000, 8000]);
});

test('MAIR-1399 a socket that cannot even be built counts as a failure', async () => {
  const controller = new AbortController();
  const outcome = await receiveNotifications({
    signal: controller.signal, location: { protocol: 'https:', host: 'app.mairie.test' },
    open: () => { throw new Error('blocked'); }, onEvent: () => undefined, onConnected: () => undefined,
    checkSession: async () => undefined, wait: async () => undefined,
  });
  assert.equal(outcome, 'unavailable');
});

test('MAIR-1399 aborting during the session check or the wait stops the stream', async () => {
  const during = run([], { session: async () => { during.controller.abort(); } });
  assert.equal(await during.done, 'aborted');
  const controller = new AbortController();
  const waiting = receiveNotifications({
    signal: controller.signal, location: { protocol: 'https:', host: 'app.mairie.test' },
    open: sockets([(s) => { s.accept(); s.closeWith(1011); }]).open, onEvent: () => undefined, onConnected: () => undefined,
    checkSession: async () => undefined,
  });
  setTimeout(() => controller.abort(), 20);
  assert.equal(await waiting, 'aborted');
});
