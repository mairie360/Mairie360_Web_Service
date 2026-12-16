import { describe, it, expect, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { RolesPanel } from './RolesPanel';
import { administrationApi } from '@/modules/administration/lib/administration-api';

vi.mock('@/modules/administration/lib/administration-api', async (original) => ({
  ...(await original<typeof import('@/modules/administration/lib/administration-api')>()),
  administrationApi: { listUsers: vi.fn(), createRole: vi.fn(async () => undefined), updateRole: vi.fn(async () => undefined), deleteRole: vi.fn(async () => undefined) },
}));

const roles = [
  { id: 1, name: 'Admin', description: 'Accès complet', can_be_deleted: false },
  { id: 6, name: 'Urbanisme', description: '', can_be_deleted: true },
];
const run = () => vi.fn(async (_key: string, _message: string, action: () => Promise<unknown>) => { await action(); return true; });

describe('RolesPanel', () => {
  it('F15 / F16: « Nouveau rôle » and a click on a row open the role modal', async () => {
    render(<RolesPanel roles={roles} loading={false} busyAction={null} runAction={run()} refreshRoles={vi.fn()} onRoleDeleted={vi.fn()} />);
    await userEvent.click(screen.getByRole('button', { name: 'Nouveau rôle' }));
    expect(screen.getByRole('dialog', { name: 'Nouveau rôle' })).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Annuler' }));
    await userEvent.click(screen.getByText('Urbanisme'));
    expect(screen.getByRole('dialog', { name: 'Modifier le rôle « Urbanisme »' })).toBeTruthy();
  });

  it('F17: a system role cannot be deleted, a held one warns with its accounts, a free one is confirmed', async () => {
    const runAction = run();
    const onRoleDeleted = vi.fn();
    // The same read counts the members of each role (MAIR-1383) and checks a role before its deletion.
    const holders: Record<number, number> = { 1: 2, 6: 3 };
    vi.mocked(administrationApi.listUsers).mockImplementation(async (query) => {
      const total = holders[Number(query?.roleId)] ?? 0;
      return { users: [], page: 1, page_size: 1, total, total_pages: total };
    });
    render(<RolesPanel roles={roles} loading={false} busyAction={null} runAction={runAction} refreshRoles={vi.fn()} onRoleDeleted={onRoleDeleted} />);
    await userEvent.click(screen.getByRole('button', { name: 'Supprimer Admin' }));
    expect(screen.getByRole('alertdialog', { name: 'Suppression impossible' })).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Compris' }));
    await userEvent.click(screen.getByRole('button', { name: 'Supprimer Urbanisme' }));
    expect(await screen.findByText(/attribué à 3 comptes/)).toBeTruthy();
    expect(administrationApi.listUsers).toHaveBeenCalledWith({ roleId: 6, pageSize: 1 });
    await userEvent.click(screen.getByRole('button', { name: 'Annuler' }));
    holders[6] = 0;
    await userEvent.click(screen.getByRole('button', { name: 'Supprimer Urbanisme' }));
    const confirm = await screen.findByRole('alertdialog', { name: 'Supprimer le rôle ?' });
    await userEvent.click(within(confirm).getByRole('button', { name: 'Supprimer' }));
    expect(administrationApi.deleteRole).toHaveBeenCalledWith(6);
    expect(onRoleDeleted).toHaveBeenCalledWith(6);
  });

  it('MAIR-1383 counts the members of each role, « — » when the count is unknown', async () => {
    vi.mocked(administrationApi.listUsers).mockImplementation(async (query) => {
      if (Number(query?.roleId) === 6) throw new Error('down');
      return { users: [], page: 1, page_size: 1, total: 4, total_pages: 4 };
    });
    render(<RolesPanel roles={roles} loading={false} busyAction={null} runAction={run()} refreshRoles={vi.fn()} onRoleDeleted={vi.fn()} />);
    expect(await screen.findByText('4')).toBeTruthy();
    expect(screen.getByRole('columnheader', { name: 'Membres' })).toBeTruthy();
    expect(screen.getByText(/Chaque rôle définit les modules et actions accessibles\./)).toBeTruthy();
    const urbanisme = screen.getByText('Urbanisme').closest('tr') as HTMLElement;
    expect(within(urbanisme).getByText('—')).toBeTruthy();
  });
});
