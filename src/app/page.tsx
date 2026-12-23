import { createNonce } from '@mairie360/lib-components/shared';
import { cookies } from 'next/headers';
import DashboardPage from '@/modules/dashboard/components/DashboardPage';
import { loadInitialDashboard } from '@/modules/dashboard/lib/server-dashboard';
import { loadFrameSession } from '@/lib/server-session';
import { ownSessionCookieNames } from '@/lib/session-cookie-names';
import { verifiedAgentId } from '@/lib/verified-role';

export default async function Home() {
  const initialData = await loadInitialDashboard();
  // MAIR-1378 (artifact `erreur`): without a bootstrap the greeting keeps the first name of the session.
  const fallbackFirstName = initialData ? undefined : (await loadFrameSession()).user?.first_name;
  // MAIR-1513: tells the tasks of the agent from those of others, which name their assignee.
  const agentId = await verifiedAgentId((await cookies()).get(ownSessionCookieNames().access)?.value);
  return <DashboardPage key={createNonce()} initialData={initialData} agentId={agentId} fallbackFirstName={fallbackFirstName} renderedAt={new Date().toISOString()} />;
}
