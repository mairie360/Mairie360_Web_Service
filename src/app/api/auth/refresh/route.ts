import { createSessionRefreshHandler } from '@mairie360/lib-components/next';
import { sessionOwner } from '@/lib/session-owner';

/** Renews the session through the single BFF and sets the rotated cookies. */
export const POST = createSessionRefreshHandler(sessionOwner);
