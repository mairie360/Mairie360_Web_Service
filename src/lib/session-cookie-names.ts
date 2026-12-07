import { sessionCookieNames } from '@mairie360/lib-components/shared';

/**
 * Names of the session cookies this front owns. They are host-only: on HTTPS (production) they carry the `__Host-` /
 * `__Secure-` prefixes, so a neighbouring sub-domain of the instance can neither read nor plant them; plain HTTP
 * (development, tests) keeps the plain names.
 */
export function ownSessionCookieNames(): { access: string; refresh: string } {
  return sessionCookieNames(process.env.NODE_ENV === 'production');
}

/** The access token of this front's session, as a request to the BFF carries it in its `Cookie` header. */
export function accessCookieHeader(token: string): string {
  return `${ownSessionCookieNames().access}=${encodeURIComponent(token)}`;
}
