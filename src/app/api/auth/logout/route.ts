import { createSessionLogoutHandler } from '@mairie360/lib-components/next';
import { sessionOwner } from '@/lib/session-owner';

/** Explicit sign-out of a section: the session ends through the single BFF, then the cookies are cleared. */
export const POST = createSessionLogoutHandler(sessionOwner);
