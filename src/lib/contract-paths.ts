const isParameter = (segment: string) => /^\{[^}]+\}$/.test(segment);

/** `0` for a literal segment, `1` for a parameter: a lower rank is a more specific template. */
const rank = (template: string) => template.split('/').filter(Boolean).map((segment) => (isParameter(segment) ? '1' : '0')).join('');

/**
 * The contract paths with the most specific template first. The proxy takes the first template a request
 * matches: in the contract of the single BFF `/projects/{projectId}` is declared before
 * `/projects/bulk-delete`, so without this order a `POST /projects/bulk-delete` would be answered 405 from
 * the methods of `/projects/{projectId}`. Templates of equal specificity keep the order of the contract.
 */
export function bySpecificity<T>(paths: Record<string, T>): Record<string, T> {
  return Object.fromEntries(
    Object.entries(paths)
      .map(([template, operations]) => ({ template, operations, rank: rank(template) }))
      .sort((left, right) => (left.rank < right.rank ? -1 : left.rank > right.rank ? 1 : 0))
      .map(({ template, operations }) => [template, operations]),
  );
}

/**
 * Root of the contract operations the browser must never reach: the session renewal and end (`POST /auth/refresh`,
 * `POST /auth/logout`) take the HttpOnly refresh token, so only this front's server calls them, through the lib
 * handlers of `/api/auth/refresh` and `/api/auth/logout`.
 */
export const SERVER_ONLY_ROOT = 'auth';

/** The contract paths without the server-only operations: what the catch-all proxy may forward. */
export function browserPaths<T>(paths: Record<string, T>): Record<string, T> {
  return Object.fromEntries(Object.entries(paths).filter(([template]) => segments(template)[0] !== SERVER_ONLY_ROOT));
}

const segments = (template: string) => template.split('/').filter(Boolean);
