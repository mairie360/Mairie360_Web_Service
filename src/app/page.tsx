import { createNonce } from '@mairie360/lib-components/shared';
import DashboardPage from '@/modules/dashboard/components/DashboardPage';
import { loadInitialDashboard } from '@/modules/dashboard/lib/server-dashboard';

export default async function Home() {
  const initialData = await loadInitialDashboard();
  return <DashboardPage key={createNonce()} initialData={initialData} renderedAt={new Date().toISOString()} />;
}
