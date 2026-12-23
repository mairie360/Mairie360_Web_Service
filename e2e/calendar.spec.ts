import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { cookieHeader, signInAs, users } from './support/session';

// Critical journeys of the Calendars front (MAIR-603), on the real stack of docker-compose-e2e.yml
// (BFF Calendar, BFF User, Core and Calendar APIs, seeded database): an administrator creates an
// event and invites an agent; the invited agent sees it but may neither change nor delete it.
// The texts asserted are the French ones displayed on screen.

const stamp = Date.now().toString(36);
const title = `Réunion E2E ${stamp}`;
let eventId = '';

async function openEvent(page: Page) {
  await page.goto('/calendrier');
  await page.getByText(title, { exact: true }).first().click();
  const details = page.getByRole('dialog', { name: title });
  await expect(details).toContainText(title);
  await expect(details).toBeVisible();
  return details;
}

test.describe.configure({ mode: 'serial' });

test('MAIR-1479 the calendar is rendered by the server, without a failed boundary', async ({ context, baseURL }) => {
  await signInAs(context, baseURL!, users.manager);
  const response = await context.request.get('/calendrier');
  expect(response.status()).toBe(200);
  const html = await response.text();
  // Next marks a boundary whose server render threw with its error digest, and leaves the page to the browser.
  expect(html).not.toContain('data-dgst');
  expect(html).toContain('Calendrier &amp; Événements');
});

test('an administrator creates an event and invites an agent', async ({ page, context, baseURL }) => {
  await signInAs(context, baseURL!, users.manager);
  await page.goto('/calendrier');
  await page.getByRole('button', { name: 'Créer', exact: true }).first().click();

  const dialog = page.getByRole('dialog', { name: 'Nouvel événement' });
  await dialog.getByRole('textbox', { name: 'Titre' }).fill(title);
  await dialog.getByRole('textbox', { name: 'Description' }).fill('Réunion créée par le parcours de bout en bout.');
  // Today by default (MAIR-1256: lib DatePicker, the end follows the start): the event is listed in the current
  // month and in « À venir » until 23:00.
  await expect(dialog.getByRole('button', { name: /^Date de début \(obligatoire\), / })).toBeVisible();
  await dialog.getByLabel('Heure de début', { exact: true }).fill('09:00');
  await dialog.getByLabel('Heure de fin', { exact: true }).fill('23:00');
  await dialog.getByRole('textbox', { name: 'Lieu' }).fill('Salle du conseil');
  await dialog.getByRole('button', { name: /Ajouter un participant/ }).click();
  await page.getByRole('option', { name: /Membre Lecteur/ }).click();
  await page.keyboard.press('Escape');

  const created = page.waitForResponse((r) => r.request().method() === 'POST' && new URL(r.url()).pathname.endsWith('/calendar/events'));
  await dialog.getByRole('button', { name: 'Enregistrer' }).click();
  const response = await created;
  expect(response.status()).toBe(201);
  const body = await response.json();
  eventId = String(body.id);
  expect(body.assigneeIds).toContain(`user-${users.member.id}`);

  // MAIR-926 C6: the dialog closes on the event's date with the « Événement créé » toast.
  await expect(dialog).toBeHidden();
  await expect(page.getByText('Événement créé', { exact: true }).first()).toBeVisible();
  await expect(page.getByText(title, { exact: true }).first()).toBeVisible();
});

test('MAIR-484: the event is read back at the hours it was created with, in the instance time zone', async ({ page, context, baseURL }) => {
  await signInAs(context, baseURL!, users.manager);
  const details = await openEvent(page);
  // Created 09 h 00 – 23 h 00 in Europe/Paris: a front left on UTC would show 08:00 – 22:00.
  await expect(details).toContainText('09:00 – 23:00');
});

