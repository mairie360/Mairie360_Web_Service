const assert = require('node:assert/strict');
const { test } = require('node:test');
const { bffError } = require('./support/administration/bff-user-contract.cjs');
const { administrationDom } = require('./support/administration/administration-dom.cjs');

// MAIR-824 (Administration V2): the real page on the published lib, the actual console hooks and the
// contract-gated BFF User mock, in a DOM (the lib tables and modals need real events). Each component
// keeps its own co-located Vitest test; this suite pins what goes through the BFF.

const twoFactor = { methods: [], last_verified_at: null };
const user = (id, first, last, extra = {}) => ({
  id, first_name: first, last_name: last, email: `user${id}@mairie.test`, phone_number: null, status: 'active', is_archived: false,
  roles: [{ id: 2, name: 'User' }], account_status: 'active', active_sessions: 0, last_login_at: null, two_factor: twoFactor, ...extra,
});
const admin = user(1, 'Alice', 'Dupont', { roles: [{ id: 1, name: 'Admin' }], active_sessions: 1 });
const bob = user(7, 'Bob', 'Martin', { active_sessions: 2 });
const carla = user(8, 'Carla', 'Petit', { account_status: 'suspended', status: 'suspended' });
const page = (users) => ({ users, page: 1, page_size: 6, total: users.length, total_pages: 1 });
const roles = [
  { id: 1, name: 'Admin', description: 'Administration', can_be_deleted: false },
  { id: 2, name: 'User', description: 'Agents', can_be_deleted: true },
  { id: 6, name: 'Stagiaire', description: 'Sans titulaire', can_be_deleted: true },
];
const session = (id) => ({ id, device_info: 'Mozilla/5.0 (X11; Linux x86_64) Firefox/140.0', ip_address: '192.0.2.4', created_at: '2026-11-20T08:00:00Z', expires_at: '2099-11-21T08:00:00Z', revoked_at: null });
const SID = '4f7c2a9e-8d31-4c55-9a0b-3e1f6d2c8b70';

const seed = (extra) => bff => {
  bff.on('get', '/admin/users', { body: page([admin, bob, carla]) }).on('get', '/admin/roles', { body: { roles } });
  extra?.(bff);
};
const ACTIVE_READ = 'GET /admin/users?page=1&page_size=1&account_status=active';
/** The reads of the list itself, without the one-row « N actifs » reads that follow its total (MAIR-1421). */
const listReads = (dom) => dom.bff.calls('/admin/users', 'GET').filter(request => request.url.searchParams.get('account_status') !== 'active');
const requests = (bff) => bff.requests.map(({ method, url }) => `${method} ${url.pathname}${url.search}`);
const text = (dom) => dom.document.body.textContent;
const within = (dom, selector, label) => [...dom.document.querySelectorAll(`${selector} button`)].find(b => b.textContent.trim() === label);
const tab = (dom, label) => [...dom.document.querySelectorAll('[role="tab"]')].find(element => element.textContent.includes(label));
const row = (dom, name) => [...dom.document.querySelectorAll('tbody tr')].find(element => element.textContent.includes(name));

/** MAIR-1215: a console counter, named by its visible text (label, value, caption) like the lib clickable MetricCard. */
const counter = (dom, label) => [...dom.document.querySelectorAll('button[data-m360-component~="MetricCard"]')]
  .find((element) => element.textContent.trim().startsWith(label));

test('MAIR-885 the console reads users, roles and groups once, with V2 states and no sessions tab', async t => {
  const dom = await administrationDom(t, { configure: seed(), expected: 'Bob Martin' });
  // The « N actifs » caption is the total of a one-row read of the active accounts.
  await dom.waitFor(() => requests(dom.bff).includes(ACTIVE_READ));
  assert.deepEqual(requests(dom.bff).filter(r => r.startsWith('GET /admin')).sort(), ['GET /admin/groups', 'GET /admin/roles', ACTIVE_READ, 'GET /admin/users?page=1&page_size=6']);
  assert.deepEqual([...dom.document.querySelectorAll('[role="tab"]')].map(element => element.textContent.trim()), ['Utilisateurs3', 'Rôles3', 'Groupes0', 'Sécurité']);
  assert.match(text(dom), /En ligne · 2 sessions/);
  assert.equal(row(dom, 'Carla Petit').querySelector('[data-status]').getAttribute('data-status'), 'suspended');
  // C7: an administrator cannot suspend or delete their own account from the list.
  assert.equal(dom.button('Suspendre Alice Dupont'), undefined); assert.equal(dom.button('Supprimer Alice Dupont'), undefined);
  assert.ok(dom.button('Suspendre Bob Martin')); assert.ok(dom.button('Réactiver Carla Petit'));
});

test('MAIR-904 suspension is confirmed first, then the row shows the suspended account without its sessions', async t => {
  const dom = await administrationDom(t, { configure: seed(bff => bff.on('post', '/admin/users/{userId}/suspend', { status: 204 })), expected: 'Bob Martin' });
  await dom.click(dom.button('Suspendre Bob Martin'));
  assert.equal(dom.bff.calls('/admin/users/{userId}/suspend', 'POST').length, 0, 'Nothing is written before the confirmation.');
  await dom.click(within(dom, '[role="alertdialog"]', 'Suspendre'));
  await dom.waitFor(() => row(dom, 'Bob Martin')?.querySelector('[data-status]').getAttribute('data-status') === 'suspended');
  assert.equal(dom.bff.calls('/admin/users/{userId}/suspend', 'POST').length, 1);
  assert.doesNotMatch(row(dom, 'Bob Martin').textContent, /En ligne/);
  assert.ok(dom.button('Réactiver Bob Martin'));
});

