const assert = require('node:assert/strict');
const { after, afterEach, before, beforeEach, describe, test } = require('node:test');
const {
  apiError, bootstrap, businessReferences, contact, conversation, currentUser, message, messageBffMock, tokenFor, users,
} = require('./support/messages/fixtures.cjs');
const { FrontNetwork } = require('./support/messages/front-network.cjs');
const { requireSrc } = require('./support/messages/load-ts.cjs');

// Le vrai client navigateur (src/clients/messageClient.ts) appelle des chemins same-origin ; le réseau simulé
// les route vers les vrais handlers Next.js (catch-all contractuel ou route explicite) qui relaient en HTTP
// réel vers BFF Message, simulé par le contrat du paquet publié (contracts/openapi.json). Chaque requête
// (chemin, méthode, paramètres, corps) et chaque réponse est validée contre ce contrat, et aucun autre hôte
// n'est joignable : BFF Message est le seul BFF du front.

const messageBff = messageBffMock();
const network = new FrontNetwork([messageBff]);
const { BffRequestError, messageClient } = requireSrc('clients/messageClient.ts');

const agentToken = tokenFor(users.agent.id);
const upstream = () => messageBff.requests.map((call) => `${call.method} ${call.url.pathname}`);

/**
 * Runs `run` with a stand-in of the object storage at `origin` (the one origin the page reaches beside its own:
 * CSP connect-src); answers the requests it recorded.
 */
async function withStorage(origin, answer, run) {
  const runtimeFetch = globalThis.fetch;
  const requests = [];
  globalThis.fetch = async (input, init = {}) => {
    const url = new URL(String(input), 'https://front.invalid');
    if (url.origin !== origin) return runtimeFetch(input, init);
    requests.push({ url: url.href, init });
    return answer();
  };
  try { await run(); } finally { globalThis.fetch = runtimeFetch; }
  return requests;
}

before(async () => {
  await messageBff.start();
  delete process.env.MAIRIE360_BFF_URL;
  delete process.env.NEXT_PUBLIC_BFF_MAIRIE360_BASE_URL;
  process.env.BFF_MAIRIE360_BASE_URL = messageBff.url;
  network.install();
});
after(async () => {
  network.restore();
  await messageBff.stop();
});
beforeEach(() => {
  messageBff.reset();
  network.reset();
  network.cookies.accessToken = agentToken;
});
afterEach(() => {
  assert.deepEqual([...messageBff.violations, ...network.violations], []);
});

/**
 * Un scénario par méthode de messageClient : le test de complétude ci-dessous impose qu'une nouvelle méthode
 * du client soit couverte ici, donc vérifiée contre le contrat du BFF.
 */
