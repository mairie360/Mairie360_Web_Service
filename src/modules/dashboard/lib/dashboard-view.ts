import { getInstanceTimeZone } from '@mairie360/lib-components/shared';
import type { ComponentProps } from 'react';
import type { DashboardModule } from '../components/DashboardModule';
import type { DashboardBootstrap as PublishedBootstrap } from '@mairie360/bff-mairie360-openapi/model';
import type { TaskAssignee, WithAssignee } from '@/lib/task-assignee';
import type { DashboardProjectStatus } from '../components/dashboard-types';

// Passage de la réponse /dashboard/bootstrap (contrat BFF_Dashboard) aux props de DashboardModule.
// Fonctions pures, sans DOM : testées dans tests/dashboard-view.test.cjs.

// Type du contrat publié (paquet @mairie360/bff-mairie360-openapi épinglé en X.X.X).
export type DashboardBootstrap = Omit<PublishedBootstrap, 'tasks'> & { tasks: WithAssignee<PublishedBootstrap['tasks'][number]>[] };
type ModuleProps = ComponentProps<typeof DashboardModule>;

// BFF Calendar accepte YYYY-MM-DD ou DD-MM-YYYY, que BFF_Dashboard relaie tels quels.
const isoDate = (date: string) => date.replace(/^(\d{2})-(\d{2})-(\d{4})$/, '$3-$2-$1');

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;
const ISO_DATE_TIME_START = /^(\d{4}-\d{2}-\d{2})[Tt]/;
const CLOCK_TIME = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
const isCivilDate = (value: string) => {
  if (!DATE_ONLY.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  if (year < 1 || month < 1 || month > 12 || day < 1) return false;
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const monthDays = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return day <= monthDays[month - 1];
};
// Day, abbreviated month and year, as in the reference screen (« 15 déc. 2026 », « 1 sept. 2026 »).
const frenchDate = (timeZone: string) => new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short', year: 'numeric', timeZone });
// A date alone is read as UTC by Date: it is formatted in UTC so the day does not shift.
const dateOnlyFormat = frenchDate('UTC');
// BFF Project deadlines are ISO 8601 instants (toISOString): the day is shown in the instance time zone.
const instantFormat = () => frenchDate(getInstanceTimeZone());

/** Deadline as « 15 déc. 2026 »; an unrecognised value is shown as is. */
export function formatDueDate(value: string): string {
  const normalized = isoDate(value.trim());
  const dateOnly = DATE_ONLY.test(normalized);
  const civilDate = dateOnly ? normalized : ISO_DATE_TIME_START.exec(normalized)?.[1];
  // Date.parse rolls impossible days forward and guesses dates from free text.
  if (!civilDate || !isCivilDate(civilDate)) return value;
  const timestamp = Date.parse(normalized);
  if (Number.isNaN(timestamp)) return value;
  return (dateOnly ? dateOnlyFormat : instantFormat()).format(timestamp);
}

// Civil day « YYYY-MM-DD » of an instant in a time zone.
const civilDay = (timestamp: number, timeZone: string) =>
  new Intl.DateTimeFormat('en-CA', { year: 'numeric', month: '2-digit', day: '2-digit', timeZone }).format(timestamp);
const DAY_MS = 86_400_000;

/**
 * Task deadline relative to today, as in the artifact (MAIR-1255): « Aujourd’hui », « Demain », « Dans 3 jours »
 * up to six days ahead, then « 15 déc. 2026 »; a past deadline reads « En retard · 2 déc. 2026 ».
 * Today is the day of `now` in the instance time zone; an unrecognised value is shown as is, and a null `now`
 * (before the browser mounted) keeps the absolute date.
 */
export function formatTaskDue(value: string, now: Date | null = new Date()): string {
  const normalized = isoDate(value.trim());
  const absolute = formatDueDate(value);
  // Without a clock (server render, hydration) the deadline stays absolute.
  if (!now) return absolute;
  const dateOnly = DATE_ONLY.test(normalized);
  const civilDate = dateOnly ? normalized : ISO_DATE_TIME_START.exec(normalized)?.[1];
  if (!civilDate || !isCivilDate(civilDate) || absolute === value) return absolute;
  const timeZone = getInstanceTimeZone();
  const due = dateOnly ? normalized : civilDay(Date.parse(normalized), timeZone);
  const days = Math.round((Date.parse(`${due}T00:00:00Z`) - Date.parse(`${civilDay(now.getTime(), timeZone)}T00:00:00Z`)) / DAY_MS);
  if (days < 0) return `En retard · ${absolute}`;
  if (days === 0) return 'Aujourd’hui';
  if (days === 1) return 'Demain';
  if (days <= 6) return `Dans ${days} jours`;
  return absolute;
}

/**
 * Training deadline as in the artifact (MAIR-1378): « 30 nov. » when it falls in the current year (instance time
 * zone), « 31 janv. 2027 » otherwise. Without a clock (server render, hydration) the year stays, like `formatTaskDue`;
 * an unrecognised value is shown as is.
 */
export function formatTrainingDue(value: string, now: Date | null = new Date()): string {
  const absolute = formatDueDate(value);
  if (!now || absolute === value) return absolute;
  const normalized = isoDate(value.trim());
  const dateOnly = DATE_ONLY.test(normalized);
  const timeZone = getInstanceTimeZone();
  const timestamp = Date.parse(normalized);
  const dueYear = (dateOnly ? normalized : civilDay(timestamp, timeZone)).slice(0, 4);
  if (dueYear !== civilDay(now.getTime(), timeZone).slice(0, 4)) return absolute;
  return new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short', timeZone: dateOnly ? 'UTC' : timeZone }).format(timestamp);
}

/** Rows shown per tile so the dashboard fits the screen without scrolling (MAIR-907). */
export const DASHBOARD_TILE_ROWS = 3;

function dashboardProjectStatus(status: string): DashboardProjectStatus {
  if (status === 'done') return 'completed';
  if (status === 'on-hold') return 'paused';
  return status as DashboardProjectStatus;
}

/**
 * MAIR-1513: who a task of the tile is assigned to, for an Admin, a Maire or a Responsable, who also see the tasks of
 * others. Nothing on the agent's own tasks, nor when the BFF does not send the assignee yet.
 */
function taskAssigneeLabel(assignee: TaskAssignee | null | undefined, agentId?: string): { assigneeLabel?: string } {
  if (assignee === null) return { assigneeLabel: 'Non assignée' };
  return assignee && assignee.id !== agentId ? { assigneeLabel: `Assignée à ${assignee.name}` } : {};
}

export function toDashboardModuleData(data: DashboardBootstrap, now: Date | null = new Date(), agentId?: string) {
  const events = data.events.flatMap((event) => {
    const date = isoDate(event.date);
    const time = event.startTime ?? '00:00';
    if (!isCivilDate(date) || !CLOCK_TIME.test(time)) return [];
    const startsAt = `${date}T${time}:00`;
    // Keep the existing local-clock representation and the Intl parse guard.
    return Number.isNaN(Date.parse(startsAt)) ? [] : [{ id: String(event.id), title: event.title, location: event.location ?? '', startsAt }];
  });
  // Local wall-clock ISO strings sort chronologically; the soonest events fill the tile.
  const upcoming = [...events].sort((left, right) => left.startsAt.localeCompare(right.startsAt)).slice(0, DASHBOARD_TILE_ROWS);
  return {
    // The banner covers projects, tasks and calendar; « Mes formations » shows its own unavailable state
    // (ELearning API is optional for BFF_Dashboard: an instance without it would otherwise always warn).
    hasUnavailableSource: [data.sources.projects, data.sources.tasks, data.sources.calendar].includes('unavailable'),
    // MAIR-1255: the banner names what cannot be shown (artifact: « Les événements à venir ne peuvent pas être affichés »).
    unavailableSources: (['projects', 'tasks', 'calendar'] as const).filter((source) => data.sources[source] === 'unavailable'),
    trainingsUnavailable: (data.sources.trainings ?? 'unavailable') === 'unavailable',
    unusableEventCount: data.events.length - events.length,
    projects: data.projects.slice(0, DASHBOARD_TILE_ROWS).map((project) => ({
      id: project.id,
      name: project.title,
      progress: project.progress,
      // MAIR-1421 F20: each status of the BFF keeps its own pill (« À faire » was shown « En cours »).
      // MAIR-1403: a suspended project is `on-hold` like in the projects module, shown « En pause » (`paused`). The pinned
      // contract package only lists the statuses of the BFF before MAIR-1403: read it as a string until the bump.
      status: dashboardProjectStatus(project.status),
      // MAIR-1421 F20: the BFF sends the project's own deadline (`YYYY-MM-DD`, shown with the date-only rule), or ""
      // when the project has none: « Sans échéance », like a task, rather than an empty label.
      dueDate: project.dueDate.trim() ? formatDueDate(project.dueDate) : 'Sans échéance',
    })),
    tasks: data.tasks.slice(0, DASHBOARD_TILE_ROWS).map((task) => ({
      id: `${task.projectId}:${task.id}`,
      title: task.title,
      dueLabel: task.dueDate.trim() ? formatTaskDue(task.dueDate, now) : 'Sans échéance',
      priority: task.priority,
      ...taskAssigneeLabel(task.assignee, agentId),
    })),
    events: upcoming,
    // MAIR-1110: the BFF orders them (unfinished first) and caps them at 3.
    trainings: (data.trainings ?? []).slice(0, DASHBOARD_TILE_ROWS).map((training) => ({
      id: training.id, title: training.title, status: training.status,
      completedModules: training.completedModules, totalModules: training.totalModules, progress: training.progress,
      // MAIR-1110: « avant le <date> » only when ELearning API gives a deadline.
      // MAIR-1378: « avant le 30 nov. », the year only when it is not the current one.
      ...(training.dueDate?.trim() ? { dueLabel: formatTrainingDue(training.dueDate, now) } : {}),
    })),
  } satisfies Pick<ModuleProps, 'projects' | 'tasks' | 'events'> & Record<string, unknown>;
}
