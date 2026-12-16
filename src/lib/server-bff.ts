import 'server-only';
import { cookies } from 'next/headers';
import { NextRequest } from 'next/server';
import { isExpiredJwt, publicOrigin } from '@mairie360/lib-components/shared';
import { createBffClient, type requestBff } from './bff-client';
import { configuredBffUrl, forwardToBff } from './bff-proxy';
import { ownSessionCookieNames, accessCookieHeader } from '@/lib/session-cookie-names';

/**
 * The generated client for server rendering: no-store GET reads only, through the same contract-gated
 * proxy as the browser, with the `accessToken` cookie of the request. `null` when the front or the BFF is
 * not configured, or when the session is missing or known to be expired: the browser then reads on its own,
 * where the refresh cookie is available. Server rendering sets no cookie.
 */
export async function createServerBffClient() {
  const origin = publicOrigin(process.env.MAIRIE360_FRONT_URL);
  if (!origin || !configuredBffUrl()) return null;
  const access = (await cookies()).get(ownSessionCookieNames().access)?.value;
  if (!access || isExpiredJwt(access)) return null;
  const transport: typeof requestBff = async <T>(path: string, init: RequestInit = {}) => {
    const target = new URL(path, origin);
    if (target.origin !== origin || (init.method ?? 'GET') !== 'GET') throw new Error('Read unavailable');
    const request = new NextRequest(target, { method: 'GET', cache: 'no-store',
      headers: { Accept: 'application/json', Cookie: accessCookieHeader(access) } });
    const response = await forwardToBff(request, configuredBffUrl(), target.pathname);
    if (!response.ok) throw new Error('Read unavailable');
    return await response.json() as T;
  };
  return createBffClient(transport);
}
