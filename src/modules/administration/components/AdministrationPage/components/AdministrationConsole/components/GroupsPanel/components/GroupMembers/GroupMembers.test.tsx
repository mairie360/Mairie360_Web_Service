import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { GroupMembers } from './GroupMembers';

describe('GroupMembers', () => {
  it('shows the empty state and refreshes', async () => {
    const onRefresh = vi.fn();
    render(<GroupMembers members={[]} busyAction={null} onRefresh={onRefresh} onRemove={vi.fn()} />);
    expect(screen.getByText('Ce groupe ne contient aucun utilisateur.')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Actualiser' })); expect(onRefresh).toHaveBeenCalledTimes(1);
  });

  it('MAIR-1513 names the person in each « Retirer », by e-mail when the account has no name', async () => {
    const onRemove = vi.fn();
    const marie = { id: 1, first_name: 'Marie', last_name: 'Martin', email: 'marie@mairie.test' } as never;
    const unnamed = { id: 2, first_name: '', last_name: ' ', email: 'accueil@mairie.test' } as never;
    const { rerender } = render(<GroupMembers members={[marie, unnamed]} busyAction={null} onRefresh={vi.fn()} onRemove={onRemove} />);
    const remove = screen.getByRole('button', { name: 'Retirer Marie Martin du groupe' });
    // RGAA 11.9: the accessible name starts with the visible word.
    expect(remove.textContent).toBe('Retirer');
    await userEvent.click(screen.getByRole('button', { name: 'Retirer accueil@mairie.test du groupe' }));
    expect(onRemove).toHaveBeenCalledWith(unnamed);
    // The name stays while the removal runs.
    rerender(<GroupMembers members={[marie]} busyAction="remove-group-user-1" onRefresh={vi.fn()} onRemove={onRemove} />);
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Retirer Marie Martin du groupe' }).disabled).toBe(true);
  });
});
