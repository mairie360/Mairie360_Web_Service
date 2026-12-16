import { AvatarStack, DescriptionList, ProgressMeter, StatusPill, TagList, UserIdentity } from '@mairie360/lib-components/primitives';
import { CalendarDays } from 'lucide-react';
import type React from 'react';

import { formatLongDate } from '../../../ProjectMetrics';
import { budgetShare, formatBudgetShort } from '@/modules/projects/lib/projectBudget';
import type { Project, ProjectMemberRole } from '@/modules/projects/types/project';

/** MAIR-1088: French name of a member's role in the project. */
export const MEMBER_ROLE_LABELS: Record<ProjectMemberRole, string> = { manager: 'Responsable', contributor: 'Contributeur', reader: 'Lecteur' };

/**
 * MAIR-1379 (artifact): « 312 k€ engagés sur 480 k€ » over a bar of the committed share; a missing amount keeps its
 * own wording.
 */
const Budget = ({ project }: { project: Project }) => {
  const voted = project.budgetVoted ?? null;
  const committed = project.budgetCommitted ?? null;
  if (voted === null && committed === null) return <span className="text-[var(--mairie-muted)]">Non renseigné</span>;
  if (voted === null || committed === null) {
    return (
      <span className="flex flex-col">
        <span className="font-medium text-[var(--mairie-text)]">{voted === null ? 'Voté : non renseigné' : `${formatBudgetShort(voted)} votés`}</span>
        <span className="text-xs text-[var(--mairie-muted)]">{committed === null ? 'Engagé : non renseigné' : `${formatBudgetShort(committed)} engagés`}</span>
      </span>
    );
  }
  return <ProgressMeter size="s" showValue={false} label={`${formatBudgetShort(committed)} engagés sur ${formatBudgetShort(voted)}`} value={budgetShare(voted, committed) ?? 0} className="w-full" />;
};

/** MAIR-1379 (artifact): « 3 sept. 2026 → 15 déc. 2026 »; the start is the creation day, the contract has no other. */
const Period = ({ start, end }: { start: string; end: string }) => (
  <span className="inline-flex flex-wrap items-center gap-1.5">
    <CalendarDays aria-hidden className="h-4 w-4 text-[var(--mairie-muted)]" />
    {formatLongDate(start)}
    <span aria-hidden className="text-[var(--mairie-muted)]">→</span>
    <span className="sr-only">au</span>
    {formatLongDate(end)}
  </span>
);

/**
 * MAIR-846 (C6, Figma F5 5.2 / 5.11) « Informations »: responsible, dates, priority, team, group, labels (MAIR-1135) and budget.
 * A project without group (created before groups, or whose group was deleted) gets the « Sans groupe » warning.
 * MAIR-1379 (artifact): one « Période » line, no priority nor progress (the header and the « Avancement » tile show
 * them), the budget as a bar.
 */
export const ProjectSummary = ({ project }: { project: Project }) => {
  const team = [project.responsible, ...project.assignees].filter((person, index, people) => person.name && people.findIndex((other) => (other.id ?? other.name) === (person.id ?? person.name)) === index);
  const items: { id: string; label: string; value: React.ReactNode }[] = [
    { id: 'responsible', label: 'Responsable', value: project.responsible.name ? <UserIdentity name={project.responsible.name} variant="nameOnly" size="s" /> : 'Non renseigné' },
    { id: 'period', label: 'Période', value: <Period start={(project.createdAt ?? '').slice(0, 10)} end={project.dueDate} /> },
    { id: 'team', label: 'Équipe', value: team.length ? <AvatarStack label="Équipe du projet" people={team.map((person) => ({ name: person.name }))} max={3} size="s" /> : 'Aucun membre' },
    {
      id: 'group',
      label: 'Groupe',
      value: project.group
        ? <span className="font-medium text-[var(--mairie-text)]">{project.group.name}</span>
        : (
          <span className="flex flex-col items-start gap-1">
            <StatusPill label="Sans groupe" tone="warning" dot />
            <span className="text-xs text-[var(--mairie-muted)]">Choisissez un groupe dans « Modifier »</span>
          </span>
        ),
    },
    // MAIR-1135 (C5): the labels left the header for « Informations ».
    { id: 'labels', label: 'Étiquettes', value: project.labels.length ? <TagList label="Étiquettes du projet" items={project.labels} size="s" /> : <span className="text-[var(--mairie-muted)]">Aucune</span> },
    // MAIR-1085: the voted and committed budgets, in euros.
    { id: 'budget', label: 'Budget', value: <Budget project={project} /> },
    // MAIR-1088: the caller's role in the project, when they are a member.
    ...(project.myRole ? [{ id: 'my-role', label: 'Votre rôle', value: <span className="font-medium text-[var(--mairie-text)]">{MEMBER_ROLE_LABELS[project.myRole]}</span> }] : []),
  ];
  return (
    <DescriptionList items={items} labelWidth={110} />
  );
};
