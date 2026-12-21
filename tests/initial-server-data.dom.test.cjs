const assert = require('node:assert/strict');
const { test } = require('node:test');
const { administrationDom } = require('./support/administration/administration-dom.cjs');
// MAIR-1259: the « N actifs » counter reads one active account (account_status=active, page_size=1); the
// list reads asserted here are the others.
const isActiveCount = request => request.url.searchParams.get('account_status') === 'active' && request.url.searchParams.get('page_size') === '1';
const pageReads = dom => dom.bff.calls('/admin/users', 'GET').filter(request => !isActiveCount(request));
// MAIR-1383: the roles table counts the members of each role with a one-row read; when it lands depends on how many
// renders the shell does first (the header bell reads its badge, MAIR-1399), so the users page reads leave it out.
const isRoleCount = request => request.url.searchParams.get('page_size') === '1' && request.url.searchParams.has('role_id');
const usersPageReads = dom => pageReads(dom).filter(request => !isRoleCount(request));
const bob = { id: 7, first_name: 'Bob', last_name: 'Martin', email: 'bob@mairie.test', phone_number: null, status: 'active', is_archived: false, roles: [], account_status: 'active', active_sessions: 0, last_login_at: null, two_factor: { methods: [], last_verified_at: null } };
const page = users => ({ users, page: 1, page_size: 6, total: users.length, total_pages: users.length ? 1 : 0 });
function configure(bff) { bff.on('get', '/admin/users', { body: page([bob]) }).on('get', '/admin/services', { body: { services: [] } }); }
// The console locks its tabs while a write and the reads that follow it run: a click on a locked tab does nothing.
// Like a user, wait for the tab to be enabled, click it, then check it is the selected one (MAIR-1391: the
// « Rôle supprimé » notice is shown before the reload after a deletion ends, so a click right after it was lost).
async function openTab(dom, name) {
  const tab = () => [...dom.document.querySelectorAll('[role="tab"]')].find(element => element.textContent.trim().startsWith(name));
  await dom.waitFor(() => tab() && !tab().disabled);
  await dom.click(tab());
  await dom.waitFor(() => tab().getAttribute('aria-selected') === 'true');
}

