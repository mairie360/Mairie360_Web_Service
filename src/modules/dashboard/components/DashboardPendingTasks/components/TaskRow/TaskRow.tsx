"use client";
import { Clock } from "lucide-react";
import { BodySmall, Icon, PriorityPill, Text } from "@mairie360/lib-components/primitives";

import type { DashboardTask } from '@/modules/dashboard/components/dashboard-types';

export interface TaskRowProps {
  task: DashboardTask;
  onSelect?: (task: DashboardTask) => void;
}

/**
 * One pending task as a compact row (Figma Dashboard/TaskRow, MAIR-907): the title over its deadline, and the
 * priority pill centred on the right of the row (artifact, MAIR-1378). « Échéance : <date> » is one text.
 */
export const TaskRow = ({ task, onSelect }: TaskRowProps) => (
  <button type="button" disabled={!onSelect} data-task-priority={task.priority} className="dashboard-row dashboard-task-row" onClick={() => onSelect?.(task)}>
    <span className="dashboard-row-text">
      <Text weight="semibold" truncate>{task.title}</Text>
      <BodySmall as="span" tone="muted" className="dashboard-row-meta"><Icon icon={Clock} size="xs" />{`Échéance : ${task.dueLabel}`}</BodySmall>
    </span>
    <PriorityPill level={task.priority} size="s" dot />
  </button>
);
