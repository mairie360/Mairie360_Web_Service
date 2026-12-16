import { frontUrl } from '@/lib/front-urls';
import { claimLoginNavigation, releaseLoginNavigation } from '@/lib/bff-client';
import { parseFrontUrl } from '@/lib/front-url';
import { forgetLegacyStoredJwt } from '@/lib/legacy-jwt-storage';

const navigatingLocations = new WeakSet<Location>();
const recoveryLocations = new WeakSet<Location>();
const logoutFlights = new WeakMap<Location, Promise<void>>();

/** A rejected renewal returns to Login without revoking or replaying a write. */
export function navigateToLogin() {
  if (typeof window === 'undefined' || navigatingLocations.has(window.location) || recoveryLocations.has(window.location)) return;
  const login = parseFrontUrl(frontUrl('LOGIN_FRONT_URL'));
  if (!login) return;
  const own = parseFrontUrl(frontUrl('PROJECT_FRONT_URL'));
  const current = parseFrontUrl(window.location.href);
  if (own && current?.origin === own.origin) login.searchParams.set('redirect', current.href);
  navigatingLocations.add(window.location);
  // The shared client's 401 guard must not send the agent elsewhere either.
  claimLoginNavigation(window.location);
  forgetLegacyStoredJwt();
  window.location.assign(login.href);
}

/** Return only on an explicit choice after an unconfirmed logout. */
export function returnToLogin() {
  if (typeof window === 'undefined') return;
  recoveryLocations.delete(window.location);
  navigatingLocations.delete(window.location);
  releaseLoginNavigation(window.location);
  navigateToLogin();
}

/** Explicit logout: the route clears the session cookies, then the agent goes back to Login. */
export async function logoutAndReload() {
  if (typeof window === 'undefined') return;
  const location = window.location;
  const running = logoutFlights.get(location);
  if (running) return running;
  recoveryLocations.add(location);
  // The shared client's 401 guard is held for the whole sign-out: a shared read refused while the request is pending
  // must not open Login (with a `redirect`) over the destination the sign-out chooses.
  const heldShared = claimLoginNavigation(location);
  const pending = (async () => {
    // The sign-out always ends on Login, never on a retry. Once the route answers it has cleared both cookies, even
    // when the revocation failed; a request that never reached the front opens Login without clearing them.
    let receipt: unknown = null;
    try {
      const response = await fetch('/api/auth/logout', {
        method: 'POST', credentials: 'same-origin', cache: 'no-store',
        headers: { 'Content-Type': 'application/json' }, body: '{}',
      });
      receipt = await response.json().catch(() => null);
    } catch {
      // Unreachable front server: Login all the same.
    }
    let destination = parseFrontUrl(frontUrl('LOGIN_FRONT_URL'));
    const singleSignOut = receipt !== null && typeof receipt === 'object' && 'logout_url' in receipt && typeof receipt.logout_url === 'string'
      ? parseFrontUrl(receipt.logout_url) : undefined;
    if (singleSignOut && singleSignOut.protocol === 'https:' && !singleSignOut.hash &&
      /^\/realms\/[^/]+\/protocol\/openid-connect\/logout$/.test(singleSignOut.pathname)) destination = singleSignOut;
    if (!destination) {
      if (heldShared) releaseLoginNavigation(location);
      throw new Error('La connexion partagée n’est pas configurée.');
    }
    forgetLegacyStoredJwt();
    location.assign(destination.href);
  })();
  logoutFlights.set(location, pending);
  try { await pending; } finally { logoutFlights.delete(location); }
}
