import { describe, it, expect, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { UsersPanel, USERS_UNAVAILABLE } from './UsersPanel';
import { lastLoginLabel } from './users-model';
import { userRow } from '@tests/component/administration/users-fixtures';

const list = { current: {} as Record<string, unknown> };
vi.mock('./use-users-list', () => ({ useUsersList: () => list.current }));
vi.mock('@/modules/administration/lib/administration-api', async (original) => ({
  ...(await original<typeof import('@/modules/administration/lib/administration-api')>()),
  administrationApi: api,
}));

const api = vi.hoisted(() => ({
  listUserSessions: vi.fn(async () => []), suspendUser: vi.fn(async () => undefined), reactivateUser: vi.fn(async () => undefined), deleteUser: vi.fn(async () => undefined),
  listServices: vi.fn(async () => [{ id: 4, name: 'Urbanisme' }]), createUser: vi.fn(async () => ({ id: 12 as number | null, roleAssigned: true })), setUserService: vi.fn(async () => undefined),
  updateUser: vi.fn(async () => undefined), removeRoleFromUser: vi.fn(async () => undefined), addRoleToUser: vi.fn(async () => undefined),
}));
const roles = [{ id: 9, name: 'Agent' }, { id: 10, name: 'Administrateur' }] as never[];
/** Runs the write, then the readback, like the console's runAction; false on a refused write. */
const runWrite = vi.fn(async (_key: string, _message: string, action: () => Promise<unknown>, after?: () => Promise<unknown>) => {
  try { await action(); if (after) await after(); return true; } catch { return false; }
});

const baseList = (users = [userRow(1), userRow(2, { first_name: 'Bob', account_status: 'suspended', active_sessions: 0 }), userRow(3, { first_name: 'Chloé', active_sessions: 2 })], extra: Record<string, unknown> = {}) => ({
  usersPage: { page: 1, page_size: 6, total: users.length, total_pages: 1, users }, setUsersPage: vi.fn(), hasReceivedUsers: true, page: 1, search: '', status: '', roleId: null, sort: 'name',
  filtered: false, searchInput: '', usersLoading: false, setUsersLoading: vi.fn(), usersError: null, usersMutationConfirmed: false, confirmMutation: vi.fn(), invalidateReads: vi.fn(),
  loadUsers: vi.fn(), typeSearch: vi.fn(), submitSearch: vi.fn(), setStatus: vi.fn(), setRole: vi.fn(), setSort: vi.fn(), clearFilters: vi.fn(), goToPage: vi.fn(), ...extra,
});

describe('UsersPanel', () => {
  it('MAIR-885 / MAIR-904 lists the users with their state and the « En ligne » pill, and opens the record on a row', async () => {
    list.current = baseList();
    render(<UsersPanel roles={[]} busyAction={null} runAction={vi.fn(async () => true)} onTotalChange={vi.fn()} currentUserId={1} />);
    expect(screen.getByRole('button', { name: 'Nouvel utilisateur' })).toBeTruthy();
    expect(screen.getByText('Suspendu')).toBeTruthy();
    expect(screen.getByText('En ligne · 2 sessions')).toBeTruthy();
    // One's own row offers neither suspension nor deletion.
    expect(screen.queryByRole('button', { name: 'Suspendre Alice Dupont' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Réactiver Bob Dupont' })).toBeTruthy();
    await userEvent.click(screen.getByText('user3@mairie.test'));
    const dialog = screen.getByRole('dialog', { name: 'Fiche utilisateur' });
    expect(within(dialog).getByText('Chloé Dupont')).toBeTruthy();
  });

  it('MAIR-904 confirms a suspension and reactivates at once', async () => {
    list.current = baseList();
    const runAction = vi.fn(async (_key: string, _message: string, action: () => Promise<unknown>) => { await action(); return true; });
    render(<UsersPanel roles={[]} busyAction={null} runAction={runAction} onTotalChange={vi.fn()} currentUserId={1} />);
    await userEvent.click(screen.getByRole('button', { name: 'Suspendre Chloé Dupont' }));
    await userEvent.click(within(screen.getByRole('alertdialog', { name: 'Suspendre le compte ?' })).getByRole('button', { name: 'Suspendre' }));
    expect(runAction).toHaveBeenCalledWith('suspend-user-3', 'Compte suspendu : toutes ses sessions ont été fermées.', expect.any(Function));
    await userEvent.click(screen.getByRole('button', { name: 'Réactiver Bob Dupont' }));
    expect(runAction).toHaveBeenCalledWith('reactivate-user-2', 'Compte réactivé', expect.any(Function));
  });

  it('MAIR-904 / MAIR-1383 offers « Réinitialiser les filtres » when nothing matches, without the table header', async () => {
    const clearFilters = vi.fn();
    list.current = baseList([], { filtered: true, clearFilters });
    render(<UsersPanel roles={[]} busyAction={null} runAction={vi.fn(async () => true)} onTotalChange={vi.fn()} currentUserId={1} />);
    expect(screen.getByRole('heading', { level: 2, name: 'Aucun utilisateur ne correspond' })).toBeTruthy();
    expect(screen.queryByRole('table')).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Réinitialiser les filtres' }));
    expect(clearFilters).toHaveBeenCalled();
  });

  it('MAIR-1383 a failed read without rows hides the search and the filters and says the accounts are unavailable', async () => {
    const loadUsers = vi.fn();
    list.current = baseList([], { usersError: 'Le service d’administration est momentanément indisponible. Réessayez plus tard.', loadUsers });
    render(<UsersPanel roles={[]} busyAction={null} runAction={vi.fn(async () => true)} onTotalChange={vi.fn()} currentUserId={1} />);
    expect(screen.getByRole('heading', { level: 2, name: 'Impossible de charger les utilisateurs' })).toBeTruthy();
    expect(screen.getByText(USERS_UNAVAILABLE)).toBeTruthy();
    expect(screen.queryByRole('searchbox')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Nouvel utilisateur' })).toBeNull();
    expect(screen.queryByRole('table')).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: /Réessayer/ }));
    expect(loadUsers).toHaveBeenCalled();
  });

  it('MAIR-1383 keeps a specific reason (an expired session) as the description of the failed read', () => {
    list.current = baseList([], { usersError: 'Authentification requise. Reconnectez-vous au portail Mairie360.' });
    render(<UsersPanel roles={[]} busyAction={null} runAction={vi.fn(async () => true)} onTotalChange={vi.fn()} currentUserId={1} />);
    expect(screen.getByText('Authentification requise. Reconnectez-vous au portail Mairie360.')).toBeTruthy();
  });

  it('MAIR-1383 the cross of the search field empties the search', async () => {
    const clearSearch = vi.fn();
    list.current = baseList(undefined, { searchInput: 'Chlo', clearSearch });
    render(<UsersPanel roles={[]} busyAction={null} runAction={vi.fn(async () => true)} onTotalChange={vi.fn()} currentUserId={1} />);
    await userEvent.click(screen.getByRole('button', { name: 'Effacer la recherche' }));
    expect(clearSearch).toHaveBeenCalled();
  });

  // MAIR-1259 (design-match): the list reads « 2 juil. 2026 » like the artifact; the user record keeps the time.
  it('MAIR-1259 shows the last sign-in date without the time in the list', () => {
    const user = { last_login_at: '2026-07-02T06:00:00Z' };
    expect(lastLoginLabel(user)).not.toMatch(/\d{2}:\d{2}/);
    expect(lastLoginLabel(user)).toMatch(/2 juil\.? 2026/);
    expect(lastLoginLabel(user, true)).toMatch(/\d{2}:\d{2}/);
    expect(lastLoginLabel({ last_login_at: null })).toBe('Jamais');
  });

  it('MAIR-923 / MAIR-1383 creates an account with its role, attaches its service and waits for the list readback', async () => {
    list.current = baseList();
    const current = list.current as { confirmMutation: () => void; loadUsers: () => void };
    render(<UsersPanel roles={roles} busyAction={null} runAction={runWrite} onTotalChange={vi.fn()} currentUserId={1} />);
    await userEvent.click(screen.getByRole('button', { name: 'Nouvel utilisateur' }));
    const modal = screen.getByRole('dialog', { name: 'Nouvel utilisateur' });
    await userEvent.type(within(modal).getByLabelText(/^Prénom/), ' Denis ');
    await userEvent.type(within(modal).getByLabelText(/^Nom/), 'Petit');
    await userEvent.type(within(modal).getByLabelText(/^Adresse e-mail/), 'denis@mairie.test');
    await userEvent.type(within(modal).getByLabelText(/^Mot de passe temporaire/), 'Temp0raire!2026');
    await waitFor(() => expect(within(modal).getByRole('option', { name: 'Urbanisme' })).toBeTruthy());
    await userEvent.selectOptions(within(modal).getByLabelText(/^Service/), '4');
    await userEvent.selectOptions(within(modal).getByLabelText(/^Rôle/), '9');
    await userEvent.click(within(modal).getByRole('button', { name: 'Créer le compte' }));
    // No phone at the creation (artifact): the body carries the identity and the password only.
    expect(api.createUser).toHaveBeenCalledWith({ first_name: ' Denis ', last_name: 'Petit', email: 'denis@mairie.test', password: 'Temp0raire!2026', role_id: 9 });
    expect(api.setUserService).toHaveBeenCalledWith(12, 4);
    // MAIR-1506: the role goes with the account, never in a second write (a 409 for Guest).
    expect(api.addRoleToUser).not.toHaveBeenCalled();
    expect(runWrite).toHaveBeenCalledWith('create-user', 'Compte créé : Denis Petit', expect.any(Function), current.loadUsers);
    expect(current.confirmMutation).toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Nouvel utilisateur' })).toBeNull());
  });

  const openCreation = async () => {
    await userEvent.click(screen.getByRole('button', { name: 'Nouvel utilisateur' }));
    return screen.getByRole('dialog', { name: 'Nouvel utilisateur' });
  };
  const fillCreation = async (modal: HTMLElement, { service = '' } = {}) => {
    await userEvent.type(within(modal).getByLabelText(/^Prénom/), 'Denis');
    await userEvent.type(within(modal).getByLabelText(/^Nom/), 'Petit');
    await userEvent.type(within(modal).getByLabelText(/^Adresse e-mail/), 'denis@mairie.test');
    await userEvent.type(within(modal).getByLabelText(/^Mot de passe temporaire/), 'Temp0raire!2026');
    await userEvent.selectOptions(within(modal).getByLabelText(/^Rôle/), '9');
    if (service) {
      await waitFor(() => expect(within(modal).getByRole('option', { name: 'Urbanisme' })).toBeTruthy());
      await userEvent.selectOptions(within(modal).getByLabelText(/^Service/), service);
    }
  };
  const expectEmptyCreation = (modal: HTMLElement) => {
    for (const label of [/^Prénom/, /^Nom/, /^Adresse e-mail/, /^Mot de passe temporaire/, /^Rôle/, /^Service/]) expect(within(modal).getByLabelText(label)).toHaveProperty('value', '');
  };

  it('MAIR-1506 F2 a role the BFF could not set: the dialog closes and the account is said to exist, its role to be set', async () => {
    list.current = baseList();
    api.createUser.mockResolvedValueOnce({ id: 12, roleAssigned: false });
    render(<UsersPanel roles={roles} busyAction={null} runAction={runWrite} onTotalChange={vi.fn()} currentUserId={1} />);
    const modal = await openCreation();
    await fillCreation(modal);
    await userEvent.click(within(modal).getByRole('button', { name: 'Créer le compte' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Nouvel utilisateur' })).toBeNull());
    const alert = screen.getByRole('alert');
    expect(alert.textContent).toContain('Le compte de Denis Petit existe, mais il reste à définir son rôle (« Agent »).');
    expect(alert.textContent).toContain('ne créez pas le compte une seconde fois');
    expectEmptyCreation(await openCreation());
  });

  it('MAIR-1506 F2 a service refused once the account exists does not keep the form open', async () => {
    list.current = baseList();
    api.setUserService.mockRejectedValueOnce(new Error('service down'));
    render(<UsersPanel roles={roles} busyAction={null} runAction={runWrite} onTotalChange={vi.fn()} currentUserId={1} />);
    const modal = await openCreation();
    await fillCreation(modal, { service: '4' });
    await userEvent.click(within(modal).getByRole('button', { name: 'Créer le compte' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Nouvel utilisateur' })).toBeNull());
    expect(screen.getByRole('alert').textContent).toContain('il reste à définir son service (« Urbanisme »).');
    expect((list.current as { confirmMutation: () => void }).confirmMutation).toHaveBeenCalled();
  });

  it('MAIR-1506 F2 the notice stays until the missing role and service are set, whatever else is saved', async () => {
    list.current = baseList([userRow(12, { first_name: 'Denis', last_name: 'Petit' })]);
    api.createUser.mockResolvedValueOnce({ id: 12, roleAssigned: false });
    api.setUserService.mockRejectedValueOnce(new Error('service down'));
    render(<UsersPanel roles={roles} busyAction={null} runAction={runWrite} onTotalChange={vi.fn()} currentUserId={1} />);
    const modal = await openCreation();
    await fillCreation(modal, { service: '4' });
    await userEvent.click(within(modal).getByRole('button', { name: 'Créer le compte' }));
    expect((await screen.findByRole('alert')).textContent).toContain('son rôle (« Agent ») et son service (« Urbanisme »)');
    const edit = async (change: (editor: HTMLElement) => Promise<void>) => {
      await userEvent.click(screen.getByRole('button', { name: 'Modifier Denis Petit' }));
      const editor = screen.getByRole('dialog', { name: 'Modifier l’utilisateur' });
      await change(editor);
      await userEvent.click(within(editor).getByRole('button', { name: 'Enregistrer' }));
      await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Modifier l’utilisateur' })).toBeNull());
    };
    await edit(async (editor) => { await userEvent.type(within(editor).getByLabelText(/^Prénom/), 'e'); });
    expect(screen.getByRole('alert').textContent).toContain('son rôle (« Agent ») et son service (« Urbanisme »)');
    await edit(async (editor) => {
      await waitFor(() => expect(within(editor).getByRole('option', { name: 'Urbanisme' })).toBeTruthy());
      await userEvent.selectOptions(within(editor).getByLabelText(/^Service/), '4');
    });
    expect(screen.getByRole('alert').textContent).toContain('il reste à définir son rôle (« Agent »).');
    await edit(async (editor) => { await userEvent.selectOptions(within(editor).getByLabelText(/^Rôle/), '10'); });
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('MAIR-1506 F6 a refused creation keeps what was typed, a cancelled one reopens on an empty form', async () => {
    list.current = baseList();
    api.createUser.mockRejectedValueOnce(new Error('409'));
    render(<UsersPanel roles={roles} busyAction={null} runAction={runWrite} onTotalChange={vi.fn()} currentUserId={1} />);
    const modal = await openCreation();
    await fillCreation(modal);
    await userEvent.click(within(modal).getByRole('button', { name: 'Créer le compte' }));
    expect(within(screen.getByRole('dialog', { name: 'Nouvel utilisateur' })).getByLabelText(/^Adresse e-mail/)).toHaveProperty('value', 'denis@mairie.test');
    expect(screen.queryByRole('alert')).toBeNull();
    await userEvent.click(within(modal).getByRole('button', { name: 'Annuler' }));
    expectEmptyCreation(await openCreation());
  });

  it('MAIR-904 edits the profile and replaces the role, confirming each write on the row', async () => {
    list.current = baseList();
    render(<UsersPanel roles={roles} busyAction={null} runAction={runWrite} onTotalChange={vi.fn()} currentUserId={1} />);
    await userEvent.click(screen.getByRole('button', { name: 'Modifier Chloé Dupont' }));
    const modal = screen.getByRole('dialog', { name: 'Modifier l’utilisateur' });
    const firstName = within(modal).getByLabelText(/^Prénom/);
    await userEvent.clear(firstName);
    await userEvent.type(firstName, 'Clara');
    await userEvent.selectOptions(within(modal).getByLabelText(/^Rôle/), '10');
    await userEvent.click(within(modal).getByRole('button', { name: 'Enregistrer' }));
    expect(api.updateUser).toHaveBeenCalledWith(3, { first_name: 'Clara', last_name: 'Dupont', email: 'user3@mairie.test', phone_number: null });
    expect(api.removeRoleFromUser).toHaveBeenCalledWith(3, 9);
    expect(api.addRoleToUser).toHaveBeenCalledWith(3, 10);
    expect(runWrite).toHaveBeenCalledWith('update-user-3', 'Le compte de Clara Dupont est à jour.', expect.any(Function));
    expect((list.current as { setUsersPage: ReturnType<typeof vi.fn> }).setUsersPage).toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Modifier l’utilisateur' })).toBeNull());
  });

  it('MAIR-904 saving an unchanged account writes nothing', async () => {
    list.current = baseList();
    render(<UsersPanel roles={roles} busyAction={null} runAction={runWrite} onTotalChange={vi.fn()} currentUserId={1} />);
    await userEvent.click(screen.getByRole('button', { name: 'Modifier Chloé Dupont' }));
    await userEvent.click(within(screen.getByRole('dialog', { name: 'Modifier l’utilisateur' })).getByRole('button', { name: 'Enregistrer' }));
    expect(runWrite).toHaveBeenCalledWith('update-user-3', 'Aucune modification à enregistrer.', expect.any(Function));
    expect(api.updateUser).not.toHaveBeenCalled();
    expect(api.addRoleToUser).not.toHaveBeenCalled();
  });

  it('MAIR-904 a refused role write keeps the form open and says which writes were confirmed', async () => {
    list.current = baseList();
    api.addRoleToUser.mockRejectedValueOnce(new Error('refused'));
    render(<UsersPanel roles={roles} busyAction={null} runAction={runWrite} onTotalChange={vi.fn()} currentUserId={1} />);
    await userEvent.click(screen.getByRole('button', { name: 'Modifier Chloé Dupont' }));
    const modal = screen.getByRole('dialog', { name: 'Modifier l’utilisateur' });
    await userEvent.selectOptions(within(modal).getByLabelText(/^Rôle/), '10');
    await userEvent.click(within(modal).getByRole('button', { name: 'Enregistrer' }));
    expect(await within(modal).findByText(/Ajout du rôle « Administrateur » non confirmé/)).toBeTruthy();
    expect(within(modal).getByText(/Retrait du rôle « Agent » confirmé/)).toBeTruthy();
    expect(within(modal).getByText(/Le profil est inchangé/)).toBeTruthy();
    expect(screen.getByRole('dialog', { name: 'Modifier l’utilisateur' })).toBeTruthy();
  });

  it('MAIR-904 deletes an account only after the confirmation, then reads the list again', async () => {
    list.current = baseList();
    const current = list.current as { confirmMutation: () => void; loadUsers: () => void };
    render(<UsersPanel roles={roles} busyAction={null} runAction={runWrite} onTotalChange={vi.fn()} currentUserId={1} />);
    await userEvent.click(screen.getByRole('button', { name: 'Supprimer Chloé Dupont' }));
    const confirm = screen.getByRole('alertdialog', { name: 'Supprimer le compte ?' });
    expect(confirm.textContent).toContain('« Chloé Dupont » (user3@mairie.test)');
    expect(api.deleteUser).not.toHaveBeenCalled();
    await userEvent.click(within(confirm).getByRole('button', { name: 'Supprimer' }));
    expect(api.deleteUser).toHaveBeenCalledWith(3);
    expect(current.confirmMutation).toHaveBeenCalled();
    expect(current.loadUsers).toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
  });

  it('MAIR-904 keeps the rows on screen and reports a refused refresh above them', () => {
    list.current = baseList(undefined, { usersError: 'Lecture refusée' });
    render(<UsersPanel roles={roles} busyAction={null} runAction={runWrite} onTotalChange={vi.fn()} currentUserId={1} />);
    expect(screen.getByRole('alert').textContent).toContain('Lecture refusée');
    expect(screen.getByText('user3@mairie.test')).toBeTruthy();
    expect(screen.getByRole('navigation', { name: 'Pagination des utilisateurs' })).toBeTruthy();
  });
});