test('MAIR-904 a refused suspension keeps the account active and writes once', async t => {
  const dom = await administrationDom(t, { configure: seed(bff => bff.on('post', '/admin/users/{userId}/suspend', bffError(409))), expected: 'Bob Martin' });
  await dom.click(dom.button('Suspendre Bob Martin'));
  await dom.click(within(dom, '[role="alertdialog"]', 'Suspendre'));
  await dom.waitFor(() => dom.bff.calls('/admin/users/{userId}/suspend', 'POST').length === 1 && !within(dom, '[role="alertdialog"]', 'Suspendre')?.disabled);
  assert.equal(row(dom, 'Bob Martin').querySelector('[data-status]').getAttribute('data-status'), 'active');
  assert.equal(dom.bff.calls('/admin/users/{userId}/suspend', 'POST').length, 1);
});

test('MAIR-904 reactivation needs no confirmation and gives the account back', async t => {
  const dom = await administrationDom(t, { configure: seed(bff => bff.on('post', '/admin/users/{userId}/reactivate', { status: 204 })), expected: 'Carla Petit' });
  await dom.click(dom.button('Réactiver Carla Petit'));
  await dom.waitFor(() => row(dom, 'Carla Petit')?.querySelector('[data-status]').getAttribute('data-status') === 'active');
  assert.deepEqual(dom.bff.calls('/admin/users/{userId}/reactivate', 'POST').map(r => r.url.pathname), ['/admin/users/8/reactivate']);
});

test('MAIR-894 the user record reads the sessions of the account and signs one out after confirmation', async t => {
  const dom = await administrationDom(t, { configure: seed(bff => bff
    .on('get', '/admin/users/{userId}/sessions', { body: { sessions: [session(SID)] } })
    .on('delete', '/admin/users/{userId}/sessions', { status: 204 })), expected: 'Bob Martin' });
  await dom.click(row(dom, 'Bob Martin'));
  await dom.waitFor(() => /Firefox/.test(dom.document.querySelector('[role="dialog"]')?.textContent ?? ''));
  assert.deepEqual(dom.bff.calls('/admin/users/{userId}/sessions', 'GET').map(r => r.url.pathname), ['/admin/users/7/sessions']);
  await dom.click(dom.button('Tout déconnecter'));
  assert.equal(dom.bff.calls('/admin/users/{userId}/sessions', 'DELETE').length, 0);
  await dom.click(within(dom, '[role="alertdialog"]', 'Tout déconnecter'));
  await dom.waitFor(() => dom.bff.calls('/admin/users/{userId}/sessions', 'DELETE').length === 1 && dom.bff.calls('/admin/users/{userId}/sessions', 'GET').length === 2);
});

test('MAIR-885 a refreshed list that is refused keeps the confirmed rows and says so', async t => {
  const dom = await administrationDom(t, { configure: seed(), expected: 'Bob Martin' });
  dom.bff.on('get', '/admin/users', bffError(503));
  await dom.click(dom.button('Actualiser'));
  await dom.waitFor(() => dom.bff.calls('/admin/users', 'GET').filter(r => r.url.search === '?page=1&page_size=6').length === 2 && dom.document.querySelector('[role="alert"]') !== null);
  assert.ok(row(dom, 'Bob Martin'), 'The last confirmed rows stay on screen.');
  assert.deepEqual(requests(dom.bff).filter(r => r.startsWith('GET /admin') && r !== ACTIVE_READ).sort(), [
    'GET /admin/groups', 'GET /admin/groups', 'GET /admin/roles', 'GET /admin/roles', 'GET /admin/users?page=1&page_size=6', 'GET /admin/users?page=1&page_size=6',
  ]);
});

test('MAIR-885 the search reads the first page of the matching accounts', async t => {
  const dom = await administrationDom(t, { configure: seed(), expected: 'Bob Martin' });
  const input = dom.document.getElementById('users-search');
  const React = require('react');
  await React.act(async () => {
    Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value').set.call(input, '  Bob ');
    input.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
  });
  await dom.waitFor(() => dom.bff.calls('/admin/users', 'GET').some(r => r.url.search.includes('search=Bob')));
  assert.equal(listReads(dom).at(-1).url.search, '?page=1&page_size=6&search=Bob');
});

test('MAIR-916 a system role cannot be deleted, a held role warns with its holders, a free one is deleted after confirmation', async t => {
  const dom = await administrationDom(t, { configure: seed(bff => bff.on('delete', '/admin/roles/{roleId}', { status: 204 })), expected: 'Bob Martin' });
  await dom.click(tab(dom, 'Rôles'));
  await dom.waitFor(() => Boolean(dom.button('Supprimer Admin')));
  await dom.click(dom.button('Supprimer Admin'));
  assert.match(dom.document.querySelector('[role="alertdialog"]').textContent, /rôle système/);
  await dom.click(within(dom, '[role="alertdialog"]', 'Compris'));
  dom.bff.on('get', '/admin/users', { body: { users: [bob], page: 1, page_size: 1, total: 3, total_pages: 3 } });
  await dom.click(dom.button('Supprimer User'));
  await dom.waitFor(() => /attribué à 3 comptes/.test(dom.document.querySelector('[role="alertdialog"]')?.textContent ?? ''));
  assert.equal(dom.bff.calls('/admin/users', 'GET').at(-1).url.search, '?page=1&page_size=1&role_id=2');
  await dom.click(within(dom, '[role="alertdialog"]', 'Annuler'));
  dom.bff.on('get', '/admin/users', { body: { users: [], page: 1, page_size: 1, total: 0, total_pages: 0 } });
  await dom.click(dom.button('Supprimer Stagiaire'));
  await dom.waitFor(() => /définitivement supprimé/.test(dom.document.querySelector('[role="alertdialog"]')?.textContent ?? ''));
  await dom.click(within(dom, '[role="alertdialog"]', 'Supprimer'));
  await dom.waitFor(() => dom.bff.calls('/admin/roles/{roleId}', 'DELETE').length === 1);
  assert.deepEqual(dom.bff.calls('/admin/roles/{roleId}', 'DELETE').map(r => r.url.pathname), ['/admin/roles/6']);
});

