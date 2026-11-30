"use client";
import { ToastProvider } from "@mairie360/lib-components/primitives";

import { useAppFrame, useFrameSlot } from "@/components/AppFrame";
import { frameUser } from "@/lib/frame-user";
import type { DashboardBootstrap } from '../../lib/dashboard-view';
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

/**
 * The dashboard section inside the shared shell: notices, header and the panel grid, fed by `useDashboardData`.
 * It hands the shell what its bootstrap knows (account, commune, unread messages).
 * `renderedAt` is the server render instant: the greeting is computed from it on both sides, so the
 * browser hydrates the same « Bonjour » / « Bonsoir » as the server even when its clock differs.
 */
export default function DashboardPage({ initialData, renderedAt }: { initialData?: DashboardBootstrap | null; renderedAt?: string }) {
  const { data, view, error, loading, reload } = useDashboardData(initialData);
  const { logoutError } = useAppFrame();
  const userFirstName = data?.userFirstName.trim() ?? "";
  const renderTime = renderedAt ? new Date(renderedAt) : undefined;
  const now = renderTime && Number.isFinite(renderTime.getTime()) ? renderTime : undefined;
  useFrameSlot({ user: dashboardUser(data), commune: data?.communeName?.trim() || undefined, unreadMessages: dashboardUnreadCount(data) });
  return (
    <ToastProvider regionLabel="Notifications du tableau de bord" placement="bottom-end">
      <DashboardNotices error={error} logoutError={logoutError} loading={loading} hasUnavailableSource={Boolean(view?.hasUnavailableSource)} unavailableSources={view?.unavailableSources} unusableEventCount={view?.unusableEventCount ?? 0} hasData={Boolean(data)} onReload={reload} />
      {/* The content takes the full width of the shell, as in the reference screen. */}
      <section className="dashboard-page">
        {/* MAIR-899: the final page is drawn at once; only the rows wait for the data. */}
        <DashboardHeader userFirstName={userFirstName} now={now} />
        {!data || !view ? <DashboardLoading loading={loading} failed={Boolean(error)} /> : null}
        {data || loading ? <DashboardGrid data={data} view={view} onRetry={() => void reload()} /> : null}
      </section>
      {/* The welcome tour, until the user finished or skipped it. */}
      <DashboardOnboarding onboardingCompleted={data?.onboardingCompleted} />
    </ToastProvider>
  );
}
