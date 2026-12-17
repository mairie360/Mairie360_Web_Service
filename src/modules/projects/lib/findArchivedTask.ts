import { getArchivedTasks } from './bffProjectClient';
import type { ProjectTask } from '../types/project';

const PAGE_SIZE = 100;
/** A project with more completed tasks than this is not searched further (the section lists them by page). */
const MAX_PAGES = 10;

/**
 * MAIR-1404: a link `?project=…&task=…` may name a completed task, which Project API archives and the project detail
 * no longer lists. The BFF has no read of one task, so the archived pages are read until it shows up; `null` when the
 * project holds no such completed task.
 */
export async function findArchivedTask(projectId: string, taskId: string, signal?: AbortSignal): Promise<ProjectTask | null> {
  for (let page = 1; page <= MAX_PAGES; page += 1) {
    // Sequential on purpose: the search stops at the page that holds the task.
    const result = await getArchivedTasks(projectId, { page, limit: PAGE_SIZE }, signal); // eslint-disable-line no-await-in-loop
    const found = result.tasks.find((task) => task.id === taskId);
    if (found) return found;
    if (!result.pagination.hasNextPage) return null;
  }
  return null;
}
