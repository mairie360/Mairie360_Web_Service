import { describe, it, expect, vi } from 'vitest';
import '@testing-library/jest-dom/vitest';
import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ToastProvider } from '@mairie360/lib-components/primitives';

import { DashboardFailure, FAILURE_TEXTS } from '.';
import { READ_FAILED_MESSAGE } from '../../use-dashboard-data';

const inPage = (node: React.ReactNode) => <ToastProvider regionLabel="Notifications">{node}</ToastProvider>;

describe('DashboardFailure (MAIR-1378)', () => {
  it('shows one card with the error state, the artifact texts and a solid « Réessayer »', async () => {
    const user = userEvent.setup();
    const onReload = vi.fn(async () => ({ ok: false as const }));
    render(inPage(<DashboardFailure error={READ_FAILED_MESSAGE} loading={false} onReload={onReload} />));
    const card = screen.getByRole('region', { name: 'Tableau de bord' });
    expect(card).toHaveClass('dashboard-failure');
    const state = card.querySelector('[data-state="error"]') as HTMLElement;
    expect(state).toHaveAttribute('role', 'alert');
    expect(screen.getByRole('heading', { level: 2, name: FAILURE_TEXTS.title })).toBeInTheDocument();
    expect(state).toHaveTextContent(FAILURE_TEXTS.description);
    const retry = screen.getByRole('button', { name: 'Réessayer' });
    expect(retry).toHaveAttribute('data-variant', 'solid');
    await user.click(retry);
    expect(onReload).toHaveBeenCalledTimes(1);
    // The refused retry is announced by the toast of the page.
    await waitFor(() => expect(screen.getAllByText('Le service ne répond toujours pas').length).toBeGreaterThan(0));
  });

  it('keeps the explanation of incoherent data and busies « Réessayer » while a read is in flight', () => {
    render(inPage(<DashboardFailure error="Les données reçues du tableau de bord sont incohérentes. Réessayez." loading onReload={() => undefined} />));
    const state = screen.getByRole('region', { name: 'Tableau de bord' }).querySelector('[role="alert"]') as HTMLElement;
    expect(state).toHaveTextContent('Les données reçues du tableau de bord sont incohérentes. Réessayez.');
    expect(state).not.toHaveTextContent(FAILURE_TEXTS.description);
    expect(screen.getByRole('button', { name: /Réessayer/ })).toHaveAttribute('aria-busy', 'true');
  });
});
