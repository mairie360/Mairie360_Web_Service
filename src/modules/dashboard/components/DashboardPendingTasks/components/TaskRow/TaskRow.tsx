"use client";
import { Clock, UserRound } from "lucide-react";
import { BodySmall, Icon, PriorityPill, Text } from "@mairie360/lib-components/primitives";

import type { DashboardTask } from '@/modules/dashboard/components/dashboard-types';

export interface TaskRowProps {
  task: DashboardTask;
  onSelect?: (task: DashboardTask) => void;
}

/**
 * One pending task as a compact row (Figma Dashboard/TaskRow, MAIR-907): the title over its deadline, and the
 * priority pill centred on the right of the row (artifact, MAIR-1378). « Échéance : <date> » is one text.
 * MAIR-1513: a task of someone else says whose it is on the same line, or under the deadline when it does not fit.
 */
export const TaskRow = ({ task, onSelect }: TaskRowProps) => (
  <button type="button" disabled={!onSelect} data-task-priority={task.priority} className="dashboard-row dashboard-task-row" onClick={() => onSelect?.(task)}>
    <span className="dashboard-row-text">
      <Text weight="semibold" truncate>{task.title}</Text>
      <span className="dashboard-row-metas">
        <BodySmall as="span" tone="muted" className="dashboard-row-meta"><Icon icon={Clock} size="xs" />{`Échéance : ${task.dueLabel}`}</BodySmall>
        {task.assigneeLabel ? <BodySmall as="span" tone="muted" className="dashboard-row-meta"><Icon icon={UserRound} size="xs" />{task.assigneeLabel}</BodySmall> : null}
      </span>
    </span>
    <PriorityPill level={task.priority} size="s" dot />
  </button>
);