test('MAIR-484: one main landmark and one status region, mounted before the loading text (RGAA 9.2, 12.6, 7.5)', async ({ page, context, baseURL }) => {
  await signInAs(context, baseURL!, users.manager);
  await page.goto('/calendrier');
  await expect(page.getByText(title, { exact: true }).first()).toBeVisible();
  await expect(page.getByRole('main')).toHaveCount(1);
  // MAIR-1423: the global search of the shared header (MAIR-1230) keeps its own status region, in the banner; the
  // page's one is the only status paragraph of the main landmark.
  await expect(page.getByRole('banner').getByRole('search').locator('p[role="status"]')).toHaveCount(1);
  const status = page.getByRole('main').locator('p[role="status"]');
  await expect(status).toHaveCount(1);
  await expect(status).toHaveText('');
  await status.evaluate((node) => { (window as unknown as { calendarStatus?: Element }).calendarStatus = node; });

  // Hold the next read so the loading state can be observed.
  let release: () => void = () => {};
  const held = new Promise<void>((resolve) => { release = resolve; });
  await page.route('**/calendar/bootstrap**', async (route) => { await held; await route.continue(); });
  await page.getByRole('button', { name: 'Actualiser' }).click();
  await expect(status).toHaveText('Chargement des données du calendrier…');
  // The same node announces the load: it was not inserted together with its text.
  expect(await status.evaluate((node) => (window as unknown as { calendarStatus?: Element }).calendarStatus === node)).toBe(true);
  await expect(page.locator('[role="status"]', { hasText: /Chargement des (statistiques|événements à venir)/ })).toHaveCount(0);
  release();
  await expect(status).toHaveText('');
  await expect(page.getByText(title, { exact: true }).first()).toBeVisible();
  await page.unroute('**/calendar/bootstrap**');
});

test('MAIR-935: the top-bar search dims the events that do not match and Escape restores them', async ({ page, context, baseURL }) => {
  await signInAs(context, baseURL!, users.manager);
  await page.goto('/calendrier');
  // MAIR-1230: the field also runs the global search, so it is a combobox named « Rechercher ».
  const search = page.getByRole('combobox', { name: 'Rechercher' });
  const pill = page.locator('[data-tone]', { hasText: title }).first();
  await expect(pill).toBeVisible();
  await search.fill(title.toUpperCase());
  await expect(pill).not.toHaveAttribute('data-dimmed', 'true');
  await search.fill('aucun-evenement-ne-correspond');
  await expect(pill).toHaveAttribute('data-dimmed', 'true');
  // The first Escape closes the global results, the second one clears the field.
  await search.press('Escape');
  await expect(search).toHaveAttribute('aria-expanded', 'false');
  await search.press('Escape');
  await expect(search).toHaveValue('');
  await expect(pill).not.toHaveAttribute('data-dimmed', 'true');
});

test('MAIR-1180: the filters keep or hide the event, survive a reload and « Effacer les filtres » brings it back', async ({ page, context, baseURL }) => {
  await signInAs(context, baseURL!, users.manager);
  await page.goto('/calendrier');
  const filters = page.getByRole('search', { name: 'Filtrer les événements' });
  const pill = page.locator('[data-tone]', { hasText: title }).first();
  await expect(pill).toBeVisible();

  // The event was created as a meeting without service.
  await filters.getByRole('button', { name: /^Type :/ }).click();
  await page.getByRole('group', { name: 'Types d’événement' }).getByRole('checkbox', { name: 'Réunion' }).check();
  await page.keyboard.press('Escape');
  await expect(page).toHaveURL(/[?&]type=meeting/);
  await expect(pill).toBeVisible();
  await expect(filters.getByRole('list', { name: 'Filtres actifs' })).toContainText('Réunion');

  await page.reload();
  await expect(page.getByRole('search', { name: 'Filtrer les événements' }).getByRole('button', { name: 'Type : Réunion' })).toBeVisible();
  await expect(pill).toBeVisible();

  // An event without service is hidden as soon as a service is chosen.
  const service = page.getByRole('search', { name: 'Filtrer les événements' }).getByRole('combobox', { name: 'Service' });
  await service.selectOption({ index: 1 });
  await expect(page).toHaveURL(/[?&]service=/);
  await expect(page.locator('[data-tone]', { hasText: title })).toHaveCount(0);
  await expect(page.locator('.calendar-upcoming-panel')).not.toContainText(title);

  await page.getByRole('button', { name: 'Effacer les filtres' }).first().click();
  await expect(page).not.toHaveURL(/[?&](type|service)=/);
  await expect(pill).toBeVisible();
});

test('the invited agent sees the event, without the actions to change it', async ({ page, context, baseURL }) => {
  await signInAs(context, baseURL!, users.member);
  const details = await openEvent(page);
  await expect(details).toContainText('Salle du conseil');
  await expect(details).toContainText('Membre Lecteur');
  await expect(details.getByRole('button', { name: 'Supprimer', exact: true })).toHaveCount(0);
  await expect(details.getByRole('button', { name: 'Modifier', exact: true })).toHaveCount(0);
});

