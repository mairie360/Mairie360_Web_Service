import type { SessionServerConfig } from '@mairie360/lib-components/next';
import { configuredBffUrl } from './bff-proxy';
import { trustedClientIpHeaders } from './trusted-client-ip';

/**
 * This front owns the session cookies: it renews and ends the session through the single BFF, which relays the
 * authentication API (`POST /auth/refresh`, `POST /auth/logout`). Login only opens the session.
 */
export const sessionOwner: SessionServerConfig = {
  sessionBffUrl: () => configuredBffUrl(),
  cookieOptions: () => ({
    secure: process.env.NODE_ENV === 'production',
    domain: process.env.COOKIE_DOMAIN?.trim() || undefined,
  }),
  allowedOrigins: () => [process.env.MAIRIE360_FRONT_URL].filter((value): value is string => Boolean(value?.trim())),
  // The authentication API limits renewals per client address: without the ingress's address every agent shares one.
  trustedHeaders: trustedClientIpHeaders,
};

/** The resume page renews like the proxy; Login is only the sign-in page of a lost session. */
export const sessionResume = {
  loginUrl: () => process.env.LOGIN_FRONT_URL?.trim() ?? '',
  frontUrl: () => process.env.MAIRIE360_FRONT_URL?.trim() ?? '',
  session: sessionOwner,
};
