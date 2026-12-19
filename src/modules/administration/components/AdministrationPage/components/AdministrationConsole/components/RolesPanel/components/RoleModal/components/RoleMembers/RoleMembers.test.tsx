import { describe, it, expect, vi, beforeEach } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe } from 'jest-axe';

import { RoleMembers } from './RoleMembers';
import { ROLE_MEMBERS_PAGE_SIZE } from './use-role-member-list';
import { administrationApi } from '@/modules/administration/lib/administration-api';

vi.mock('@/modules/administration/lib/administration-api', async (original) => ({
  ...(await original<typeof import('@/modules/administration/lib/administration-api')>()),
  administrationApi: { listUsers: vi.fn() },
}));

const listUsers = vi.mocked(administrationApi.listUsers);
const user = (id: number, overrides = {}) => ({
  id, first_name: 'Agent', last_name: `N°${id}`, email: `agent${id}@mairie.fr`, phone: null, roles: [{ id: 6, name: 'Urbanisme' }],
  account_status: 'active', last_login_at: null, active_sessions: 0, ...overrides,
});
const page = (users: ReturnType<typeof user>[], total = users.length) => ({ users, page: 1, page_size: ROLE_MEMBERS_PAGE_SIZE, total, total_pages: 1 }) as never;

beforeEach(() => listUsers.mockReset());

describe('RoleMembers (MAIR-1262)', () => {
  it('lists the holders of the role, read from the users list filtered on it, with their count', async () => {
    listUsers.mockResolvedValue(page([user(7, { service: { id: 4, name: 'Urbanisme' } }), user(8, { account_status: 'invited' })]));
    const { container } = render(<RoleMembers roleId={6} onShowUsers={vi.fn()} />);
    expect(screen.getByText('Chargement des membres…')).toBeInTheDocument();
    const list = await screen.findByRole('list', { name: 'Membres du rôle' });
    expect(listUsers).toHaveBeenCalledWith({ roleId: 6, pageSize: ROLE_MEMBERS_PAGE_SIZE }, expect.any(AbortSignal));
    expect(within(list).getAllByRole('listitem').map((item) => item.getAttribute('data-user-id'))).toEqual(['7', '8']);
    expect(screen.getByRole('heading', { name: 'Membres' })).toBeInTheDocument();
    expect(screen.getByText('2 comptes')).toBeInTheDocument();
    expect(screen.getByText('Invité')).toBeInTheDocument();
    expect((await axe(container)).violations).toEqual([]);
  });

  it('says when only the first page of the holders is shown', async () => {
    listUsers.mockResolvedValue(page([user(1), user(2)], 45));
    render(<RoleMembers roleId={6} />);
    expect(await screen.findByText('Les 2 premiers comptes sur 45 sont affichés.')).toBeInTheDocument();
    expect(screen.getByText('45 comptes')).toBeInTheDocument();
  });

  it('a role nobody holds shows a message instead of the list, and still offers the users tab', async () => {
    const onShowUsers = vi.fn();
    listUsers.mockResolvedValue(page([]));
    render(<RoleMembers roleId={6} onShowUsers={onShowUsers} />);
    expect(await screen.findByText('Aucun compte n’a ce rôle.')).toBeInTheDocument();
    expect(screen.getByText('0 compte')).toBeInTheDocument();
    expect(screen.queryByRole('list', { name: 'Membres du rôle' })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Voir dans l’onglet Utilisateurs' }));
    expect(onShowUsers).toHaveBeenCalledWith(6);
  });

  it('a new role reads nothing and shows a message, without the way to the users tab', () => {
    render(<RoleMembers roleId={null} onShowUsers={vi.fn()} />);
    expect(listUsers).not.toHaveBeenCalled();
    expect(screen.getByText('Ce rôle n’a pas encore de membre.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Voir dans l’onglet Utilisateurs' })).toBeNull();
  });

  it('a failed read can be retried', async () => {
    listUsers.mockRejectedValueOnce(new Error('down')).mockResolvedValue(page([user(3)]));
    render(<RoleMembers roleId={6} />);
    expect(await screen.findByText('Les membres de ce rôle n’ont pas pu être chargés.')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /Réessayer/ }));
    expect(await screen.findByRole('list', { name: 'Membres du rôle' })).toBeInTheDocument();
    expect(listUsers).toHaveBeenCalledTimes(2);
  });
});
