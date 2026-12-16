import { describe, it, expect, vi } from 'vitest';
import '@testing-library/jest-dom/vitest';
import React from 'react';
import { render as baseRender, screen, waitFor, within } from '@testing-library/react';
import { ToastProvider } from '@mairie360/lib-components/primitives';
import userEvent from '@testing-library/user-event';

import { DashboardGrid } from './DashboardGrid';
import { navigation } from '@tests/component/next-navigation';

// As src/lib/front-urls.ts resolves them: every section on its route of the page origin; no calendar destination here.
vi.mock('@/lib/front-urls', () => ({
  frontUrl: vi.fn((key: string) => ({ PROJECT_FRONT_URL: `${window.location.origin}/projets`, ELEARNING_FRONT_URL: 'https://training.example/' } as Record<string, string>)[key]),
}));

// The grid lives under the page's ToastProvider: the retry of a tile announces its result (MAIR-1378).
const Toasts = ({ children }: { children: React.ReactNode }) => <ToastProvider regionLabel="Notifications">{children}</ToastProvider>;
const render = (node: React.ReactElement) => baseRender(node, { wrapper: Toasts });

describe('DashboardGrid', () => {
  const data = {
    userFirstName: 'Alice',
    projects: [{ id: 'p1', title: 'Projet', progress: 10, status: 'review', dueDate: '2026-09-20' }],
    tasks: [{ id: 't1', title: 'Tâche', dueDate: '2026-09-21', priority: 'high', completed: false, projectId: 'p1' }],
    events: [{ id: 1, title: 'Événement', date: '2026-09-22', startTime: '10:00', location: 'Salle' }],
    metrics: { totalProjects: 1 }, sources: { projects: 'available', tasks: 'available', calendar: 'unavailable' },
  } as never;
  it('MAIR-1235 opens the sections of the tiles through the client router and falls back to disabled actions', async () => {
    const user = userEvent.setup(); const { toDashboardModuleData } = await import('@/modules/dashboard/lib/dashboard-view');
    render(<DashboardGrid data={data} view={toDashboardModuleData(data)} />);
    expect(screen.getByRole('link', { name: 'Voir les projets' })).toHaveAttribute('href', `${window.location.origin}/projets`);
    expect(screen.getByRole('button', { name: 'Ouvrir le calendrier' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: /Tâche/ }));
    await user.click(screen.getByRole('button', { name: /^Projet/ }));
    expect(navigation.pushes).toEqual(['/projets?project=p1&task=t1', '/projets?project=p1']);
    // The toast regions of the page are statuses too: the tile notice is found by its text.
    expect(screen.getByText('Les événements sont temporairement indisponibles.').closest('[role="status"]')).toHaveAttribute('data-tone', 'warning');
  });

  it('MAIR-1421 F19 « Voir les tâches » opens the tasks of the first pending task\'s project, not the list of projects', async () => {
    const { toDashboardModuleData } = await import('@/modules/dashboard/lib/dashboard-view');
    const { rerender } = render(<DashboardGrid data={data} view={toDashboardModuleData(data)} />);
    expect(screen.getByRole('link', { name: 'Voir les tâches' })).toHaveAttribute('href', `${window.location.origin}/projets?project=p1&tab=tasks`);
    expect(screen.getByRole('link', { name: 'Voir les projets' })).toHaveAttribute('href', `${window.location.origin}/projets`);
    // Without a pending task there is no project to open: the projects section.
    const idle = { ...(data as object), tasks: [] } as never;
    rerender(<DashboardGrid data={idle} view={toDashboardModuleData(idle)} />);
    expect(screen.getByRole('link', { name: 'Voir les tâches' })).toHaveAttribute('href', `${window.location.origin}/projets`);
  });

  it('leaves a destination outside this front to a full page navigation', async () => {
    const { toDashboardModuleData } = await import('@/modules/dashboard/lib/dashboard-view');
    const assign = vi.fn();
    const location = window.location;
    Object.defineProperty(window, 'location', { value: { href: location.href, origin: location.origin, assign }, configurable: true, writable: true });
    try {
      const trained = { ...(data as object), sources: { projects: 'available', tasks: 'available', calendar: 'unavailable', trainings: 'available' },
        trainings: [{ id: 'training-4', title: 'Formation RGPD', status: 'in-progress', completedModules: 1, totalModules: 5, progress: 20 }] } as never;
      render(<DashboardGrid data={trained} view={toDashboardModuleData(trained)} />);
      await userEvent.click(screen.getByRole('button', { name: /Formation RGPD/ }));
      expect(assign).toHaveBeenCalledWith(expect.stringMatching(/^https:\/\/training\.example\/\?course=4/));
      expect(navigation.pushes).toEqual([]);
    } finally {
      Object.defineProperty(window, 'location', { value: location, configurable: true, writable: true });
    }
  });

  it('MAIR-1255 shows the tile titles without counters, even when the BFF sends them', async () => {
    const { toDashboardModuleData } = await import('@/modules/dashboard/lib/dashboard-view');
    const counted = { ...(data as object), metrics: { totalProjects: 12, eventsThisMonth: 7, eventsPeriod: { from: '2026-11-01', to: '2026-11-30' } } } as never;
    const { rerender } = render(<DashboardGrid data={counted} view={toDashboardModuleData(counted)} />);
    const headings = () => screen.getAllByRole('heading', { level: 2 }).map((heading) => heading.textContent);
    expect(headings()).toEqual(['Projets récents', 'Tâches en attente', 'Événements à venir', 'Mes formations']);
    rerender(<DashboardGrid data={null} view={null} />);
    expect(headings()).toEqual(['Projets récents', 'Tâches en attente', 'Événements à venir', 'Mes formations']);
  });

  it('MAIR-1378 retries an unavailable tile from the tile itself and announces the result in a toast', async () => {
    const { toDashboardModuleData } = await import('@/modules/dashboard/lib/dashboard-view');
    const down = { ...(data as object), events: [] } as never;
    const onRetry = vi.fn(async () => ({ ok: true as const, data: down }));
    render(<DashboardGrid data={down} view={toDashboardModuleData(down)} onRetry={onRetry} />);
    const events = screen.getByRole('region', { name: 'Événements à venir' });
    expect(within(events).getByRole('region', { name: 'Événements indisponibles.' })).toBeInTheDocument();
    await userEvent.click(within(events).getByRole('button', { name: /Réessayer/ }));
    expect(onRetry).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(screen.getAllByText('Le calendrier est toujours indisponible').length).toBeGreaterThan(0));
  });
});
