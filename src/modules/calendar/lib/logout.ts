import { frontUrl } from '@/lib/front-urls';
import { claimLoginNavigation, releaseLoginNavigation } from '@/lib/bff-client';
import { parseFrontUrl } from '@mairie360/lib-components/shared';

function clearAuthStorage() {
  if (typeof window === 'undefined') return;
  try {
    for (const key of ['mairie360.auth.jwt','mairie360.projects.jwt']) window.localStorage.removeItem(key);
  } catch { /* Storage can be unavailable without changing cookie ownership. */ }
}

const navigatingLocations = new WeakSet<Location>();
const logoutFlights = new WeakMap<Location, Promise<void>>();
const recoveryLocations = new WeakSet<Location>();

export function isSessionRecoveryPending() {
  return typeof window !== 'undefined' && recoveryLocations.has(window.location);
}

/** A rejected renewal returns to Login without revoking or replaying a write. */
export function navigateToLogin(options: { explicit?: boolean } = {}) {
  if (typeof window === 'undefined') return false;
  if (!options.explicit && isSessionRecoveryPending()) return false;
  if (navigatingLocations.has(window.location)) return true;
  const login = parseFrontUrl(frontUrl('LOGIN_FRONT_URL'));
  if (!login) return false;
  const own = parseFrontUrl(frontUrl('CALENDAR_FRONT_URL'));
  const current = parseFrontUrl(window.location.href);
  if (own && current?.origin === own.origin) login.searchParams.set('redirect', current.href);
  navigatingLocations.add(window.location);
  // The shared client's 401 guard must not send the agent elsewhere either.
  claimLoginNavigation(window.location);
  clearAuthStorage();
  window.location.assign(login.href);
  if (options.explicit) recoveryLocations.delete(window.location);
  return true;
}

/** Cookies are expired by Login only after its revocation response is received. */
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
    clearAuthStorage();
    recoveryLocations.delete(location);
    // A late 401 of a background read must not send the agent to Login a second time.
    navigatingLocations.add(location);
    location.assign(destination.href);
  })();
  logoutFlights.set(location, pending);
  try { await pending; } finally { logoutFlights.delete(location); }
}
