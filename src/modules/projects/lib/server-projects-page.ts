import axios, { type AxiosAdapter } from 'axios';
import { cookies } from 'next/headers';
import { NextRequest } from 'next/server';
import { getBffMairie360 } from '@mairie360/bff-mairie360-openapi/endpoints/bffMairie360';
import { isExpiredJwt, publicOrigin } from '@mairie360/lib-components/shared';
import { proxyBffRequest } from '@/lib/bff-proxy';
import { parseProjectsPageReceipt, PROJECT_INITIAL_UNAVAILABLE, type InitialProjectsPage } from './project-page-receipt';
import { readPageUrlState } from '@/lib/page-url-state';
import { projectPageQuery, projectUrlSchema, searchFromPageParams, type ProjectPageUrlState } from './project-page-query';
import { ownSessionCookieNames, accessCookieHeader } from '@/lib/session-cookie-names';

/** Request-local SDK transport; the existing proxy owns published paths and session handling. */
export async function loadInitialProjectsPage(accessToken: string | undefined, query: ProjectPageUrlState): Promise<InitialProjectsPage> {
  const unavailable = { status: 'unavailable' as const, message: PROJECT_INITIAL_UNAVAILABLE };
  const origin = publicOrigin(process.env.MAIRIE360_FRONT_URL);
  if (!origin || isExpiredJwt(accessToken)) return unavailable;
  const adapter: AxiosAdapter = async config => {
    const target = new URL(axios.getUri(config), origin);
    if (config.method?.toUpperCase() !== 'GET' || target.origin !== origin) throw new Error(PROJECT_INITIAL_UNAVAILABLE);
    // Only accessToken is available to a document render. Never forward refresh cookies or browser headers.
    const request = new NextRequest(target, { method: 'GET', headers: { Accept: 'application/json', Cookie: accessCookieHeader(accessToken!) } });
    const response = await proxyBffRequest(request, { params: Promise.resolve({ path: target.pathname.split('/').filter(Boolean).map(decodeURIComponent) }) });
    if (!response.ok) { await response.body?.cancel(); throw new Error(PROJECT_INITIAL_UNAVAILABLE); }
    return { data: await response.json(), status: response.status, statusText: response.statusText, headers: {}, config };
  };
  try {
    const api = getBffMairie360(axios.create({ adapter }));
    const { data } = await api.getProjectsPage(projectPageQuery(query));
    return { status: 'confirmed', query, data: parseProjectsPageReceipt(data, Number(query.page)) };
  } catch { return unavailable; }
}

/** The first page of projects for a document render of `/projets`, read with the session cookie of the request. */
export async function loadProjectsRoute(searchParams: Record<string, string | string[] | undefined> | undefined) {
  const query = readPageUrlState(searchFromPageParams(searchParams ?? {}), projectUrlSchema);
  return loadInitialProjectsPage((await cookies()).get(ownSessionCookieNames().access)?.value, query);
}
