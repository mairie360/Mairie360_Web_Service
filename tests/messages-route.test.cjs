const assert = require('node:assert/strict');
const { test, beforeEach, afterEach } = require('node:test');
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
const { requireSrc } = require('./support/messages/load-ts.cjs');
const { loadRootLayout } = require('./support/root-layout.cjs');
const fixtures = require('./support/messages/fixtures.cjs');

// MAIR-1235: the route of the messaging section in the single front (`/messagerie`). Its server page reads the
// conversations, and the thread the URL asks for, with the session cookie of the request, through the
// contract-gated proxy, and hands them to the client page; its loading boundary announces the section.

const cookieBag = {};
const { default: Page, metadata, dynamic } = loadRootLayout(() => requireSrc('app/messagerie/page.tsx'), cookieBag);
const originalFetch = global.fetch;
const keys = ['MAIRIE360_FRONT_URL', 'MAIRIE360_BFF_URL', 'LOGIN_FRONT_URL'];
const previous = Object.fromEntries(keys.map((key) => [key, process.env[key]]));
let calls;

beforeEach(() => {
  process.env.MAIRIE360_FRONT_URL = 'https://mairie.test';
  process.env.MAIRIE360_BFF_URL = 'https://bff.mairie.test';
  process.env.LOGIN_FRONT_URL = 'https://login.mairie.test';
  for (const key of Object.keys(cookieBag)) delete cookieBag[key];
  cookieBag.accessToken = ['e30', Buffer.from(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 600 })).toString('base64url'), 'signature'].join('.');
  calls = [];
});
afterEach(() => {
  global.fetch = originalFetch;
  for (const [key, value] of Object.entries(previous)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

const thread = () => ({ conversation: fixtures.conversation(5, 'Sophie Leroy', { kind: 'direct' }), messages: [fixtures.message(70, 5, 'Message du fil demandé', fixtures.users.sophie)] });

function bff(answer, status = 200) {
  global.fetch = async (url, init) => {
    const target = new URL(url);
    calls.push({ url: target, init });
    return Response.json(typeof answer === 'function' ? answer(target) : answer, { status });
  };
}

test('MAIR-1235 the section names itself and is rendered on demand', () => {
  assert.equal(metadata.title, 'Messagerie');
  assert.equal(dynamic, 'force-dynamic');
});

test('MAIR-1235 the server page reads the conversations once, with the session as a Bearer token, and hands them to the client page', async () => {
  bff(fixtures.bootstrap());

  const tree = await Page({ searchParams: Promise.resolve({}) });

  assert.deepEqual(calls.map((call) => `${call.url.origin}${call.url.pathname}`), ['https://bff.mairie.test/messaging/bootstrap']);
  const headers = new Headers(calls[0].init.headers);
  assert.equal(headers.get('authorization'), `Bearer ${cookieBag.accessToken}`);
  assert.equal(headers.get('cookie'), null, 'the session cookie never reaches the BFF as a cookie');
  assert.equal(tree.props.initial.status, 'confirmed');
  assert.equal(tree.props.initial.requested, '');
  assert.equal(tree.props.initial.thread, undefined);
  assert.equal(typeof tree.key, 'string');
});

test('MAIR-1235 a conversation named by the URL is read with the page, a search link by number included', async () => {
  bff((target) => (target.pathname === '/messaging/bootstrap' ? fixtures.bootstrap() : thread()));

  const tree = await Page({ searchParams: Promise.resolve({ conversation: '5', message: '70' }) });

  assert.deepEqual(calls.map((call) => call.url.pathname), ['/messaging/bootstrap', '/conversations/conversation-5/messages']);
  assert.equal(tree.props.initial.status, 'confirmed');
  assert.equal(tree.props.initial.requested, 'conversation-5');
  assert.equal(tree.props.initial.thread.messages[0].content, 'Message du fil demandé');
});

test('MAIR-1235 a refused or unreachable first read leaves the client page to read on its own', async () => {
  bff({ error: { message: 'Indisponible' } }, 502);
  const refused = await Page({ searchParams: Promise.resolve({}) });
  assert.equal(refused.props.initial.status, 'unavailable');

  global.fetch = async () => { throw new Error('network down'); };
  const unreachable = await Page({});
  assert.equal(unreachable.props.initial.status, 'unavailable');
});

test('MAIR-1235 without a session, or with an expired one, the server page reads nothing', async () => {
  bff(fixtures.bootstrap());
  cookieBag.accessToken = ['e30', Buffer.from(JSON.stringify({ exp: 1 })).toString('base64url'), 'signature'].join('.');
  const expired = await Page({ searchParams: Promise.resolve({}) });
  assert.equal(expired.props.initial.status, 'unavailable');

  delete cookieBag.accessToken;
  const anonymous = await Page({ searchParams: Promise.resolve({}) });
  assert.equal(anonymous.props.initial.status, 'unavailable');
  assert.equal(calls.length, 0);
});

test('MAIR-1235 two document renders give the client page two lifetimes', async () => {
  bff(fixtures.bootstrap());
  const first = await Page({ searchParams: Promise.resolve({}) });
  const second = await Page({ searchParams: Promise.resolve({}) });
  assert.notEqual(first.key, second.key);
});

test('MAIR-1235 the loading boundary of the route announces the messaging', () => {
  const Loading = requireSrc('app/messagerie/loading.tsx').default;
  const html = renderToStaticMarkup(React.createElement(Loading));
  assert.match(html, /aria-busy="true"/);
  assert.match(html, /aria-label="Chargement de la messagerie"/);
  // MAIR-1381 (artifact « loading »): the card of the messaging, the title and its sentence, no bare text.
  assert.match(html, /data-m360-component="Card"/);
  assert.match(html, /<h1[^>]*>Chargement de la messagerie<\/h1>/);
  assert.match(html, /role="status"[^>]*>\s*Les conversations sont en cours de chargement\./);
  assert.doesNotMatch(html, /Chargement de la messagerie…/);
});
