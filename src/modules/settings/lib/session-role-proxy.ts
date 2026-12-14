import type { NextRequest } from 'next/server';
import { normalizeDisplayRole } from '@mairie360/lib-components/shared';
import { readBffSession, sessionAnswer } from '@/lib/session-routes';

const unavailable = (status: number) => Response.json({ message: 'Les informations du profil sont indisponibles.' }, {
  status, headers: { 'Cache-Control': 'no-store' },
});

/** The settings bootstrap omits roles: read them from `GET /me` of the single BFF; never infer one from a name. */
export async function sessionRole(request: NextRequest) {
  const session = await readBffSession(request);
  if (!session.ok) return unavailable(session.status);
  const { body } = session;
  if (typeof body !== 'object' || body === null || !('user' in body) || typeof body.user !== 'object' || body.user === null) return unavailable(502);
  const user = body.user as { role?: unknown; roles?: unknown };
  const roles = typeof user.role === 'string' && user.role.trim() ? [user.role]
    : Array.isArray(user.roles) ? user.roles : 'roles' in body && Array.isArray(body.roles) ? body.roles : [];
  const isAdmin = roles.some(role => {
    const name = typeof role === 'string' ? role : typeof role === 'object' && role !== null && 'name' in role ? role.name : undefined;
    return normalizeDisplayRole(name) === 'Admin';
  });
  return sessionAnswer({ isAdmin }, session.setCookies);
}
