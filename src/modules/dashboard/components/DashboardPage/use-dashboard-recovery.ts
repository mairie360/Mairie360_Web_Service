"use client";
import { useCallback } from "react";
import { useToast } from "@mairie360/lib-components/primitives";

import type { DashboardReadOutcome } from './use-dashboard-data';
import { reloadToast } from './reload-toast';

/**
 * One explicit recovery of the dashboard (MAIR-915, MAIR-1378): reads the bootstrap again, then announces the result
 * with a toast, whichever « Réessayer » started it (the page card, a tile, a notice). `hadData`: confirmed cards were
 * shown before the read. Must be called under the page's ToastProvider.
 */
export function useDashboardRecovery(onReload: () => Promise<DashboardReadOutcome | null> | void, hadData: boolean) {
  const toast = useToast();
  return useCallback(async () => {
    const outcome = await onReload();
    const result = reloadToast(outcome ?? null, hadData);
    if (!result) return;
    const options = { title: result.title, duration: 5000, showProgress: true };
    if (result.tone === "success") toast.success(result.message, options);
    else toast.error(result.message, options);
  }, [onReload, hadData, toast]);
}
