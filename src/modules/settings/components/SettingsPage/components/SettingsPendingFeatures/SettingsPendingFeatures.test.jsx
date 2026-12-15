import { describe, it, expect } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { BffRequestError } from '@/modules/settings/lib/bff-client';
import { passwordFailure } from '@/modules/settings/lib/settings-port';
import SettingsPendingFeatures from './SettingsPendingFeatures';

describe('SettingsPendingFeatures', () => {
  it('renders the password card on security and the sessions content on its own tab (MAIR-851)', () => {
    const { rerender } = render(<SettingsPendingFeatures tab="security" sessionsContent={<p>Liste des sessions</p>} />);
    expect(screen.getByRole('button', { name: 'Changer le mot de passe' })).toBeTruthy();
    expect(screen.queryByText('Liste des sessions')).toBeNull();
    expect(screen.queryByRole('link', { name: /double authentification/ })).toBeNull();
    rerender(<SettingsPendingFeatures tab="sessions" sessionsContent={<p>Liste des sessions</p>} />);
    expect(screen.getByText('Liste des sessions')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Changer le mot de passe' })).toBeNull();
  });

  it('MAIR-1258 puts « Protection du compte » beside the password form, the other security cards below', () => {
    const { container } = render(<SettingsPendingFeatures tab="security" securityAside={<section>Protection du compte</section>} securityContent={<section>Double authentification</section>} />);
    const grid = container.querySelector('.settings-security-grid');
    expect(grid).not.toBeNull();
    expect(grid.children).toHaveLength(2);
    expect(grid.lastElementChild.textContent).toBe('Protection du compte');
    expect(grid.firstElementChild.textContent).toMatch(/Mot de passe/);
    expect(grid.textContent).not.toMatch(/Double authentification/);
    expect(grid.nextElementSibling.textContent).toBe('Double authentification');
  });

  it('MAIR-1421 a reused password shows « Ce mot de passe a déjà été utilisé, choisissez-en un nouveau. » and keeps the input', async () => {
    const user = userEvent.setup();
    const refused = new BffRequestError('Conflict', 409, { error: { code: 'CONFLICT', message: 'Conflict', details: [] } });
    const port = { changePassword: async () => { throw new Error(passwordFailure(refused)); } };
    render(<SettingsPendingFeatures tab="security" port={port} />);
    await user.type(screen.getByLabelText('Mot de passe actuel'), 'ancien-2026');
    await user.type(screen.getByLabelText('Nouveau mot de passe'), 'deja-utilise-2026');
    await user.type(screen.getByLabelText('Confirmer le mot de passe'), 'deja-utilise-2026');
    fireEvent.submit(screen.getByRole('button', { name: 'Changer le mot de passe' }).closest('form'));
    const alerts = await screen.findAllByRole('alert');
    expect(alerts.some((alert) => alert.textContent.includes('Ce mot de passe a déjà été utilisé, choisissez-en un nouveau.'))).toBe(true);
    // The agent stays on the form with what they typed, and no success message hides the refusal.
    expect(screen.getByLabelText('Nouveau mot de passe').value).toBe('deja-utilise-2026');
    expect(screen.getByLabelText('Mot de passe actuel').value).toBe('ancien-2026');
    expect(screen.queryByText('Mot de passe modifié.')).toBeNull();
  });
});
