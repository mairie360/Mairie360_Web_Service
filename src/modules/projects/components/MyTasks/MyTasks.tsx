'use client';

import { useEffect } from 'react';
import { DataState, ErrorAlert, LinkButton, PageHeader, Pagination, useMountedAnnouncement } from '@mairie360/lib-components/primitives';

import { useAppFrame } from '@/components/AppFrame';
import { usePageUrlState } from '@/lib/use-page-url-state';
import { myTasksUrlSchema } from '@/modules/projects/lib/my-tasks-route';
import { MyTasksTable } from './components/MyTasksTable';
import { useMyTasks } from './use-my-tasks';

/**
 * MAIR-1506 (ATP F19) « Mes tâches »: the pending tasks the dashboard sums up, across every project, one page at a time.
 * A task opens in its project. No mockup is validated for this page yet: it only uses lib components.
 */
export function MyTasks({ initialSearch }: { initialSearch?: string }) {
  const { state, ready, update } = usePageUrlState(myTasksUrlSchema, initialSearch);
  const page = Number(state.page);
  const { received, loading, error, retry } = useMyTasks(page, ready);
  // The page keeps the sign-out of the shell: it only says when it failed.
  const { logoutError } = useAppFrame();
  const tasks = received?.tasks ?? [];
  const pagination = received?.pagination;

  // An address past the end (tasks completed since) goes back to the last page instead of saying there is no task.
  const lastPage = pagination ? Math.max(1, Math.ceil(pagination.total / pagination.limit)) : null;
  const pastTheEnd = !loading && !error && tasks.length === 0 && lastPage !== null && page > lastPage;
  useEffect(() => { if (pastTheEnd) update({ page: String(lastPage) }, 'replace'); }, [pastTheEnd, lastPage, update]);

  const waiting = loading || pastTheEnd;
  // The table announces its first read itself; another page is read under the rows already shown.
  const announcement = useMountedAnnouncement(waiting && tasks.length > 0 ? 'Chargement de la page demandée…' : '');
  return (
    <section className="w-full space-y-6 p-6" aria-busy={waiting || undefined}>
      <PageHeader
        title="Mes tâches"
        subtitle="Les tâches en attente de tous vos projets, de l’échéance la plus proche à la plus lointaine."
        actions={<LinkButton href="/projets" label="Voir les projets" />}
      />
      <p role="status" className="sr-only">{announcement}</p>
      {logoutError && <ErrorAlert role="alert" title={logoutError} />}
      <div className="overflow-hidden rounded-[var(--mairie-radius-l)] border border-[var(--mairie-border)] bg-[var(--mairie-surface)]">
        {error ? (
          <DataState state="error" titleAs="h2" title="Impossible de charger vos tâches" description={error} onRetry={retry} />
        ) : !waiting && tasks.length === 0 ? (
          <DataState state="empty" titleAs="h2" title="Aucune tâche en attente" description="Les tâches à faire de vos projets apparaîtront ici." />
        ) : (
          <MyTasksTable tasks={tasks} loading={waiting} />
        )}
        {!error && pagination && pagination.total > pagination.limit && (
          <Pagination
            className="border-t border-[var(--mairie-border)] px-4 py-2.5"
            label="Pagination des tâches"
            itemsLabel="tâches"
            page={page}
            pageSize={pagination.limit}
            total={pagination.total}
            loading={waiting}
            onChange={(next) => update({ page: String(next) })}
          />
        )}
      </div>
    </section>
  );
}