const clientScenarios = {
  async getCurrentUser() {
    const body = currentUser();
    messageBff.on('get', '/messaging/me', { body });
    assert.deepEqual(await messageClient.getCurrentUser(), body);
    assert.deepEqual(upstream(), ['GET /messaging/me']);
  },
  async getBootstrap() {
    const body = bootstrap();
    messageBff.on('get', '/messaging/bootstrap', { body });
    assert.deepEqual(await messageClient.getBootstrap(), { ...body, currentUser: { id: body.currentUser.id, name: body.currentUser.name } });
    assert.deepEqual(upstream(), ['GET /messaging/bootstrap']);
  },
  async getContacts() {
    const body = { contacts: [contact(users.sophie), contact(users.thomas, { presence: 'away' })] };
    messageBff.on('get', '/contacts', { body });
    assert.deepEqual(await messageClient.getContacts(), body);
    assert.deepEqual(upstream(), ['GET /contacts']);
  },
  async getBusinessReferences() {
    const body = businessReferences();
    messageBff.on('get', '/business-references', { body });
    assert.deepEqual(await messageClient.getBusinessReferences(), body);
    assert.equal(network.resolve('/business-references').route, '/[...path]', 'served by the contract proxy, like every other operation');
    assert.deepEqual(upstream(), ['GET /business-references']);
  },
  async getConversations() {
    const body = { conversations: [conversation(4, 'Équipe communication', { unreadCount: 2 })] };
    messageBff.on('get', '/conversations', { body });
    assert.deepEqual(await messageClient.getConversations(), body);
    assert.deepEqual(upstream(), ['GET /conversations']);
  },
  async getConversationMessages() {
    const body = { conversation: conversation(4, 'Équipe communication'), messages: [message(1, 4, 'Bonjour', users.sophie), message(2, 4, 'Salut')] };
    messageBff.on('get', '/conversations/{conversationId}/messages', { body });
    assert.deepEqual(await messageClient.getConversationMessages('conversation-4'), body);
    assert.deepEqual(messageBff.calls('/conversations/{conversationId}/messages')[0].pathParams, { conversationId: 'conversation-4' });
  },
  async editMessage() {
    const body = { message: message(3, 4, 'Réunion à 15h', users.agent, { editedAt: '2026-09-15T09:40:00.000Z' }) };
    messageBff.on('patch', '/conversations/{conversationId}/messages/{messageId}', { body });
    const payload = { content: 'Réunion à 15h', mentionIds: [], mentionEveryone: false, groupMentionIds: [], links: [] };
    assert.deepEqual(await messageClient.editMessage('conversation-4', 'message-3', payload), body);
    const [call] = messageBff.calls('/conversations/{conversationId}/messages/{messageId}', 'patch');
    assert.deepEqual({ path: call.pathParams, body: call.body }, { path: { conversationId: 'conversation-4', messageId: 'message-3' }, body: payload });
  },
  async deleteMessage() {
    const body = { message: message(3, 4, '', users.agent, { deleted: true }) };
    messageBff.on('delete', '/conversations/{conversationId}/messages/{messageId}', { body });
    assert.deepEqual(await messageClient.deleteMessage('conversation-4', 'message-3'), body);
    assert.deepEqual(upstream(), ['DELETE /conversations/conversation-4/messages/message-3']);
  },
  async addReaction() {
    const body = { reactions: [{ emoji: '👍', count: 1, reactedByMe: true, userNames: [users.agent.name] }] };
    messageBff.on('post', '/conversations/{conversationId}/messages/{messageId}/reactions', { body });
    assert.deepEqual(await messageClient.addReaction('conversation-4', 'message-3', '👍'), body);
    assert.deepEqual(messageBff.calls('/conversations/{conversationId}/messages/{messageId}/reactions', 'post')[0].body, { emoji: '👍' });
  },
  async removeReaction() {
    messageBff.on('delete', '/conversations/{conversationId}/messages/{messageId}/reactions', { body: { reactions: [] } });
    assert.deepEqual(await messageClient.removeReaction('conversation-4', 'message-3', '👍'), { reactions: [] });
    const [call] = messageBff.calls('/conversations/{conversationId}/messages/{messageId}/reactions', 'delete');
    assert.equal(call.url.searchParams.get('emoji'), '👍');
  },
  async getMentionSuggestions() {
    const body = { everyone: true, groups: [{ id: 'group-4', name: 'Service urbanisme' }], people: [{ id: `user-${users.sophie.id}`, name: users.sophie.name }] };
    messageBff.on('get', '/conversations/{conversationId}/mention-suggestions', { body });
    assert.deepEqual(await messageClient.getMentionSuggestions('conversation-4', 'so'), body);
    assert.deepEqual(Object.fromEntries(messageBff.calls('/conversations/{conversationId}/mention-suggestions')[0].url.searchParams), { q: 'so' });
  },
  async getLinkSuggestions() {
    const body = { items: [{ id: 'project-12', kind: 'project', title: 'Médiathèque', detail: 'Projet', url: 'https://projets.mairie360.fr/projects/12' }], sources: { projects: 'available', calendar: 'unavailable' } };
    messageBff.on('get', '/link-suggestions', { body });
    assert.deepEqual(await messageClient.getLinkSuggestions('média'), body);
    assert.deepEqual(Object.fromEntries(messageBff.calls('/link-suggestions')[0].url.searchParams), { q: 'média' });
  },
  async getMembers() {
    const body = { canManage: true, members: [{ id: `user-${users.agent.id}`, name: users.agent.name, isAdmin: true }, { id: `user-${users.sophie.id}`, name: users.sophie.name, department: 'Urbanisme', isAdmin: false }] };
    messageBff.on('get', '/conversations/{conversationId}/members', { body });
    assert.deepEqual(await messageClient.getMembers('conversation-4'), body);
    assert.deepEqual(upstream(), ['GET /conversations/conversation-4/members']);
  },
  async addMembers() {
    const systemMessage = message(9, 4, '', users.agent, { kind: 'system', systemEvent: { action: 'members_added', actorId: `user-${users.agent.id}`, actorName: users.agent.name, userIds: [`user-${users.thomas.id}`], userNames: [users.thomas.name] } });
    const body = { canManage: true, members: [{ id: `user-${users.thomas.id}`, name: users.thomas.name, isAdmin: false }], systemMessage };
    messageBff.on('post', '/conversations/{conversationId}/members', { body });
    assert.deepEqual(await messageClient.addMembers('conversation-4', [`user-${users.thomas.id}`]), body);
    assert.deepEqual(messageBff.calls('/conversations/{conversationId}/members', 'post')[0].body, { userIds: [`user-${users.thomas.id}`] });
  },
  async removeMember() {
    const body = { canManage: true, members: [{ id: `user-${users.agent.id}`, name: users.agent.name, isAdmin: true }] };
    messageBff.on('delete', '/conversations/{conversationId}/members/{userId}', { body });
    assert.deepEqual(await messageClient.removeMember('conversation-4', `user-${users.sophie.id}`), body);
    assert.deepEqual(upstream(), [`DELETE /conversations/conversation-4/members/user-${users.sophie.id}`]);
  },
  async leaveConversation() {
    messageBff.on('post', '/conversations/{conversationId}/leave', { status: 204 });
    assert.equal(await messageClient.leaveConversation('conversation-4'), undefined);
    assert.deepEqual(upstream(), ['POST /conversations/conversation-4/leave']);
  },
  async searchConversation() {
    const body = {
      type: 'messages', hasMore: false, total: 1,
      items: [{ messageId: 'message-7', authorId: `user-${users.sophie.id}`, authorName: users.sophie.name, createdAt: '2026-09-15T09:30:00.000Z', excerpt: 'Le permis est signé', highlights: [{ start: 3, length: 6 }] }],
    };
    messageBff.on('get', '/conversations/{conversationId}/search', { body });
    assert.deepEqual(await messageClient.searchConversation('conversation-4', { q: 'permis', type: 'messages', limit: 20, offset: 0 }), body);
    const [call] = messageBff.calls('/conversations/{conversationId}/search');
    assert.equal(call.pathParams.conversationId, 'conversation-4');
    assert.deepEqual(Object.fromEntries(call.url.searchParams), { q: 'permis', type: 'messages', limit: '20', offset: '0' });
  },
  async uploadAttachments() {
    // MAIR-1321: the BFF signs each file for the conversation, then the browser PUTs it to the storage.
    const STORAGE = 'https://storage.mairie.test';
    messageBff.on('post', '/conversations/{conversationId}/attachments', ({ body }) => ({ status: 201, body: {
      id: 'attachment-31', uploadUrl: `${STORAGE}/messages/4/0b6c?X-Amz-Signature=s`, method: 'PUT',
      headers: { 'Content-Type': body.contentType }, expiresInSeconds: 900,
    } }));
    const file = new File(['agenda'], 'agenda.txt', { type: 'text/plain' });
    const puts = await withStorage(STORAGE, () => new Response(null, { status: 200 }), async () => {
      assert.deepEqual(await messageClient.uploadAttachments('conversation-4', [file]), { attachments: [{ id: 'attachment-31', name: 'agenda.txt' }] });
    });
    const [call] = messageBff.calls('/conversations/{conversationId}/attachments', 'post');
    assert.equal(call.pathParams.conversationId, 'conversation-4');
    assert.deepEqual(call.body, { fileName: 'agenda.txt', contentType: 'text/plain', sizeBytes: 6 });
    assert.equal(puts.length, 1);
    assert.equal(puts[0].url, `${STORAGE}/messages/4/0b6c?X-Amz-Signature=s`);
    assert.deepEqual([puts[0].init.method, puts[0].init.credentials, puts[0].init.body], ['PUT', 'omit', file]);
    assert.deepEqual([...new Headers(puts[0].init.headers)], [['content-type', 'text/plain']]);
  },
  async downloadAttachment() {
    const STORAGE = 'https://storage.mairie.test';
    messageBff.on('get', '/conversations/{conversationId}/attachments/{attachmentId}', { body: {
      id: 'attachment-31', url: `${STORAGE}/messages/4/0b6c?download`, fileName: 'Compte rendu été.pdf', contentType: 'application/pdf', size: 8, expiresInSeconds: 900,
    } });
    const signal = new AbortController().signal;
    let file;
    const gets = await withStorage(STORAGE, () => new Response('%PDF-1.4', { status: 200 }), async () => {
      file = await messageClient.downloadAttachment('conversation-4', 'attachment-31', signal);
    });
    assert.equal(file.fileName, 'Compte rendu été.pdf');
    assert.equal(await file.blob.text(), '%PDF-1.4');
    assert.deepEqual(messageBff.calls('/conversations/{conversationId}/attachments/{attachmentId}')[0].pathParams, { conversationId: 'conversation-4', attachmentId: 'attachment-31' });
    assert.deepEqual(gets.map(({ url, init }) => [url, init.method ?? 'GET', init.credentials]), [[`${STORAGE}/messages/4/0b6c?download`, 'GET', 'omit']]);
  },
  async acknowledgeVisibleMessages() {
    const body = { conversationId: 'conversation-4', unreadCount: 2 };
    messageBff.on('post', '/conversations/{conversationId}/read', { body });
    assert.deepEqual(await messageClient.acknowledgeVisibleMessages('conversation-4', 'message-1'), body);
    const [call] = messageBff.calls('/conversations/{conversationId}/read', 'post');
    assert.deepEqual(call.body, { readUntilMessageId: 'message-1' });
    assert.equal(call.pathParams.conversationId, 'conversation-4');
  },
  async sendMessage() {
    const body = { message: message(3, 4, 'Réunion à 14h'), conversation: conversation(4, 'Équipe communication', { lastMessage: 'Réunion à 14h' }) };
    messageBff.on('post', '/conversations/{conversationId}/messages', { status: 201, body });
    const payload = { content: 'Réunion à 14h', attachmentIds: ['attachment-1'], mentionIds: [users.sophie.id] };
    assert.deepEqual(await messageClient.sendMessage(4, payload), body);
    const [call] = messageBff.calls('/conversations/{conversationId}/messages', 'post');
    assert.deepEqual({ id: call.pathParams.conversationId, body: call.body, type: call.headers['content-type'] }, { id: '4', body: payload, type: 'application/json' });
  },
  async createDirectMessage() {
    const body = { conversation: conversation(6, 'Thomas Bernard', { kind: 'direct' }), message: message(4, 6, 'Bonjour Thomas') };
    messageBff.on('post', '/direct-messages', { status: 201, body });
    const payload = { recipientId: `user-${users.thomas.id}`, message: 'Bonjour Thomas' };
    assert.deepEqual(await messageClient.createDirectMessage(payload), body);
    assert.deepEqual(messageBff.calls('/direct-messages')[0].body, payload);
  },
  async createGroup() {
    const body = { conversation: conversation(7, 'Commission voirie') };
    messageBff.on('post', '/groups', { status: 201, body });
    const payload = { name: 'Commission voirie', description: 'Travaux 2026', memberIds: [`user-${users.sophie.id}`, users.thomas.id] };
    assert.deepEqual(await messageClient.createGroup(payload), body);
    assert.deepEqual(messageBff.calls('/groups')[0].body, payload);
  },
  async deleteConversation() {
    messageBff.on('delete', '/conversations/{conversationId}', { body: { deleted: true, conversationId: 'conversation-5' } });
    assert.deepEqual(await messageClient.deleteConversation('conversation-5'), { deleted: true, conversationId: 'conversation-5' });
    assert.deepEqual(upstream(), ['DELETE /conversations/conversation-5']);
  },
};

