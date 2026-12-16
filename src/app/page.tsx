import { createNonce } from '@mairie360/lib-components/shared';
import DashboardPage from '@/modules/dashboard/components/DashboardPage';
import { loadInitialDashboard } from '@/modules/dashboard/lib/server-dashboard';
import { loadFrameSession } from '@/lib/server-session';

export default async function Home() {
  const initialData = await loadInitialDashboard();
  // MAIR-1378 (artifact `erreur`): without a bootstrap the greeting keeps the first name of the session.
  const fallbackFirstName = initialData ? undefined : (await loadFrameSession()).user?.first_name;
  return <DashboardPage key={createNonce()} initialData={initialData} fallbackFirstName={fallbackFirstName} renderedAt={new Date().toISOString()} />;
}
