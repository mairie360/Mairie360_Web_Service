import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { GroupMemberSearch } from './GroupMemberSearch';

describe('GroupMemberSearch', () => {
  it('searches a user to add and shows the loading state', async () => {
    const onSearch = vi.fn();
    const { rerender } = render(<GroupMemberSearch search="" onSearch={onSearch} candidates={[]} loading={false} error={null} busyAction={null} onAdd={vi.fn()} />);
    await userEvent.type(screen.getByLabelText(/Ajouter un utilisateur/), 'm'); expect(onSearch).toHaveBeenCalledWith('m');
    rerender(<GroupMemberSearch search="m" onSearch={onSearch} candidates={[]} loading error={null} busyAction={null} onAdd={vi.fn()} />);
    expect(screen.getByText('Recherche des utilisateurs…')).toBeTruthy();
  });

  it('MAIR-1513 names the person in each « Ajouter », by e-mail when the account has no name', async () => {
    const onAdd = vi.fn();
    const paul = { id: 8, first_name: 'Paul', last_name: 'Bernard', email: 'paul@mairie.test' } as never;
    const unnamed = { id: 9, first_name: '', last_name: '', email: 'accueil@mairie.test' } as never;
    render(<GroupMemberSearch search="" onSearch={vi.fn()} candidates={[paul, unnamed]} loading={false} error={null} busyAction={null} onAdd={onAdd} />);
    // RGAA 11.9: the accessible name starts with the visible word.
    expect(screen.getByRole('button', { name: 'Ajouter Paul Bernard au groupe' }).textContent).toBe('Ajouter');
    await userEvent.click(screen.getByRole('button', { name: 'Ajouter accueil@mairie.test au groupe' }));
    expect(onAdd).toHaveBeenCalledWith(unnamed);
  });
});
