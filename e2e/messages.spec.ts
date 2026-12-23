import { expect, test, type Page } from '@playwright/test';
import { cookieHeader, signInAs, users } from './support/session';

// Critical journeys of the messaging section (MAIR-603), on the real stack of docker-compose-e2e.yml
// (the single BFF, Core and Message APIs, seeded database): an agent sends a direct message, the
// recipient reads it in the conversation, and an agent outside the conversation can neither see
// nor read it. The texts asserted are the French ones displayed on screen.
//
// The journeys run in file order (one worker) but share no variable: after a failure Playwright
// restarts the worker, so each journey reads what it needs from the stack.

const message = `Bonjour, message de bout en bout ${process.env.E2E_RUN_ID}`;

async function openMessaging(page: Page) {
  await page.goto('/messagerie');
  await expect(page.getByRole('heading', { name: 'Messagerie', level: 1 })).toBeVisible();
}

/** Conversation of the sender and the recipient, read as the recipient. */
async function directConversationId(request: import('@playwright/test').APIRequestContext) {
  const response = await request.get('/conversations', {
    headers: { Cookie: cookieHeader(users.recipient), Accept: 'application/json' },
  });
  expect(response.status()).toBe(200);
  const { conversations } = await response.json() as { conversations: { id: string | number; contactId?: string | number }[] };
  const conversation = conversations.find((c) => String(c.contactId) === `user-${users.sender.id}`);
  expect(conversation, 'direct conversation of the sender and the recipient').toBeTruthy();
  return String(conversation!.id);
}

test('an agent sends a direct message', async ({ page, context, baseURL }) => {
  await signInAs(context, baseURL!, users.sender);
  await openMessaging(page);

  // The page is server-rendered first: retry the opening until the button is hydrated.
  // MAIR-1157: « Nouveau message » is an entry of the « + » menu of the list.
  const dialog = page.getByRole('dialog', { name: 'Nouveau message' });
  await expect(async () => {
    const menu = page.getByRole('menu', { name: 'Nouvelle conversation' });
    if (!(await menu.isVisible())) await page.getByRole('button', { name: 'Nouvelle conversation' }).click();
    await menu.getByRole('menuitem', { name: 'Nouveau message' }).click({ timeout: 1_000 });
    await expect(dialog).toBeVisible({ timeout: 1_000 });
  }).toPass();
  await dialog.getByRole('combobox', { name: 'Destinataire' }).selectOption({ label: 'Membre Lecteur' });
  await dialog.getByRole('textbox', { name: 'Message' }).fill(message);

  // The seeded sender and recipient have no conversation yet: the message creates it. A retry of
  // this journey would write into that conversation instead (MAIR-204) and pass over a failed
  // creation, so the creation itself is asserted, retry or not.
  const sent = page.waitForResponse((r) => r.request().method() === 'POST' && /\/(direct-messages|messages)$/.test(new URL(r.url()).pathname));
  await dialog.getByRole('button', { name: 'Envoyer' }).click();
  const response = await sent;
  expect(new URL(response.url()).pathname, 'the message creates the direct conversation').toMatch(/\/direct-messages$/);
  expect(response.status()).toBe(201);

  // MAIR-865: the confirmation is a lib toast; its text is also in the hidden live region that announces it.
  await expect(page.getByRole('group', { name: 'Message direct créé' })).toBeVisible();
  await expect(dialog).toBeHidden();
  await expect(page.getByText(message).first()).toBeVisible();
});

test('the recipient reads it in the conversation', async ({ page, context, baseURL }) => {
  await signInAs(context, baseURL!, users.recipient);
  await openMessaging(page);

  await page.locator('[data-messaging-sidebar]').getByText('Perf Tester').first().click();
  await expect(page.getByText(message).first()).toBeVisible();
});