test('MAIR-923 F21 the groups tab lists the projects left without a group', async t => {
  const dom = await administrationDom(t, { configure: seed(bff => bff.on('get', '/admin/projects-without-group', { body: { total: 1, projects: [{ id: 'project-9', title: 'Éclairage LED', createdAt: null }] } })), expected: 'Bob Martin' });
  await dom.click(tab(dom, 'Groupes'));
  await dom.waitFor(() => text(dom).includes('Éclairage LED'));
  // MAIR-1383: the count is a badge after the title.
  assert.match(text(dom), /Projets sans groupe\s*1/);
});



test('MAIR-923 a group opens in its panel: rename, add a member, remove one after confirmation, delete the group', async t => {
  const voirie = { id: 3, name: 'Voirie', description: 'Routes', owner_id: 1 };
  const member = ({ id, first_name, last_name, email }) => ({ id, first_name, last_name, email, phone_number: null, status: 'active', is_archived: false });
  const dom = await administrationDom(t, { configure: seed(bff => bff
    .on('get', '/admin/groups', { body: { groups: [voirie] } })
    .on('get', '/admin/groups/{groupId}', { body: { group: voirie } })
    .on('get', '/admin/groups/{groupId}/users', { body: { users: [member(admin), member(bob)] } })
    .on('patch', '/admin/groups/{groupId}', { body: { group: { ...voirie, name: 'Voirie et réseaux' } } })
    .on('post', '/admin/groups/{groupId}/users', { status: 204 })
    .on('delete', '/admin/groups/{groupId}/users/{userId}', { status: 204 })
    .on('delete', '/admin/groups/{groupId}', { status: 204 })), expected: 'Bob Martin' });
  await dom.click(tab(dom, 'Groupes'));
  // MAIR-1383: the card counts its members (one read per group) and opens on « Gérer les membres ».
  await dom.waitFor(() => Boolean(dom.button('Gérer les membres de Voirie')) && /2 membres/.test(text(dom)));
  await dom.click(dom.button('Gérer les membres de Voirie'));
  await dom.waitFor(() => /Membres \(2\)/.test(text(dom)) && /Carla Petit/.test(text(dom)));
  assert.doesNotMatch(dom.document.querySelector('#group-user-search').closest('div.border-t').textContent, /Bob Martin/, 'A member is not offered again.');

  const React = require('react');
  const type = async (element, value) => React.act(async () => {
    const prototype = element.tagName === 'TEXTAREA' ? dom.window.HTMLTextAreaElement.prototype : dom.window.HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(prototype, 'value').set.call(element, value);
    element.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
  });
  await type(dom.document.getElementById('edit-group-name'), '  Voirie et réseaux ');
  await dom.click(dom.button('Enregistrer le groupe'));
  await dom.waitFor(() => dom.bff.calls('/admin/groups/{groupId}', 'PATCH').length === 1);
  assert.deepEqual(dom.bff.calls('/admin/groups/{groupId}', 'PATCH')[0].body, { name: 'Voirie et réseaux', description: 'Routes', color: null });
  // MAIR-1215: the panel is a fieldset disabled while an action runs, so a click before the rename has finished is
  // lost (a disabled fieldset ignores it, whatever the button's own `disabled`). Wait for it to be free, like an agent.
  const idle = () => !dom.document.querySelector('fieldset[aria-busy="true"]');
  await dom.waitFor(idle);

  const carlaRow = [...dom.document.querySelectorAll('div')].filter(d => d.textContent.includes('Carla Petit') && d.querySelectorAll('button').length === 1 && d.querySelector('button').textContent.trim() === 'Ajouter')
    .sort((a, b) => a.textContent.length - b.textContent.length)[0];
  dom.bff.on('get', '/admin/groups/{groupId}/users', { body: { users: [member(admin), member(bob), member(carla)] } });
  await dom.click(carlaRow.querySelector('button'));
  await dom.waitFor(() => dom.bff.calls('/admin/groups/{groupId}/users', 'POST').length === 1 && /Membres \(3\)/.test(text(dom)));
  assert.deepEqual(dom.bff.calls('/admin/groups/{groupId}/users', 'POST')[0].body, { group_id: 3, user_id: 8 });
  await dom.waitFor(idle);

  const bobRow = [...dom.document.querySelectorAll('div')].filter(d => d.textContent.includes('Bob Martin') && d.querySelectorAll('button').length === 1 && d.querySelector('button').textContent.trim() === 'Retirer')
    .sort((a, b) => a.textContent.length - b.textContent.length)[0];
  await dom.click(bobRow.querySelector('button'));
  assert.equal(dom.bff.calls('/admin/groups/{groupId}/users/{userId}', 'DELETE').length, 0);
  dom.bff.on('get', '/admin/groups/{groupId}/users', { body: { users: [member(admin), member(carla)] } });
  await dom.click(within(dom, '[role="alertdialog"]', 'Retirer du groupe'));
  await dom.waitFor(() => dom.bff.calls('/admin/groups/{groupId}/users/{userId}', 'DELETE').length === 1 && /Membres \(2\)/.test(text(dom)));
  assert.equal(dom.bff.calls('/admin/groups/{groupId}/users/{userId}', 'DELETE')[0].url.pathname, '/admin/groups/3/users/7');
  // MAIR-1215: an agent cannot reach the button behind the open confirmation; once it closes (after the members
  // reload) it clears its target, so a click before that is lost. Wait for it to close, like the agent.
  await dom.waitFor(() => !dom.document.querySelector('[role="alertdialog"]'));

  await dom.click(dom.button('Supprimer ce groupe'));
  // The confirmation renders on a later pass: wait for it rather than racing the click (flaky on CI).
  await dom.waitFor(() => Boolean(within(dom, '[role="alertdialog"]', 'Supprimer')));
  await dom.click(within(dom, '[role="alertdialog"]', 'Supprimer'));
  await dom.waitFor(() => dom.bff.calls('/admin/groups/{groupId}', 'DELETE').length === 1);
  // Let the debounced member search (250 ms) and its read finish before the DOM is torn down.
  await React.act(async () => new Promise(resolve => setTimeout(resolve, 400)));
});

