"use client";
import { MetricCard } from "@mairie360/lib-components/primitives";

import type { AdministrationTabId, ConsoleMetric } from '../ConsoleTabs';

/** The three counters on the lib MetricCard (size m), each opening its tab. */
export const ConsoleMetrics = ({ metrics, activeTab, locked, onOpen }: { metrics: ConsoleMetric[]; activeTab: AdministrationTabId; locked: boolean; onOpen: (tab: AdministrationTabId) => void }) => (
  <div className="grid gap-4 sm:grid-cols-3">
    {metrics.map((metric) => (
      // The lib clickable card (a toggle button, `aria-pressed`) is named by its own visible text, so the name contains
      // the visible label (RGAA 11.9): an `aria-label` on a wrapping button never matched the text axe reads.
      <MetricCard key={metric.tab} labelCase="normal" label={metric.label} value={metric.value} icon={metric.icon} size="m"
        trend={metric.trend ?? "none"} trendLabel={metric.caption} active={activeTab === metric.tab} aria-disabled={locked || undefined}
        onClick={() => { if (!locked) onOpen(metric.tab); }} />
    ))}
  </div>
);
