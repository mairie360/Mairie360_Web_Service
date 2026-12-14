/** The account of the shared header: « Prénom Nom · Rôle » in the user menu, no empty role label. */
export interface FrameUser {
  first_name: string;
  last_name?: string;
  name?: string;
  role?: string;
}

const text = (value: unknown) => (typeof value === 'string' ? value.trim() : '');

/** Builds the header account from a first name, a last name and a role; `undefined` without a first name. */
export function frameUser(source: { first_name?: unknown; last_name?: unknown; role?: unknown } | null | undefined): FrameUser | undefined {
  const first = text(source?.first_name);
  if (!first) return undefined;
  const last = text(source?.last_name);
  const role = text(source?.role);
  return { first_name: first, ...(last ? { last_name: last, name: `${first} ${last}` } : {}), ...(role ? { role } : {}) };
}
