import { expect, test } from '@playwright/test';
import { confirmEmailOnAuthApi, cookieHeader, mintAccessToken, signInAs, users } from './support/session';

// Critical journeys of the settings section (MAIR-603), on the real stack of docker-compose-e2e.yml
// (the single BFF, Core API, seeded database): an agent edits their profile and finds it saved after
// a reload; an e-mail change with a wrong current password and a forged session are refused and
// change nothing; a new e-mail address waits for its e-mailed link (MAIR-1512). The texts asserted are the French ones displayed on screen.

const FAKE_RESEND = process.env.E2E_FAKE_RESEND_URL ?? 'http://localhost:8025';
const phone = `+33 1 ${String(Date.now()).slice(-8).replace(/(\d{2})(?=\d)/g, '$1 ')}`;

test.describe('agent editing their profile', () => {
  test.describe.configure({ mode: 'serial' });

  test.beforeEach(async ({ page, context, baseURL }) => {
    await signInAs(context, baseURL!, users.manager);
    await page.goto('/parametres');
    await expect(page.getByRole('tab', { name: 'Profil' })).toBeVisible();
    await expect(page.getByLabel('Prénom')).toHaveValue('Perf');
  });

  test('MAIR-1227 sees the shared header with the commune, and a band tile opens its tab', async ({ page }) => {
    await expect(page.getByRole('banner')).toHaveCount(1);
    await expect(page.getByRole('banner')).toContainText('Saint-André');
    await expect(page.getByRole('tablist', { name: 'Paramètres' })).toBeVisible();
    // The tile is named by its visible text (RGAA 11.9), no « libellé : valeur » label.
    await page.getByRole('button', { name: /^Sessions actives\s*\d+$/ }).click();
    await expect(page.getByRole('tab', { name: 'Sessions' })).toHaveAttribute('aria-selected', 'true');
  });

  test('saves a new phone number that survives a reload', async ({ page }) => {
    await expect(page.getByRole('button', { name: 'Enregistrer', exact: true })).toBeDisabled();
    await page.getByLabel('Téléphone').fill(phone);
    await page.getByRole('button', { name: 'Enregistrer', exact: true }).click();
    await expect(page.getByRole('group', { name: 'Profil enregistré' })).toBeVisible();

    await page.reload();
    // Stored without its spaces.
    await expect(page.getByLabel('Téléphone')).toHaveValue(phone.replace(/\s/g, ''));
  });

  test('an e-mail change with a wrong current password is refused', async ({ page }) => {
    await page.getByLabel('E-mail').fill('perf-tester-renomme@mairie360.fr');
    // The current password is only asked for an e-mail change.
    await page.getByLabel('Mot de passe actuel').fill('pas-le-bon-mot-de-passe');
    await page.getByRole('button', { name: 'Enregistrer', exact: true }).click();
    // BFF Settings answers 403: the front names the cause.
    await expect(page.getByText('Le mot de passe actuel est incorrect, ou ce compte n’a pas de mot de passe.')).toBeVisible();
    await expect(page.getByRole('group', { name: 'Profil enregistré' })).toHaveCount(0);

    await page.reload();
    await expect(page.getByLabel('E-mail')).toHaveValue('perf-tester@mairie360.fr');
  });
});

test('MAIR-1512 a new e-mail address is announced as waiting for its confirmation until the e-mailed link is used', async ({ page, context, baseURL, request }) => {
  await signInAs(context, baseURL!, users.mover);
  await page.goto('/parametres');
  const email = page.getByLabel('E-mail');
  await expect(email).toHaveValue(/@/);
  // Read rather than written here: a retry starts from the address the first attempt may have confirmed.
  const current = await email.inputValue();
  const next = `camille-${Date.now()}@nouvelle.test`;
  const hint = `En attente de confirmation : ${next}`;

  await email.fill(next);
  await page.getByLabel('Téléphone').fill(phone);
  await page.getByLabel('Mot de passe actuel').fill('password_template');
  await page.getByRole('button', { name: 'Enregistrer', exact: true }).click();
  const toast = page.getByRole('group', { name: 'Confirmez votre nouvelle adresse e-mail' });
  await expect(toast).toContainText(`Un lien de confirmation, valable une heure, a été envoyé à ${next}. Votre adresse actuelle reste active jusqu’à la confirmation. Vos autres modifications sont enregistrées.`);
  await expect(page.getByRole('group', { name: 'Profil enregistré' })).toHaveCount(0);

  await page.reload();
  await expect(email).toHaveValue(current);
  await expect(email).toHaveAccessibleDescription(hint);
  await expect(page.getByLabel('Téléphone')).toHaveValue(phone.replace(/\s/g, ''));

  // The link the business API e-mailed to the new address, from the journal of the fake Resend.
  const journal = await request.get(`${FAKE_RESEND}/__admin/requests`);
  const { requests } = await journal.json() as { requests: { request: { body: string } }[] };
  const mail = requests.map(({ request: sent }) => sent.body).find((body) => body.includes(next) && body.includes('/confirm-email?token='));
  const token = mail?.match(/confirm-email\?token=([0-9a-f-]{36})/)?.[1];
  expect(token).toBeTruthy();
  await confirmEmailOnAuthApi(request, token!);

  await page.reload();
  await expect(email).toHaveValue(next);
  await expect(page.getByText(/En attente de confirmation/)).toHaveCount(0);
});

test('a forged session cannot change a profile', async ({ request }) => {
  const [header, payload] = mintAccessToken(users.member).split('.');
  const forged = await request.patch('/settings/profile', {
    headers: { Cookie: `__Host-accessToken=${header}.${payload}.c2lnbmF0dXJlLWZvcmdlZQ`, Accept: 'application/json' },
    data: { first_name: 'Pirate' },
    maxRedirects: 0,
  });
  expect(forged.status()).toBe(401);
  // The genuine session of the same agent still reads their own, unchanged profile.
  const bootstrap = await request.get('/settings/bootstrap', {
    headers: { Cookie: cookieHeader(users.member), Accept: 'application/json' },
    maxRedirects: 0,
  });
  expect(bootstrap.status()).toBe(200);
  expect(JSON.stringify(await bootstrap.json())).toContain('Membre');
});

test('without a session, the settings are not served', async ({ request }) => {
  const response = await request.get('/parametres', { maxRedirects: 0 });
  expect(response.status()).toBe(307);
});