describe('messageClient through the Next.js routes against the BFF_Message contract', () => {
  test('every messageClient method has a contract scenario', () => {
    assert.deepEqual(Object.keys(messageClient).sort(), Object.keys(clientScenarios).sort());
  });

  for (const [method, scenario] of Object.entries(clientScenarios)) {
    test(`${method} only reaches BFF_Message through a declared operation`, async () => {
      await scenario();
      // Un seul aller-retour navigateur -> route Next.js -> BFF_Message, sans autre appel réseau.
      assert.equal(network.browserCalls.length, 1);
      assert.deepEqual(network.serverCalls.map((call) => `${call.service} ${call.method} ${call.path}`), upstream().map((call) => `BFF_MESSAGE ${call}`));
      for (const call of messageBff.requests) {
        assert.equal(call.headers.authorization, `Bearer ${agentToken}`, 'cookie accessToken promu en Bearer');
        assert.equal(call.headers.cookie, undefined, 'les cookies du navigateur ne sont pas relayés');
        assert.equal(call.headers.accept, 'application/json');
      }
    });
  }
});

describe('BFF_Message errors surfaced by messageClient', () => {
  test('synchronization reads expose opaque redirects without reading or following them', async (t) => {
    const { BffNavigationRequiredError } = requireSrc('clients/messageClient.ts');
    const paths = [];
    t.mock.method(global, 'fetch', async (path, init) => {
      paths.push(path);
      assert.equal(init.redirect, 'manual');
      return {
        type: 'opaqueredirect',
        get ok() { throw new Error('Opaque status must not be inspected'); },
        text() { throw new Error('Opaque body must not be read'); },
      };
    });
    await assert.rejects(messageClient.getConversations(), BffNavigationRequiredError);
    await assert.rejects(messageClient.getConversationMessages('conversation-4'), BffNavigationRequiredError);
    assert.deepEqual(paths, ['/conversations', '/conversations/conversation-4/messages']);
  });

  test('a synchronization transport failure remains a transport failure, not a guessed 401', async (t) => {
    const failure = new TypeError('Failed to fetch');
    t.mock.method(global, 'fetch', async () => { throw failure; });
    await assert.rejects(messageClient.getConversations(), error => error === failure);
  });

  test('a rejected session becomes a controlled BffRequestError without preserving upstream cookie changes', async () => {
    messageBff.on('get', '/messaging/bootstrap', { status: 401, body: apiError('UNAUTHORIZED', 'Session expirée'), outOfContract: true });
    // MAIR-1267: the 401 is renewed by the front itself; without a refresh cookie its renewal refuses.
    await assert.rejects(messageClient.getBootstrap(), (error) => error instanceof BffRequestError && error.status === 401 && error.message === 'La session n’a pas pu être renouvelée.');

    messageBff.on('post', '/groups', { status: 401, body: apiError('UNAUTHORIZED', 'Authentification requise'), outOfContract: true });
    await assert.rejects(messageClient.createGroup({ name: 'Groupe', memberIds: [] }), { message: 'La session n’a pas pu être renouvelée.' });
  });

  test('an undocumented non-JSON failure uses a readable fallback', async () => {
    messageBff.on('get', '/contacts', { status: 500, raw: 'Internal Server Error', contentType: 'text/plain', outOfContract: true });
    await assert.rejects(messageClient.getContacts(), { status: 500, message: 'Le service de messagerie est temporairement indisponible.' });
  });

  test('an empty 400 response does not expose a raw status', async () => {
    messageBff.on('get', '/contacts', { status: 400, raw: '', outOfContract: true });
    await assert.rejects(messageClient.getContacts(), { status: 400, message: 'La demande n’a pas pu aboutir.' });
  });

  test('an unreachable BFF becomes the controlled 502 error of the proxy', async () => {
    messageBff.on('get', '/conversations/{conversationId}/messages', { dropConnection: true });
    await assert.rejects(messageClient.getConversationMessages(4), { status: 502, message: 'Le service est indisponible.' });
  });

  test('an empty successful body resolves to undefined', async () => {
    messageBff.on('delete', '/conversations/{conversationId}', { status: 200, raw: '', outOfContract: true });
    assert.equal(await messageClient.deleteConversation(8), undefined);
  });
});

