"use client";

import type { ReactNode } from "react";
import { useFeature } from "@/components/FeatureFlagsProvider";

export interface FeatureProps {
  /** Flag of the feature, as declared in Deploiment's `features.yaml` (lowercase kebab-case). */
  name: string;
  /** What the feature shows: rendered only when the feature is enabled. */
  children: ReactNode;
  /** Optional replacement while the feature is disabled; nothing by default. */
  fallback?: ReactNode;
}

/**
 * Renders a button, a menu entry or a block of a feature only when its flag is enabled (MAIR-1463). A disabled
 * feature leaves nothing in the DOM (no hidden element, no empty wrapper): wrap the whole list item or region,
 * not only its content, so that no empty `li` or landmark is left behind.
 */
export function Feature({ name, children, fallback = null }: FeatureProps) {
  return <>{useFeature(name) ? children : fallback}</>;
}
