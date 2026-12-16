import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { AgentsTwoFactorPanel, canResetTwoFactor, lastVerificationLabel, twoFactorBadge } from '.';
import { userRow } from '@tests/component/administration/users-fixtures';

const api = vi.hoisted(() => ({ listUsers: vi.fn(), resetUserTwoFactor: vi.fn(async () => undefined) }));
vi.mock('@/modules/administration/lib/administration-api', async (original) => ({
  ...(await original<typeof import('@/modules/administration/lib/administration-api')>()),
  administrationApi: api,
}));

const rows = [
  userRow(1, { first_name: 'Admin', two_factor: { methods: ['totp'], last_verified_at: '2026-11-20T08:00:00Z' } }),
  userRow(2, { first_name: 'Bruno', two_factor: { methods: ['totp', 'backup_codes'], last_verified_at: '2026-11-19T08:00:00Z' } }),
  userRow(3, { first_name: 'Chloé', two_factor: { methods: ['passkey'], last_verified_at: null } }),
  userRow(4, { first_name: 'Denis' }),
];
const run = () => vi.fn(async (_key: string, _message: string, action: () => Promise<unknown>, after?: () => Promise<unknown>) => { await action(); if (after) await after(); return true; });

beforeEach(() => {
  api.listUsers.mockReset().mockResolvedValue({ users: rows, page: 1, page_size: 6, total: rows.length, total_pages: 1 });
  api.resetUserTwoFactor.mockClear();
});

describe('agents-two-factor', () => {
  it('names each configuration like the artifact', () => {
    expect(twoFactorBadge({ methods: ['passkey', 'totp'], last_verified_at: null } as never)).toEqual({ label: 'Application + passkey', tone: 'success' });
    expect(twoFactorBadge({ methods: ['passkey'], last_verified_at: null } as never).label).toBe('Passkey');
    expect(twoFactorBadge({ methods: ['totp'], last_verified_at: null } as never)).toEqual({ label: 'Application', tone: 'info' });
    expect(twoFactorBadge({ methods: ['backup_codes'], last_verified_at: null } as never).label).toBe('Codes de secours');
    expect(twoFactorBadge(undefined)).toEqual({ label: 'Non configurée', tone: 'warning' });
    expect(lastVerificationLabel(undefined)).toBe('—');
    expect(canResetTwoFactor({ methods: ['passkey'], last_verified_at: null } as never)).toBe(false);
    expect(canResetTwoFactor({ methods: ['backup_codes'], last_verified_at: null } as never)).toBe(true);
  });
});

describe('AgentsTwoFactorPanel', () => {
  it('MAIR-1383 lists the active agents with their method and resets an application after the confirmation', async () => {
    const runAction = run();
    render(<AgentsTwoFactorPanel busyAction={null} runAction={runAction} currentUserId={1} />);
    expect(await screen.findByText('Bruno Dupont')).toBeTruthy();
    expect(api.listUsers).toHaveBeenCalledWith({ status: 'active', page: 1 });
    expect(screen.getAllByRole('columnheader').map((cell) => cell.textContent)).toEqual(['Agent', 'Rôle', 'Double authentification', 'Dernière vérification', 'Actions']);
    expect(screen.getByText('Non configurée')).toBeTruthy();
    expect(screen.getByText('Passkey')).toBeTruthy();
    // Neither one's own account, nor a passkey alone (the reset keeps the passkeys), nor an agent without factor.
    expect(screen.queryByRole('button', { name: 'Réinitialiser la double authentification de Admin Dupont' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Réinitialiser la double authentification de Chloé Dupont' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Réinitialiser la double authentification de Denis Dupont' })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Réinitialiser la double authentification de Bruno Dupont' }));
    const confirm = screen.getByRole('alertdialog', { name: 'Réinitialiser la double authentification de Bruno Dupont ?' });
    expect(confirm.textContent).toContain('Ses passkeys sont conservées.');
    await userEvent.click(within(confirm).getByRole('button', { name: 'Réinitialiser' }));
    expect(api.resetUserTwoFactor).toHaveBeenCalledWith(2);
    expect(runAction).toHaveBeenCalledWith('reset-two-factor-2', 'Double authentification de Bruno Dupont réinitialisée.', expect.any(Function), expect.any(Function));
    expect(api.listUsers).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  it('MAIR-1383 reports a failed read and retries it', async () => {
    api.listUsers.mockRejectedValueOnce(new Error('down'));
    render(<AgentsTwoFactorPanel busyAction={null} runAction={run()} currentUserId={1} />);
    await userEvent.click(await screen.findByRole('button', { name: /Réessayer/ }));
    expect(await screen.findByText('Bruno Dupont')).toBeTruthy();
  });
});
