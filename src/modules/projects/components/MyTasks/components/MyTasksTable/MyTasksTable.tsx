'use client';

import { DataTable, PriorityPill, StatusBadge, StatusPill, type DataTableColumn } from '@mairie360/lib-components/primitives';

import { formatProjectDueDate, isProjectOverdue, projectStatusBadge } from '@/modules/projects/components/ProjectsWorkspace/project-card-meta';
import { useInstanceToday } from '@/modules/projects/components/ProjectsWorkspace/use-instance-today';
import type { MyTask } from '@/modules/projects/lib/bffProjectClient';
import { taskHref } from '@/modules/projects/lib/my-tasks-route';

export interface MyTasksTableProps {
  tasks: MyTask[];
  loading: boolean;
}

/** Whose the task is; « — » when a BFF older than MAIR-1513 does not say it. */
function assigneeName(task: MyTask): string {
  if (task.assignedToMe) return 'Vous';
  return task.assignee === null ? 'Non assignée' : task.assignee?.name ?? '—';
}

const assigneeColumn: DataTableColumn<MyTask> = {
  key: 'assignee', header: 'Assignée à', kind: 'content', cell: (task) => <span className="text-sm [overflow-wrap:anywhere]">{assigneeName(task)}</span>,
};

/**
 * MAIR-1506 (F19): the pending tasks with their project, status, priority and due date, in the order of the BFF (soonest
 * due first). The title is a link to the task in its project. MAIR-1513: an Admin, a Maire or a Responsable also gets the
 * tasks of others, so « Assignée à » says whose each one is. An agent who only gets their own tasks has no such column:
 * it would read « Vous » on every row.
 */
export function MyTasksTable({ tasks, loading }: MyTasksTableProps) {
  const today = useInstanceToday();
  const showsAssignee = tasks.some((task) => !task.assignedToMe);
  const columns: DataTableColumn<MyTask>[] = [
    {
      key: 'title',
      header: 'Tâche',
      kind: 'content',
      cell: (task) => (
        <a href={taskHref(task)} className="font-semibold text-[var(--mairie-text)] underline-offset-2 [overflow-wrap:anywhere] hover:underline focus-visible:rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--mairie-accent)]">
          {task.title}
        </a>
      ),
    },
    { key: 'project', header: 'Projet', kind: 'content', cell: (task) => <span className="text-sm [overflow-wrap:anywhere]">{task.projectName}</span> },
    ...(showsAssignee ? [assigneeColumn] : []),
    // The name the project gives to the status (its own columns), the shared French label without one.
    { key: 'status', header: 'État', kind: 'content', cell: (task) => <StatusBadge status={projectStatusBadge[task.status]} label={task.statusName || undefined} /> },
    { key: 'priority', header: 'Priorité', kind: 'content', cell: (task) => <PriorityPill level={task.priority} /> },
    {
      key: 'dueDate',
      header: 'Échéance',
      kind: 'content',
      cell: (task) => (
        <span className="inline-flex flex-wrap items-center gap-1.5 text-sm">
          {formatProjectDueDate(task.dueDate)}
          {isProjectOverdue(task, today) && <StatusPill label="En retard" tone="danger" dot size="s" />}
        </span>
      ),
    },
  ];
  return (
    <DataTable
      label="Tâches en attente de tous les projets"
      columns={columns}
      rows={tasks}
      rowKey={(task) => task.id}
      state={loading && tasks.length === 0 ? 'loading' : 'default'}
      className={showsAssignee ? 'min-w-[880px]' : 'min-w-[720px]'}
    />
  );
}