// MAIR-1506 (ATP F2 / F6): the account and its role are one write. The database already gives Guest to a new account, so
// the second write the console used to make was a 409 for Guest: a false conflict, and a form left open.
const GUEST = { id: 5, name: 'Guest', description: 'Invités', can_be_deleted: false };
const typeIn = (dom, id, value) => require('react').act(async () => {
  const element = dom.document.getElementById(id);
  const select = element.tagName === 'SELECT';
  Object.getOwnPropertyDescriptor(select ? dom.window.HTMLSelectElement.prototype : dom.window.HTMLInputElement.prototype, 'value').set.call(element, value);
  element.dispatchEvent(new dom.window.Event(select ? 'change' : 'input', { bubbles: true }));
});
const creationOpen = (dom) => Boolean(dom.document.getElementById('create-password'));
async function submitCreation(dom, roleId) {
  await dom.click(dom.button('Nouvel utilisateur'));
  await dom.waitFor(() => creationOpen(dom));
  for (const id of ['create-first-name', 'create-last-name', 'create-email', 'create-password']) assert.equal(dom.document.getElementById(id).value, '', `${id} opens empty`);
  await typeIn(dom, 'create-first-name', 'Denis');
  await typeIn(dom, 'create-last-name', 'Petit');
  await typeIn(dom, 'create-email', 'denis.petit@mairie.test');
  await typeIn(dom, 'create-password', 'Temp0raire!2026');
  await typeIn(dom, 'create-role', String(roleId));
  await dom.click(within(dom, '[role="dialog"]', 'Créer le compte'));
}

for (const role of [GUEST, roles[1]]) test(`MAIR-1506 F2/F6 business journey: an account created as ${role.name} is one write, then the form is closed and empty`, async t => {
  const created = user(12, 'Denis', 'Petit', { roles: [{ id: role.id, name: role.name }], account_status: 'invited' });
  let exists = false;
  const dom = await administrationDom(t, { configure: seed(bff => bff
    .on('get', '/admin/roles', { body: { roles: [...roles, GUEST] } })
    .on('get', '/admin/services', { body: { services: [] } })
    .on('get', '/admin/users', () => ({ body: page(exists ? [admin, bob, created] : [admin, bob]) }))
    .on('post', '/admin/users', ({ body }) => { exists = true; return { status: 201, body: { id: 12, role_assigned: true, roles: [{ id: body.role_id }] } }; })
    // Core refuses a role the account already holds.
    .on('post', '/admin/users/{userId}/roles', bffError(409))), expected: 'Bob Martin' });
  await submitCreation(dom, role.id);
  await dom.waitFor(() => !creationOpen(dom) && Boolean(row(dom, 'Denis Petit')));

  assert.match(text(dom), /Compte créé : Denis Petit/);
  assert.doesNotMatch(text(dom), /entre en conflit|Compte créé, à compléter/);
  assert.match(row(dom, 'Denis Petit').textContent, new RegExp(role.name));
  assert.deepEqual(dom.bff.requests.filter(({ method }) => method !== 'GET').map(({ method, url, body }) => [method, url.pathname, body.role_id]), [['POST', '/admin/users', role.id]]);
  await dom.click(dom.button('Nouvel utilisateur'));
  await dom.waitFor(() => creationOpen(dom));
  assert.equal(dom.document.getElementById('create-email').value, '');
  assert.equal(dom.document.getElementById('create-password').value, '');
});

test('MAIR-1506 F2 an e-mail already in use is said to be so, the form stays open; a role not set is said on a closed form', async t => {
  const dom = await administrationDom(t, { configure: seed(bff => bff.on('get', '/admin/services', { body: { services: [] } }).on('post', '/admin/users', bffError(409))), expected: 'Bob Martin' });
  await submitCreation(dom, 2);
  await dom.waitFor(() => /Cette adresse e-mail est déjà utilisée par un autre compte/.test(text(dom)));
  assert.doesNotMatch(text(dom), /entre en conflit/);
  assert.ok(creationOpen(dom));
  assert.equal(dom.document.getElementById('create-email').value, 'denis.petit@mairie.test');

  dom.bff.on('post', '/admin/users', { status: 201, body: { id: 12, role_assigned: false, roles: [{ id: 5, name: 'Guest' }] } });
  await dom.click(within(dom, '[role="dialog"]', 'Créer le compte'));
  await dom.waitFor(() => !creationOpen(dom));
  assert.match(text(dom), /Le compte de Denis Petit existe, mais il reste à définir son rôle \(« User »\)/);
  assert.doesNotMatch(text(dom), /entre en conflit|déjà utilisée/);
});

// The console matches its artifact.
test('MAIR-1259 the « Services » tab is gone, even from an old link', async t => {
  const dom = await administrationDom(t, { serverPage: true, configure: seed(), searchParams: { tab: 'services', journal: '7' }, expected: 'Bob Martin' });
  assert.deepEqual([...dom.document.querySelectorAll('[role="tab"]')].map(element => element.textContent.replace(/\d+$/, '').trim()), ['Utilisateurs', 'Rôles', 'Groupes', 'Sécurité']);
  assert.equal(dom.document.querySelector('[role="tab"][aria-selected="true"]').textContent.replace(/\d+$/, ''), 'Utilisateurs');
  assert.equal(dom.bff.calls('/admin/security-alerts').length + dom.bff.calls('/admin/two-factor-policy').length + dom.bff.calls('/admin/services').length, 0);
});

