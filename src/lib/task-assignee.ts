/**
 * MAIR-1513: the agent a task is assigned to, as the BFF sends it (schema `TaskAssignee`). Written here until the
 * contract package that declares it is pinned, then taken from `@mairie360/bff-mairie360-openapi/model`.
 */
export interface TaskAssignee {
  /** Public id of the agent, « user-42 ». */
  id: string;
  name: string;
}

/** A task with its assignee: `null` when it is assigned to nobody, absent from a BFF older than MAIR-1513 (deployed first or not). */
export type WithAssignee<Task> = Omit<Task, 'assignee'> & { assignee?: TaskAssignee | null };
