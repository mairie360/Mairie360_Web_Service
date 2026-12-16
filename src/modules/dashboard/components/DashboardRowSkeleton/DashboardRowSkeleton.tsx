"use client";
import { Skeleton } from "@mairie360/lib-components/primitives";

export type DashboardRowSkeletonKind = "project" | "task" | "event";

/**
 * Placeholder of one compact row while the dashboard loads (Figma « Composants locaux – Dashboard »,
 * MAIR-899): same box as the real row, so nothing moves when the data arrives. MAIR-1378 (artifact `skProject`,
 * `skTask`, `skEvent`): a project shows its name and pill, then its date and track; a task its title and deadline
 * with the pill on the right; an event its date badge, title and time. The lib Skeleton only shimmers for users who
 * allow motion. Widths are classes: the CSP refuses style attributes (MAIR-1307).
 */
export const DashboardRowSkeleton = ({ kind }: { kind: DashboardRowSkeletonKind }) => {
  const text = (
    <span className="dashboard-row-text">
      <Skeleton size="m" className={kind === "event" ? "!w-[60%]" : "!w-[62%]"} animated />
      <Skeleton size="s" className={kind === "event" ? "!w-[42%]" : "!w-[38%]"} animated />
    </span>
  );
  if (kind === "project") {
    return (
      <div aria-hidden="true" data-skeleton={kind} className="dashboard-row dashboard-row-skeleton dashboard-project-row">
        <span className="dashboard-row-line"><Skeleton size="m" className="!w-[55%]" animated /><Skeleton size="m" className="!w-[72px]" animated /></span>
        <span className="dashboard-row-line"><Skeleton size="s" className="!w-[30%]" animated /><Skeleton size="s" className="!w-auto flex-auto" animated /></span>
      </div>
    );
  }
  return (
    <div aria-hidden="true" data-skeleton={kind} className={`dashboard-row dashboard-row-skeleton dashboard-${kind}-row`}>
      {kind === "event" ? <Skeleton shape="block" size="l" className="dashboard-event-date !h-10 !w-12" animated /> : null}
      {text}
      {kind === "task" ? <Skeleton size="m" className="!w-16 shrink-0" animated /> : null}
    </div>
  );
};

/** The rows a loading tile shows (3, the tile capacity). */
export const DashboardRowSkeletons = ({ kind, count = 3 }: { kind: DashboardRowSkeletonKind; count?: number }) => (
  <>{Array.from({ length: count }, (_, index) => <DashboardRowSkeleton key={index} kind={kind} />)}</>
);