describe('same-origin proxy only forwards operations declared by the BFF_Message contract', () => {
  const contract = messageBff.contract;
  const concrete = (template) => template.replace(/\{[^}]+\}/g, 'conversation-1');
  // The contract of the single BFF also declares the operations of the other sections: this suite replays the
  // ones the messaging calls.
  const MESSAGING = /^[A-Z]+ \/(business-references|contacts|conversations|direct-messages|groups|link-suggestions|messaging|search|ws)(\/|$)/;
  const messagingOperations = () => contract.operations().filter((operation) => MESSAGING.test(operation));

  /** Requête minimale conforme au contrat (paramètres query requis et corps), construite par `contract.sample`. */
  const sampleRequest = (method, template) => {
    const { operation } = contract.match(method, concrete(template));
    const query = new URLSearchParams((operation.parameters ?? [])
      .filter((parameter) => parameter.in === 'query' && parameter.required)
      .map((parameter) => [parameter.name, String(contract.sample(parameter.schema, parameter.name))]));
    const content = operation.requestBody?.content ?? {};
    let init = {};
    if (content['application/json']) {
      init = { body: JSON.stringify(contract.sample(content['application/json'].schema, 'request')), headers: { 'Content-Type': 'application/json' } };
    }
    return { url: `${concrete(template)}${query.size ? `?${query}` : ''}`, init: { method, ...init } };
  };

  test('every declared operation is forwarded with its query string and body', async () => {
    assert.ok(messagingOperations().length >= 25, 'the messaging operations are found in the contract');
    for (const operation of messagingOperations()) {
      const [method, template] = operation.split(' ');
      const { schema } = contract.responseSchema(contract.match(method, concrete(template)), 200);
      messageBff.on(method, template, template === '/messaging/me' ? { status: 200, body: currentUser() }
        : { status: 200, body: schema ? contract.sample(schema, 'reply') : undefined });
    }
    for (const operation of messagingOperations()) {
      const [method, template] = operation.split(' ');
      const { url, init } = sampleRequest(method, template);
      const response = await fetch(url, init);
      assert.equal(response.status, 200, operation);
    }
    assert.deepEqual(upstream().sort(), [...messagingOperations().map((operation) => {
      const [method, template] = operation.split(' ');
      return `${method} ${concrete(template)}`;
    })].sort());

    messageBff.reset();
    messageBff.on('get', '/contacts', { body: { contacts: [] } });
    await fetch('/contacts?search=sophie&limit=5');
    assert.equal(messageBff.calls('/contacts')[0].url.search, '?search=sophie&limit=5');
  });

  test('undeclared methods are rejected with 405 before any network call', async () => {
    // The session renewal and end of the contract are server-only (MAIR-1267): the proxy answers 404 for them.
    for (const template of Object.keys(contract.document.paths).filter((template) => !template.startsWith('/auth/'))) {
      const declared = Object.keys(contract.document.paths[template]).map((method) => method.toUpperCase());
      for (const method of ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'].filter((candidate) => !declared.includes(candidate))) {
        const response = await fetch(concrete(template), { method });
        assert.equal(response.status, 405, `${method} ${template}`);
        assert.ok(response.headers.get('Allow').split(', ').every((allowed) => declared.includes(allowed) || (allowed === 'HEAD' && declared.includes('GET'))));
      }
    }
    assert.deepEqual(network.serverCalls, []);
  });

  test('undeclared paths and dot segments never reach the BFF', async () => {
    for (const pathname of ['/conversations/1/messages/2/edit', '/conversations/1/unknown', '/messaging', '/messaging/unknown', '/direct-messages/1']) {
      const response = await fetch(pathname);
      assert.equal(response.status, 404, pathname);
    }
    // Le navigateur normalise `.`/`..` ; un client HTTP brut peut les envoyer tels quels au catch-all.
    const { proxyBffRequest } = requireSrc('lib/bff-proxy.ts');
    const { NextRequest } = require('next/server');
    for (const path of [['conversations', '..'], ['.'], ['conversations', ''], ['conversations', 'a/b']]) {
      const response = await proxyBffRequest(new NextRequest('http://localhost:5003/raw'), { params: Promise.resolve({ path }) });
      assert.equal(response.status, 400, path.join('|'));
    }
    assert.deepEqual(network.serverCalls, []);
  });

  test('absolute URLs to hosts other than BFF Message are blocked', async () => {
    await assert.rejects(fetch('http://localhost:4000/me'), TypeError);
    assert.deepEqual(network.violations, ['appel réseau hors contrat vers http://localhost:4000/me']);
    network.violations.length = 0;
  });
});

// MAIR-512: the ErrorResponse envelope is exposed for field-level messages.
test('a BFF refusal exposes its code and details next to the unchanged message and status', async () => {
  const details = [{ path: 'body.content', message: 'Must not contain < or >' }, { message: 'Context only' }, { path: 'ignored' }, 'junk'];
  messageBff.on('post', '/conversations/{conversationId}/messages', { status: 400, body: { error: { code: 'BAD_REQUEST', message: 'Validation failed', details } }, outOfContract: true });
  const error = await messageClient.sendMessage(4, { content: 'x' }).catch((reason) => reason);
  assert.ok(error instanceof BffRequestError);
  assert.deepEqual([error.message, error.status, error.code], ['Validation failed', 400, 'BAD_REQUEST']);
  assert.deepEqual(error.details, [{ path: 'body.content', message: 'Must not contain < or >' }, { path: undefined, message: 'Context only' }]);

  messageBff.on('get', '/contacts', { status: 503, raw: 'down', contentType: 'text/plain', outOfContract: true });
  const unreadable = await messageClient.getContacts().catch((reason) => reason);
  assert.ok(unreadable instanceof BffRequestError);
  assert.deepEqual([unreadable.status, unreadable.code, unreadable.details], [503, undefined, []]);
});
