import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { SecurityAlertsPanel, alertLevels, connectionAction, deviceAndAddress, eventDate } from '.';

const api = vi.hoisted(() => ({ listSecurityAlerts: vi.fn(), listConnectionLogs: vi.fn(async () => []) }));
vi.mock('@/modules/administration/lib/administration-api', async (original) => ({
  ...(await original<typeof import('@/modules/administration/lib/administration-api')>()),
  administrationApi: api,
}));

const alert = {
  id: 5, level: 'certain', ipAddress: '92.184.12.4', createdAt: '2026-11-16T21:14:00Z', acknowledgedAt: null,
  deviceInfo: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:132.0) Gecko/20100101 Firefox/132.0',
  user: { id: 7, firstName: 'Odile', lastName: 'Martin' },
};

beforeEach(() => { api.listSecurityAlerts.mockReset().mockResolvedValue([alert, { ...alert, id: 6, level: 'possible', deviceInfo: null, ipAddress: null }]); });

describe('security-events', () => {
  it('words the levels, the journal actions, the device and the dates', () => {
    expect(alertLevels.certain).toEqual({ label: 'Tentative certaine', tone: 'danger' });
    expect(alertLevels.possible).toEqual({ label: 'Tentative possible', tone: 'warning' });
    expect(connectionAction('LOGIN').label).toBe('Connexion');
    expect(connectionAction('SOMETHING_NEW')).toEqual({ label: 'SOMETHING_NEW', tone: 'neutral' });
    expect(deviceAndAddress(null, null)).toBe('Appareil inconnu');
    expect(deviceAndAddress(null, '10.0.0.1')).toBe('10.0.0.1');
    expect(deviceAndAddress(alert.deviceInfo, '92.184.12.4')).toMatch(/^Firefox \d+ · Windows · 92\.184\.12\.4$/);
    expect(eventDate(null)).toBe('—');
  });
});

describe('SecurityAlertsPanel', () => {
  it('MAIR-1383 lists the alerts and opens the journal of the agent', async () => {
    render(<SecurityAlertsPanel />);
    expect(await screen.findByText('Tentative certaine')).toBeTruthy();
    expect(screen.getByText('Tentative possible')).toBeTruthy();
    expect(screen.getByText('Appareil inconnu')).toBeTruthy();
    expect(screen.getAllByRole('columnheader').map((cell) => cell.textContent)).toEqual(['Date', 'Agent', 'Niveau', 'Appareil et adresse IP', 'Actions']);
    await userEvent.click(screen.getAllByRole('button', { name: 'Voir le journal de Odile Martin' })[0]);
    const drawer = await screen.findByRole('dialog', { name: 'Journal des connexions — Odile Martin' });
    expect(api.listConnectionLogs).toHaveBeenCalledWith(7);
    expect(await within(drawer).findByText('Aucune connexion enregistrée.')).toBeTruthy();
  });

  it('MAIR-1383 says when nothing happened and when the alerts are unavailable', async () => {
    api.listSecurityAlerts.mockResolvedValueOnce([]);
    const { unmount } = render(<SecurityAlertsPanel />);
    expect(await screen.findByText('Aucune alerte ces 30 derniers jours.')).toBeTruthy();
    unmount();
    api.listSecurityAlerts.mockRejectedValueOnce(new Error('down'));
    render(<SecurityAlertsPanel />);
    expect(await screen.findByText('Alertes indisponibles')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: /Réessayer/ }));
    expect(await screen.findByText('Tentative certaine')).toBeTruthy();
  });
});
