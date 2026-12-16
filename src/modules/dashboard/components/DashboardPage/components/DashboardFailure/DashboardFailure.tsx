"use client";
import { DataState, RetryButton } from "@mairie360/lib-components/primitives";

import type { DashboardReadOutcome } from '../../use-dashboard-data';
import { READ_FAILED_MESSAGE } from '../../use-dashboard-data';
import { useDashboardRecovery } from '../../use-dashboard-recovery';

/** Texts of the page card (artifact `erreur`, MAIR-1378). */
export const FAILURE_TEXTS = {
  title: READ_FAILED_MESSAGE,
  description: "Le service n’a pas répondu. Vos projets, tâches, événements et formations s’afficheront dès qu’il répondra.",
} as const;

export interface DashboardFailureProps {
  /** The front's own wording of the failed read (READ_FAILED_MESSAGE, or the incoherent-data one). */
  error: string;
  /** A read is in flight: « Réessayer » shows its spinner and is disabled. */
  loading: boolean;
  onReload: () => Promise<DashboardReadOutcome | null> | void;
}

/**
 * The first read failed and no confirmed data exists (MAIR-915, MAIR-1378): one card in place of the four tiles, under
 * the welcome header, with the error state of the lib and a solid « Réessayer ». It is announced as an alert; the
 * service message never reaches the agent. Incoherent data keep their own explanation.
 */
export const DashboardFailure = ({ error, loading, onReload }: DashboardFailureProps) => {
  const recover = useDashboardRecovery(onReload, false);
  return (
    <section aria-label="Tableau de bord" className="dashboard-failure">
      <DataState
        state="error"
        size="m"
        titleAs="h2"
        role="alert"
        title={FAILURE_TEXTS.title}
        description={error && error !== READ_FAILED_MESSAGE ? error : FAILURE_TEXTS.description}
        action={<RetryButton size="s" loading={loading} onClick={() => void recover()} />}
      />
    </section>
  );
};
