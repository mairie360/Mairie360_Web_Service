import { useSyncExternalStore } from 'react';

import { instanceToday } from './project-card-meta';

const subscribe = () => () => {};
const serverToday = () => null;

/**
 * MAIR-1423: the instance day (`YYYY-MM-DD`) for what depends on « today » (the « En retard » pills), or `null` while it
 * cannot be trusted: during the server render and the hydration pass, which must produce the same markup. The server's
 * day is not the browser's (another clock, a page rendered just before midnight, a test runner with a fixed date): a
 * pill rendered from the server's day made React discard the server HTML (error #418) and re-render the board, losing
 * the clicks made meanwhile (« … » menus of the cards). The browser's day is read right after hydration.
 */
export function useInstanceToday(): string | null {
  return useSyncExternalStore(subscribe, instanceToday, serverToday);
}
