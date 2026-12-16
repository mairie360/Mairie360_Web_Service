/**
 * The page before any confirmed data (Figma F1, MAIR-899, artifact `chargement`): the welcome header and the four
 * tiles are drawn at once with their skeleton rows, so this status line is only read by screen readers.
 */
export const DashboardLoading = () => <p role="status" className="sr-only">Chargement du tableau de bord…</p>;
