const assert = require('node:assert/strict');
const { test } = require('node:test');
const { requireSrc } = require('./support/messages/load-ts.cjs');
const { bffMessage } = requireSrc('lib/bff-client.ts');
const { messageClient } = requireSrc('clients/messageClient.ts');

/** The BFF signs each file, the storage takes each PUT: both stand-ins for the length of a test. */
async function withTransfers(sign, put, run) {
  const originalSign = bffMessage.postConversationsConversationIdAttachments;
  const originalFetch = global.fetch;
  bffMessage.postConversationsConversationIdAttachments = sign;
  global.fetch = put;
  try { await run(); } finally {
    bffMessage.postConversationsConversationIdAttachments = originalSign;
    global.fetch = originalFetch;
  }
}

const signed = (name) => ({ data: { id: `attachment-${name}`, uploadUrl: `https://storage.test/messages/4/${name}?sig`, method: 'PUT', headers: { 'Content-Type': 'text/plain' }, expiresInSeconds: 900 } });

test('attachment uploads overlap within three workers and retain the selected file order', async () => {
  const files = Array.from({ length: 7 }, (_, index) => new File([String(index)], `${index}.txt`, { type: 'text/plain' }));
  let active = 0, peak = 0;
  await withTransfers(
    async (conversationId, body) => {
      assert.equal(conversationId, 'conversation-4');
      ++active; peak = Math.max(peak, active);
      await new Promise(resolve => setTimeout(resolve, body.fileName === '0.txt' ? 15 : 1));
      --active;
      return signed(body.fileName);
    },
    async () => new Response(null, { status: 200 }),
    async () => {
      const result = await messageClient.uploadAttachments('conversation-4', files);
      assert.equal(peak, 3);
      assert.deepEqual(result.attachments.map(item => item.id), files.map(file => `attachment-${file.name}`));
    },
  );
});

test('an upload failure rejects the batch and stops scheduling further files', async () => {
  const files = Array.from({ length: 8 }, (_, index) => new File(['x'], `${index}.txt`, { type: 'text/plain' }));
  const started = [];
  await withTransfers(
    async (_, body) => {
      started.push(body.fileName);
      if (body.fileName === '0.txt') throw new Error('upload refused');
      await new Promise(resolve => setTimeout(resolve, 5));
      return signed(body.fileName);
    },
    async () => new Response(null, { status: 200 }),
    async () => {
      await assert.rejects(messageClient.uploadAttachments('conversation-4', files), /upload refused/);
      assert.deepEqual(started, ['0.txt', '1.txt', '2.txt']);
      await new Promise(resolve => setTimeout(resolve, 10));
      assert.deepEqual(started, ['0.txt', '1.txt', '2.txt']);
    },
  );
});

test('MAIR-1321 a file the storage refuses fails the batch: no id is handed for it', async () => {
  const files = [new File(['a'], 'a.txt', { type: 'text/plain' }), new File(['b'], 'b.txt', { type: 'text/plain' })];
  const puts = [];
  await withTransfers(
    async (_, body) => signed(body.fileName),
    async (url, init) => { puts.push([url, init.method, init.credentials, init.headers.get('content-type')]); return new Response(null, { status: url.includes('/b.txt') ? 403 : 200 }); },
    async () => {
      await assert.rejects(messageClient.uploadAttachments('conversation-4', files), { name: 'ObjectStorageError', failure: 'refused' });
      assert.deepEqual(puts.sort(), [
        ['https://storage.test/messages/4/a.txt?sig', 'PUT', 'omit', 'text/plain'],
        ['https://storage.test/messages/4/b.txt?sig', 'PUT', 'omit', 'text/plain'],
      ]);
    },
  );
});
