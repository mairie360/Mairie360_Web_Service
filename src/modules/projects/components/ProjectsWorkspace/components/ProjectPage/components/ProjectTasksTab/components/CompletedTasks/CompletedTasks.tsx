'use client';

import React from 'react';
import { CheckCircle2, ChevronDown, ChevronRight } from 'lucide-react';

import { formatProjectDueDate } from '@/modules/projects/components/ProjectsWorkspace/project-card-meta';
import type { ProjectTask } from '@/modules/projects/types/project';

export interface CompletedTasksProps {
  /** Completed tasks of the project the detail does not list (`project.tasks.archived`). */
  count: number;
  open: boolean;
  onToggle: () => void;
  tasks: readonly ProjectTask[];
  loading: boolean;
  error: string;
  onRetry: () => void;
  hasNextPage: boolean;
  loadingMore: boolean;
  moreError: string;
  onLoadMore: () => void;
  /** Opens the page of the task, read-only. */
  onOpenTask: (task: ProjectTask) => void;
  /** The project is closed: its tasks can only be read. */
  closed?: boolean;
  /** A filter of the tasks is active: an empty list says no completed task matches it. */
  filtered?: boolean;
  headingRef?: React.Ref<HTMLButtonElement>;
}

const linkClass = 'rounded-sm text-sm font-medium text-[var(--mairie-accent)] underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--mairie-accent)] disabled:opacity-50';

/** « Terminée le 12/12/2026 »: the last change of an archived task is its completion. */
function completedOn(task: ProjectTask) {
  const day = (task.updatedAt ?? '').slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(day) ? `Terminée le ${formatProjectDueDate(day)}` : 'Terminée';
}

/**
 * MAIR-1421 (F34, F36): « Tâches terminées (N) » under the board or the list. Project API archives a task once it is
 * completed, so the board only counts it (« + N tâches terminées »); this section lists them, newest pages on demand,
 * and opens each one read-only — in a closed project too, whose banner says the tasks stay readable.
 */
export function CompletedTasks({
  count, open, onToggle, tasks, loading, error, onRetry, hasNextPage, loadingMore, moreError, onLoadMore, onOpenTask, closed = false, filtered = false, headingRef,
}: CompletedTasksProps) {
  const listId = React.useId();
  const Chevron = open ? ChevronDown : ChevronRight;
  return (
    <section aria-label="Tâches terminées" className="mt-6 rounded-md border border-[var(--mairie-border)] p-4" data-completed-tasks>
      <h3 className="text-base font-semibold text-[var(--mairie-text)]">
        <button ref={headingRef} type="button" aria-expanded={open} aria-controls={listId} className="inline-flex items-center gap-2 focus-visible:outline-2 focus-visible:outline-offset-2" onClick={onToggle}>
          <Chevron aria-hidden className="h-4 w-4" />
          <CheckCircle2 aria-hidden className="h-4 w-4 text-[var(--mairie-text-muted)]" />
          {`Tâches terminées (${count})`}
        </button>
      </h3>
      <div id={listId} hidden={!open} className="mt-3 space-y-3">
        {closed && <p className="text-sm text-[var(--mairie-text-muted)]">Projet clôturé : ces tâches se consultent en lecture seule.</p>}
        {loading ? (
          <p role="status" className="text-sm text-[var(--mairie-text-muted)]">Chargement des tâches terminées…</p>
        ) : error ? (
          <div className="flex flex-wrap items-center gap-3">
            <p role="alert" className="text-sm font-medium text-[var(--mairie-error-text)] [overflow-wrap:anywhere]">{`Tâches terminées indisponibles : ${error}`}</p>
            <button type="button" className={linkClass} onClick={onRetry}>Réessayer</button>
          </div>
        ) : tasks.length === 0 ? (
          <p className="text-sm text-[var(--mairie-text-muted)]">{filtered ? 'Aucune tâche terminée ne correspond aux filtres.' : 'Aucune tâche terminée à afficher.'}</p>
        ) : (
          <ul aria-label="Liste des tâches terminées" className="divide-y divide-[var(--mairie-border)]">
            {tasks.map((task) => (
              <li key={task.id} className="flex flex-wrap items-center justify-between gap-2 py-2" data-completed-task={task.id}>
                <button type="button" className="min-w-0 rounded-sm text-left text-sm text-[var(--mairie-muted)] line-through hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--mairie-accent)] [overflow-wrap:anywhere]" onClick={() => onOpenTask(task)}>
                  {task.title}
                </button>
                <span className="text-xs text-[var(--mairie-text-muted)]">
                  {completedOn(task)}{task.responsible?.name ? ` · ${task.responsible.name}` : ''}
                </span>
              </li>
            ))}
          </ul>
        )}
        {!loading && !error && hasNextPage && (
          <button type="button" className={linkClass} disabled={loadingMore} onClick={onLoadMore}>
            {loadingMore ? 'Chargement…' : 'Afficher les tâches terminées suivantes'}
          </button>
        )}
        {moreError && <p role="alert" className="text-sm font-medium text-[var(--mairie-error-text)] [overflow-wrap:anywhere]">{moreError}</p>}
      </div>
    </section>
  );
}
