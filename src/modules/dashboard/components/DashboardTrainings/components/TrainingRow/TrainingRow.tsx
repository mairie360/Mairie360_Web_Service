"use client";
import { BookOpen } from "lucide-react";
import { BodySmall, Icon, StatusBadge, Text } from "@mairie360/lib-components/primitives";

import type { DashboardTraining } from '@/modules/dashboard/components/dashboard-types';
import { DashboardRowProgress } from '@/modules/dashboard/components/DashboardRowProgress';
import { trainingModuleLabel, trainingStatusBadge } from './training-status';

export interface TrainingRowProps {
  training: DashboardTraining;
  onSelect?: (training: DashboardTraining) => void;
}

/**
 * One training as a compact row (Figma Dashboard/TrainingRow, MAIR-1110): title and status pill, then
 * « Module x sur y · avant le <date> » (the date only when the training has one), the progress track in the
 * training module colour and its percentage.
 */
export const TrainingRow = ({ training, onSelect }: TrainingRowProps) => (
  <button type="button" disabled={!onSelect} data-training-status={training.status} className="dashboard-row dashboard-training-row" onClick={() => onSelect?.(training)}>
    <span className="dashboard-row-line">
      <Text weight="semibold" truncate>{training.title}</Text>
      <StatusBadge status={trainingStatusBadge[training.status]} size="s" dot />
    </span>
    <span className="dashboard-row-line dashboard-row-progress-line">
      <BodySmall as="span" tone="muted" className="dashboard-row-meta"><Icon icon={BookOpen} size="xs" />{trainingModuleLabel(training)}</BodySmall>
      <DashboardRowProgress value={training.progress} tone="training" />
    </span>
  </button>
);
