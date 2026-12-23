import type React from 'react';
import type { LucideIcon } from 'lucide-react';

export type DashboardTone = 'blue' | 'green' | 'purple' | 'orange' | 'red';
export type DashboardTrendTone = 'positive' | 'negative' | 'neutral';
/** MAIR-1421 F20: the four statuses of the BFF (`todo`, `in-progress`, `review`, `done` → `completed`), plus `paused`. */
export type DashboardProjectStatus = 'todo' | 'in-progress' | 'review' | 'completed' | 'paused';
export type DashboardTaskPriority = 'high' | 'medium' | 'low';
export type DashboardQuickActionId = 'new-document' | 'schedule-event' | 'contact-team' | 'view-reports';

export interface DashboardMetric {
  id: string;
  label: string;
  value: React.ReactNode;
  trend?: string;
  trendTone?: DashboardTrendTone;
  tone: DashboardTone;
  icon: LucideIcon;
}

export interface DashboardProject {
  id: string;
  name: string;
  progress: number;
  status: DashboardProjectStatus;
  dueDate: string;
}

export interface DashboardTask {
  id: string;
  title: string;
  dueLabel: string;
  priority: DashboardTaskPriority;
  /** MAIR-1513: « Assignée à Marie Dupont », « Non assignée »; absent on the agent's own tasks. */
  assigneeLabel?: string;
}

export interface DashboardQuickAction {
  id: DashboardQuickActionId;
  label: string;
  icon: LucideIcon;
  disabled?: boolean;
}

export interface DashboardEvent {
  id: string;
  title: string;
  location: string;
  startsAt: string;
}

export interface DashboardPerformanceMetric {
  id: string;
  label: string;
  value: React.ReactNode;
  description: string;
  tone: 'green' | 'blue' | 'orange';
  icon: LucideIcon;
}

export type DashboardTrainingStatus = 'todo' | 'in-progress' | 'done';

/** One training of the agent (MAIR-1110): « Module x sur y », progress in percent. */
export interface DashboardTraining {
  id: string;
  title: string;
  status: DashboardTrainingStatus;
  completedModules: number;
  totalModules: number;
  progress: number;
  /** « 15 déc. 2026 »-style due date, absent when the training has none (MAIR-1110). */
  dueLabel?: string;
}
