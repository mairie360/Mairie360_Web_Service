import React from 'react';
import { getArchivedTasks, getBffProjectErrorMessage, type ArchivedTasksPage } from '@/modules/projects/lib/bffProjectClient';
import type { ProjectTask } from '@/modules/projects/types/project';

/** Completed tasks read per page (« Afficher les tâches terminées suivantes » reads the next one). */
export const ARCHIVED_TASKS_PAGE_SIZE = 20;

type ArchivedRequest = { projectId: string; refreshKey: unknown; retry: number };
type FollowingPages = { request: ArchivedRequest; tasks: ProjectTask[]; page: number; hasNextPage: boolean; loading: boolean; error: string };

/**
 * MAIR-1421 (F34, F36): the completed tasks of a project, which Project API archives and the detail no longer lists.
 * The first page is read once the section is open, and again after each confirmed change of the project
 * (`refreshKey`: a new detail); the following pages are read on demand. A newer read replaces an older one.
 */
export function useArchivedTasks(projectId: string, open: boolean, refreshKey: unknown) {
  const [retry, setRetry] = React.useState(0);
  // One object per read: an answer is kept with the read it answers, so « loading » needs no state of its own.
  const request = React.useMemo<ArchivedRequest>(() => ({ projectId, refreshKey, retry }), [projectId, refreshKey, retry]);
  const [first, setFirst] = React.useState<{ request: ArchivedRequest; page?: ArchivedTasksPage; error?: string } | null>(null);
  const [following, setFollowing] = React.useState<FollowingPages | null>(null);

  React.useEffect(() => {
    if (!open) return undefined;
    const controller = new AbortController();
    getArchivedTasks(request.projectId, { page: 1, limit: ARCHIVED_TASKS_PAGE_SIZE }, controller.signal)
      .then((page) => { if (!controller.signal.aborted) setFirst({ request, page }); })
      .catch((failure) => { if (!controller.signal.aborted) setFirst({ request, error: getBffProjectErrorMessage(failure) }); });
    return () => controller.abort();
  }, [open, request]);

  const current = first?.request === request ? first : null;
  const more = following?.request === request ? following : null;
  const seen = new Set<string>();
  const tasks = [...(current?.page?.tasks ?? []), ...(more?.tasks ?? [])].filter((task) => !seen.has(task.id) && Boolean(seen.add(task.id)));
  const hasNextPage = more ? more.hasNextPage : current?.page?.pagination.hasNextPage ?? false;

  const loadMore = async () => {
    if (!current?.page || more?.loading || !hasNextPage) return;
    const page = (more?.page ?? 1) + 1;
    setFollowing({ request, tasks: more?.tasks ?? [], page: more?.page ?? 1, hasNextPage, loading: true, error: '' });
    try {
      const received = await getArchivedTasks(request.projectId, { page, limit: ARCHIVED_TASKS_PAGE_SIZE });
      setFollowing((value) => value?.request === request
        ? { request, tasks: [...value.tasks, ...received.tasks], page, hasNextPage: received.pagination.hasNextPage, loading: false, error: '' }
        : value);
    } catch (failure) {
      setFollowing((value) => value?.request === request ? { ...value, loading: false, error: getBffProjectErrorMessage(failure) } : value);
    }
  };

  return {
    tasks,
    total: current?.page?.pagination.total ?? 0,
    loading: open && !current,
    error: current?.error ?? '',
    hasNextPage,
    loadingMore: more?.loading ?? false,
    moreError: more?.error ?? '',
    loadMore,
    retry: () => setRetry((value) => value + 1),
  };
}
