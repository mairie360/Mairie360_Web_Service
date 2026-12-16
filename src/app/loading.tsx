import { DashboardPageLoading } from '@/modules/dashboard/components/DashboardPage';

/**
 * While the server reads the bootstrap (MAIR-1378, artifact `chargement`): the dashboard itself, welcome header and the
 * four tiles with their skeleton rows, not a generic page.
 */
export default function Loading() {
  return <DashboardPageLoading renderedAt={new Date().toISOString()} />;
}
