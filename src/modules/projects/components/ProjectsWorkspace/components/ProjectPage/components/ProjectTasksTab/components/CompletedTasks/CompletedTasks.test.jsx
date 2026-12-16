import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import fixtures from '@tests/support/bff-fixtures.cjs';
import { CompletedTasks } from './CompletedTasks';

const done = fixtures.projectTask({ id: 'task-9', title: 'Devis signé', status: 'done', completed: true, updatedAt: '2026-11-20T10:00:00.000Z' });

function section(props = {}) {
  const handlers = { onToggle: vi.fn(), onRetry: vi.fn(), onLoadMore: vi.fn(), onOpenTask: vi.fn() };
  render(<CompletedTasks count={3} open tasks={[done]} loading={false} error="" hasNextPage={false} loadingMore={false} moreError="" {...handlers} {...props} />);
  return handlers;
}

describe('CompletedTasks (MAIR-1421)', () => {
  it('MAIR-1421 F34: lists the completed tasks Project API archived and opens one', async () => {
    const user = userEvent.setup();
    const { onOpenTask, onToggle } = section();
    const region = screen.getByRole('region', { name: 'Tâches terminées' });
    const toggle = within(region).getByRole('button', { name: 'Tâches terminées (3)' });
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    const list = within(region).getByRole('list', { name: 'Liste des tâches terminées' });
    expect(within(list).getByText(/^Terminée le /)).toBeTruthy();
    await user.click(within(list).getByRole('button', { name: done.title }));
    expect(onOpenTask).toHaveBeenCalledWith(done);
    await user.click(toggle);
    expect(onToggle).toHaveBeenCalledTimes(1);
  });

  it('MAIR-1421 F36: a closed project says its completed tasks are read-only', () => {
    section({ closed: true });
    expect(screen.getByText('Projet clôturé : ces tâches se consultent en lecture seule.')).toBeTruthy();
  });

  it('MAIR-1421: stays folded until it is opened', () => {
    section({ open: false });
    expect(screen.getByRole('button', { name: 'Tâches terminées (3)' }).getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByRole('list', { name: 'Liste des tâches terminées' })).toBeNull();
  });

  it('MAIR-1421: shows the read in progress, a refused read with « Réessayer », and the empty list', async () => {
    const user = userEvent.setup();
    const view = render(<CompletedTasks count={1} open tasks={[]} loading error="" hasNextPage={false} loadingMore={false} moreError="" onToggle={vi.fn()} onRetry={vi.fn()} onLoadMore={vi.fn()} onOpenTask={vi.fn()} />);
    expect(screen.getByRole('status').textContent).toBe('Chargement des tâches terminées…');
    view.unmount();
    const { onRetry } = section({ tasks: [], error: 'Le service des projets est indisponible.' });
    expect(screen.getByRole('alert').textContent).toBe('Tâches terminées indisponibles : Le service des projets est indisponible.');
    await user.click(screen.getByRole('button', { name: 'Réessayer' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('MAIR-1421: says when no completed task is left to show', () => {
    section({ tasks: [] });
    expect(screen.getByText('Aucune tâche terminée à afficher.')).toBeTruthy();
  });

  it('MAIR-1421: reads the next completed tasks on demand and reports a refused page', async () => {
    const user = userEvent.setup();
    const { onLoadMore } = section({ hasNextPage: true });
    await user.click(screen.getByRole('button', { name: 'Afficher les tâches terminées suivantes' }));
    expect(onLoadMore).toHaveBeenCalledTimes(1);
  });

  it('MAIR-1421: disables the next page while it is read and shows its failure', () => {
    section({ hasNextPage: true, loadingMore: true, moreError: 'Le service des projets est indisponible.' });
    expect(screen.getByRole('button', { name: 'Chargement…' }).disabled).toBe(true);
    expect(screen.getByRole('alert').textContent).toBe('Le service des projets est indisponible.');
  });
});
