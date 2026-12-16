import { describe, it, expect, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { ConnectionLogDrawer } from './ConnectionLogDrawer';

const api = vi.hoisted(() => ({ listConnectionLogs: vi.fn() }));
vi.mock('@/modules/administration/lib/administration-api', async (original) => ({
  ...(await original<typeof import('@/modules/administration/lib/administration-api')>()),
  administrationApi: api,
}));

const agent = { id: 7, name: 'Odile Martin' };

describe('ConnectionLogDrawer', () => {
  it('MAIR-1383 is closed without an agent', () => {
    render(<ConnectionLogDrawer agent={null} onClose={vi.fn()} />);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(api.listConnectionLogs).not.toHaveBeenCalled();
  });

  it('MAIR-1383 lists the sign-in journal of the agent and closes', async () => {
    api.listConnectionLogs.mockResolvedValueOnce([
      { action: 'STOLEN_SESSION_ATTEMPT', sessionId: null, ipAddress: '92.184.12.4', deviceInfo: null, occurredAt: '2026-11-16T21:14:00Z' },
      { action: 'LOGIN', sessionId: null, ipAddress: null, deviceInfo: null, occurredAt: null },
    ]);
    const onClose = vi.fn();
    render(<ConnectionLogDrawer agent={agent} onClose={onClose} />);
    const drawer = screen.getByRole('dialog', { name: 'Journal des connexions — Odile Martin' });
    const list = await within(drawer).findByRole('list', { name: 'Journal des connexions' });
    expect(within(list).getAllByRole('listitem')).toHaveLength(2);
    expect(within(list).getByText('Tentative de vol de session')).toBeTruthy();
    expect(within(list).getByText('Connexion')).toBeTruthy();
    expect(within(list).getByText('92.184.12.4')).toBeTruthy();
    expect(api.listConnectionLogs).toHaveBeenCalledWith(7);
    await userEvent.click(within(drawer).getByRole('button', { name: 'Fermer le journal' }));
    expect(onClose).toHaveBeenCalled();
  });

  it('MAIR-1383 reports an unavailable journal and reads it again', async () => {
    api.listConnectionLogs.mockRejectedValueOnce(new Error('down')).mockResolvedValueOnce([]);
    render(<ConnectionLogDrawer agent={agent} onClose={vi.fn()} />);
    expect(await screen.findByText('Journal indisponible')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: /Réessayer/ }));
    expect(await screen.findByText('Aucune connexion enregistrée.')).toBeTruthy();
  });
});
