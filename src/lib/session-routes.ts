import type { NextRequest } from 'next/server';
import { configuredBffUrl, forwardToBff } from './bff-proxy';
import { validatedFrontHref } from './navigation';

/**
 * Session reads kept under their former `/api/...` addresses for the sections that call them: both are
 * operations of the single BFF's contract (`GET /me`, `GET /session/me`), forwarded like any other data path.
 */
export const sessionIdentity = (request: NextRequest) => forwardToBff(request, configuredBffUrl(), '/me');
export const sessionContext = (request: NextRequest) => forwardToBff(request, configuredBffUrl(), '/session/me');

export type BffSessionRead =
  | { ok: true; body: unknown; setCookies: string[] }
  | { ok: false; status: number };

/**
 * `GET /me` of the single BFF for a route that only hands the browser part of the session (the role, the
 * caller's id). The browser origin is checked here, then the read goes through the shared proxy (Bearer from
 * the `accessToken` cookie, refresh, timeout): no other peer is contacted.
 */
export async function readBffSession(request: NextRequest): Promise<BffSessionRead> {
  const front = validatedFrontHref(process.env.MAIRIE360_FRONT_URL);
  if (!front) return { ok: false, status: 503 };
  const origin = request.headers.get('origin');
  if (request.headers.get('sec-fetch-site') === 'cross-site' || (origin && origin !== new URL(front).origin)) {
    return { ok: false, status: 403 };
  }
  try {
    const response = await forwardToBff(request, configuredBffUrl(), '/me');
    if (response.status !== 200) {
      return { ok: false, status: response.status >= 400 && response.status < 600 ? response.status : 502 };
    }
    return { ok: true, body: await response.json(), setCookies: response.headers.getSetCookie() };
  } catch {
    return { ok: false, status: 502 };
  }
}

/** Uncached JSON answer of such a route, carrying the cookies the BFF rotated on a successful read. */
export function sessionAnswer(body: unknown, setCookies: string[] = []) {
  const headers = new Headers({ 'Cache-Control': 'no-store' });
  for (const cookie of setCookies) headers.append('Set-Cookie', cookie);
  return Response.json(body, { headers });
}
