import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { mintAccessToken, signInAs, users, type SeededUser } from './support/session';

// Bell journeys of the single front (MAIR-1400, epic MAIR-1392), on the real stack of docker-compose-e2e.yml: an
// action of one agent notifies another on every screen, through the business API (notification::emit), the single
// BFF (label, link) and this front (header bell, its stream and its panel). A click opens the exact object and
// consumes the notification; the notification is also e-mailed (fake Resend of the stack). The five types: a
// mention (F51), an assigned task, an event invitation, a training reminder and a sign-in alert. The accounts are
// those of e2e/seed/notifications.sql. The texts asserted are the French ones displayed on screen.
//
// Every journey creates what notifies with a stamp of its own, so a retried journey finds its new notification.

const API = process.env.E2E_PROJECT_API_URL ?? 'http://localhost:3001';
const FAKE_RESEND = process.env.E2E_FAKE_RESEND_URL ?? 'http://localhost:8025';
const NORA_EMAIL = 'nora-cloche@mairie360.fr';

test.describe.configure({ mode: 'serial' });

const stamp = () => `${process.env.E2E_RUN_ID}-${Math.random().toString(36).slice(2, 7)}`;

/** The business API as `user`, as its section would call it through the BFF. */
async function api(playwright: { request: { newContext: (options: object) => Promise<APIRequestContext> } }, user: SeededUser) {
  return playwright.request.newContext({
    baseURL: API,
    extraHTTPHeaders: { Authorization: `Bearer ${mintAccessToken(user)}`, Accept: 'application/json' },
  });
}

async function ok<T>(response: import('@playwright/test').APIResponse): Promise<T> {
  expect(response.ok(), `${response.url()} ${response.status()} ${await response.text()}`).toBeTruthy();
  // Some writes answer 2xx without a body (adding a member to a project).
  const body = await response.text();
  return (body ? JSON.parse(body) : undefined) as T;
}

/** The header bell, whatever its count (the profile page also has a « Notifications » tile). */
const bell = (page: Page) => page.getByRole('banner').getByRole('button', { name: /^Notifications/ });

/** Opens a page without the welcome tour (the dashboard shows it to a fresh account) and waits for the shell. */
async function openShell(page: Page, path = '/parametres') {
  await page.goto(path);
  await expect(bell(page)).toBeVisible();
}

/** Opens the panel of the bell (the page is server-rendered first: retried until the shell is hydrated). */
async function openPanel(page: Page) {
  const panel = page.getByRole('dialog', { name: 'Notifications' });
  await expect(async () => {
    if (!(await panel.isVisible())) await bell(page).click();
    await expect(panel).toBeVisible({ timeout: 2_000 });
  }).toPass();
  return panel;
}

/** Opens the row that links to `href` (its sentence is `label`) and waits for that page. */
async function openNotification(page: Page, label: string | RegExp, href: string) {
  const panel = await openPanel(page);
  const row = panel.locator(`a[href="${href}"]`);
  await expect(row).toBeVisible();
  await expect(row).toContainText(label);
  await row.click();
  // The messaging page removes the transient `message` parameter once it revealed the message: wait for the stable URL.
  const stable = new URL(href, page.url());
  stable.searchParams.delete('message');
  // Same for the `event` of a calendar link once the event is opened (MAIR-1513).
  stable.searchParams.delete('event');
  await expect(page).toHaveURL(stable.href);
  await expect(page.getByRole('dialog', { name: 'Notifications' })).toHaveCount(0);
}

/** Notifications of the BFF list of `user` whose sentence or link holds `text` (the bell reads the same list). */
async function listed(page: Page, user: SeededUser, text: string) {
  const response = await page.request.get('/notifications', { headers: { Cookie: `__Host-accessToken=${mintAccessToken(user)}`, Accept: 'application/json' } });
  expect(response.status()).toBe(200);
  const { items } = await response.json() as { items: { label: string; href: string | null }[] };
  return items.filter((item) => item.label.includes(text) || (item.href ?? '').includes(text));
}

/** The e-mail of template `alias` sent to `to` and naming `text`, from the journal of the fake Resend. */
type Playwright = { request: { newContext: (options: object) => Promise<APIRequestContext> } };

/** How many e-mails of template `alias` to `to` naming `text` the journal of the fake Resend holds. */
async function emailCount(playwright: Playwright, alias: string, to: string, text: string) {
  const journal = await playwright.request.newContext({ baseURL: FAKE_RESEND });
  try {
    const { requests } = await ok<{ requests: { request: { url: string; method: string; body: string } }[] }>(await journal.get('/__admin/requests'));
    return requests.filter(({ request }) => request.method === 'POST' && request.url.startsWith('/emails')
      && request.body.includes(alias) && request.body.includes(to) && request.body.includes(text)).length;
  } finally {
    await journal.dispose();
  }
}

