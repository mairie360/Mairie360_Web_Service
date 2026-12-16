"use client";
import { ProgressMeter, Text } from "@mairie360/lib-components/primitives";

export type DashboardRowProgressTone = "accent" | "training";

export interface DashboardRowProgressProps {
  /** 0–100; values outside are clamped. */
  value: number;
  /** `accent` for the projects (dark green of the charte), `training` for the e-learning module colour. */
  tone?: DashboardRowProgressTone;
}

/** The percentage shown next to a track: rounded and clamped like the lib meter does it. */
export const progressPercent = (value: number) => Math.round(Math.min(100, Math.max(0, Number.isFinite(value) ? value : 0)));

/**
 * Progress of a project or training row (artifact `.db-row .bar`, MAIR-1378): an 8 px track over the rest of the line
 * and the percentage on its right (14 px, medium, muted). The lib meter keeps its « Progression » label for screen
 * readers only (aria-labelledby); the percentage is drawn by the row.
 */
export const DashboardRowProgress = ({ value, tone = "accent" }: DashboardRowProgressProps) => (
  <span className={`dashboard-row-progress dashboard-row-progress-${tone}${tone === "training" ? " dashboard-training-progress" : ""}`}>
    <ProgressMeter label="Progression" value={value} size="m" showValue={false} tone={tone === "training" ? "module-training" : "primary"} className="dashboard-row-meter" />
    <Text as="span" size="s" weight="medium" tone="muted" className="dashboard-row-percent">{progressPercent(value)} %</Text>
  </span>
);