// MAIR-1225: a reply shows its quote at once; once the quoted message is deleted, the reply reads « Message
// supprimé » after a reload (the BFF flags the quote `deleted`). Runs after the two journeys above.
test('MAIR-1225 a reply quotes its message at once, then « Message supprimé » once the quoted message is deleted', async ({ page, context, baseURL }) => {
  const reply = `Bien reçu ${process.env.E2E_RUN_ID}`;
  await signInAs(context, baseURL!, users.recipient);
  await openMessaging(page);
  await page.locator('[data-messaging-sidebar]').getByText('Perf Tester').first().click();
  const original = page.locator('[data-messaging-message-id]').filter({ hasText: message }).first();
  await original.hover();
  await original.getByRole('button', { name: 'Répondre' }).click();
  await page.getByRole('textbox', { name: 'Écrire un message' }).fill(reply);
  const sent = page.waitForResponse((r) => r.request().method() === 'POST' && /\/messages$/.test(new URL(r.url()).pathname));
  await page.getByRole('button', { name: 'Envoyer', exact: true }).click();
  expect((await sent).status()).toBe(201);
  const answer = page.locator('[data-messaging-message-id]').filter({ hasText: reply }).first();
  await expect(answer.locator('[data-message-quote]')).toContainText(message.slice(0, 20));
  await expect(answer.locator('[data-message-quote]')).not.toContainText('Message supprimé');

  // The sender deletes the quoted message.
  await context.clearCookies();
  await signInAs(context, baseURL!, users.sender);
  await openMessaging(page);
  await page.locator('[data-messaging-sidebar]').getByText('Membre Lecteur').first().click();
  const own = page.locator('[data-messaging-message-id]').filter({ hasText: message }).first();
  await own.hover();
  await own.getByRole('button', { name: 'Supprimer' }).click();
  const deleted = page.waitForResponse((r) => r.request().method() === 'DELETE');
  await page.getByRole('alertdialog', { name: 'Supprimer le message ?' }).getByRole('button', { name: 'Supprimer' }).click();
  expect((await deleted).ok()).toBeTruthy();

  // The recipient reloads: the reply keeps its quote, now « Message supprimé ».
  await context.clearCookies();
  await signInAs(context, baseURL!, users.recipient);
  await openMessaging(page);
  await page.locator('[data-messaging-sidebar]').getByText('Perf Tester').first().click();
  await expect(page.locator('[data-messaging-message-id]').filter({ hasText: reply }).first().locator('[data-message-quote]')).toContainText('Message supprimé');
});

test('an agent outside the conversation does not see it', async ({ page, context, baseURL }) => {
  await signInAs(context, baseURL!, users.outsider);
  await openMessaging(page);

  // MAIR-1171: a list without any conversation says so in a short text; the thread shows « Commencez à échanger ».
  await expect(page.getByText('Aucune conversation pour l’instant.')).toBeVisible();
  await expect(page.getByText('Commencez à échanger')).toBeVisible();
  await expect(page.getByText(message)).toHaveCount(0);
  // MAIR-1381 (artifact): the empty messaging has no composer and starts the first conversation from its own actions.
  await expect(page.getByRole('textbox', { name: 'Écrire un message' })).toHaveCount(0);
  const dialog = page.getByRole('dialog', { name: 'Nouveau message' });
  await expect(async () => {
    await page.getByRole('main').getByRole('button', { name: 'Nouveau message' }).click({ timeout: 1_000 });
    await expect(dialog).toBeVisible({ timeout: 1_000 });
  }).toPass();
  // Nothing is sent: the outsider must stay outside every conversation for the next journey.
  await dialog.getByRole('button', { name: 'Annuler' }).click();
  await expect(dialog).toBeHidden();
});

test('an agent outside the conversation is refused when reading it directly', async ({ request }) => {
  const conversationId = await directConversationId(request);
  const response = await request.get(`/conversations/${conversationId}/messages`, {
    headers: { Cookie: cookieHeader(users.outsider), Accept: 'application/json' },
    maxRedirects: 0,
  });
  expect([403, 404]).toContain(response.status());
  expect(await response.text()).not.toContain(message);
});

test('without a session, the messaging is not served', async ({ request }) => {
  const response = await request.get('/messagerie', { maxRedirects: 0 });
  expect(response.status()).toBe(307);
});

