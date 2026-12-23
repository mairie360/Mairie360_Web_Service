import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
const group = { id: 3, name: 'Voirie', description: 'Entretien', owner_id: 7 } as never;
const owner = { id: 7, first_name: 'Odile', last_name: 'Martin', email: 'odile@mairie.test' };
const candidate = { id: 8, first_name: 'Paul', last_name: 'Bernard', email: 'paul@mairie.test' };

import { GroupsPanel } from './GroupsPanel';

const api = vi.hoisted(() => ({
  listProjectsWithoutGroup: vi.fn(),
  getGroup: vi.fn(),
  listGroupUsers: vi.fn(),
  listUsers: vi.fn(),
  createGroup: vi.fn(),
  updateGroup: vi.fn(),
  addUserToGroup: vi.fn(),
  removeUserFromGroup: vi.fn(),
  deleteGroup: vi.fn(),
}));

vi.mock('@/modules/administration/lib/administration-api', async (original) => ({
  ...(await original<typeof import('@/modules/administration/lib/administration-api')>()),
  administrationApi: api,
}));

/** Runs the write, then the readback, like the console's runAction; false on a refused write. */
const runAction = vi.fn(async (_key: string, _message: string, action: () => Promise<unknown>, after?: () => Promise<unknown>) => {
  try { await action(); if (after) await after(); return true; } catch { return false; }
});

const renderPanel = (extra: Partial<Parameters<typeof GroupsPanel>[0]> = {}) => render(
  <GroupsPanel groups={[group]} loading={false} busyAction={null} runAction={runAction} refreshGroups={vi.fn(async () => {})} onGroupDeleted={vi.fn()} {...extra} />,
);

const openDrawer = async () => {
  renderPanel();
  await userEvent.click(screen.getByRole('button', { name: 'Gérer les membres de Voirie' }));
  const drawer = await screen.findByRole('dialog', { name: 'Voirie' });
  await within(drawer).findByDisplayValue('Voirie');
  return drawer;
};

beforeEach(() => {
  vi.clearAllMocks();
  api.listProjectsWithoutGroup.mockResolvedValue({ total: 0, projects: [] });
  api.getGroup.mockResolvedValue({ id: 3, name: 'Voirie', description: 'Entretien', owner_id: 7 });
  api.listGroupUsers.mockResolvedValue([owner]);
  api.listUsers.mockResolvedValue({ users: [owner, candidate], page: 1, page_size: 20, total: 2, total_pages: 1 });
  api.createGroup.mockResolvedValue(undefined);
  api.updateGroup.mockImplementation(async (id: number, body: Record<string, unknown>) => ({ id, owner_id: 7, ...body }));
  api.addUserToGroup.mockResolvedValue(undefined);
  api.removeUserFromGroup.mockResolvedValue(undefined);
  api.deleteGroup.mockResolvedValue(undefined);
});

