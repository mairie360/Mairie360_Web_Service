import 'server-only';
import { createServerBffClient } from '@/lib/server-bff';
import { selectDashboardBootstrap } from './dashboard-bootstrap';

/** One no-store generated read through the existing contract-gated proxy. */
export async function loadInitialDashboard() {
  try {
    const bffMairie360 = await createServerBffClient();
    if (!bffMairie360) return null;
    const { data } = await bffMairie360.getDashboardBootstrap();
    return selectDashboardBootstrap(data);
  } catch {
    return null;
  }
}
