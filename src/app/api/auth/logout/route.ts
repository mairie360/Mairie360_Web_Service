import { createSessionLogoutProxy } from '@mairie360/lib-components/next';
import { sessionPeer } from '@/lib/session-peer';

/** Explicit sign-out of a section uses the same Login owner as session renewal. */
export const POST = createSessionLogoutProxy(sessionPeer);