test('a local deletion alertdialog inerts the sole shared skip link and cancellation restores its main without a write', async t => {
  const dom = await administrationDom(t, { serverPage: true, configure, expected: 'Bob Martin' });
  const main = dom.document.querySelector('main');
  const skips = [...dom.document.querySelectorAll('a[href]')].filter(link => link.getAttribute('href') === `#${main.id}`);
  assert.equal(skips.length, 1);
  const skip = skips[0];
  assert.equal(skip.closest('[inert]'), null);
  assert.ok(skip.compareDocumentPosition(dom.document.querySelector('.app-desktop-navigation button')) & dom.window.Node.DOCUMENT_POSITION_FOLLOWING);
  await dom.click(dom.button('Supprimer Bob Martin'));
  await dom.waitFor(() => skip.closest('[inert]'));
  const dialog = dom.document.querySelector('[role="alertdialog"][aria-modal="true"]');
  assert.ok(dialog);
  assert.equal(dom.document.querySelector('.app-desktop-navigation').hasAttribute('inert'), true);
  assert.equal(dom.document.querySelectorAll(`a[href="#${main.id}"]`).length, 1);
  await dom.click([...dialog.querySelectorAll('button')].find(button => button.textContent.trim() === 'Annuler'));
  await dom.waitFor(() => !skip.closest('[inert]'));
  assert.equal(dom.document.querySelector('[role="alertdialog"]'), null);
  assert.equal(dom.document.querySelector('main'), main);
  assert.equal(dom.document.querySelector(`a[href="#${main.id}"]`), skip);
  assert.equal(dom.bff.calls('/admin/users/{userId}', 'DELETE').length, 0);
  assert.ok(dom.document.body.textContent.includes('Bob Martin'));
  await dom.click(skip);
  assert.equal(dom.document.activeElement, main);
});
test('a confirmed SSR receipt survives real React StrictMode effect replay without any duplicate bootstrap', async t => {
  const dom = await administrationDom(t, { serverPage: true, strict: true, configure, expected: 'Bob Martin' });
  assert.equal(dom.bff.calls('/me', 'GET').length, 1);
  for (const path of ['/admin/roles', '/admin/groups']) assert.equal(dom.bff.calls(path, 'GET').length, 1, path);
  // One page read and one « N actifs » read, both by the server render: StrictMode replays neither.
  assert.equal(pageReads(dom).length, 1, '/admin/users');
  assert.equal(dom.bff.calls('/admin/users', 'GET').filter(isActiveCount).length, 1, '/admin/users?account_status=active');
  // The roles table's one-row member counts (MAIR-1383) may land from the browser; when depends on how many renders
  // the shell does first (MAIR-1399), so they are left out. Anything else would be a duplicate bootstrap read.
  // The shell's own session read (`/me`, through the front proxy) may land the same way; the BFF-side count of `/me`
  // above still pins one bootstrap read.
  assert.deepEqual(dom.front.browserCalls.filter(call => !/[?&]role_id=/.test(call.target) && !(call.method === 'GET' && call.target === '/me')), []);
});
test('returning to Users after a confirmed deletion never resurrects the original SSR row', async t => {
  const dom = await administrationDom(t, { serverPage: true, configure, expected: 'Bob Martin' });
  dom.bff.on('delete', '/admin/users/{userId}', { status: 204 });
  await dom.click(dom.button('Supprimer Bob Martin'));
  dom.bff.on('get', '/admin/users', { body: page([]) });
  const confirm = [...dom.document.querySelectorAll('[role="alertdialog"] button')].find(button => button.textContent.trim() === 'Supprimer');
  await dom.click(confirm);
  // The deletion re-reads the page and locks the tabs until that read ends: wait for both.
  const tabs = () => [...dom.document.querySelectorAll('[role="tab"]')];
  await dom.waitFor(() => !dom.document.querySelector('tbody')?.textContent.includes('Bob Martin') && dom.bff.calls('/admin/users/{userId}', 'DELETE').length === 1
    && pageReads(dom).length >= 2 && tabs().every(tab => !tab.disabled && tab.getAttribute('aria-disabled') !== 'true'));
  assert.equal(dom.bff.calls('/admin/users/{userId}', 'DELETE').length, 1);
  const before = pageReads(dom).length;
  await openTab(dom, 'Rôles');
  await openTab(dom, 'Utilisateurs');
  await dom.waitFor(() => pageReads(dom).length > before);
  assert.equal(pageReads(dom).length, before + 1);
  assert.ok(!dom.document.querySelector('tbody')?.textContent.includes('Bob Martin'));
});

test('changing the seeded users query and returning to its original URL performs fresh reads in both directions', async t => {
  const dom = await administrationDom(t, { serverPage: true, configure, expected: 'Bob Martin' });
  const React = require('react');
  dom.bff.on('get', '/admin/users', ({ url }) => ({ body: page(url.searchParams.get('search') === 'Alice' ? [{ ...bob, id: 8, first_name: 'Alice', last_name: 'Remplaçante' }] : [bob]) }));
  const navigate = async search => React.act(async () => {
    dom.window.history.pushState(dom.window.history.state, '', '/' + search);
    dom.window.dispatchEvent(new dom.window.PopStateEvent('popstate'));
  });
  assert.equal(pageReads(dom).length, 1);
  await navigate('?usersSearch=Alice');
  await dom.waitFor(() => dom.document.querySelector('tbody')?.textContent.includes('Alice Remplaçante'));
  assert.equal(pageReads(dom).length, 2);
  await navigate('');
  await dom.waitFor(() => dom.document.querySelector('tbody')?.textContent.includes('Bob Martin'));
  assert.equal(pageReads(dom).length, 3);
  assert.deepEqual(pageReads(dom).map(request => request.url.searchParams.get('search')), [null, 'Alice', null]);
});

