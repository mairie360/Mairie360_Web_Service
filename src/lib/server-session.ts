import 'server-only';
import { createServerBffClient } from './server-bff';
import { frameUser, type FrameUser } from './frame-user';

/** The account shown by the shared shell, read once per document from `GET /me`; `undefined` when unavailable. */
export async function loadFrameUser(): Promise<FrameUser | undefined> {
  try {
    const bffMairie360 = await createServerBffClient();
    if (!bffMairie360) return undefined;
    const { data } = await bffMairie360.getMe();
    return frameUser(data?.user);
  } catch {
    return undefined;
  }
}
