import { cookies } from 'next/headers';
import { NextRequest } from 'next/server';
import { createNonce, isExpiredJwt, publicOrigin } from '@mairie360/lib-components/shared';
import { communeName } from '@/lib/commune';
import { administrationSearch } from './administration-query';
import { BffRequestError, createUserClient, type requestBff } from './bff-client';
import { configuredBffUrl, forwardToBff } from '@/lib/bff-proxy';
import { parseAuthSession, type AuthSession } from './auth-session-model';
import { createAdministrationApi } from './administration-api';
import { administrationErrorMessage } from './administration-error';
import { readPageUrlState } from '@/lib/page-url-state';
import { usersQueryOf, usersUrlSchema } from './administration-query';
import type { InitialAdministration } from './administration-response';
import { ownSessionCookieNames, accessCookieHeader } from '@/lib/session-cookie-names';

function unavailable(error: string): InitialAdministration {
  const session: AuthSession = { user: { name: '', role: 'Guest' }, groups: [], roles: ['Guest'], role: 'Guest', isAdmin: false, loading: false, error };
  return { session, console: null };
}
/** Access-cookie-only render reads use the existing contract-gated proxy. No render writes cookies. */
export async function readInitialAdministration(search: string): Promise<InitialAdministration> {
  const origin = publicOrigin(process.env.MAIRIE360_FRONT_URL);
  if (!origin) return unavailable('Le service d’administration est temporairement indisponible. Réessayez.');
  const access = (await cookies()).get(ownSessionCookieNames().access)?.value;
  if (isExpiredJwt(access)) return unavailable('Votre session doit être renouvelée. Réessayez depuis cette page.');
  const request: typeof requestBff = async <T>(path: string, init: RequestInit = {}) => {
    const target = new URL(path, origin);
    if (target.origin !== origin || (init.method ?? 'GET') !== 'GET') throw new BffRequestError(503);
    const response = await forwardToBff(new NextRequest(target, { method: 'GET', headers: { Accept: 'application/json', Cookie: accessCookieHeader(access!) } }), configuredBffUrl(), target.pathname);
    if (!response.ok) throw new BffRequestError(response.status);
    return await response.json() as T;
  };
  const client = createUserClient(request);
  let session: AuthSession;
  try { session = parseAuthSession((await client.getMe()).data); }
  catch (error) { return unavailable(error instanceof BffRequestError && error.status === 401 ? 'Votre session doit être renouvelée. Réessayez depuis cette page.' : 'Les informations du profil sont indisponibles. Réessayez.'); }
  if (!session.isAdmin) return { session, console: null };
  const api = createAdministrationApi(client);
  const query = usersQueryOf(readPageUrlState(search, usersUrlSchema));
  // MAIR-1421: « N actifs » counts the active accounts of the same search as the « Utilisateurs » counter.
  const [users, roles, groups, active] = await Promise.allSettled([
    api.listUsers(query), api.listRoles(), api.listGroups(), api.listUsers({ search: query.search, status: 'active', pageSize: 1 }),
  ]);
  const failures = [roles, groups].filter((result): result is PromiseRejectedResult => result.status === 'rejected');
  return { session, console: {
    users: users.status === 'fulfilled' ? users.value : null,
    roles: roles.status === 'fulfilled' ? roles.value : null,
    groups: groups.status === 'fulfilled' ? groups.value : null,
    // The « N actifs » caption only: its failure leaves « — » and is not reported.
    activeUsers: active.status === 'fulfilled' ? active.value.total : null,
    usersError: users.status === 'rejected' ? administrationErrorMessage(users.reason) : null,
    error: failures.length ? [...new Set(failures.map(result => administrationErrorMessage(result.reason)))].join(' ') : null,
    authRequired: [...failures, ...(users.status === 'rejected' ? [users] : [])].some(result => result.reason instanceof BffRequestError && result.reason.status === 401),
  } };
}

/**
 * What a document render of `/administration` needs: the session and, for an administrator, the console, read with
 * the session cookie of the request. `refused` is set once the session is confirmed and is not an administrator's:
 * the page then goes back to the dashboard.
 */
export async function loadAdministrationRoute(searchParams: Record<string, string | string[] | undefined> | undefined) {
  const initialSearch = administrationSearch(searchParams ?? {});
  const initialState = await readInitialAdministration(initialSearch);
  const refused = !initialState.session.error && !initialState.session.isAdmin;
  return { initialState, initialSearch, commune: communeName(), key: createNonce(), refused };
}
