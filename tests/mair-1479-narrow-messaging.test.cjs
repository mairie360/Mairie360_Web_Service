const assert = require('node:assert/strict');
const { test } = require('node:test');
const { messagesDom } = require('./support/messages/messages-dom.cjs');
const { message, users } = require('./support/messages/fixtures.cjs');

// MAIR-1479: on a phone the section opens on its list, the first conversation stays selected behind it.
const mention = message(1, 4, 'Bonjour @Agent Mairie', users.sophie, { mentions: [{ id: `user-${users.agent.id}`, name: users.agent.name }] });
const bell = (dom) => [...dom.document.querySelectorAll('header button')].find((node) => /notification/i.test(node.getAttribute('aria-label') ?? ''));
const toggle = (dom) => dom.button('Retour à la conversation');
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

test('MAIR-1479 on a phone, a mention of the conversation hidden behind the list is the bell of the notification stream, not an alert of the section', async (t) => {
  // MAIR-1399: the section no longer raises its own in-memory alert; the server notifies the mentioned agent
  // (`mention`) and the shell's bell counts it, so the bell of a section harness without a stream stays empty.
  const dom = await messagesDom(t, { narrow: true, thread: [mention] });
  await dom.waitFor(() => bell(dom));
  await pause(300);
  assert.doesNotMatch(`${bell(dom).getAttribute('aria-label')} ${bell(dom).textContent}`, /1/);
  await dom.click(toggle(dom));
  await dom.waitFor(() => !toggle(dom));
});

test('MAIR-1479 on a wide screen the open conversation still makes no alert', async (t) => {
  const dom = await messagesDom(t, { thread: [mention] });
  await dom.waitFor(() => bell(dom));
  await pause(300);
  assert.doesNotMatch(`${bell(dom).getAttribute('aria-label')} ${bell(dom).textContent}`, /1/);
});

test('MAIR-1479 on a phone, coming back to the tab keeps the conversation the agent opened', async (t) => {
  const dom = await messagesDom(t, { narrow: true });
  await dom.click(toggle(dom));
  await dom.waitFor(() => !toggle(dom));
  const reads = () => dom.upstream.calls('/messaging/bootstrap', 'get').length;
  const before = reads();
  dom.document.dispatchEvent(new dom.window.Event('visibilitychange'));
  dom.window.dispatchEvent(new dom.window.Event('focus'));
  await dom.waitFor(() => reads() > before);
  await dom.waitFor(() => dom.document.querySelector('.messages-module'));
  await pause(300);
  assert.equal(Boolean(toggle(dom)), false, 'the thread stays on screen');
});