test('MAIR-1383 the « Sécurité » tab reads the policy, the agents and the alerts, and saves the policy', async t => {
  const policy = { required: false, totp_allowed: true, passkey_allowed: false, backup_codes_allowed: true, updated_at: '2026-11-10T13:05:00Z', updated_by: 1 };
  const bruno = user(9, 'Bruno', 'Petit', { two_factor: { methods: ['totp', 'backup_codes'], last_verified_at: '2026-11-19T08:00:00Z' } });
  const alert = { id: 5, level: 'certain', ip_address: '92.184.12.4', device_info: null, created_at: '2026-11-16T21:14:00Z', acknowledged_at: null, user: { id: 7, first_name: 'Bob', last_name: 'Martin' } };
  const dom = await administrationDom(t, { serverPage: true, searchParams: { tab: 'security' }, expected: 'Bruno Petit', configure: seed(bff => bff
    .on('get', '/admin/users', request => ({ body: new URLSearchParams(request.url.search).get('account_status') === 'active' ? page([admin, bruno]) : page([admin, bob, carla]) }))
    .on('get', '/admin/two-factor-policy', { body: policy })
    .on('put', '/admin/two-factor-policy', request => ({ body: { ...policy, ...request.body, updated_at: '2026-12-01T09:00:00Z' } }))
    .on('get', '/admin/security-alerts', { body: [alert] })
    .on('get', '/admin/users/{userId}/connection-logs', { body: [] })
    .on('delete', '/admin/users/{userId}/2fa', { status: 204 })) });
  assert.equal(dom.document.querySelector('[role="tab"][aria-selected="true"]').textContent.trim(), 'Sécurité');
  await dom.waitFor(() => /Tentative certaine/.test(text(dom)) && /Dernière modification/.test(text(dom)));
  // The agents table reads the active accounts, a page at a time (the « N actifs » caption reads one row only).
  assert.equal(requests(dom.bff).includes('GET /admin/users?page=1&page_size=6&account_status=active'), true);
  // The reset of an agent's application is confirmed first; one's own account offers none.
  assert.equal(dom.button('Réinitialiser la double authentification de Alice Dupont'), undefined);
  await dom.click(dom.button('Réinitialiser la double authentification de Bruno Petit'));
  assert.equal(dom.bff.calls('/admin/users/{userId}/2fa', 'DELETE').length, 0);
  await dom.click(within(dom, '[role="alertdialog"]', 'Réinitialiser'));
  await dom.waitFor(() => dom.bff.calls('/admin/users/{userId}/2fa', 'DELETE').length === 1 && !dom.document.querySelector('[role="alertdialog"]'));
  assert.equal(dom.bff.calls('/admin/users/{userId}/2fa', 'DELETE')[0].url.pathname, '/admin/users/9/2fa');
  // The policy: allowing passkeys, then « Enregistrer » sends the four rules only.
  const passkey = [...dom.document.querySelectorAll('input[type="checkbox"]')].find(input => input.closest('label')?.textContent.includes('Passkey'));
  await dom.click(passkey);
  await dom.click(dom.button('Enregistrer'));
  await dom.waitFor(() => dom.bff.calls('/admin/two-factor-policy', 'PUT').length === 1);
  assert.deepEqual(dom.bff.calls('/admin/two-factor-policy', 'PUT')[0].body, { required: false, totp_allowed: true, passkey_allowed: true, backup_codes_allowed: true });
  // « Voir le journal » reads the sign-in journal of the agent.
  await dom.click(dom.button('Voir le journal de Bob Martin'));
  await dom.waitFor(() => dom.bff.calls('/admin/users/{userId}/connection-logs', 'GET').length === 1);
  assert.equal(dom.bff.calls('/admin/users/{userId}/connection-logs', 'GET')[0].url.pathname, '/admin/users/7/connection-logs');
});

test('MAIR-1259 the counters read « ↗ N actifs » and the tabs carry their counts', async t => {
  const dom = await administrationDom(t, { configure: seed(bff => bff.on('get', '/admin/users', request => ({
    body: new URLSearchParams(request.url.search).get('account_status') === 'active' ? { users: [bob], page: 1, page_size: 1, total: 2, total_pages: 2 } : page([admin, bob, carla]),
  }))), expected: 'Bob Martin' });
  await dom.waitFor(() => /2 actifs/.test(counter(dom, 'Utilisateurs')?.textContent ?? ''));
  assert.equal(counter(dom, 'Utilisateurs').textContent.replace(/\s+/g, ''), 'Utilisateurs32actifs');
  assert.equal(counter(dom, 'Utilisateurs').hasAttribute('aria-label'), false, 'named by its visible text (RGAA 11.9)');
  assert.equal(counter(dom, 'Rôles').textContent.replace(/\s+/g, ''), 'Rôles3Modèlesd’accès');
  assert.deepEqual([...dom.document.querySelectorAll('[role="tab"]')].map(element => element.textContent.trim()), ['Utilisateurs3', 'Rôles3', 'Groupes0', 'Sécurité']);
  // The list stands in its frame, without the « Utilisateurs » panel title; the columns follow the mockup.
  assert.deepEqual([...dom.document.querySelectorAll('thead th')].map(cell => cell.textContent.trim()), ['Utilisateur', 'Rôle', 'Statut', 'Service', 'Dernière connexion', 'Actions']);
  assert.equal([...dom.document.querySelectorAll('h2, h3')].some(heading => heading.textContent.trim() === 'Utilisateurs'), false);
  assert.equal(row(dom, 'Alice Dupont').querySelector('[data-role="admin"]').textContent, 'Admin');
  assert.equal(row(dom, 'Bob Martin').querySelector('[data-role="admin"]'), null);
});

