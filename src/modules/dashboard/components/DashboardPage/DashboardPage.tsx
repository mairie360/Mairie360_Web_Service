"use client";
import { ToastProvider } from "@mairie360/lib-components/primitives";

import { useAppFrame, useFrameSlot } from "@/components/AppFrame";
import { frameUser } from "@/lib/frame-user";
import type { DashboardBootstrap } from '../../lib/dashboard-view';
import { DashboardFailure } from './components/DashboardFailure';
import { DashboardGrid } from './components/DashboardGrid';
import { DashboardHeader } from '../DashboardHeader';
import { DashboardLoading } from './components/DashboardLoading';
import { DashboardNotices } from './components/DashboardNotices';
import { DashboardOnboarding } from './components/DashboardOnboarding';
import { useDashboardData } from './use-dashboard-data';

/** The unread count to show, only while Message API is available (MAIR-1106): never a stale or inconsistent number. */
export function dashboardUnreadCount(data: DashboardBootstrap | null | undefined): number | null {
  return data?.sources?.messages === "available" ? data.unreadMessages ?? null : null;
}

/** The account the bootstrap knows: first and last name, and the role when it gives one. */
export function dashboardUser(data: DashboardBootstrap | null) {
  return frameUser({ first_name: data?.userFirstName, last_name: data?.userLastName, role: data?.userRole });
}

/** The instant of the server render, when it is a valid date: the greeting is computed from it on both sides. */
const renderInstant = (renderedAt?: string) => {
  const time = renderedAt ? new Date(renderedAt) : undefined;
  return time && Number.isFinite(time.getTime()) ? time : undefined;
};

const TOASTS_LABEL = "Notifications du tableau de bord";

/**
 * The dashboard section inside the shared shell: welcome header, notices and the panel grid, fed by `useDashboardData`.
 * It hands the shell what its bootstrap knows (account, commune, unread messages).
 * `renderedAt` is the server render instant: the greeting is computed from it on both sides, so the
 * browser hydrates the same « Bonjour » / « Bonsoir » as the server even when its clock differs.
 * `fallbackFirstName` (the session's, read by the server page when its bootstrap read failed) keeps « Bonjour Claire »
 * while no confirmed bootstrap names the agent (MAIR-1378, artifact `erreur`).
 * `agentId` (the signed-in agent, from the verified session): the other tasks name their assignee (MAIR-1513).
 * MAIR-1378 (artifact): the banners sit under the welcome header; a first read that failed shows one card with
 * « Réessayer » in place of the tiles, an unavailable source is retried from its own tile.
 */
export default function DashboardPage({ initialData, renderedAt, fallbackFirstName, agentId }: { initialData?: DashboardBootstrap | null; renderedAt?: string; fallbackFirstName?: string; agentId?: string }) {
  const { data, view, error, loading, reload } = useDashboardData(initialData, agentId);
  const { logoutError } = useAppFrame();
  const userFirstName = data?.userFirstName.trim() || (data ? "" : fallbackFirstName?.trim() ?? "");
  useFrameSlot({ user: dashboardUser(data), commune: data?.communeName?.trim() || undefined, unreadMessages: dashboardUnreadCount(data) });
  const failed = !data && Boolean(error);
  return (
    <ToastProvider regionLabel={TOASTS_LABEL} placement="bottom-end">
      {/* The content takes the full width of the shell, as in the reference screen. */}
      <section className="dashboard-page">
        {/* MAIR-899: the final page is drawn at once; only the rows wait for the data. */}
        <DashboardHeader userFirstName={userFirstName} now={renderInstant(renderedAt)} />
        <DashboardNotices error={error} logoutError={logoutError} loading={loading} hasUnavailableSource={Boolean(view?.hasUnavailableSource)} unavailableSources={view?.unavailableSources} unusableEventCount={view?.unusableEventCount ?? 0} hasData={Boolean(data)} onReload={reload} />
        {failed
          ? <DashboardFailure error={error} loading={loading} onReload={reload} />
          : <>
            {!data ? <DashboardLoading /> : null}
            <DashboardGrid data={data} view={view} onRetry={reload} reloading={loading} />
          </>}
      </section>
      {/* The welcome tour, until the user finished or skipped it. */}
      <DashboardOnboarding onboardingCompleted={data?.onboardingCompleted} />
    </ToastProvider>
  );
}

/**
 * The page while the server reads the bootstrap (route `loading.tsx`, artifact `chargement`, MAIR-1378): the welcome
 * header and the four tiles with their titles, links and three skeleton rows each, exactly where the data will land.
 * No read starts here: the server page that follows brings the data.
 */
export function DashboardPageLoading({ renderedAt, userFirstName }: { renderedAt?: string; userFirstName?: string }) {
  return (
    <ToastProvider regionLabel={TOASTS_LABEL} placement="bottom-end">
      <section className="dashboard-page" aria-busy="true">
        <DashboardHeader userFirstName={userFirstName} now={renderInstant(renderedAt)} />
        <DashboardLoading />
        <DashboardGrid data={null} view={null} />
      </section>
    </ToastProvider>
  );
}
