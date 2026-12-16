/**
 * Keys under which the former fronts kept a copy of the session JWT in `localStorage`. The session now lives only in
 * HttpOnly cookies that scripts cannot read; a token left in storage would stay readable by any script of the origin
 * long after the agent signed out, so the shell wipes these keys once when it starts.
 */
export const LEGACY_JWT_STORAGE_KEYS = ['mairie360.auth.jwt', 'mairie360.projects.jwt'] as const;

/** Removes the session JWT copies the former fronts left in `localStorage`. Never throws. */
export function forgetLegacyStoredJwt(): void {
  if (typeof window === 'undefined') return;
  try {
    for (const key of LEGACY_JWT_STORAGE_KEYS) window.localStorage.removeItem(key);
  } catch {
    // Storage can be denied (privacy mode, sandboxed frame): there is then nothing to wipe.
  }
}