/** The e-mail of template `alias` sent to `to` and naming `text`; with `baseline`, one newer than that many earlier ones (a retry). */
async function expectEmail(playwright: Playwright, alias: string, to: string, text: string, baseline = 0) {
  await expect.poll(() => emailCount(playwright, alias, to, text), { message: `e-mail ${alias} to ${to} naming ${text}`, timeout: 30_000 }).toBeGreaterThan(baseline);
}

test('mair_1400 F51 a mention reaches the dashboard bell at once, stays after a reload, opens the message and is e-mailed', async ({ page, context, baseURL, playwright }) => {
  const run = stamp();
  // A retry starts from an empty inbox: the seed runs once per stack, an earlier attempt may have left unread ones.
  const inbox = await api(playwright, users.notified);
  await inbox.delete('/api/v1/notifications/');
  await inbox.dispose();
  // B (Nora) is on the dashboard when A (the manager) mentions her.
  await signInAs(context, baseURL!, users.notified);
  await openShell(page, '/');
  await expect(bell(page)).toHaveAccessibleName('Notifications');

  const sender = await api(playwright, users.manager);
  const chat = await ok<{ id: number }>(await sender.post('/api/v1/chats/', { data: { name: `Cellule cloche ${run}`, members: [Number(users.manager.id), Number(users.notified.id)] } }));
  const content = `@Nora le dossier ${run} est prêt ?`;
  const posted = await ok<{ id: number }>(await sender.post(`/api/v1/chats/${chat.id}/messages/`, { data: { content, mentions: [Number(users.notified.id)] } }));
  await sender.dispose();
  const link = `/messagerie?conversation=${chat.id}&message=${posted.id}`;

  // The stream of the bell brings it without a reload; after a reload it is still there (read from the BFF).
  await expect(bell(page)).toHaveAccessibleName(/^Notifications, 1 non lue/, { timeout: 20_000 });
  await page.reload();
  await expect(bell(page)).toHaveAccessibleName(/^Notifications, 1 non lue/);
  expect(await listed(page, users.notified, link)).toHaveLength(1);

  // E-mailed at once (immediate is the default frequency), with the link to the same message. Before the click:
  // consuming a notification deletes it, and the mailer only sends the rows that still exist.
  await expectEmail(playwright, 'notification-mention', NORA_EMAIL, `conversation=${chat.id}`);

  // A click opens the conversation on the message, and consumes the notification.
  await openNotification(page, 'Perf Tester vous a mentionné dans une conversation', link);
  await expect(page.getByText(content).first()).toBeVisible();
  await expect(bell(page)).toHaveAccessibleName('Notifications');
  await page.reload();
  await expect(bell(page)).toHaveAccessibleName('Notifications');
  expect(await listed(page, users.notified, link)).toHaveLength(0);
});

test('mair_1400 an assigned task notifies its assignee and opens the task in its project', async ({ page, context, baseURL, playwright }) => {
  const run = stamp();
  const projectName = `Projet cloche ${run}`;
  const taskName = `Tâche cloche ${run}`;
  const manager = await api(playwright, users.manager);
  const { project_id: projectId } = await ok<{ project_id: number }>(await manager.post('/api/v1/projects/', { data: { name: projectName, description: 'Projet des parcours de la cloche.', group_id: 1 } }));
  await ok(await manager.post(`/api/v1/projects/${projectId}/users/`, { data: { user_id: Number(users.notified.id) } }));
  const { task_id: taskId } = await ok<{ task_id: number }>(await manager.post(`/api/v1/projects/${projectId}/tasks/`, { data: { name: taskName, assigned_to: Number(users.notified.id), fields: [] } }));
  await manager.dispose();

  await signInAs(context, baseURL!, users.notified);
  await openShell(page);
  await expectEmail(playwright, 'notification-task-assigned', NORA_EMAIL, taskName);
  await openNotification(page, `Perf Tester vous a assigné la tâche « ${taskName} »`, `/projets?project=${projectId}&task=${taskId}`);
  await expect(page.getByText(projectName).first()).toBeVisible();
  expect(await listed(page, users.notified, taskName)).toHaveLength(0);
});

test('mair_1400 an event invitation notifies the invited agent, not its author, and opens the day of the event', async ({ page, context, baseURL, playwright }) => {
  const run = stamp();
  const eventName = `Réunion cloche ${run}`;
  const day = new Date(Date.now() + 2 * 24 * 3600 * 1000);
  day.setUTCHours(9, 0, 0, 0);
  const date = day.toISOString().slice(0, 10);
  const manager = await api(playwright, users.manager);
  const event = await ok<{ event_id: number }>(await manager.post('/api/v1/events/', { data: {
    name: eventName, events_start_time: day.toISOString(), events_end_time: new Date(day.getTime() + 3600 * 1000).toISOString(),
    members: [Number(users.notified.id), Number(users.manager.id)],
  } }));
  await manager.dispose();
  expect(await listed(page, users.manager, eventName)).toHaveLength(0);

  await signInAs(context, baseURL!, users.notified);
  await openShell(page);
  await expectEmail(playwright, 'notification-event-invited', NORA_EMAIL, eventName);
  await openNotification(page, `Perf Tester vous a invité à l’événement « ${eventName} »`, `/calendrier?date=${date}&event=${event.event_id}`);
  await expect(page.getByText(eventName).first()).toBeVisible();
});