test('MAIR-1259 business journey: find an agent by service, narrow by role, open their record', async t => {
  const urbanisme = { id: 4, name: 'Urbanisme' };
  const dana = user(9, 'Dana', 'Roux', { service: urbanisme, roles: [{ id: 6, name: 'Stagiaire' }] });
  const eric = user(10, 'Éric', 'Morel', { service: urbanisme });
  const dom = await administrationDom(t, { configure: seed(bff => bff
    .on('get', '/admin/users', request => {
      const query = new URLSearchParams(request.url.search);
      if (query.get('account_status') === 'active') return { body: { users: [], page: 1, page_size: 1, total: 2, total_pages: 2 } };
      if (query.get('search') !== 'urba') return { body: page([admin, bob, carla]) };
      return { body: page(query.get('role_id') === '6' ? [dana] : [dana, eric]) };
    })
    .on('get', '/admin/users/{userId}/sessions', { body: { sessions: [] } })
    // The header field is the one of the shared shell: it also asks the global search, which finds nothing here.
    .on('get', '/search', { body: { groups: [], unavailable: [] } })), expected: 'Bob Martin' });
  const React = require('react');
  // 1. The header search (« Rechercher un agent… ») takes the name of a service.
  const field = [...dom.document.querySelectorAll('header input')].find(input => input.placeholder === 'Rechercher un agent…');
  assert.ok(field, 'The header offers the agent search.');
  await React.act(async () => {
    Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value').set.call(field, 'urba');
    field.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
  });
  await dom.waitFor(() => Boolean(row(dom, 'Éric Morel')) && !row(dom, 'Bob Martin'));
  assert.equal(listReads(dom).at(-1).url.search, '?page=1&page_size=6&search=urba');
  assert.equal(dom.document.getElementById('users-search').value, 'urba', 'The list search shows the same terms.');
  assert.equal(dom.document.getElementById('users-search').placeholder, 'Nom, e-mail ou service');
  assert.match(row(dom, 'Dana Roux').textContent, /Urbanisme/);
  // 2. « Rôle : tous » narrows to one role.
  await dom.click(dom.button('Rôle : tous'));
  await dom.waitFor(() => Boolean([...dom.document.querySelectorAll('[role="menuitemradio"]')].find(item => item.textContent.includes('Stagiaire'))));
  await dom.click([...dom.document.querySelectorAll('[role="menuitemradio"]')].find(item => item.textContent.includes('Stagiaire')));
  await dom.waitFor(() => !row(dom, 'Éric Morel') && Boolean(row(dom, 'Dana Roux')));
  assert.equal(listReads(dom).at(-1).url.search, '?page=1&page_size=6&search=urba&role_id=6');
  assert.ok(dom.button('Rôle : Stagiaire'));
  // 3. The row opens the record of the agent, with what the front relies on (name, service, sessions read).
  await dom.click(row(dom, 'Dana Roux'));
  await dom.waitFor(() => /Dana Roux/.test(dom.document.querySelector('[role="dialog"]')?.textContent ?? '') && dom.bff.calls('/admin/users/{userId}/sessions', 'GET').length === 1);
  assert.match(dom.document.querySelector('[role="dialog"]').textContent, /Urbanisme/);
  assert.equal(dom.bff.calls('/admin/users/{userId}/sessions', 'GET')[0].url.pathname, '/admin/users/9/sessions');
});

test('MAIR-1421 the « Utilisateurs » counter and its « N actifs » caption both follow the search', async t => {
  const dom = await administrationDom(t, { configure: seed(bff => bff.on('get', '/admin/users', request => {
    const query = new URLSearchParams(request.url.search);
    const searched = query.get('search') === 'Bob';
    if (query.get('account_status') === 'active') return { body: { users: [bob], page: 1, page_size: 1, total: searched ? 1 : 2, total_pages: searched ? 1 : 2 } };
    return { body: page(searched ? [bob] : [admin, bob, carla]) };
  })
    // The list search is also the header field of the shared shell: once its delay is over, the shell
    // asks the global search, which finds nothing here (a slow run reaches it before the test ends).
    .on('get', '/search', { body: { groups: [], unavailable: [] } })), expected: 'Bob Martin' });
  const users = () => (counter(dom, 'Utilisateurs')?.textContent ?? '').replace(/\s+/g, '');
  await dom.waitFor(() => users() === 'Utilisateurs32actifs');
  const React = require('react');
  const input = dom.document.getElementById('users-search');
  await React.act(async () => {
    Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value').set.call(input, 'Bob');
    input.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
  });
  // Both figures count the accounts of the search: 1 account, 1 active (it used to read « 3 » then « 2 actifs »).
  await dom.waitFor(() => users() === 'Utilisateurs11actifs');
  assert.ok(requests(dom.bff).includes('GET /admin/users?page=1&page_size=1&search=Bob&account_status=active'));
});

/** Types in the list search, as the agent does. */
async function searchUsers(dom, value) {
  const input = dom.document.getElementById('users-search');
  await require('react').act(async () => {
    Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value').set.call(input, value);
    input.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
  });
}
async function filterByRole(dom, role) {
  await dom.click([...dom.document.querySelectorAll('button')].find(button => button.textContent.trim().startsWith('Rôle : ')));
  const option = () => [...dom.document.querySelectorAll('[role="menuitemradio"]')].find(item => item.textContent.includes(role));
  await dom.waitFor(() => Boolean(option()));
  await dom.click(option());
}
/** 3 accounts (2 active), 1 for « Bob » (1 active), 1 per role filter; `count` answers the one-row count of a search. */
const countedUsers = (count = search => ({ body: { users: [bob], page: 1, page_size: 1, total: search ? 1 : 3, total_pages: 1 } })) => seed(bff => bff
  .on('get', '/admin/users', request => {
    const query = new URLSearchParams(request.url.search), search = query.get('search') ?? '';
    if (query.get('account_status') === 'active') return { body: { users: [bob], page: 1, page_size: 1, total: search ? 1 : 2, total_pages: 1 } };
    if (query.get('page_size') === '1') return count(search);
    return { body: page(query.get('role_id') ? [{ ...bob, roles: [{ id: 6, name: 'Stagiaire' }] }] : search ? [bob] : [admin, bob, carla]) };
  })
  .on('get', '/search', { body: { groups: [], unavailable: [] } }));
