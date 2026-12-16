"use client";

import { frontUrl } from '@/lib/front-urls';
import { claimLoginNavigation, releaseLoginNavigation } from '@/lib/bff-client';
import { parseFrontUrl } from '@mairie360/lib-components/shared';
import { forgetLegacyStoredJwt } from '@/lib/legacy-jwt-storage';

const navigatingLocations = new WeakSet<Location>();
const recoveryLocations = new WeakSet<Location>();

export function isSessionRecoveryPending() {
  return typeof window !== 'undefined' && recoveryLocations.has(window.location);
}

/** A redirect to Login (or a session recovery) is already under way in this page. */
export function isLoginNavigationPending() {
  if (typeof window === 'undefined') return false;
  return navigatingLocations.has(window.location) || recoveryLocations.has(window.location);
}

/** A persistent data refusal returns to Login without revoking Login-owned cookies. */
export function navigateToLogin(options: { explicit?: boolean } = {}) {
  if (typeof window === 'undefined') return false;
  const location = window.location;
  if (!options.explicit && (navigatingLocations.has(location) || recoveryLocations.has(location))) return false;
  const destination = parseFrontUrl(frontUrl('LOGIN_FRONT_URL'));
  if (!destination) return false;
  const publicFront = parseFrontUrl(frontUrl('ELEARNING_FRONT_URL'));
  if (publicFront && publicFront.origin === location.origin) {
    publicFront.pathname = location.pathname;
    publicFront.search = location.search;
    destination.searchParams.set('redirect', publicFront.href);
  }
  navigatingLocations.add(location);
  // The shared client's 401 guard must not send the agent elsewhere either.
  claimLoginNavigation(location);
  try {
    forgetLegacyStoredJwt();
    location.assign(destination.href);
    if (options.explicit) recoveryLocations.delete(location);
    return true;
  } catch {
    navigatingLocations.delete(location);
    releaseLoginNavigation(location);
    return false;
  }
}

/** Only a confirmed Login owner receipt permits automatic navigation. */
export async function logout() {
  const location = typeof window === 'undefined' ? undefined : window.location;
  if (location) recoveryLocations.add(location);
  // The shared client's 401 guard is held for the whole sign-out: a shared read refused while the request is pending
  // must not open Login (with a `redirect`) over the destination the sign-out chooses.
  const heldShared = location ? claimLoginNavigation(location) : false;
  let singleSignOut: URL | undefined;
  // The sign-out always ends on Login, never on a retry. Once the route answers it has cleared both cookies, even
  // when the revocation failed; a request that never reached the front opens Login without clearing them.
  try {
    const response = await fetch('/api/auth/logout', {
      method: 'POST', cache: 'no-store', credentials: 'same-origin', redirect: 'manual',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' }, body: '{}',
    });
    const body: unknown = await response.json().catch(() => null);
    const url = body !== null && typeof body === 'object' && 'logout_url' in body && typeof body.logout_url === 'string'
      ? parseFrontUrl(body.logout_url) : undefined;
    if (url && url.protocol === 'https:' && !url.hash && /^\/realms\/[^/]+\/protocol\/openid-connect\/logout$/.test(url.pathname)) {
      singleSignOut = url;
    }
  } catch {
    // Unreachable front server: Login all the same.
  }
  forgetLegacyStoredJwt();
  if (singleSignOut && location) {
    navigatingLocations.add(location);
    location.assign(singleSignOut.href);
    recoveryLocations.delete(location);
    return;
  }
  if (!navigateToLogin({ explicit: true })) {
    if (location) recoveryLocations.add(location);
    if (location && heldShared) releaseLoginNavigation(location);
    throw new Error('Le retour à la connexion est indisponible.');
  }
}
