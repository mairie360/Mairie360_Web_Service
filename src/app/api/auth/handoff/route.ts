import { createSessionHandoffHandler } from '@mairie360/lib-components/next';
import { sessionResume } from '@/lib/session-owner';

/**
 * `GET /api/auth/handoff?code=…&next=…`: Login sends the browser here after a sign-in with a one-time code; the code
 * is exchanged through the single BFF for a session of this front, which then sets its own host-only cookies.
 */
export const GET = createSessionHandoffHandler(sessionResume);