const usersCounter = (dom) => (counter(dom, 'Utilisateurs')?.textContent ?? '').replace(/\s+/g, '');
const countReads = (dom) => requests(dom.bff).filter(line => /page_size=1(&search=[^&]*)?$/.test(line));

test('MAIR-1515 clearing the search under a role filter counts the accounts of the new search', async t => {
  const dom = await administrationDom(t, { configure: countedUsers(), expected: 'Bob Martin' });
  await dom.waitFor(() => usersCounter(dom) === 'Utilisateurs32actifs');
  await searchUsers(dom, 'Bob');
  await dom.waitFor(() => usersCounter(dom) === 'Utilisateurs11actifs');
  await filterByRole(dom, 'Stagiaire');
  await dom.waitFor(() => listReads(dom).at(-1).url.search.includes('role_id=6'));
  assert.equal(usersCounter(dom), 'Utilisateurs11actifs', 'a filter leaves the counter as it is');
  assert.deepEqual(countReads(dom), [], 'without an extra read');

  await searchUsers(dom, '');
  await dom.waitFor(() => usersCounter(dom) === 'Utilisateurs32actifs');
  assert.equal(tab(dom, 'Utilisateurs').textContent.trim(), 'Utilisateurs3');
  assert.ok(dom.button('Rôle : Stagiaire'), 'the filter stays');
  assert.deepEqual(countReads(dom), ['GET /admin/users?page=1&page_size=1'], 'one read of the count');

  await searchUsers(dom, 'Bob');
  await dom.waitFor(() => usersCounter(dom) === 'Utilisateurs11actifs');
  assert.equal(countReads(dom).length, 2);
});

test('MAIR-1515 the number of a former search is never shown while the new one is counted, nor when it cannot be', async t => {
  const pending = [];
  const dom = await administrationDom(t, { configure: countedUsers(() => new Promise(resolve => { pending.push(resolve); })), expected: 'Bob Martin' });
  await dom.waitFor(() => usersCounter(dom) === 'Utilisateurs32actifs');
  await filterByRole(dom, 'Stagiaire');
  await searchUsers(dom, 'Bob');
  await dom.waitFor(() => pending.length === 1);
  assert.equal(usersCounter(dom), 'Utilisateurs——actifs');
  pending[0](bffError(503));
  await dom.waitFor(() => listReads(dom).some(request => request.url.search.includes('search=Bob&role_id=6')));
  assert.equal(usersCounter(dom), 'Utilisateurs——actifs');
  // Back to the counted search: its number again, without another read.
  await searchUsers(dom, '');
  await dom.waitFor(() => usersCounter(dom) === 'Utilisateurs32actifs');
  assert.equal(pending.length, 1);
});

test('MAIR-1515 a count read before a confirmed deletion is dropped and read again', async t => {
  const pending = [];
  let deleted = false, releaseList;
  const held = new Promise(resolve => { releaseList = resolve; });
  const one = total => ({ body: { users: [bob], page: 1, page_size: 1, total, total_pages: 1 } });
  const dom = await administrationDom(t, { configure: seed(bff => bff
    .on('get', '/admin/users', request => {
      const query = new URLSearchParams(request.url.search), search = query.get('search');
      if (query.get('account_status') === 'active') return one(search ? 1 : 2);
      if (query.get('page_size') === '1') return new Promise(resolve => { pending.push(total => resolve(one(total))); });
      // The list read again after the deletion is held: the late count arrives in between.
      if (deleted) return held.then(() => ({ body: page([]) }));
      return { body: page(search ? [bob] : [admin, bob, carla]) };
    })
    .on('get', '/search', { body: { groups: [], unavailable: [] } })
    .on('delete', '/admin/users/{userId}', () => { deleted = true; return { status: 204 }; })), expected: 'Bob Martin' });
  await dom.waitFor(() => usersCounter(dom) === 'Utilisateurs32actifs');
  await filterByRole(dom, 'Stagiaire');
  await searchUsers(dom, 'Bob');
  await dom.waitFor(() => pending.length === 1 && !dom.document.querySelector('tbody').textContent.includes('Carla'));
  const listed = listReads(dom).length;
  await dom.click(dom.button('Supprimer Bob Martin'));
  await dom.click(within(dom, '[role="alertdialog"]', 'Supprimer'));
  await dom.waitFor(() => deleted && listReads(dom).length > listed);
  pending[0](9);
  await require('react').act(async () => new Promise(resolve => setTimeout(resolve, 200)));
  assert.equal(usersCounter(dom), 'Utilisateurs——actifs', 'the count of before the deletion is dropped');
  assert.equal(pending.length, 2, 'and read again');
  pending[1](1);
  await dom.waitFor(() => usersCounter(dom) === 'Utilisateurs11actifs');
  releaseList();
  await dom.waitFor(() => !dom.document.querySelector('tbody')?.textContent.includes('Bob Martin'));
  assert.equal(usersCounter(dom), 'Utilisateurs11actifs');
});