test('mair_1513 the notification of an event deleted since says that it no longer exists', async ({ page, context, baseURL, playwright }) => {
  const eventName = `Réunion annulée ${stamp()}`;
  const day = new Date(Date.now() + 2 * 24 * 3600 * 1000);
  day.setUTCHours(9, 0, 0, 0);
  await signInAs(context, baseURL!, users.notified);
  const manager = await api(playwright, users.manager);
  const event = await ok<{ event_id: number }>(await manager.post('/api/v1/events/', { data: {
    name: eventName, events_start_time: day.toISOString(), events_end_time: new Date(day.getTime() + 3600 * 1000).toISOString(),
    members: [Number(users.notified.id), Number(users.manager.id)],
  } }));
  // The panel is open, with the invitation, when the event is deleted.
  await openShell(page);
  const panel = await openPanel(page);
  const href = `/calendrier?date=${day.toISOString().slice(0, 10)}&event=${event.event_id}`;
  await expect(panel.locator(`a[href="${href}"]`)).toContainText(eventName);
  expect((await manager.delete(`/api/v1/events/${event.event_id}/`)).ok()).toBeTruthy();
  await manager.dispose();

  await panel.locator(`a[href="${href}"]`).click();
  await expect(page.getByRole('region', { name: 'Notifications du calendrier' }).getByText('Cet événement n’existe plus ou ne vous est plus accessible.')).toBeVisible();
  await expect(page.getByRole('dialog', { name: eventName })).toHaveCount(0);
});

test('mair_1400 a training reminder notifies the late agent and opens the course', async ({ page, context, baseURL, playwright }) => {
  // Same template, recipient and course on a serial retry: only an e-mail newer than this baseline is the current attempt's.
  const baseline = await emailCount(playwright, 'notification-training-reminder', NORA_EMAIL, 'Accueil du public');
  const trainer = await api(playwright, users.trainer);
  await ok(await trainer.post('/api/v1/admin/elearning/formations/60/reminders/', { data: {} }));
  await trainer.dispose();

  await signInAs(context, baseURL!, users.notified);
  await openShell(page);
  await expectEmail(playwright, 'notification-training-reminder', NORA_EMAIL, 'Accueil du public', baseline);
  await openNotification(page, 'Rappel : la formation obligatoire « Accueil du public » vous attend', '/e-learning?course=60');
  await expect(page.getByText('Accueil du public').first()).toBeVisible();
});

test('mair_1400 a sign-in alert reaches the bell, opens the sessions and is not e-mailed by the business API', async ({ page, context, baseURL, playwright }) => {
  await signInAs(context, baseURL!, users.watched);
  await openShell(page);
  // The business API turns the alert the seed queued into a notification within its alert interval.
  await expect(bell(page)).toHaveAccessibleName(/^Notifications, 1 non lue/, { timeout: 20_000 });
  await openNotification(page, 'Une de vos sessions a été utilisée depuis un autre appareil', '/parametres?tab=sessions');
  await expect(bell(page)).toHaveAccessibleName('Notifications');
  // The authentication API sends its own e-mail: no `notification-login-alert` here.
  const journal = await playwright.request.newContext({ baseURL: FAKE_RESEND });
  const { requests } = await ok<{ requests: { request: { body: string } }[] }>(await journal.get('/__admin/requests'));
  expect(requests.filter(({ request }) => request.body.includes('leo-veille@mairie360.fr'))).toHaveLength(0);
  await journal.dispose();
});

test('mair_1400 « Tout marquer comme lu » empties the bell', async ({ page, context, baseURL, playwright }) => {
  const run = stamp();
  const sender = await api(playwright, users.manager);
  const { id: chatId } = await ok<{ id: number }>(await sender.post('/api/v1/chats/', { data: { name: `Cellule vidée ${run}`, members: [Number(users.manager.id), Number(users.notified.id)] } }));
  for (const index of [1, 2]) {
    await ok(await sender.post(`/api/v1/chats/${chatId}/messages/`, { data: { content: `@Nora point ${index} ${run}`, mentions: [Number(users.notified.id)] } }));
  }
  await sender.dispose();

  await signInAs(context, baseURL!, users.notified);
  await openShell(page);
  await expect(bell(page)).toHaveAccessibleName(/^Notifications, 2 non lues/);
  const panel = await openPanel(page);
  await panel.getByRole('button', { name: /Tout marquer comme lu/ }).click();
  // Read notifications are deleted: the list is empty (MAIR-1513, the lib has no « Tout est lu » state any more).
  await expect(panel.getByText('Aucune notification', { exact: true })).toBeVisible();
  await expect(bell(page)).toHaveAccessibleName('Notifications');
  await page.reload();
  await expect(bell(page)).toHaveAccessibleName('Notifications');
});
