import { urlPage, type UrlSchema } from '@/lib/page-url-state';

/** The last page `GET /projects-tasks` accepts. */
const LAST_PAGE = 100_000;

/** The page of the list lives in the address: coming back from a task opens the same page. */
export const myTasksUrlSchema: UrlSchema = {
  page: { ...urlPage, accept: (value) => urlPage.accept(value) && Number(value) <= LAST_PAGE },
};

/** The link that opens a task in its project (`/projets?project=…&task=…`). */
export function taskHref({ projectId, id }: { projectId: string; id: string }): string {
  return `/projets?${new URLSearchParams({ project: projectId, task: id })}`;
}
