import { useSyncExternalStore } from 'react';

/** Under this width the list and the thread take turns on screen (see messages.css). */
const NARROW = '(max-width: 1023px)';

function subscribe(onChange: () => void) {
  const query = window.matchMedia?.(NARROW);
  query?.addEventListener?.('change', onChange);
  return () => query?.removeEventListener?.('change', onChange);
}

/** False on the server and during hydration. */
export const useNarrowScreen = () => useSyncExternalStore(subscribe, () => window.matchMedia?.(NARROW)?.matches ?? false, () => false);
