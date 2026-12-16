import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { TwoFactorPolicyPanel, lastChangeLabel, policyChanged } from './TwoFactorPolicyPanel';

const api = vi.hoisted(() => ({ readTwoFactorPolicy: vi.fn(), saveTwoFactorPolicy: vi.fn() }));
vi.mock('@/modules/administration/lib/administration-api', async (original) => ({
  ...(await original<typeof import('@/modules/administration/lib/administration-api')>()),
  administrationApi: api,
}));

const optional = { required: false, passkey_allowed: false, totp_allowed: true, backup_codes_allowed: true };
const run = () => vi.fn(async (_key: string, _message: string, action: () => Promise<unknown>) => { await action(); return true; });

beforeEach(() => {
  api.readTwoFactorPolicy.mockReset().mockResolvedValue({ policy: optional, updatedAt: '2026-11-10T13:05:00Z' });
  api.saveTwoFactorPolicy.mockReset().mockImplementation(async (policy) => ({ policy, updatedAt: '2026-12-01T09:00:00Z' }));
});

describe('TwoFactorPolicyPanel helpers', () => {
  it('tells a changed draft and words the last change', () => {
    expect(policyChanged(optional, optional)).toBe(false);
    expect(policyChanged({ ...optional, required: true }, optional)).toBe(true);
    expect(lastChangeLabel(null)).toBe('');
    expect(lastChangeLabel('2026-11-10T13:05:00Z')).toMatch(/^Dernière modification : .*2026.*\.$/);
  });
});

describe('TwoFactorPolicyPanel', () => {
  it('MAIR-1383 shows the saved policy, saves a change and keeps « Enregistrer » off while nothing changed', async () => {
    const runAction = run();
    render(<TwoFactorPolicyPanel busyAction={null} runAction={runAction} />);
    const backup = await screen.findByRole('checkbox', { name: 'Autoriser les codes de secours' });
    expect((backup as HTMLInputElement).checked).toBe(true);
    expect((screen.getByRole('checkbox', { name: /Application d’authentification/ }) as HTMLInputElement).checked).toBe(true);
    expect((screen.getByRole('checkbox', { name: /Passkey/ }) as HTMLInputElement).checked).toBe(false);
    expect(screen.getByText(/^Dernière modification : /)).toBeTruthy();
    expect(screen.getByText('SMS et e-mail ne sont pas proposés : ils peuvent être interceptés.')).toBeTruthy();
    const save = screen.getByRole('button', { name: 'Enregistrer' }) as HTMLButtonElement;
    expect(save.disabled).toBe(true);
    await userEvent.click(screen.getByRole('checkbox', { name: /Passkey/ }));
    expect(screen.getByText('Modifications non enregistrées.')).toBeTruthy();
    await userEvent.click(save);
    expect(api.saveTwoFactorPolicy).toHaveBeenCalledWith({ ...optional, passkey_allowed: true });
    expect(runAction).toHaveBeenCalledWith('save-two-factor-policy', 'Politique de double authentification enregistrée.', expect.any(Function));
    expect(await screen.findByText(/^Dernière modification : /)).toBeTruthy();
  });

  it('MAIR-1383 refuses a policy without any method and cancels back to the saved one', async () => {
    render(<TwoFactorPolicyPanel busyAction={null} runAction={run()} />);
    await userEvent.click(await screen.findByRole('checkbox', { name: /Application d’authentification/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
    expect(screen.getByRole('alert').textContent).toBe('Choisissez au moins une méthode.');
    expect(api.saveTwoFactorPolicy).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'Annuler' }));
    expect((screen.getByRole('checkbox', { name: /Application d’authentification/ }) as HTMLInputElement).checked).toBe(true);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('MAIR-1383 confirms before making the second factor mandatory', async () => {
    render(<TwoFactorPolicyPanel busyAction={null} runAction={run()} />);
    await userEvent.click(await screen.findByRole('checkbox', { name: 'Rendre la double authentification obligatoire' }));
    await userEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
    const confirm = screen.getByRole('alertdialog', { name: 'Rendre la double authentification obligatoire ?' });
    expect(api.saveTwoFactorPolicy).not.toHaveBeenCalled();
    await userEvent.click(within(confirm).getByRole('button', { name: 'Rendre obligatoire' }));
    expect(api.saveTwoFactorPolicy).toHaveBeenCalledWith({ ...optional, required: true });
  });

  it('MAIR-1383 says the policy is unavailable and reads it again', async () => {
    api.readTwoFactorPolicy.mockRejectedValueOnce(new Error('down'));
    render(<TwoFactorPolicyPanel busyAction={null} runAction={run()} />);
    expect(await screen.findByText('Politique indisponible')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: /Réessayer/ }));
    expect(await screen.findByRole('checkbox', { name: 'Autoriser les codes de secours' })).toBeTruthy();
  });
});
