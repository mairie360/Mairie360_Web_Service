import { expect, test } from '@playwright/test';
import { cookieHeader, signInAs, users } from './support/session';

// Critical journeys of the administration section (MAIR-603), on the real stack of docker-compose-e2e.yml (the single
// BFF, Core API, seeded database): an administrator creates a user, gives them a role and deletes them (the account is
// archived, « Inactif » since V2, MAIR-824); an agent without the Admin role is sent back to the dashboard and gets a
// 403 from the BFF. The texts asserted are the French ones displayed on screen.


const stamp = Date.now().toString(36);
const firstName = 'Agent';
const lastName = `E2E${stamp}`;
const fullName = `${firstName} ${lastName}`;
const email = `agent-e2e-${stamp}@mairie360.fr`;

test.describe('administrator', () => {
  test.describe.configure({ mode: 'serial' });

  test.beforeEach(async ({ page, context, baseURL }) => {
    await signInAs(context, baseURL!, users.manager);
    await page.goto('/administration');
    await expect(page.getByRole('button', { name: 'Nouvel utilisateur' })).toBeVisible();
  });

  test('creates a user account', async ({ page }) => {
    await page.getByRole('button', { name: 'Nouvel utilisateur' }).click();
    const editor = page.getByRole('dialog', { name: 'Nouvel utilisateur' });
    await editor.getByLabel('Prénom', { exact: true }).fill(firstName);
    await editor.getByLabel('Nom', { exact: true }).fill(lastName);
    await editor.getByLabel('Adresse e-mail').fill(email);
    // MAIR-1383: the role is chosen with the account (required, like the artifact); the next journey replaces it.
    await editor.getByLabel('Rôle', { exact: true }).selectOption({ label: 'User' });
    await editor.getByLabel('Mot de passe temporaire').fill('Parcours-E2E-2026!');
    await editor.getByRole('button', { name: 'Créer le compte' }).click();

    await expect(page.getByText(`Compte créé : ${fullName}`)).toBeVisible();
    await page.getByRole('searchbox', { name: 'Rechercher', exact: true }).fill(email);
    await expect(page.getByRole('row').filter({ hasText: email })).toBeVisible();
  });

  test('MAIR-1506 F2/F6 creates a Guest account without a false conflict, then opens an empty form', async ({ page }) => {
    const guestEmail = `guest-e2e-${stamp}@mairie360.fr`;
    await page.getByRole('button', { name: 'Nouvel utilisateur' }).click();
    const editor = page.getByRole('dialog', { name: 'Nouvel utilisateur' });
    await editor.getByLabel('Prénom', { exact: true }).fill('Invité');
    await editor.getByLabel('Nom', { exact: true }).fill(lastName);
    await editor.getByLabel('Adresse e-mail').fill(guestEmail);
    await editor.getByLabel('Rôle', { exact: true }).selectOption({ label: 'Guest' });
    await editor.getByLabel('Mot de passe temporaire').fill('Parcours-E2E-2026!');
    await editor.getByRole('button', { name: 'Créer le compte' }).click();

    await expect(page.getByText(`Compte créé : Invité ${lastName}`)).toBeVisible();
    await expect(editor).toBeHidden();
    await expect(page.getByText(/entre en conflit/)).toHaveCount(0);
    await page.getByRole('button', { name: 'Nouvel utilisateur' }).click();
    await expect(editor.getByLabel('Adresse e-mail')).toHaveValue('');
    await editor.getByRole('button', { name: 'Annuler' }).click();
    await page.getByRole('searchbox', { name: 'Rechercher', exact: true }).fill(guestEmail);
    await expect(page.getByRole('row').filter({ hasText: guestEmail })).toContainText('Guest');
  });

  test('gives the user a role', async ({ page }) => {
    await page.getByRole('searchbox', { name: 'Rechercher', exact: true }).fill(email);
    const row = page.getByRole('row').filter({ hasText: email });
    await row.getByRole('button', { name: `Modifier ${fullName}` }).click();
    const editor = page.getByRole('dialog', { name: 'Modifier l’utilisateur' });
    await expect(editor).toBeVisible();

    await editor.locator('#edit-role').selectOption({ label: 'Responsable' });
    await editor.getByRole('button', { name: 'Enregistrer' }).click();

    await expect(page.getByText(`Le compte de ${fullName} est à jour.`)).toBeVisible();
    await expect(row).toContainText('Responsable');
  });

  test('MAIR-1262 lists the members of a role and opens the users of that role', async ({ page }) => {
    await page.getByRole('tab', { name: /Rôles/ }).click();
    await page.getByRole('button', { name: 'Modifier le rôle Responsable', exact: true }).first().click();
    const window = page.getByRole('dialog', { name: 'Rôle « Responsable »' });
    await expect(window.getByRole('heading', { name: 'Membres' })).toBeVisible();
    const members = window.getByRole('list', { name: 'Membres du rôle' });
    await expect(members.getByRole('listitem').filter({ hasText: email })).toContainText(fullName);
    await expect(window.getByText('E-learning')).toBeVisible();

    await window.getByRole('button', { name: 'Voir dans l’onglet Utilisateurs' }).click();
    await expect(window).toBeHidden();
    await expect(page.getByRole('tab', { name: /Utilisateurs/ })).toHaveAttribute('aria-selected', 'true');
    await expect(page).toHaveURL(/[?&]role=\d+/);
    await expect(page.getByRole('row').filter({ hasText: email })).toBeVisible();
  });

  test('MAIR-1515 the « Utilisateurs » counter follows the search cleared under a role filter', async ({ page, request }) => {
    const counted = async (search: string) => {
      const response = await request.get(`/admin/users?page=1&page_size=1${search}`, { headers: { Cookie: cookieHeader(users.manager), Accept: 'application/json' } });
      expect(response.status()).toBe(200);
      return (await response.json()).total as number;
    };
    const tab = page.getByRole('tab', { name: /^Utilisateurs/ });
    const search = page.getByRole('searchbox', { name: 'Rechercher', exact: true });
    await search.fill(email);
    await expect(tab).toHaveText(/^Utilisateurs\s*1$/);
    await page.getByRole('button', { name: 'Rôle : tous' }).click();
    await page.getByRole('menuitemradio', { name: /Responsable/ }).click();
    await expect(page).toHaveURL(/[?&]role=\d+/);
    await expect(tab).toHaveText(/^Utilisateurs\s*1$/);

    await search.fill('');
    const total = await counted(''), active = await counted('&account_status=active');
    expect(total).toBeGreaterThan(1);
    await expect(tab).toHaveText(new RegExp(`^Utilisateurs\\s*${total}$`));
    await expect(page.getByRole('main').getByRole('button', { name: new RegExp(`^Utilisateurs\\s*${total}\\s*${active} actifs$`) })).toBeVisible();
    await expect(page).toHaveURL(/[?&]role=\d+/);
  });

  test('MAIR-1513 « Ajouter » and « Retirer » of a group name the person', async ({ page }) => {
    await page.getByRole('tab', { name: /Groupes/ }).click();
    await page.getByRole('button', { name: /^Gérer les membres de / }).first().click();
    const drawer = page.getByRole('dialog');
    await drawer.getByLabel('Ajouter un utilisateur').fill(email);
    await drawer.getByRole('button', { name: `Ajouter ${fullName} au groupe`, exact: true }).click();
    const remove = drawer.getByRole('button', { name: `Retirer ${fullName} du groupe`, exact: true });
    await expect(remove).toBeVisible();
    await expect(drawer.getByRole('button', { name: /^(Ajouter|Retirer)$/ })).toHaveCount(0);

    await remove.click();
    const confirm = page.getByRole('alertdialog', { name: 'Retirer ce membre du groupe ?' });
    await expect(confirm).toContainText(`« ${fullName} »`);
    await confirm.getByRole('button', { name: 'Retirer du groupe' }).click();
    await expect(remove).toHaveCount(0);
  });

  test('reads the security tab: the two-factor policy, the agents and the alerts', async ({ page }) => {
    // MAIR-1383: nothing is written, the policy of the stack stays as seeded.
    await page.getByRole('tab', { name: 'Sécurité' }).click();
    await expect(page.getByRole('heading', { name: 'Double authentification', exact: true })).toBeVisible();
    await expect(page.getByRole('checkbox', { name: 'Rendre la double authentification obligatoire' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Double authentification des agents' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Alertes de sécurité récentes' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Enregistrer' })).toBeDisabled();
  });

  test('deletes the user account, which is archived', async ({ page }) => {
    await page.getByRole('searchbox', { name: 'Rechercher', exact: true }).fill(email);
    const row = page.getByRole('row').filter({ hasText: email });
    await row.getByRole('button', { name: `Supprimer ${fullName}` }).click();

    const confirm = page.getByRole('alertdialog', { name: 'Supprimer le compte ?' });
    await expect(confirm).toContainText(`« ${fullName} »`);
    await confirm.getByRole('button', { name: 'Supprimer', exact: true }).click();

    await expect(confirm).toBeHidden();
    await expect(page.getByText('Utilisateur supprimé')).toBeVisible();
    // Soft delete (Core API): the account is archived and stays listed as inactive (MAIR-904).
    await expect(row).toContainText('Inactif');
  });
});

test.describe('agent without the Admin role', () => {
  test('is sent back to the dashboard, without the console nor the navigation entry', async ({ page, context, baseURL }) => {
    await signInAs(context, baseURL!, users.member);
    await page.goto('/administration');

    await expect(page).toHaveURL(new URL('/', baseURL!).href);
    await expect(page.getByRole('button', { name: 'Nouvel utilisateur' })).toHaveCount(0);
    await expect(page.locator('aside[aria-label="Navigation principale"] nav button', { hasText: 'Administration' })).toHaveCount(0);
  });

  test('is refused by BFF User when listing the accounts directly', async ({ request }) => {
    const response = await request.get('/admin/users', {
      headers: { Cookie: cookieHeader(users.member), Accept: 'application/json' },
      maxRedirects: 0,
    });
    expect(response.status()).toBe(403);
  });
});

test('without a session, the console is not served', async ({ request }) => {
  const response = await request.get('/administration', { maxRedirects: 0 });
  expect(response.status()).toBe(307);
});
