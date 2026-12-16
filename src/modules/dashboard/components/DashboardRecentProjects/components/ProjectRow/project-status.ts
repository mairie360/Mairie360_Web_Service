import type { Status } from "@mairie360/lib-components/primitives";

import type { DashboardProjectStatus } from '@/modules/dashboard/components/dashboard-types';

/** Dashboard project statuses mapped to the shared status pills (same colour in every front). */
export const projectStatusBadge: Record<DashboardProjectStatus, Status> = {
  todo: "todo",
  "in-progress": "inprogress",
  review: "review",
  completed: "done",
  paused: "draft",
};

export const projectStatusLabels: Record<DashboardProjectStatus, string> = {
  todo: "À faire",
  "in-progress": "En cours",
  review: "En revue",
  completed: "Terminé",
  paused: "En pause",
};

export const clampProgress = (value: number) => Math.min(100, Math.max(0, Number.isFinite(value) ? value : 0));
