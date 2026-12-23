'use client';

import { AvatarStack, PriorityPill, ProgressMeter, StatusBadge, StatusPill, TagList } from '@mairie360/lib-components/primitives';
import { CalendarDays } from 'lucide-react';

import { formatProjectDueDate, getProjectNumber, isProjectOverdue, projectStatusBadge } from '../../project-card-meta';
import { useInstanceToday } from '@/lib/use-instance-today';
import { ProjectActionsMenu } from './components/ProjectActionsMenu';
import type { ProjectCardProps } from './project-card-types';

// The card's pill is 24 px high with a 6 px radius (overriding the lib defaults; the CSP refuses style attributes).
const CARD_PILL_CLASS = '!h-[24px] !rounded-[6px]';

/**
 * Project card of the Kanban and grid views (MAIR-829, Figma F1): key and « … » menu, title, description,
 * labels, priority, « En retard », due date, progress, team and « x/y tâches ». The grid also shows the status, next
 * to the key (MAIR-1379).
 * Tasks are added from the project sheet, not from the card.
 */
export function ProjectCard({
  project,
  variant = 'kanban',
  duplicationPending,
  duplicationVerificationRequired,
  onOpen,
  onDuplicate,
  onDelete,
  onEdit,
  onChangeStatus,
}: ProjectCardProps) {
  // MAIR-1423: the browser's day, once hydrated (the server's day would break the hydration of the board).
  const overdue = isProjectOverdue(project, useInstanceToday());
  const Heading = variant === 'grid' ? 'h3' : 'h4';

  return (
    <article
      data-variant={variant}
      data-project-card className="cursor-pointer rounded-xl border border-[var(--mairie-border)] bg-[var(--mairie-surface)] p-4 shadow-sm transition hover:shadow-md"
      onClick={() => onOpen?.(project)}
    >
      {/* MAIR-1379 (artifact): the key, then in the grid the status on the same row, the « … » menu pushed right. */}
      <div data-project-card-top className="mb-2 flex items-center gap-2">
        <span className="text-xs font-semibold text-[var(--mairie-muted)]">{getProjectNumber(project)}</span>
        {variant === 'grid' && <StatusBadge status={projectStatusBadge[project.status]} />}
        <span className="flex-1" />
        <ProjectActionsMenu
          project={project}
          duplicationPending={duplicationPending}
          duplicationVerificationRequired={duplicationVerificationRequired}
          onOpen={onOpen}
          onDuplicate={onDuplicate}
          onDelete={onDelete}
          onEdit={onEdit}
          onChangeStatus={onChangeStatus}
        />
      </div>

      {/* MAIR-487 (RGAA 9.1): under a Kanban column (lib h3) the card is an h4, in the grid an h3 under the h2 of the view. */}
      <Heading className="text-base font-semibold leading-snug text-[var(--mairie-text)]">
        <button
          type="button"
          aria-label={`Ouvrir la fiche du projet ${project.title}`}
          className="text-left focus-visible:rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--mairie-accent)]"
          onClick={(event) => { event.stopPropagation(); onOpen?.(project); }}
          disabled={!onOpen}
        >
          {project.title}
        </button>
      </Heading>
      {/* MAIR-487 (RGAA 10.4, 10.12): the whole description, never cut at 200 % or with the WCAG spacing. */}
      <p className="mt-1 whitespace-pre-line break-words text-sm leading-5 text-[var(--mairie-muted)]">{project.description}</p>

      {project.labels.length > 0 && (
        <TagList label="Étiquettes du projet" items={project.labels} size="s" className="mt-3" />
      )}

      {/* MAIR-1254 (artifact): priority and « En retard » on the left, the due date pushed to the right. */}
      <div data-project-card-meta className="mt-3 flex flex-wrap items-center justify-between gap-2 text-sm text-[var(--mairie-text)]">
        <span className="flex flex-wrap items-center gap-1.5">
          {/* MAIR-1254 (29/11 pass): the card priority is a 24 px pill with a 6 px radius, like the artifact; MAIR-1379: with
              its coloured dot. */}
          <PriorityPill level={project.priority} dot className={CARD_PILL_CLASS} />
          {overdue && <StatusPill label="En retard" tone="danger" dot />}
        </span>
        <span className="inline-flex items-center gap-1 text-[var(--mairie-muted)]">
          <CalendarDays aria-hidden className="h-4 w-4 shrink-0" strokeWidth={1.8} />
          <span className="sr-only">Échéance : </span>
          {formatProjectDueDate(project.dueDate)}
        </span>
      </div>

      <ProgressMeter label="Progression" value={project.progress} size="s" className="mt-3" />

      <div className="mt-3 flex items-center justify-between gap-3 border-t border-[var(--mairie-border)] pt-3">
        <AvatarStack label="Équipe du projet" people={project.assignees.map((assignee) => ({ name: assignee.name }))} max={3} size="s" />
        <span className="text-sm text-[var(--mairie-muted)]">{`${project.tasks.completed}/${project.tasks.total} tâches`}</span>
      </div>
    </article>
  );
}
