const assert = require('node:assert/strict');
const { test } = require('node:test');
const { requireSrc } = require('./support/messages/load-ts.cjs');
const { attachmentsError, messageAttachmentPort, receiveAttachment, uploadDraftAttachments } = requireSrc('lib/attachment-features.ts');
const { messageClient } = requireSrc('clients/messageClient.ts');
const { BffRequestError } = requireSrc('lib/bff-client.ts');
// The same module instance the client loads through the `@/` alias.
const { ObjectStorageError } = require('../src/lib/object-storage.ts');

const pdf = (name = 'compte-rendu.pdf', size = 3) => new File(['x'.repeat(size)], name, { type: 'application/pdf' });

test('attachment download preserves the message and reports missing, refused and empty downloads', async () => {
  const signal = new AbortController().signal;
  await assert.rejects(receiveAttachment({ download:async () => { throw new Error('403'); } },'a1','conv1',signal), /403/);
  await assert.rejects(receiveAttachment({ download:async () => ({ blob:new Blob([]),fileName:'file.pdf' }) },'a1','conv1',signal), /vide/);
  const file = await receiveAttachment({ download:async (attachment,conversation,receivedSignal) => {
    assert.equal(attachment,'a/1'); assert.equal(conversation,'conv/1'); assert.equal(receivedSignal,signal); return { blob:new Blob(['document']),fileName:'file.pdf' };
  } },'a/1','conv/1',signal);
  assert.equal(file.blob.size,8);
});
test('an aborted download never yields a file to a new conversation', async () => {
  const controller = new AbortController(); controller.abort();
  await assert.rejects(receiveAttachment({ download:async () => ({ blob:new Blob(['file']),fileName:'file.pdf' }) },'a1','conv1',controller.signal), /annulé/);
});
test('MAIR-1321 a file gone from the message or unreadable in the storage is reported in French', async () => {
  const signal = new AbortController().signal;
  await assert.rejects(receiveAttachment({ download: async () => { throw new BffRequestError('Unknown attachment.', 404, []); } }, 'a1', 'conv1', signal), /n’est plus disponible/);
  await assert.rejects(receiveAttachment({ download: async () => { throw new ObjectStorageError('refused'); } }, 'a1', 'conv1', signal), /n’a pas pu être téléchargé/);
});

test('MAIR-1321 draft files the API would refuse are refused before any call', async (t) => {
  const upload = t.mock.method(messageClient, 'uploadAttachments', async () => ({ attachments: [] }));
  assert.match(attachmentsError([new File(['<p>'], 'page.html', { type: 'text/html' })]), /ne peut pas être joint/);
  assert.match(attachmentsError([new File([], 'vide.pdf', { type: 'application/pdf' })]), /est vide/);
  const big = pdf('gros.pdf'); Object.defineProperty(big, 'size', { value: 25 * 1024 * 1024 + 1 });
  assert.match(attachmentsError([big]), /dépasse 25 Mo/);
  assert.match(attachmentsError(Array.from({ length: 11 }, (_, i) => pdf(`${i}.pdf`))), /plus de 10 fichiers/);
  assert.equal(attachmentsError([pdf(), new File(['a'], 'note.txt', { type: 'text/plain' })]), undefined);
  await assert.rejects(uploadDraftAttachments(messageAttachmentPort, 'conversation-4', [new File(['x'], 'outil.exe', { type: 'application/x-msdownload' })]), /ne peut pas être joint/);
  assert.equal(upload.mock.callCount(), 0);
});

test('MAIR-1321 messageAttachmentPort uploads to the conversation and downloads through the client', async (t) => {
  const files = [pdf()];
  const reply = { attachments: [{ id: 'attachment-42', name: 'compte-rendu.pdf' }] };
  const upload = t.mock.method(messageClient, 'uploadAttachments', async (conversation, received) => { assert.equal(conversation, 'conversation-4'); assert.equal(received, files); return reply; });
  assert.equal(await uploadDraftAttachments(messageAttachmentPort, 'conversation-4', files), reply);
  assert.equal(upload.mock.callCount(), 1);
  const signal = new AbortController().signal;
  const download = t.mock.method(messageClient, 'downloadAttachment', async (conversation, attachment, received) => {
    assert.deepEqual([conversation, attachment, received], ['conversation-4', 'attachment-42', signal]);
    return { blob: new Blob(['%PDF']), fileName: 'compte-rendu.pdf' };
  });
  assert.equal((await receiveAttachment(messageAttachmentPort, 'attachment-42', 'conversation-4', signal)).fileName, 'compte-rendu.pdf');
  assert.equal(download.mock.callCount(), 1);
});

test('MAIR-1321 a refused or failed transfer becomes a French error, a session error is kept', async () => {
  const port = (error) => ({ upload: async () => { throw error; }, download: async () => { throw error; } });
  await assert.rejects(uploadDraftAttachments(port(new BffRequestError('content_type: refused', 400, [])), 'c', [pdf()]), /a été refusée/);
  await assert.rejects(uploadDraftAttachments(port(new ObjectStorageError('network')), 'c', [pdf()]), /aucun message n’a été envoyé/);
  await assert.rejects(uploadDraftAttachments(port(new ObjectStorageError('unsafe')), 'c', [pdf()]), /n’est pas sûre/);
  const session = new BffRequestError('Session expirée', 401, []);
  await assert.rejects(uploadDraftAttachments(port(session), 'c', [pdf()]), (error) => error === session);
});
