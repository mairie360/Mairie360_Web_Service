"use client";
import { Caption } from "@mairie360/lib-components/primitives";

import type { DashboardBootstrap } from '@/modules/dashboard/lib/dashboard-view';
import type { toDashboardModuleData } from '@/modules/dashboard/lib/dashboard-view';
import DashboardPanel from './components/DashboardPanel';
import { DashboardRecentProjects } from '@/modules/dashboard/components/DashboardRecentProjects';
import { DashboardPendingTasks } from '@/modules/dashboard/components/DashboardPendingTasks';
import { DashboardUpcomingEvents } from '@/modules/dashboard/components/DashboardUpcomingEvents';
import { DashboardTrainings } from '@/modules/dashboard/components/DashboardTrainings';
import { useSectionNavigation } from '@/lib/section-navigation';
import type { DashboardReadOutcome } from '../../use-dashboard-data';
import { useDashboardRecovery } from '../../use-dashboard-recovery';
import { calendarEventHref, dashboardUrls, pendingTasksHref, projectHref, trainingHref } from './dashboard-links';

export interface DashboardGridProps {
  /** Null while the first read is pending: every tile shows its skeleton rows (MAIR-899). */
  data: DashboardBootstrap | null;
  view: ReturnType<typeof toDashboardModuleData> | null;
  /** « Réessayer » of an unavailable tile: reloads the dashboard (MAIR-1255), its result announced by a toast (MAIR-1378). */
  onRetry?: () => Promise<DashboardReadOutcome | null> | void;
  /** A read is in flight: the « Réessayer » of the tiles spin. */
  reloading?: boolean;
}

/**
 * The four tiles of the dashboard in a 2 × 2 grid of equal tiles (MAIR-1107, MAIR-1110), wired to their module
 * destinations. Rendered under the page's ToastProvider (the retry of a tile announces its result).
 */
export const DashboardGrid = ({ data, view, onRetry, reloading = false }: DashboardGridProps) => {
  const loading = !data || !view;
  const recover = useDashboardRecovery(onRetry ?? (() => undefined), Boolean(data));
  const retry = onRetry ? () => void recover() : undefined;
  // A tile opens its section through the client router: the shared shell stays in place.
  const navigateTo = useSectionNavigation();
  return (
    <div className="dashboard-content-grid dashboard-tiles" data-loading={loading || undefined}>
      <DashboardPanel onRetry={retry} retrying={reloading} title="Projets récents" kind="projects" action="Voir les projets" href={dashboardUrls.project} loading={loading} empty={view?.projects.length === 0} unavailable={data?.sources.projects === "unavailable"}>
        <DashboardRecentProjects bare loading={loading} projects={view?.projects} onViewAll={() => navigateTo(dashboardUrls.project)} onSelect={(project) => navigateTo(projectHref(project.id))} />
      </DashboardPanel>
      {/* MAIR-1421 F19: « Voir les tâches » opens tasks, not the list of projects. */}
      <DashboardPanel onRetry={retry} retrying={reloading} title="Tâches en attente" kind="tasks" action="Voir les tâches" href={pendingTasksHref(data?.tasks)} loading={loading} empty={view?.tasks.length === 0} unavailable={data?.sources.tasks === "unavailable"}>
        <DashboardPendingTasks bare loading={loading} tasks={view?.tasks} onViewAll={() => navigateTo(pendingTasksHref(data?.tasks))} onSelect={(selected) => {
          const task = data?.tasks.find((candidate: { projectId: string; id: string }) => `${candidate.projectId}:${candidate.id}` === selected.id);
          if (task) navigateTo(projectHref(task.projectId, task.id));
        }} />
      </DashboardPanel>
      <DashboardPanel onRetry={retry} retrying={reloading} title="Événements à venir" kind="events" action="Ouvrir le calendrier" href={dashboardUrls.calendar} loading={loading} empty={view?.events.length === 0 && view.unusableEventCount === 0} unavailable={data?.sources.calendar === "unavailable"} className="dashboard-events-panel">
        {view && view.unusableEventCount > 0 && view.events.length === 0
          ? <Caption as="p" role="status" className="block py-8 text-center">Les événements reçus ne peuvent pas être affichés : leurs dates ou heures sont illisibles.</Caption>
          : <DashboardUpcomingEvents bare loading={loading} events={view?.events} onOpenCalendar={() => navigateTo(dashboardUrls.calendar)} onSelect={(event) => navigateTo(calendarEventHref(event))} />}
      </DashboardPanel>
      <DashboardPanel onRetry={retry} retrying={reloading} title="Mes formations" kind="trainings" action="Voir les formations" href={dashboardUrls.elearning} loading={loading} empty={view?.trainings.length === 0} unavailable={Boolean(view?.trainingsUnavailable)}>
        <DashboardTrainings bare loading={loading} trainings={view?.trainings} onViewAll={() => navigateTo(dashboardUrls.elearning)} onSelect={(training) => navigateTo(trainingHref(training.id))} />
      </DashboardPanel>
    </div>
  );
};