test('MAIR-1515 the active accounts of the former search are never shown beside the new total', async t => {
  const dom = await administrationDom(t, { configure: countedUsers(), expected: 'Bob Martin' });
  await dom.waitFor(() => usersCounter(dom) === 'Utilisateurs32actifs');
  await filterByRole(dom, 'Stagiaire');
  // Every text the counter goes through, even for one render.
  const texts = [];
  const observer = new dom.window.MutationObserver(records => { for (const record of records) texts.push(record.oldValue); });
  observer.observe(counter(dom, 'Utilisateurs'), { subtree: true, characterData: true, characterDataOldValue: true });
  await searchUsers(dom, 'Bob');
  await dom.waitFor(() => usersCounter(dom) === 'Utilisateurs11actifs');
  observer.disconnect();
  assert.ok(texts.length > 0);
  assert.equal(texts.filter(text => /^2\b/.test(text)).length, 1, `« 2 » leaves once and does not come back: ${texts}`);
});

test('MAIR-1515 removing the filter before the new search is counted does not bring the former number back', async t => {
  const answers = [];
  const hold = body => new Promise(resolve => { answers.push(() => resolve({ body })); });
  const dom = await administrationDom(t, { configure: seed(bff => bff
    .on('get', '/admin/users', request => {
      const query = new URLSearchParams(request.url.search), search = query.get('search');
      if (query.get('account_status') === 'active') return { body: { users: [bob], page: 1, page_size: 1, total: search ? 1 : 2, total_pages: 1 } };
      if (search && !query.get('role_id')) return hold({ ...page([bob]), page_size: Number(query.get('page_size')) });
      return { body: page(search ? [] : [admin, bob, carla]) };
    })
    .on('get', '/search', { body: { groups: [], unavailable: [] } })), expected: 'Bob Martin' });
  await dom.waitFor(() => usersCounter(dom) === 'Utilisateurs32actifs');
  await filterByRole(dom, 'Stagiaire');
  await searchUsers(dom, 'Bob');
  await dom.waitFor(() => answers.length === 1);
  await filterByRole(dom, 'Tous les rôles');
  await dom.waitFor(() => answers.length === 2);
  assert.equal(usersCounter(dom), 'Utilisateurs——actifs');
  answers.forEach(answer => answer());
  await dom.waitFor(() => usersCounter(dom) === 'Utilisateurs11actifs');
});

test('MAIR-1259 a suspension or a reactivation reads « N actifs » again', async t => {
  let active = 2;
  const dom = await administrationDom(t, { configure: seed(bff => bff
    .on('get', '/admin/users', request => new URLSearchParams(request.url.search).get('account_status') === 'active'
      ? { body: { users: [], page: 1, page_size: 1, total: active, total_pages: active } }
      : { body: page([admin, bob, carla]) })
    .on('post', '/admin/users/{userId}/suspend', () => { active = 1; return { status: 204 }; })
    .on('post', '/admin/users/{userId}/reactivate', () => { active = 2; return { status: 204 }; })), expected: 'Bob Martin' });
  const users = () => (counter(dom, 'Utilisateurs')?.textContent ?? '').replace(/\s+/g, '');
  await dom.waitFor(() => users() === 'Utilisateurs32actifs');
  await dom.click(dom.button('Suspendre Bob Martin'));
  await dom.click(within(dom, '[role="alertdialog"]', 'Suspendre'));
  await dom.waitFor(() => users() === 'Utilisateurs31actifs');
  await dom.click(dom.button('Réactiver Bob Martin'));
  await dom.waitFor(() => users() === 'Utilisateurs32actifs');
  assert.equal(requests(dom.bff).filter(line => line === ACTIVE_READ).length >= 3, true, 'one active read per change of the active accounts');
});

test('MAIR-1259 a header search still waiting is dropped when another tab is chosen', async t => {
  const dom = await administrationDom(t, { configure: seed(bff => bff.on('get', '/admin/groups', { body: { groups: [] } })), expected: 'Bob Martin' });
  const React = require('react');
  const field = [...dom.document.querySelectorAll('header input')].find(input => input.placeholder === 'Rechercher un agent…');
  await React.act(async () => {
    Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value').set.call(field, 'bob');
    field.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
  });
  // Before the 250 ms debounce runs out, the administrator opens « Rôles ».
  await dom.click(tab(dom, 'Rôles'));
  await new Promise(resolve => setTimeout(resolve, 400));
  await dom.waitFor(() => tab(dom, 'Rôles')?.getAttribute('aria-selected') === 'true');
  assert.equal(dom.bff.calls('/admin/users', 'GET').some(request => request.url.searchParams.has('search')), false, 'the waiting keystroke never searched');
  assert.equal(new URL(dom.window.location.href).searchParams.get('tab'), 'roles');
});

test('MAIR-1259 (29/11 pass) the users list pages with numbered buttons and jumps to a page', async t => {
  const many = Array.from({ length: 6 }, (_, index) => user(20 + index, 'Agent', `N${index}`));
  const dom = await administrationDom(t, { configure: seed(bff => bff.on('get', '/admin/users', request => {
    const query = new URLSearchParams(request.url.search);
    if (query.get('account_status') === 'active') return { body: { users: [bob], page: 1, page_size: 1, total: 20, total_pages: 20 } };
    const current = Number(query.get('page') ?? 1);
    return { body: { users: many, page: current, page_size: 6, total: 20, total_pages: 4 } };
  })), expected: 'Agent N0' });
  const nav = () => dom.document.querySelector('nav[aria-label="Pagination des utilisateurs"]');
  await dom.waitFor(() => nav());
  assert.equal(nav().getAttribute('data-variant'), 'numbers');
  const pages = () => [...nav().querySelectorAll('button[aria-label^="Page "]')].map(b => b.textContent.trim());
  assert.deepEqual(pages(), ['1', '2', '4']);
  assert.equal(nav().querySelector('[aria-current="page"]').textContent.trim(), '1');
  nav().querySelector('button[aria-label="Page 4"]').click();
  await dom.waitFor(() => nav()?.querySelector('[aria-current="page"]')?.textContent.trim() === '4');
  assert.equal(nav().querySelector('[aria-current="page"]').textContent.trim(), '4');
});
