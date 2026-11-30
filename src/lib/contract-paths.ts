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
