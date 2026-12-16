"use client";
import { MetricCard } from "@mairie360/lib-components/primitives";

import type { AdministrationTabId, ConsoleMetric } from '../ConsoleTabs';

/**
 * The three counters on the lib MetricCard, each opening its tab. MAIR-1383: size l (the artifact's 28 px figure),
 * and no card stands out for the current tab (the tabs below already show it): plain buttons, not toggles.
 */
export const ConsoleMetrics = ({ metrics, locked, onOpen }: { metrics: ConsoleMetric[]; locked: boolean; onOpen: (tab: AdministrationTabId) => void }) => (
  <div className="grid gap-4 sm:grid-cols-3">
    {metrics.map((metric) => (
      // The lib clickable card is named by its own visible text, so the name contains the visible label
      // (RGAA 11.9): an `aria-label` on a wrapping button never matched the text axe reads.
      <MetricCard key={metric.tab} labelCase="normal" label={metric.label} value={metric.value} icon={metric.icon} size="l"
        trend={metric.trend ?? "none"} trendLabel={metric.caption} aria-disabled={locked || undefined}
        onClick={() => { if (!locked) onOpen(metric.tab); }} />
    ))}
  </div>
);
