import { describe, it, expect, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { PasswordForm } from './PasswordForm';

describe('PasswordForm', () => {
  it('checks the password confirmation locally and clears the fields when the epoch changes', async () => {
    const user = userEvent.setup(); const onInvalid = vi.fn(); const onSubmit = vi.fn();
    const { rerender } = render(<PasswordForm busy={false} epoch={0} onInvalid={onInvalid} onSubmit={onSubmit} />);
    await user.type(screen.getByLabelText('Mot de passe actuel'), 'ancien-2026'); await user.type(screen.getByLabelText('Nouveau mot de passe'), 'nouveau-mot-2026'); await user.type(screen.getByLabelText('Confirmer le mot de passe'), 'autre-mot-2026');
    fireEvent.submit(screen.getByRole('button', { name: 'Enregistrer' }).closest('form'));
    expect(onInvalid).toHaveBeenCalledWith(expect.stringMatching(/ne correspondent pas/)); expect(onSubmit).not.toHaveBeenCalled();
    await user.clear(screen.getByLabelText('Confirmer le mot de passe')); await user.type(screen.getByLabelText('Confirmer le mot de passe'), 'nouveau-mot-2026');
    fireEvent.submit(screen.getByRole('button', { name: 'Enregistrer' }).closest('form'));
    expect(onSubmit).toHaveBeenCalledWith('ancien-2026', 'nouveau-mot-2026', expect.any(Function));
    rerender(<PasswordForm busy={false} epoch={1} onInvalid={onInvalid} onSubmit={onSubmit} />);
    expect((screen.getByLabelText('Mot de passe actuel')).value).toBe('');
  });

  it('MAIR-1384: shows the artifact texts, counts the fields filled in and clears them with « Annuler »', async () => {
    const user = userEvent.setup();
    render(<PasswordForm busy={false} epoch={0} onInvalid={vi.fn()} onSubmit={vi.fn()} />);
    expect(screen.getByRole('heading', { name: 'Mot de passe' })).toBeTruthy();
    expect(screen.getByText('Utilisez au moins 12 caractères.')).toBeTruthy();
    expect(screen.getByText(/^12 caractères minimum\. Évitez les mots de passe courants/)).toBeTruthy();
    expect(screen.getByLabelText('Nouveau mot de passe').getAttribute('placeholder')).toBe('Saisir le nouveau mot de passe');
    expect(screen.getByLabelText('Confirmer le mot de passe').getAttribute('placeholder')).toBe('Saisir à nouveau');
    expect(await screen.findByText('Aucune modification à enregistrer.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Enregistrer' }).disabled).toBe(true);
    await user.type(screen.getByLabelText('Mot de passe actuel'), 'ancien-2026');
    await user.type(screen.getByLabelText('Nouveau mot de passe'), 'nouveau-mot-2026');
    expect(await screen.findByText('2 champs modifiés.')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Annuler' }));
    expect(screen.getByLabelText('Mot de passe actuel').value).toBe('');
    expect(screen.getByLabelText('Nouveau mot de passe').value).toBe('');
  });
});
