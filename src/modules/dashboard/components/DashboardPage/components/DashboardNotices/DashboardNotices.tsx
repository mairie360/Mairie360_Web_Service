"use client";
import { Caption, ErrorAlert, RetryButton, WarningAlert } from "@mairie360/lib-components/primitives";

import type { DashboardReadOutcome } from '../../use-dashboard-data';
import { useDashboardRecovery } from '../../use-dashboard-recovery';

export interface DashboardNoticesProps {
  /** A read failed: the front's own wording only (a service message never reaches the agent, MAIR-915). */
  error: string;
  logoutError: string;
  loading: boolean;
  /** At least one BFF source answered unavailable. */
  hasUnavailableSource: boolean;
  /** Sources that did not answer, named in the banner description (MAIR-1255). */
  unavailableSources?: readonly UnavailableSource[];
  /** Events received with an unreadable date or time. */
  unusableEventCount: number;
  /** The last confirmed cards are still displayed under the error. */
  hasData: boolean;
  onReload: () => Promise<DashboardReadOutcome | null> | void;
}

/** Fixed texts of the alerts (Figma F1/F2/F3/F6): no service message, no HTTP status reaches the agent. */
export const NOTICE_TEXTS = {
  unavailableSource: "Certaines données sont temporairement indisponibles.",
  readFailed: "Le tableau de bord est temporairement indisponible.",
  logoutFailed: "La déconnexion est temporairement indisponible.",
  unusableEvents: "Certains événements reçus ont une date ou une heure illisible et ne sont pas affichés.",
} as const;

/** Second sentence of the sign-out banner (artifact). */
export const LOGOUT_RETRY_HINT = "Réessayez dans quelques instants.";

/**
 * Label of the page-level recovery action, or `undefined` when the page offers none (MAIR-1378, artifact): an
 * unavailable source is retried from its own tile and a first read that failed from the page card, so only a read
 * that failed under confirmed cards and unreadable event dates keep an action here.
 */
export const reloadLabel = ({ error, unusableEventCount, hasData = true }: Pick<DashboardNoticesProps, "error" | "unusableEventCount"> & { hasData?: boolean }) =>
  error ? (hasData ? "Réessayer le chargement" : undefined) : unusableEventCount > 0 ? "Actualiser les dates illisibles" : undefined;

export type UnavailableSource = "projects" | "tasks" | "calendar";
const unavailableLabels: Record<UnavailableSource, string> = { projects: "les projets récents", tasks: "les tâches en attente", calendar: "les événements à venir" };

/** « Les événements à venir ne peuvent pas être affichés pour le moment. » (artifact banner, MAIR-1255). */
export const unavailableSourcesText = (sources: readonly UnavailableSource[] = []) => {
  const labels = sources.map((source) => unavailableLabels[source]);
  if (labels.length === 0) return undefined;
  const list = labels.length === 1 ? labels[0] : `${labels.slice(0, -1).join(", ")} et ${labels[labels.length - 1]}`;
  // « tâches » alone is feminine; any list with projects or events agrees in the masculine.
  const agreement = sources.every((source) => source === "tasks") ? "affichées" : "affichés";
  return `${list.charAt(0).toUpperCase()}${list.slice(1)} ne peuvent pas être ${agreement} pour le moment.`;
};

/** The one-line banner of the artifact (`.db-alerts .alert`): small text, 8 × 12 px padding, title and text on one line. */
const NOTICE_STYLE = { padding: "8px 12px", alignItems: "center" } as const;

/**
 * The banners under the welcome header on the lib Alert (not dismissible, MAIR-915, MAIR-1378): one line each, the
 * title followed by its explanation. Errors are `alert`, warnings `status` (lib roles). The first read that failed is
 * the page card's (DashboardFailure), not a banner.
 */
export const DashboardNotices = ({ error, logoutError, loading, hasUnavailableSource, unavailableSources, unusableEventCount, hasData, onReload }: DashboardNoticesProps) => {
  const recover = useDashboardRecovery(onReload, hasData);
  const label = reloadLabel({ error, unusableEventCount, hasData });
  const readFailed = Boolean(error) && hasData;
  return (
    <div className="dashboard-notices">
      {logoutError && <ErrorAlert size="s" title={NOTICE_TEXTS.logoutFailed} description={LOGOUT_RETRY_HINT} className="dashboard-notice" style={NOTICE_STYLE} />}
      {readFailed && <ErrorAlert size="s" title={NOTICE_TEXTS.readFailed} description={error !== NOTICE_TEXTS.readFailed ? error : undefined} className="dashboard-notice" style={NOTICE_STYLE} />}
      {hasUnavailableSource && <WarningAlert size="s" title={NOTICE_TEXTS.unavailableSource} description={unavailableSourcesText(unavailableSources)} className="dashboard-notice" style={NOTICE_STYLE} />}
      {unusableEventCount > 0 && <WarningAlert size="s" title={NOTICE_TEXTS.unusableEvents} className="dashboard-notice" style={NOTICE_STYLE} />}
      {label && (
        <div className="flex flex-wrap items-center gap-3">
          <RetryButton label={label} variant="outline" size="s" loading={loading} onClick={() => void recover()} />
          {loading && <Caption role="status" tone="default">Actualisation du tableau de bord…</Caption>}
          {readFailed && <Caption>Les dernières données reçues restent affichées.</Caption>}
        </div>
      )}
    </div>
  );
};
