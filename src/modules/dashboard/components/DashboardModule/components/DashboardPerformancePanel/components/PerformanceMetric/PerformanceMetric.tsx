"use client";
import { Help, Icon, Metric, PanelTitle } from "@mairie360/lib-components/primitives";

import type { DashboardPerformanceMetric } from '@/modules/dashboard/components/dashboard-types';

const tones = {
  green: { disc: "bg-[var(--mairie-success-surface)] text-[var(--mairie-success-text)]", tone: "success" as const },
  blue: { disc: "bg-[var(--mairie-accent-surface)] text-[var(--mairie-accent)]", tone: "primary" as const },
  orange: { disc: "bg-[var(--mairie-warning-surface)] text-[var(--mairie-warning-text)]", tone: "warning" as const },
};

/** One performance indicator: icon disc, label, value and description. */
export const PerformanceMetric = ({ metric }: { metric: DashboardPerformanceMetric }) => {
  const tone = tones[metric.tone];
  return (
    <article className="text-center" data-tone={metric.tone}>
      <div className={`mx-auto flex size-16 items-center justify-center rounded-full ${tone.disc}`}>
        <Icon icon={metric.icon} size="xl" />
      </div>
      <PanelTitle className="mt-3">{metric.label}</PanelTitle>
      <Metric as="div" size="l" tone={tone.tone} className="mt-1">{metric.value}</Metric>
      <Help className="mt-1">{metric.description}</Help>
    </article>
  );
};
