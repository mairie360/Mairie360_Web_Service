import axios, { type AxiosAdapter } from 'axios';
import { cookies } from 'next/headers';
import { NextRequest } from 'next/server';
import { getBffMairie360 } from '@mairie360/bff-mairie360-openapi/endpoints/bffMairie360';
import { isExpiredJwt, publicOrigin } from '@mairie360/lib-components/shared';
import { proxyBffRequest } from '@/lib/bff-proxy';
import { parseCalendarBootstrapReceipt, CALENDAR_INITIAL_UNAVAILABLE, type InitialCalendarPage } from './calendar-bootstrap-receipt';
import { serverCalendarQuery, type CalendarPageQuery } from '@/modules/calendar/page/page-query';
import { formatDateForQuery, getCalendarReadRange } from '@/modules/calendar/page/date-utils';
import { ownSessionCookieNames, accessCookieHeader } from '@/lib/session-cookie-names';

export async function loadInitialCalendarPage(accessToken: string | undefined, query: CalendarPageQuery): Promise<InitialCalendarPage> {
  const unavailable = { status: 'unavailable' as const, message: CALENDAR_INITIAL_UNAVAILABLE };
  const origin = publicOrigin(process.env.MAIRIE360_FRONT_URL);
  if (!origin || isExpiredJwt(accessToken)) return unavailable;
  const adapter: AxiosAdapter = async config => {
    const target = new URL(axios.getUri(config), origin);
    if (config.method?.toUpperCase() !== 'GET' || target.origin !== origin) throw new Error(CALENDAR_INITIAL_UNAVAILABLE);
    const request = new NextRequest(target, { method: 'GET', headers: { Accept: 'application/json', Cookie: accessCookieHeader(accessToken!) } });
    const response = await proxyBffRequest(request, { params: Promise.resolve({ path: target.pathname.split('/').filter(Boolean).map(decodeURIComponent) }) });
    if (!response.ok) { await response.body?.cancel(); throw new Error(CALENDAR_INITIAL_UNAVAILABLE); }
    return { data: await response.json(), status: response.status, statusText: response.statusText, headers: {}, config };
  };
  try {
    const api = getBffMairie360(axios.create({ adapter }));
    // MAIR-1380: the month grid of the date whatever the view, like the browser reads (getCalendarReadRange).
    const range = getCalendarReadRange(query.date);
    const { data } = await api.getCalendarBootstrap({ from: formatDateForQuery(range.from), to: formatDateForQuery(range.to) });
    return { status: 'confirmed', query, data: parseCalendarBootstrapReceipt(data) };
  } catch { return unavailable; }
}

/** The first period of the calendar for a document render of `/calendrier`, read with the session cookie of the request. */
export async function loadCalendarRoute(searchParams: Record<string, string | string[] | undefined> | undefined) {
  return loadInitialCalendarPage((await cookies()).get(ownSessionCookieNames().access)?.value, serverCalendarQuery(searchParams ?? {}));
}