test('MAIR-1380: changing the view keeps « À venir » and the statistics of the month, without a new read', async ({ page, context, baseURL }) => {
  await signInAs(context, baseURL!, users.manager);
  await page.goto('/calendrier');
  await expect(page.getByText(title, { exact: true }).first()).toBeVisible();
  const sidebar = page.locator('.calendar-sidebar');
  await expect(sidebar).toContainText(/\d+ événements? en /);
  // MAIR-1506: the events to come may take one more read after the page's own.
  await page.waitForLoadState('networkidle');
  const before = await sidebar.innerText();
  const reads: string[] = [];
  page.on('request', (request) => { if (new URL(request.url()).pathname.startsWith('/calendar/')) reads.push(request.url()); });
  const views = page.getByRole('radiogroup', { name: 'Changer de vue' });
  await views.getByRole('radio', { name: 'Semaine' }).click();
  await expect(page.locator('.calendar-time-grid')).toBeVisible();
  expect(await sidebar.innerText()).toBe(before);
  await views.getByRole('radio', { name: 'Jour' }).click();
  await expect(page.locator('.calendar-day-column')).toBeVisible();
  expect(await sidebar.innerText()).toBe(before);
  expect(reads).toEqual([]);
});

test('MAIR-1506: « À venir » keeps the next events of today while another month is displayed', async ({ page, context, baseURL }) => {
  await signInAs(context, baseURL!, users.manager);
  await page.goto('/calendrier');
  const upcoming = page.locator('.calendar-upcoming-panel');
  await expect(upcoming).toContainText(title);
  await page.waitForLoadState('networkidle');
  const before = await upcoming.innerText();
  for (let month = 0; month < 2; month += 1) {
    const read = page.waitForResponse((r) => new URL(r.url()).pathname === '/calendar/period');
    await page.getByRole('button', { name: 'Période suivante' }).click();
    // The next month may have been read ahead: its answer is then already there.
    await Promise.race([read.catch(() => undefined), page.waitForTimeout(1_000)]);
    expect(await upcoming.innerText()).toBe(before);
  }
  await expect(page.locator('.calendar-panel')).not.toContainText(title);
});

test('MAIR-1380: the invited agent declines the meeting from its details, then accepts it again', async ({ page, context, baseURL }) => {
  await signInAs(context, baseURL!, users.member);
  const details = await openEvent(page);
  const participation = details.getByRole('region', { name: 'Ma participation' });
  await expect(participation).toBeVisible();
  const declined = page.waitForResponse((r) => r.request().method() !== 'GET' && new URL(r.url()).pathname.endsWith('/participation'));
  await participation.getByRole('button', { name: 'Je décline' }).click();
  expect((await declined).ok()).toBe(true);
  await expect(participation.getByRole('status')).toHaveText('Déclinée');
  await expect(participation.getByRole('button', { name: 'Je décline' })).toHaveCount(0);
  const accepted = page.waitForResponse((r) => r.request().method() !== 'GET' && new URL(r.url()).pathname.endsWith('/participation'));
  await participation.getByRole('button', { name: 'Je participe' }).click();
  expect((await accepted).ok()).toBe(true);
  await expect(participation.getByRole('status')).toHaveText('Je participe');
});

test('the invited agent is refused when deleting the event directly', async ({ request }) => {
  expect(eventId).not.toBe('');
  const response = await request.delete(`/calendar/events/${eventId}`, {
    headers: { Cookie: cookieHeader(users.member), Accept: 'application/json' },
    maxRedirects: 0,
  });
  expect(response.status()).toBe(403);
});

test('the administrator deletes the event', async ({ page, context, baseURL }) => {
  await signInAs(context, baseURL!, users.manager);
  const details = await openEvent(page);
  // The creator gets the actions the invited agent does not.
  await expect(details.getByRole('button', { name: 'Modifier', exact: true })).toBeVisible();
  await details.getByRole('button', { name: 'Supprimer', exact: true }).click();
  // MAIR-931: nothing is deleted before the confirmation.
  const confirm = page.getByRole('alertdialog', { name: 'Supprimer cet événement ?' });
  await expect(confirm).toContainText(`« ${title} » sera retiré du calendrier`);
  await confirm.getByRole('button', { name: 'Confirmer la suppression' }).click();

  await expect(page.getByRole('region', { name: 'Notifications du calendrier' }).getByText('Événement supprimé', { exact: true })).toBeVisible();
  await expect(page.getByText(title, { exact: true })).toHaveCount(0);
});

// Visibility: a private event stays private across a reload, is refused to an agent who is neither its
// creator nor invited, and becomes readable once switched to public.
const privateTitle = `Planification interne E2E ${stamp}`;
let privateEventId = '';

