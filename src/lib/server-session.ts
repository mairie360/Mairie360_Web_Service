import 'server-only';
import { createServerBffClient } from './server-bff';
import { frameUser, type FrameUser } from './frame-user';

/** What the shared shell knows of the session: the account, and the modules its role opens (MAIR-916). */
export interface FrameSession {
  user?: FrameUser;
  modules?: string[];
}

/** Module ids of the session: a list of strings, or `undefined` when the session names none (every entry stays). */
export function sessionModules(modules: unknown): string[] | undefined {
  return Array.isArray(modules) ? modules.filter((module): module is string => typeof module === 'string') : undefined;
}

/** The session of the shared shell, read once per document from `GET /me`; empty when unavailable. */
export async function loadFrameSession(): Promise<FrameSession> {
  try {
    const bffMairie360 = await createServerBffClient();
    if (!bffMairie360) return {};
    const { data } = await bffMairie360.getMe();
    const user = frameUser(data?.user);
    const modules = sessionModules(data?.modules);
    return { ...(user ? { user } : {}), ...(modules ? { modules } : {}) };
  } catch {
    return {};
  }
}
