import { useSyncExternalStore } from 'react';
import { civilDateInZone } from '@mairie360/lib-components/shared';

const subscribe = () => () => {};
const browserToday = () => civilDateInZone(new Date());
const serverToday = () => null;

/**
 * MAIR-1423, MAIR-1471: the instance day (`YYYY-MM-DD`) for what depends on « today » (the « En retard » pills, the
 * « Aujourd’hui » / « Hier » / « Demain » labels), or `null` while it cannot be trusted: during the server render and
 * the hydration pass, which must produce the same markup. The server's day is not the browser's (another clock, a page
 * rendered just before midnight, a test runner with a fixed date): a label rendered from the server's day made React
 * discard the server HTML (error #418) and re-render the section, losing the clicks made meanwhile. The browser's day
 * is read right after hydration.
 */
export function useInstanceToday(): string | null {
  return useSyncExternalStore(subscribe, browserToday, serverToday);
}