describe('GroupsPanel', () => {
  it('F18 / F19 / F21: projects without group, cards, « Nouveau groupe » in a modal, the group in a drawer', async () => {
    renderPanel();
    expect(await screen.findByText('Tous les projets ont un groupe')).toBeTruthy();
    expect(screen.getByText('Voirie')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Nouveau groupe' }));
    expect(screen.getByRole('dialog', { name: 'Nouveau groupe' })).toBeTruthy();
    await userEvent.keyboard('{Escape}');
    await userEvent.click(screen.getByRole('button', { name: 'Gérer les membres de Voirie' }));
    expect(await screen.findByRole('dialog', { name: 'Voirie' })).toBeTruthy();
  });

  it('MAIR-1221 the fields of the group drawer have a legend (RGAA 11.6)', async () => {
    renderPanel();
    await userEvent.click(screen.getByRole('button', { name: 'Gérer les membres de Voirie' }));
    const drawer = await screen.findByRole('dialog', { name: 'Voirie' });
    const fieldset = drawer.querySelector('fieldset');
    expect(fieldset?.querySelector(':scope > legend')?.textContent).toBe('Groupe Voirie');
  });

  it('F18 creates a trimmed group, reads the groups again and closes the modal', async () => {
    const refreshGroups = vi.fn(async () => {});
    renderPanel({ refreshGroups });
    await userEvent.click(screen.getByRole('button', { name: 'Nouveau groupe' }));
    const modal = screen.getByRole('dialog', { name: 'Nouveau groupe' });
    await userEvent.type(within(modal).getByLabelText(/^Nom/), '  Culture  ');
    await userEvent.type(within(modal).getByLabelText(/Description/), ' Musée ');
    await userEvent.click(within(modal).getByRole('button', { name: 'Créer' }));
    expect(api.createGroup).toHaveBeenCalledWith({ name: 'Culture', description: 'Musée', color: null });
    expect(refreshGroups).toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Nouveau groupe' })).toBeNull());
  });

  it('F18 keeps the creation modal open when the write is refused', async () => {
    api.createGroup.mockRejectedValue(new Error('refused'));
    renderPanel();
    await userEvent.click(screen.getByRole('button', { name: 'Nouveau groupe' }));
    const modal = screen.getByRole('dialog', { name: 'Nouveau groupe' });
    await userEvent.type(within(modal).getByLabelText(/^Nom/), 'Culture');
    await userEvent.click(within(modal).getByRole('button', { name: 'Créer' }));
    expect(screen.getByRole('dialog', { name: 'Nouveau groupe' })).toBeTruthy();
    expect(within(modal).getByDisplayValue('Culture')).toBeTruthy();
  });

  it('F19 shows the owner and saves the edited group with the confirmed name', async () => {
    const drawer = await openDrawer();
    expect(within(drawer).getByText('Propriétaire : Odile Martin')).toBeTruthy();
    const name = within(drawer).getByLabelText(/Nom du groupe/);
    await userEvent.clear(name);
    await userEvent.type(name, 'Voirie et réseaux ');
    await userEvent.click(within(drawer).getByRole('button', { name: 'Enregistrer le groupe' }));
    expect(api.updateGroup).toHaveBeenCalledWith(3, { name: 'Voirie et réseaux', description: 'Entretien', color: null });
    expect(await screen.findByRole('dialog', { name: 'Voirie et réseaux' })).toBeTruthy();
  });

  it('F19 names an owner outside the members by id', async () => {
    api.listGroupUsers.mockResolvedValue([]);
    const drawer = await openDrawer();
    expect(within(drawer).getByText(/utilisateur #7/)).toBeTruthy();
  });

  it('F19 reports a refused group read in the drawer', async () => {
    api.getGroup.mockRejectedValue(new Error('refused'));
    renderPanel();
    await userEvent.click(screen.getByRole('button', { name: 'Gérer les membres de Voirie' }));
    const drawer = await screen.findByRole('dialog', { name: 'Groupe' });
    await waitFor(() => expect(within(drawer).getByRole('status')).toBeTruthy());
    expect(within(drawer).queryByLabelText(/Nom du groupe/)).toBeNull();
  });

  it('F20 adds a candidate that is not a member yet', async () => {
    const drawer = await openDrawer();
    const add = await within(drawer).findByRole('button', { name: 'Ajouter Paul Bernard au groupe' }, { timeout: 2000 });
    // The owner is already a member: only Paul is offered.
    expect(within(drawer).getAllByRole('button', { name: /^Ajouter / })).toHaveLength(1);
    // The readback after the write lists Paul among the members.
    api.listGroupUsers.mockResolvedValue([owner, candidate]);
    await userEvent.click(add);
    expect(api.addUserToGroup).toHaveBeenCalledWith(3, 8);
    expect(runAction).toHaveBeenCalledWith('add-group-user-8', 'Paul Bernard ajouté au groupe', expect.any(Function), expect.any(Function));
    await waitFor(() => expect(within(drawer).queryAllByRole('button', { name: /^Ajouter / })).toHaveLength(0));
  });

  it('MAIR-1235 a member added while the rename is saving still joins the list of the renamed group', async () => {
    const drawer = await openDrawer();
    const add = await within(drawer).findByRole('button', { name: 'Ajouter Paul Bernard au groupe' }, { timeout: 2000 });
    let confirmRename!: () => void;
    api.updateGroup.mockImplementation((id: number, body: Record<string, unknown>) =>
      new Promise((resolve) => { confirmRename = () => resolve({ id, owner_id: 7, ...body }); }));
    let confirmAdd!: () => void;
    api.addUserToGroup.mockImplementation(() => new Promise<void>((resolve) => { confirmAdd = resolve; }));
    api.listGroupUsers.mockResolvedValue([owner, candidate]);
    const name = within(drawer).getByLabelText(/Nom du groupe/);
    await userEvent.clear(name);
    await userEvent.type(name, 'Voirie et réseaux');
    await userEvent.click(within(drawer).getByRole('button', { name: 'Enregistrer le groupe' }));
    await userEvent.click(add);
    // The rename is confirmed first and replaces the open group, then the addition is confirmed.
    confirmRename();
    expect(await screen.findByRole('dialog', { name: 'Voirie et réseaux' })).toBeTruthy();
    confirmAdd();
    await waitFor(() => expect(within(drawer).getByText('Membres (2)')).toBeTruthy());
    expect(api.addUserToGroup).toHaveBeenCalledWith(3, 8);
  });

  it('F20 removes a member only after the confirmation', async () => {
    const drawer = await openDrawer();
    await userEvent.click(within(drawer).getByRole('button', { name: 'Retirer Odile Martin du groupe' }));
    const confirm = screen.getByRole('alertdialog', { name: 'Retirer ce membre du groupe ?' });
    expect(confirm.textContent).toContain('« Odile Martin » sera retiré du groupe « Voirie »');
    expect(api.removeUserFromGroup).not.toHaveBeenCalled();
    await userEvent.click(within(confirm).getByRole('button', { name: 'Retirer du groupe' }));
    expect(api.removeUserFromGroup).toHaveBeenCalledWith(3, 7);
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
  });

  it('F20 deletes the group after the confirmation and closes the drawer', async () => {
    const onGroupDeleted = vi.fn();
    api.getGroup.mockResolvedValue({ id: 3, name: 'Voirie', description: 'Entretien', owner_id: 7, project_count: 2 });
    renderPanel({ onGroupDeleted });
    await userEvent.click(screen.getByRole('button', { name: 'Gérer les membres de Voirie' }));
    const drawer = await screen.findByRole('dialog', { name: 'Voirie' });
    await within(drawer).findByDisplayValue('Voirie');
    await userEvent.click(within(drawer).getByRole('button', { name: 'Supprimer ce groupe' }));
    const confirm = screen.getByRole('alertdialog', { name: 'Supprimer le groupe ?' });
    expect(confirm.textContent).toContain('Ses 2 projets perdront leur groupe');
    await userEvent.click(within(confirm).getByRole('button', { name: 'Supprimer' }));
    expect(api.deleteGroup).toHaveBeenCalledWith(3);
    expect(onGroupDeleted).toHaveBeenCalledWith(3);
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Voirie' })).toBeNull());
  });

  it('F20 cancelling a deletion keeps the group', async () => {
    const drawer = await openDrawer();
    await userEvent.click(within(drawer).getByRole('button', { name: 'Supprimer ce groupe' }));
    const confirm = screen.getByRole('alertdialog', { name: 'Supprimer le groupe ?' });
    expect(confirm.textContent).toContain('Il n’est lié à aucun projet.');
    await userEvent.click(within(confirm).getByRole('button', { name: /Annuler/ }));
    expect(api.deleteGroup).not.toHaveBeenCalled();
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });
});