async function openPrivateEvent(page: Page, visibility: 'private' | 'public' = 'private') {
  await page.goto('/calendrier');
  // MAIR-1423: the pill of a private event is a button read « <title> (privé) … » (lock icon + sr-only marker): its
  // title is no element's whole text, so open it by that name, which also checks the privacy is (or no longer is)
  // announced.
  const escaped = privateTitle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const name = visibility === 'private' ? new RegExp(`^${escaped} \\(privé\\)`) : new RegExp(`^${escaped}(?! \\(privé\\))`);
  await page.getByRole('button', { name }).first().click();
  const details = page.getByRole('dialog', { name: privateTitle });
  await expect(details).toBeVisible();
  return details;
}

const readAsMember = (request: APIRequestContext) => request.get(`/calendar/events/${privateEventId}`, {
  headers: { Cookie: cookieHeader(users.member), Accept: 'application/json' },
  maxRedirects: 0,
});

test('MAIR-1179: an administrator creates a private event, it is still private after a reload', async ({ page, context, baseURL }) => {
  await signInAs(context, baseURL!, users.manager);
  await page.goto('/calendrier');
  await page.getByRole('button', { name: 'Créer', exact: true }).first().click();
  const dialog = page.getByRole('dialog', { name: 'Nouvel événement' });
  await dialog.getByRole('textbox', { name: 'Titre' }).fill(privateTitle);
  await dialog.getByLabel('Heure de début', { exact: true }).fill('09:00');
  await dialog.getByLabel('Heure de fin', { exact: true }).fill('23:00');
  // Public is the default choice.
  await expect(dialog.getByRole('radio', { name: /Public/ })).toBeChecked();
  await dialog.getByRole('radio', { name: /Privé/ }).check();

  const created = page.waitForResponse((r) => r.request().method() === 'POST' && new URL(r.url()).pathname.endsWith('/calendar/events'));
  await dialog.getByRole('button', { name: 'Enregistrer' }).click();
  const response = await created;
  expect(response.status()).toBe(201);
  expect(response.request().postDataJSON().visibility).toBe('private');
  const body = await response.json();
  privateEventId = String(body.id);
  expect(body.visibility).toBe('private');
  await expect(dialog).toBeHidden();

  await page.reload();
  await expect(page.locator('[data-visibility="private"]', { hasText: privateTitle }).first()).toBeVisible();
  const details = await openPrivateEvent(page);
  await expect(details).toContainText('Privé · visible seulement par vous et les invités');
});

test('MAIR-1179: the private event is refused to an agent who is neither its creator nor invited', async ({ request }) => {
  expect(privateEventId).not.toBe('');
  expect((await readAsMember(request)).status()).toBe(403);
});

test('MAIR-1179: the administrator switches the event to public, it stays public after a reload and the agent can read it', async ({ page, context, baseURL, request }) => {
  await signInAs(context, baseURL!, users.manager);
  const details = await openPrivateEvent(page);
  await details.getByRole('button', { name: 'Modifier', exact: true }).click();
  const form = page.getByRole('dialog', { name: 'Modifier l’événement' });
  await expect(form.getByRole('radio', { name: /Privé/ })).toBeChecked();
  await form.getByRole('radio', { name: /Public/ }).check();
  const saved = page.waitForResponse((r) => r.request().method() === 'PATCH' && new URL(r.url()).pathname.endsWith(`/calendar/events/${privateEventId}`));
  await form.getByRole('button', { name: 'Enregistrer' }).click();
  const response = await saved;
  expect(response.status()).toBe(200);
  expect(response.request().postDataJSON().visibility).toBe('public');

  await page.reload();
  await expect(page.locator('[data-visibility="private"]', { hasText: privateTitle })).toHaveCount(0);
  const reopened = await openPrivateEvent(page, 'public');
  await expect(reopened).toContainText('Public · visible par tous les agents');
  expect((await readAsMember(request)).status()).toBe(200);

  // Leave the seed as it was for the next journeys.
  expect((await request.delete(`/calendar/events/${privateEventId}`, { headers: { Cookie: cookieHeader(users.manager), Accept: 'application/json' }, maxRedirects: 0 })).status()).toBe(204);
});

// MAIR-1513: the link of a notification outlives its event. `linkedDay` is the day of the link, `movedDay` two months later.
const isoDay = (months: number) => { const now = new Date(); return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + months, 15)).toISOString().slice(0, 10); };
const linkedDay = isoDay(1);
const movedDay = isoDay(3);

