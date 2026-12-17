"use client";

import { createContext, useContext, type ReactNode } from "react";
import { isFeatureEnabled, NO_FEATURE_FLAGS, type FeatureFlags } from "@/lib/feature-flags";

// Outside a provider every feature is disabled, like an instance without `FEATURE_FLAGS`.
const FeatureFlagsContext = createContext<FeatureFlags>(NO_FEATURE_FLAGS);

export interface FeatureFlagsProviderProps {
  /** The flags the root layout read on the server (`readFeatureFlags()`), never a `NEXT_PUBLIC_*` value. */
  flags: FeatureFlags;
  children: ReactNode;
}

/** Hands the flags of the instance, read once per request by the root layout, to every client component (MAIR-1463). */
export function FeatureFlagsProvider({ flags, children }: FeatureFlagsProviderProps) {
  return <FeatureFlagsContext.Provider value={flags}>{children}</FeatureFlagsContext.Provider>;
}

/** The flags of the instance; every flag disabled outside a provider. */
export const useFeatureFlags = (): FeatureFlags => useContext(FeatureFlagsContext);

/** Whether a feature is enabled on this instance: hide its buttons, menu entries and links when it is not. */
export const useFeature = (name: string): boolean => isFeatureEnabled(useFeatureFlags(), name);
