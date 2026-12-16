/**
 * Routes of the section: the catalog inside the shared shell, and the course screen, a focused task outside it.
 * Plain functions without the client directive: the server render of the section (`loadElearningRoute`) builds the
 * course address of a `?play=<id>` link with them, and a server module cannot call a function of a client module.
 */
export const CATALOG_ROUTE = '/e-learning';
export const COURSE_ROUTE = '/e-learning/lecture';
/** The course screen of `courseId`, keeping the filters of the catalogue (`search`) for the way back. */
export function courseHref(courseId: string, search = '') {
  const params = new URLSearchParams(search);
  params.set('play', courseId);
  return `${COURSE_ROUTE}?${params}`;
}
/** The catalogue a course screen goes back to: the same address without the course. */
export function catalogHref(search = '') {
  const params = new URLSearchParams(search);
  params.delete('play');
  const query = params.toString();
  return query ? `${CATALOG_ROUTE}?${query}` : CATALOG_ROUTE;
}
