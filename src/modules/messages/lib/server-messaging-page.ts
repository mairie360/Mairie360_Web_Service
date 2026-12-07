import axios, { type AxiosAdapter } from 'axios';
import { cookies } from 'next/headers';
import { NextRequest } from 'next/server';
import { getBffMairie360 } from '@mairie360/bff-mairie360-openapi/endpoints/bffMairie360';
import { isExpiredJwt, publicOrigin } from '@mairie360/lib-components/shared';
import { proxyBffRequest } from '@/lib/bff-proxy';
import { serverMessagingSelection } from './messaging-page-query';
import { parseMessagingBootstrapReceipt, parseMessagingThreadReceipt, MESSAGES_INITIAL_UNAVAILABLE, type InitialMessagingPage } from './messaging-bootstrap-receipt';
import { ownSessionCookieNames, accessCookieHeader } from '@/lib/session-cookie-names';

export async function loadInitialMessagingPage(accessToken: string | undefined, requested: string): Promise<InitialMessagingPage> {
  const unavailable = { status: 'unavailable' as const, message: MESSAGES_INITIAL_UNAVAILABLE };
  const origin = publicOrigin(process.env.MAIRIE360_FRONT_URL);
  if (!origin || isExpiredJwt(accessToken)) return unavailable;
  const adapter: AxiosAdapter = async config => {
    const target = new URL(axios.getUri(config), origin);
    if (config.method?.toUpperCase() !== 'GET' || target.origin !== origin) throw new Error(MESSAGES_INITIAL_UNAVAILABLE);
    const request = new NextRequest(target, { method: 'GET', headers: { Accept: 'application/json', Cookie: accessCookieHeader(accessToken!) } });
    const response = await proxyBffRequest(request, { params: Promise.resolve({ path: target.pathname.split('/').filter(Boolean).map(decodeURIComponent) }) });
    if (!response.ok) { await response.body?.cancel(); throw new Error(MESSAGES_INITIAL_UNAVAILABLE); }
    return { data: await response.json(), status: response.status, statusText: response.statusText, headers: {}, config };
  };
  try {
    const api = getBffMairie360(axios.create({ adapter }));
    const data = parseMessagingBootstrapReceipt((await api.getMessagingBootstrap()).data);
    const thread = requested ? parseMessagingThreadReceipt((await api.getConversationsConversationIdMessages(encodeURIComponent(requested))).data, requested) : undefined;
    return { status: 'confirmed', data, requested, ...(thread ? { thread } : {}) };
  } catch { return unavailable; }
}

/** The conversations and the requested thread for a document render of `/messagerie`, read with the session cookie of the request. */
export async function loadMessagesRoute(searchParams: Record<string, string | string[] | undefined> | undefined) {
  return loadInitialMessagingPage((await cookies()).get(ownSessionCookieNames().access)?.value, serverMessagingSelection(searchParams ?? {}));
}
