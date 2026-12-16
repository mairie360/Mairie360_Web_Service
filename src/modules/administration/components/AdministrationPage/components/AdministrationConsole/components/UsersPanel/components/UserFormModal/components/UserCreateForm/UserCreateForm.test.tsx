import { describe, it, expect, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { UserCreateForm, emptyUserCreateDraft, TEMPORARY_PASSWORD_HINT } from './UserCreateForm';

const roles = [{ id: 4, name: 'User', description: '', can_be_deleted: false }];

describe('UserCreateForm', () => {
  it('asks for the identity, a role and a temporary password, then creates', async () => {
    const onChange = vi.fn(); const onSubmit = vi.fn((event) => event.preventDefault()); const onCancel = vi.fn();
    render(<UserCreateForm form={emptyUserCreateDraft} roles={roles} services={[]} saving={false} onChange={onChange} onCancel={onCancel} onSubmit={onSubmit} />);
    await userEvent.type(screen.getByLabelText('Mot de passe temporaire'), 's'); expect(onChange).toHaveBeenCalledWith('password', 's');
    await userEvent.selectOptions(screen.getByLabelText('Rôle'), '4'); expect(onChange).toHaveBeenCalledWith('roleId', '4');
    fireEvent.submit(screen.getByRole('button', { name: 'Créer le compte' }).closest('form')!); expect(onSubmit).toHaveBeenCalledTimes(1);
    await userEvent.click(screen.getByRole('button', { name: 'Annuler' })); expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it('MAIR-1383: no phone, the password rule as help, the required fields named in the footer', () => {
    render(<UserCreateForm form={emptyUserCreateDraft} roles={roles} services={[]} saving={false} onChange={vi.fn()} onCancel={vi.fn()} onSubmit={vi.fn()} />);
    expect(screen.queryByLabelText('Téléphone')).toBeNull();
    expect(screen.getByText(TEMPORARY_PASSWORD_HINT)).toBeTruthy();
    expect(screen.queryByText(/statut « Invité »/)).toBeNull();
    expect(screen.getByText('* Champs obligatoires')).toBeTruthy();
    expect((screen.getByLabelText('Mot de passe temporaire') as HTMLInputElement).type).toBe('password');
  });
});