test('the first Users visit after a confirmed role mutation reads the current role membership', async t => {
  const deletedRole = { id: 4, name: 'Rôle temporaire', description: 'À supprimer', can_be_deleted: true };
  const dom = await administrationDom(t, { serverPage: true, searchParams: { tab: 'roles' }, expected: 'Rôle temporaire', configure: bff => {
    bff.on('get', '/admin/users', { body: page([{ ...bob, roles: [{ id: 4, name: deletedRole.name }] }]) });
    bff.on('get', '/admin/roles', { body: { roles: [deletedRole] } });
  } });
  assert.equal(usersPageReads(dom).length, 1);
  dom.bff.on('delete', '/admin/roles/{roleId}', { status: 204 });
  // F17: the deletion first counts the holders of the role (one more users read), then asks.
  await dom.click(dom.button('Supprimer Rôle temporaire'));
  await dom.waitFor(() => /Rôle encore utilisé/.test(dom.document.querySelector('[role="alertdialog"]')?.textContent ?? ''));
  dom.bff.on('get', '/admin/roles', { body: { roles: [] } });
  dom.bff.on('get', '/admin/users', { body: page([bob]) });
  await dom.click([...dom.document.querySelectorAll('[role="alertdialog"] button')].find(button => button.textContent.trim() === 'Supprimer'));
  await dom.waitFor(() => dom.document.body.textContent.includes('Rôle supprimé'));
  await openTab(dom, 'Utilisateurs');
  await dom.waitFor(() => dom.document.querySelector('tbody')?.textContent.includes('Bob Martin'));
  assert.ok(!dom.document.querySelector('tbody').textContent.includes('Rôle temporaire'));
  // MAIR-1383: the roles table also counts the members of each role with the same one-row read as the deletion
  // check; those counts are not reads of the users page.
  assert.equal(pageReads(dom).filter(isRoleCount).length >= 1, true, 'the deletion counted the holders of the role');
  assert.equal(usersPageReads(dom).length, 2);
});

for (const foreground of [false, true]) test(`an initial Roles tab never reuses its hidden users snapshot on the first Users visit${foreground ? ' after foreground recovery' : ''}`, async t => {
  const dom = await administrationDom(t, { serverPage: true, configure, searchParams: { tab: 'roles' }, expected: 'Nouveau rôle' });
  dom.bff.on('get', '/admin/users', { body: page([{ ...bob, first_name: 'Alice', last_name: 'Distante' }]) });
  if (foreground) {
    await require('react').act(async () => dom.window.dispatchEvent(new dom.window.Event('focus')));
    await dom.waitFor(() => dom.bff.calls('/admin/roles', 'GET').length === 2 && !dom.button('Actualiser').disabled);
  }
  assert.equal(pageReads(dom).length, 1);
  await openTab(dom, 'Utilisateurs');
  assert.ok(!dom.document.querySelector('tbody')?.textContent.includes('Bob Martin'), 'An offscreen initial snapshot must never be displayed as the newly requested users page.');
  await dom.waitFor(() => dom.document.querySelector('tbody')?.textContent.includes('Alice Distante'));
  assert.equal(pageReads(dom).length, 2);
});

test('native administration forms use POST, including user creation, profile editing and group creation', async t => {
  const dom = await administrationDom(t, { serverPage: true, configure, expected: 'Bob Martin' });
  const postForms = (expectForm = true) => {
    // The shell header search (role="search") submits nothing: it only drives the users search of the URL.
    const forms = [...dom.document.querySelectorAll('form:not([role="search"])')]; if (expectForm) assert.ok(forms.length);
    for (const form of forms) assert.equal(form.method, 'post', 'Native submission must keep form values out of a GET URL.');
  };
  postForms(false);
  await dom.click(dom.button('Nouvel utilisateur')); postForms();
  assert.equal(dom.document.getElementById('create-password').form.method, 'post');
  await dom.click(dom.button('Annuler'));
  await dom.click(dom.button('Modifier Bob Martin')); postForms();
  assert.equal(dom.document.getElementById('edit-email').form.method, 'post');
  await dom.click(dom.button('Annuler'));
  await openTab(dom, 'Groupes');
  await dom.click(dom.button('Nouveau groupe')); postForms();
  assert.equal(dom.document.getElementById('group-name').form.method, 'post');
});
