import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';

import { SecurityPanel } from './SecurityPanel';

vi.mock('@/modules/administration/lib/administration-api', async (original) => ({
  ...(await original<typeof import('@/modules/administration/lib/administration-api')>()),
  administrationApi: {
    readTwoFactorPolicy: vi.fn(async () => ({ policy: { required: false, passkey_allowed: true, totp_allowed: true, backup_codes_allowed: true }, updatedAt: null })),
    listUsers: vi.fn(async () => ({ users: [], page: 1, page_size: 6, total: 0, total_pages: 0 })),
    listSecurityAlerts: vi.fn(async () => []),
  },
}));

describe('SecurityPanel', () => {
  it('MAIR-1383 composes the policy, the agents and the alerts of the « Sécurité » tab', async () => {
    render(<SecurityPanel busyAction={null} runAction={vi.fn(async () => true)} currentUserId={1} />);
    expect(screen.getByRole('heading', { level: 2, name: 'Double authentification' })).toBeTruthy();
    expect(screen.getByRole('heading', { level: 2, name: 'Double authentification des agents' })).toBeTruthy();
    expect(screen.getByRole('heading', { level: 2, name: 'Alertes de sécurité récentes' })).toBeTruthy();
    expect(await screen.findByText('Rendre la double authentification obligatoire')).toBeTruthy();
    expect(await screen.findByText('Aucune alerte ces 30 derniers jours.')).toBeTruthy();
  });
});
