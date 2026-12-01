import type { NextRequest } from 'next/server';
import type { SessionResponse } from '@mairie360/bff-mairie360-openapi/model';
import { readBffSession, sessionAnswer } from '@/lib/session-routes';

const unavailable = (status: number) => Response.json({ id: null }, { status, headers: { 'Cache-Control': 'no-store' } });

/** The caller's id from `GET /me` of the single BFF, so a new task can be assigned to its author.
 * No names, roles or credentials are exposed as task-assignee guesses. */
export async function currentUser(request: NextRequest) {
  const session = await readBffSession(request);
  if (!session.ok) return unavailable(session.status);
  const { body } = session;
  if (!body || typeof body !== 'object' || !('user' in body) || !body.user || typeof body.user !== 'object' ||
    !('groups' in body) || !Array.isArray(body.groups) || !('roles' in body) || !Array.isArray(body.roles)) return unavailable(502);
  const user = body.user as Partial<SessionResponse['user']>;
  if (typeof user.first_name !== 'string' || typeof user.last_name !== 'string' || typeof user.email !== 'string' || typeof user.status !== 'string') return unavailable(502);
  // The ID is optional in the contract. Absent/unsupported IDs keep manual selection.
  const id = typeof user.id === 'number' && Number.isSafeInteger(user.id) && user.id > 0 ? String(user.id)
    : typeof user.id === 'string' && /^[1-9]\d*$/.test(user.id) && Number.isSafeInteger(Number(user.id)) ? user.id : null;
  return sessionAnswer({ id }, session.setCookies);
}
