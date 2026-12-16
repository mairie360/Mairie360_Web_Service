import React from 'react';
import { Button, PriorityPill, priorities, StatusPill, SuccessAlert, UserIdentity } from '@mairie360/lib-components/primitives';
import { CalendarDays, ChevronLeft, Pencil, Plus } from 'lucide-react';

import { formatProjectDueDate, getProjectNumber, isProjectOverdue, isProjectReadOnly } from '../../../../project-card-meta';
import { useInstanceToday } from '../../../../use-instance-today';
import { projectMessageHref } from '@/modules/projects/lib/project-message-url';
import type { Project } from '@/modules/projects/types/project';
import { ProjectMoreMenu } from './components/ProjectMoreMenu';
import { ProjectReopenMenu } from './components/ProjectReopenMenu';
import { ProjectStatusMenu } from './components/ProjectStatusMenu';

/** MAIR-1379 (artifact): the header names the priority, « Priorité haute ». */
export const priorityLabel = (level: Project['priority']) => `Priorité ${priorities[level].label.toLowerCase()}`;

export interface ProjectPageHeaderProps {
  project: Project;
  titleId: string;
  titleRef?: React.Ref<HTMLHeadingElement>;
  backDisabled?: boolean;
  onBack: () => void;
  onChangeStatus?: (status: Project['status']) => void;
  statusDisabled?: boolean;
  onEdit?: () => void;
  editDisabled?: boolean;
  onNewTask?: () => void;
  onDuplicate?: () => void;
  duplicateDisabled?: boolean;
  duplicateLabel?: string;
  onDelete?: () => void;
  /** Reopens a closed project in the chosen status; without it, « Rouvrir » is not offered. */
  onReopen?: (status: Project['status']) => void;
  reopenDisabled?: boolean;
}

/**
 * MAIR-846 (Figma F5 5.2), harmonised by MAIR-1135 (C4): breadcrumb « ← Projets / #12 », then the title first, a meta
 * line — status (clickable, with its chevron), priority, « En retard », separator, responsible, due date — and the
 * description; on the right three size m actions: « Modifier » (outline), « Nouvelle tâche » (solid), « … ». The labels
 * moved to « Informations ».
 * A closed project (`done`) is read-only: a banner says so under the description, and its managers get « Rouvrir »
 * instead of the edit actions, which the BFF permissions already remove.
 */
export const ProjectPageHeader = ({
  project, titleId, titleRef, backDisabled = false, onBack, onChangeStatus, statusDisabled, onEdit, editDisabled = false, onNewTask,
  onDuplicate, duplicateDisabled, duplicateLabel, onDelete, onReopen, reopenDisabled = false,
}: ProjectPageHeaderProps) => {
  // MAIR-1423: the browser's day, once hydrated (the server's day would break the hydration of the page).
  const today = useInstanceToday();
  return (
  <header className="space-y-4">
    <nav aria-label="Fil d’Ariane" className="flex items-center gap-1 text-sm text-[var(--mairie-muted)]">
      <Button variant="ghost" tone="neutral" size="s" icon={ChevronLeft} label="Projets" disabled={backDisabled} onClick={onBack} />
      <span aria-hidden>/</span>
      <span aria-current="page">{getProjectNumber(project)}</span>
    </nav>
    <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
      <div className="min-w-0 flex-1 space-y-3">
        <h1 id={titleId} ref={titleRef} tabIndex={-1} className="text-2xl font-semibold leading-tight text-[var(--mairie-text)] outline-none [overflow-wrap:anywhere]">{project.title}</h1>
        <div className="flex flex-wrap items-center gap-2" aria-label="Résumé du projet" role="group">
          <ProjectStatusMenu status={project.status} onChange={onChangeStatus} disabled={statusDisabled} />
          {/* MAIR-1379 (artifact): « Priorité haute », with its dot. */}
          <PriorityPill level={project.priority} dot label={priorityLabel(project.priority)} />
          {isProjectOverdue(project, today) && <StatusPill label="En retard" tone="danger" dot />}
          <span aria-hidden className="mx-1 h-5 w-px bg-[var(--mairie-border)]" />
          {project.responsible.name && <UserIdentity name={project.responsible.name} variant="nameOnly" size="s" />}
          {project.dueDate && (
            <span className="inline-flex items-center gap-1.5 text-sm text-[var(--mairie-muted)]">
              <CalendarDays aria-hidden className="h-4 w-4" />
              <span className="sr-only">Échéance :</span>
              {formatProjectDueDate(project.dueDate)}
            </span>
          )}
        </div>
        {/* MAIR-1379 (artifact): the description in body size, muted. */}
        {project.description && <p className="max-w-3xl text-base text-[var(--mairie-muted)]">{project.description}</p>}
        {isProjectReadOnly(project) && (
          <SuccessAlert
            className="max-w-3xl"
            title="Projet clôturé — lecture seule."
            description="Les tâches, l’activité et les jalons restent consultables. Rouvrez le projet pour le modifier."
          />
        )}
      </div>
      <div className="flex w-full shrink-0 items-center gap-2 md:w-auto [&>button]:flex-1 md:[&>button]:flex-none">
        {onReopen && <ProjectReopenMenu onReopen={onReopen} disabled={reopenDisabled} />}
        {onEdit && <Button variant="outline" tone="neutral" size="m" icon={Pencil} label="Modifier" disabled={editDisabled} onClick={onEdit} />}
        {onNewTask && <Button variant="solid" tone="primary" size="m" icon={Plus} label="Nouvelle tâche" onClick={onNewTask} />}
        <ProjectMoreMenu title={project.title} onEdit={onEdit} editDisabled={editDisabled} onDuplicate={onDuplicate} duplicateDisabled={duplicateDisabled} duplicateLabel={duplicateLabel} messageHref={projectMessageHref(project.id)} onDelete={onDelete} />
      </div>
    </div>
  </header>
  );
};
