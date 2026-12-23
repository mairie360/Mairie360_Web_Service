import type { TaskAssignee } from '@mairie360/bff-mairie360-openapi/model';

/**
 * MAIR-1513: a task with the agent it is assigned to, `null` when it is assigned to nobody. Always sent since BFF
 * 2.0.0-dev.56, absent from an older one: an instance can be ahead of its BFF, and « absent » is not « nobody ».
 */
export type WithAssignee<Task> = Omit<Task, 'assignee'> & { assignee?: TaskAssignee | null };
