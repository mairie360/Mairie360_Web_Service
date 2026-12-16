import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import fixtures from '@tests/support/bff-fixtures.cjs';
import { getArchivedTasks } from '@/modules/projects/lib/bffProjectClient';
import { useArchivedTasks } from './use-archived-tasks';

vi.mock('@/modules/projects/lib/bffProjectClient', async (importOriginal) => ({
  ...(await importOriginal()),
  getArchivedTasks: vi.fn(),
}));

const task = (id) => fixtures.projectTask({ id, title: `Tâche ${id}`, status: 'done', completed: true });
const page = (tasks, number, hasNextPage) => ({ tasks, pagination: { page: number, limit: 20, total: 3, hasNextPage } });

describe('useArchivedTasks (MAIR-1421 F34, F36)', () => {
  it('reads nothing while folded, then the first page, the next one on demand, and again after a retry', async () => {
    vi.mocked(getArchivedTasks).mockReset()
      .mockResolvedValueOnce(page([task('a'), task('b')], 1, true))
      .mockResolvedValueOnce(page([task('b'), task('c')], 2, false))
      .mockResolvedValueOnce(page([task('a')], 1, false));
    const { result, rerender } = renderHook(({ open }) => useArchivedTasks('project-1', open, 'detail-1'), { initialProps: { open: false } });
    expect(result.current.loading).toBe(false);
    expect(getArchivedTasks).not.toHaveBeenCalled();

    rerender({ open: true });
    expect(result.current.loading).toBe(true);
    await waitFor(() => expect(result.current.tasks.map((item) => item.id)).toEqual(['a', 'b']));
    expect(result.current.hasNextPage).toBe(true);
    expect(result.current.total).toBe(3);

    await act(() => result.current.loadMore());
    expect(vi.mocked(getArchivedTasks).mock.calls[1].slice(0, 2)).toEqual(['project-1', { page: 2, limit: 20 }]);
    expect(result.current.tasks.map((item) => item.id)).toEqual(['a', 'b', 'c']);
    expect(result.current.hasNextPage).toBe(false);

    act(() => result.current.retry());
    await waitFor(() => expect(result.current.tasks.map((item) => item.id)).toEqual(['a']));
  });

  it('says why a page could not be read', async () => {
    vi.mocked(getArchivedTasks).mockReset()
      .mockRejectedValueOnce(new Error('Le service des projets est indisponible.'))
      .mockResolvedValueOnce(page([task('a')], 1, true))
      .mockRejectedValueOnce(new Error('Page suivante indisponible.'));
    const { result } = renderHook(() => useArchivedTasks('project-1', true, 'detail-1'));
    await waitFor(() => expect(result.current.error).toBe('Le service des projets est indisponible.'));
    act(() => result.current.retry());
    await waitFor(() => expect(result.current.tasks).toHaveLength(1));
    await act(() => result.current.loadMore());
    expect(result.current.moreError).toBe('Page suivante indisponible.');
    expect(result.current.loadingMore).toBe(false);
  });
});