// The messaging opened from a project (`?context=project-<n>`) that does not exist: it cannot be read, so the
// page must open without a context and say so, never trust the URL for a title.
test('MAIR-1181 a project the agent cannot read opens the messaging without a context', async ({ page, context, baseURL }) => {
  await signInAs(context, baseURL!, users.sender);
  const suggestions = page.waitForResponse((r) => r.request().method() === 'GET' && new URL(r.url()).pathname === '/link-suggestions');
  await page.goto('/messagerie?context=project-999999999');
  await expect(page.getByRole('heading', { name: 'Messagerie', level: 1 })).toBeVisible();
  expect((await suggestions).status()).toBe(200);

  await expect(page.getByText('Le projet lié n’est pas accessible').first()).toBeVisible();
  await expect(page.getByText('La messagerie s’ouvre sans contexte.').first()).toBeVisible();
  await expect(page.getByLabel('Message contextuel')).toHaveCount(0);
  await expect(page.getByRole('dialog', { name: 'Nouveau message' })).toBeHidden();
  expect(new URL(page.url()).searchParams.get('context')).toBeNull();
});

// MAIR-1515 (ATP F47): the reader has another conversation open when a message arrives in a short one (it fits on the
// screen). Opening it from the list reads it: the badge is gone, also after a reload.
// Two agents per window. The other conversation is the last one created, so the first of the list: the page is served
// with its messages, and those of the short one are read when it is opened. A thread that grows would also scroll, and is
// then rightly not read by its opening alone.
for (const [layout, viewport, writer, writerName, other] of [
  ['wide', { width: 1280, height: 900 }, users.sender, 'Perf Tester', users.trainer],
  ['narrow', { width: 390, height: 844 }, users.notified, 'Nora Cloche', users.watched],
] as const) {
  test(`MAIR-1515 a short conversation opened from the list is marked read (${layout} window)`, async ({ page, context, baseURL, request }) => {
    const reader = users.mover;
    const headers = (user: typeof reader) => ({ Cookie: cookieHeader(user), Accept: 'application/json' });
    type Conversation = { id: string | number; contactId?: string | number; unreadCount?: number };
    const conversationsOf = async (user: typeof reader) => {
      const response = await request.get('/conversations', { headers: headers(user) });
      expect(response.status()).toBe(200);
      return (await response.json()).conversations as Conversation[];
    };
    const conversationWith = async (user: typeof reader, contact: typeof reader) =>
      (await conversationsOf(user)).find((c) => String(c.contactId) === `user-${contact.id}`);
    /** Writes in the direct conversation of the two agents, created by the first message. */
    const write = async (from: typeof reader, text: string) => {
      const known = await conversationWith(from, reader);
      const response = known
        ? await request.post(`/conversations/${known.id}/messages`, { headers: headers(from), data: { content: text, attachmentIds: [], mentionIds: [] } })
        : await request.post('/direct-messages', { headers: headers(from), data: { recipientId: `user-${reader.id}`, message: text } });
      expect([200, 201], await response.text()).toContain(response.status());
    };
    const run = `${layout} ${Math.random().toString(36).slice(2, 7)}`;
    await write(writer, `Premier message ${run}`);
    await write(other, `Autre conversation ${run}`);
    const short = (await conversationWith(reader, writer))!;
    const opened = (await conversationWith(reader, other))!;
    expect((await conversationsOf(reader))[0].id, 'another conversation is the first of the list').toBe(opened.id);

    await page.setViewportSize(viewport);
    await signInAs(context, baseURL!, reader);
    await page.goto(`/messagerie?conversation=${opened.id}`);
    await expect(page.locator('.messages-module-stack[data-hydrated="true"]')).toBeVisible();
    await expect(page.locator('[data-messaging-message-id]').getByText(`Autre conversation ${run}`)).toBeVisible();
    await write(writer, `Message à lire ${run}`);
    if (layout === 'narrow') await page.getByRole('button', { name: 'Voir les conversations' }).click();

    const row = page.locator('[data-messaging-sidebar]').getByText(writerName).first();
    await expect(page.locator('[data-messaging-sidebar]').getByText(`Message à lire ${run}`)).toBeVisible();
    const read = page.waitForResponse((r) => r.request().method() === 'POST' && new URL(r.url()).pathname === `/conversations/${short.id}/read`, { timeout: 15_000 });
    await row.click();
    await expect(page.locator('[data-messaging-message-id]').getByText(`Message à lire ${run}`)).toBeVisible();
    expect((await read).ok()).toBeTruthy();
    await expect.poll(async () => (await conversationWith(reader, writer))?.unreadCount).toBe(0);

    await page.goto('/messagerie');
    await expect(page.locator('[data-messaging-sidebar]')).toBeAttached();
    expect((await conversationWith(reader, writer))?.unreadCount).toBe(0);
  });
}
