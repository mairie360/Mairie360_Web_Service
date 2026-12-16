import type { Status } from "@mairie360/lib-components/primitives";

import type { DashboardTraining, DashboardTrainingStatus } from '@/modules/dashboard/components/dashboard-types';

/** Training statuses on the shared status pills (« À faire », « En cours », « Terminé »). */
export const trainingStatusBadge: Record<DashboardTrainingStatus, Status> = { todo: "todo", "in-progress": "inprogress", done: "done" };

/**
 * The modules the agent completed, as in the artifact (MAIR-1378): « Module 3 sur 5 » while the training goes on,
 * « 6 modules sur 6 » once every module is done, « 0 module sur 6 » before the first one; followed by
 * « · avant le <date> » when the training has a due date (MAIR-1110).
 */
export function trainingModuleLabel({ completedModules, totalModules, dueLabel }: Pick<DashboardTraining, "completedModules" | "totalModules" | "dueLabel">): string {
  const total = Number.isFinite(totalModules) ? Math.max(0, Math.floor(totalModules)) : 0;
  const done = Number.isFinite(completedModules) ? Math.min(total, Math.max(0, Math.floor(completedModules))) : 0;
  const modules = total === 0 ? "Aucun module"
    : done === total ? `${total} ${total > 1 ? "modules" : "module"} sur ${total}`
    : done === 0 ? `0 module sur ${total}`
    : `Module ${done} sur ${total}`;
  return dueLabel ? `${modules} · avant le ${dueLabel}` : modules;
}
