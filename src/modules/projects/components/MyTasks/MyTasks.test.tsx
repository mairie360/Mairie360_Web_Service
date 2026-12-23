import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import type { MyTask, MyTasksPage } from '@/modules/projects/lib/bffProjectClient';
import { MyTasks } from './MyTasks';

const getMyTasks = vi.hoisted(() => vi.fn());
const frame = vi.hoisted(() => ({ logoutError: '' }));
vi.mock('@/components/AppFrame', () => ({ useAppFrame: () => frame }));
vi.mock('@/modules/projects/lib/bffProjectClient', async (original) => ({
  ...(await original<typeof import('@/modules/projects/lib/bffProjectClient')>()), getMyTasks,
}));

const task = (n: number): MyTask => ({
  id: `task-${n}`, title: `Tâche ${n}`, status: 'todo', statusLabel: 'À faire', priority: 'medium', priorityLabel: 'Moyenne',
  dueDate: '2099-01-01', projectId: `project-${n}`, projectName: `Projet ${n}`, assignedToMe: true,
});
const answer = (tasks: MyTask[], page = 1, total = tasks.length): MyTasksPage => ({ tasks, pagination: { page, limit: 20, total, hasNextPage: page * 20 < total } });
const pagesRead = () => getMyTasks.mock.calls.map(([query]) => query.page);

describe('MyTasks', () => {
  beforeEach(() => { getMyTasks.mockReset(); frame.logoutError = ''; window.history.replaceState(null, '', '/projets/mes-taches'); });

  it('MAIR-1506 F19 announces the reading, then lists the tasks of several projects', async () => {
    let give: (page: MyTasksPage) => void = () => {};
    getMyTasks.mockReturnValueOnce(new Promise<MyTasksPage>((resolve) => { give = resolve; }));
    render(<MyTasks initialSearch="" />);
    expect(screen.getByRole('heading', { level: 1, name: 'Mes tâches' })).toBeTruthy();
    // Announced once: by the table.
    await waitFor(() => expect(screen.getAllByRole('status').map((region) => region.textContent).filter(Boolean)).toEqual(['Tâches en attente de tous les projets : chargement…']));
    expect(screen.queryByText('Aucune tâche en attente')).toBeNull();
    give(answer([task(1), task(2)]));
    expect(await screen.findByRole('link', { name: 'Tâche 1' })).toBeTruthy();
    expect(screen.getByText('Projet 1')).toBeTruthy();
    expect(screen.getByText('Projet 2')).toBeTruthy();
    expect(screen.queryByRole('navigation', { name: 'Pagination des tâches' })).toBeNull();
    expect(screen.getByRole('link', { name: 'Voir les projets' }).getAttribute('href')).toBe('/projets');
  });

  it('MAIR-1513 its texts are true for a manager, who also sees the tasks of others', async () => {
    getMyTasks.mockResolvedValueOnce(answer([]));
    getMyTasks.mockRejectedValue(new Error('panne'));
    const { container, unmount } = render(<MyTasks initialSearch="" />);
    await screen.findByText('Les tâches à faire apparaîtront ici.');
    expect(screen.getByText('Les tâches en attente, de l’échéance la plus proche à la plus lointaine.')).toBeTruthy();
    expect(container.textContent).not.toMatch(/vos (tâches|projets)/i);
    unmount();
    const failed = render(<MyTasks initialSearch="" />);
    await screen.findByRole('button', { name: /Réessayer/ });
    expect(failed.container.textContent).not.toMatch(/vos (tâches|projets)/i);
  });

  it('MAIR-1506 F19 says there is no task', async () => {
    getMyTasks.mockResolvedValue(answer([]));
    render(<MyTasks initialSearch="" />);
    expect(await screen.findByRole('heading', { level: 2, name: 'Aucune tâche en attente' })).toBeTruthy();
    expect(screen.queryByRole('table')).toBeNull();
  });

  it('MAIR-1506 says that the sign-out of the shell failed', async () => {
    frame.logoutError = 'La déconnexion est temporairement indisponible.';
    getMyTasks.mockResolvedValue(answer([task(1)]));
    render(<MyTasks initialSearch="" />);
    expect(screen.getByRole('alert').textContent).toContain('La déconnexion est temporairement indisponible.');
    expect(await screen.findByRole('link', { name: 'Tâche 1' })).toBeTruthy();
  });

  it('MAIR-1506 F19 says a failed reading and reads again on « Réessayer »', async () => {
    getMyTasks.mockRejectedValueOnce(new Error('panne'));
    getMyTasks.mockResolvedValue(answer([task(1)]));
    render(<MyTasks initialSearch="" />);
    expect(await screen.findByRole('heading', { level: 2, name: 'Impossible de charger les tâches' })).toBeTruthy();
    expect(screen.queryByText('Aucune tâche en attente')).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: /Réessayer/ }));
    expect(await screen.findByRole('link', { name: 'Tâche 1' })).toBeTruthy();
    expect(pagesRead()).toEqual([1, 1]);
  });

  it('MAIR-1506 F19 pages through the tasks, the page kept in the address', async () => {
    getMyTasks.mockImplementation(async ({ page }: { page: number }) => answer([task(page)], page, 21));
    render(<MyTasks initialSearch="" />);
    await screen.findByRole('link', { name: 'Tâche 1' });
    await userEvent.click(screen.getByRole('button', { name: 'Suivant' }));
    expect(await screen.findByRole('link', { name: 'Tâche 2' })).toBeTruthy();
    expect(window.location.search).toBe('?page=2');
    expect(pagesRead()).toEqual([1, 2]);
  });

  it('MAIR-1506 F19 an address past the end goes back to the last page', async () => {
    window.history.replaceState(null, '', '/projets/mes-taches?page=9');
    getMyTasks.mockImplementation(async ({ page }: { page: number }) => answer(page <= 2 ? [task(page)] : [], page, 21));
    render(<MyTasks initialSearch="page=9" />);
    expect(await screen.findByRole('link', { name: 'Tâche 2' })).toBeTruthy();
    expect(window.location.search).toBe('?page=2');
    expect(screen.queryByText('Aucune tâche en attente')).toBeNull();
  });
});
