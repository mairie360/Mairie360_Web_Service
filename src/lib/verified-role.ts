import { verifySessionJwt } from '@mairie360/lib-components/guard';
import { normalizeDisplayRole, type DisplayRole } from '@mairie360/lib-components/shared';

/**
 * The role the shell shows (navigation entries, Administration), read only from a session JWT whose signature, issuer,
 * audience and expiry check out against `JWT_PUBLIC_KEY`. A forged or expired cookie, or a missing key, is a guest.
 * The BFF still authorizes every piece of data.
 */
export async function verifiedDisplayRole(token: string | undefined): Promise<DisplayRole> {
  const claims = await verifySessionJwt(token, process.env.JWT_PUBLIC_KEY);
  return (claims && normalizeDisplayRole(claims.role)) ?? 'Guest';
}