async function createLinkedEvent(request: APIRequestContext, name: string) {
  const response = await request.post('/calendar/events', {
    headers: { Cookie: cookieHeader(users.manager), Accept: 'application/json' },
    data: { title: name, date: linkedDay, endDate: linkedDay, startTime: '09:00', endTime: '10:00', category: 'meeting', assigneeIds: [`user-${users.member.id}`], visibility: 'public' },
  });
  expect(response.status(), await response.text()).toBe(201);
  return String((await response.json()).id);
}

test('MAIR-1513: the link of a moved event opens it on its real date, read once', async ({ page, context, baseURL, request }) => {
  const name = `Réunion déplacée ${stamp}`;
  const id = await createLinkedEvent(request, name);
  const headers = { Cookie: cookieHeader(users.manager), Accept: 'application/json' };
  const moved = await request.patch(`/calendar/events/${id}`, { headers, data: { date: movedDay, endDate: movedDay, startTime: '09:00', endTime: '10:00' } });
  expect(moved.status(), await moved.text()).toBe(200);

  await signInAs(context, baseURL!, users.member);
  const reads: string[] = [];
  page.on('request', (sent) => { if (new URL(sent.url()).pathname === `/calendar/events/${id}`) reads.push(sent.method()); });
  await page.goto(`/calendrier?date=${linkedDay}&event=${id}`);
  const details = page.getByRole('dialog', { name });
  await expect(details).toBeVisible();
  await expect(details).toContainText(new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(movedDay)));
  // The calendar follows, and the used link leaves the address.
  await expect(page).toHaveURL(new URL(`/calendrier?date=${movedDay}`, baseURL!).href);
  await expect(page.locator('.calendar-month-grid')).toContainText(name);
  expect(reads).toEqual(['GET']);
  expect((await request.delete(`/calendar/events/${id}`, { headers })).status()).toBe(204);
});

test('MAIR-1513: the link of a deleted event says so, visibly and to screen readers', async ({ page, context, baseURL, request }) => {
  const name = `Réunion supprimée ${stamp}`;
  const id = await createLinkedEvent(request, name);
  expect((await request.delete(`/calendar/events/${id}`, { headers: { Cookie: cookieHeader(users.manager), Accept: 'application/json' } })).status()).toBe(204);

  await signInAs(context, baseURL!, users.member);
  const gone = 'Cet événement n’existe plus ou ne vous est plus accessible.';
  await page.goto(`/calendrier?date=${linkedDay}&event=${id}`);
  await expect(page.getByRole('region', { name: 'Notifications du calendrier' }).getByText(gone)).toBeVisible();
  await expect(page.locator('[data-m360-component="ToastProvider"][role="status"]').filter({ hasText: gone })).toHaveCount(1);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page).toHaveURL(new URL(`/calendrier?date=${linkedDay}`, baseURL!).href);
});

test('MAIR-1515: « À venir » lists an event started yesterday until it is over', async ({ page, context, baseURL, request }) => {
  const name = `Salon en cours ${stamp}`;
  const headers = { Cookie: cookieHeader(users.manager), Accept: 'application/json' };
  // The day before is counted on the calendar: 24 hours earlier is still today on the evening the clocks go back.
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(new Date());
  const dayBefore = new Date(`${today}T00:00:00Z`);
  dayBefore.setUTCDate(dayBefore.getUTCDate() - 1);
  const created = await request.post('/calendar/events', {
    headers, data: { title: name, date: dayBefore.toISOString().slice(0, 10), endDate: today, startTime: '09:00', endTime: '23:59', category: 'activity', assigneeIds: [`user-${users.member.id}`], visibility: 'public' },
  });
  expect(created.status(), await created.text()).toBe(201);
  const id = String((await created.json()).id);

  await signInAs(context, baseURL!, users.member);
  const entry = page.locator('.calendar-upcoming-panel').getByRole('button', { name: new RegExp(name) });
  await page.goto('/calendrier');
  await expect(entry).toBeVisible();
  // Another month is displayed: the read of the events to come starts today, after the first day of the event.
  await page.goto(`/calendrier?date=${isoDay(3)}`);
  await expect(entry).toBeVisible();
  // Its own first day, as on the dashboard.
  await expect(entry).toContainText(new Intl.DateTimeFormat('fr-FR', { timeZone: 'UTC', day: 'numeric', month: 'short' }).format(dayBefore));
  await entry.click();
  await expect(page.getByRole('dialog', { name })).toBeVisible();
  expect((await request.delete(`/calendar/events/${id}`, { headers })).status()).toBe(204);
});

test('without a session, the calendar is not served', async ({ request }) => {
  const response = await request.get('/', { maxRedirects: 0 });
  expect(response.status()).toBe(307);
});
