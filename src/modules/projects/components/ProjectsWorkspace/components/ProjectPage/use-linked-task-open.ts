import React from 'react';
import type { ProjectTask } from '@/modules/projects/types/project';

/**
 * MAIR-1402 (F19, F52): a link `?project=…&task=…` opens the page of that task, once per linked task, as soon as it
 * is among the project's tasks (the controller already refused a task the project does not hold). Leaving the task
 * page does not reopen it.
 */
export function useLinkedTaskOpen(linkedTaskId: string | null | undefined, tasks: ProjectTask[], open: (taskId: string) => void, archivedTask?: ProjectTask | null) {
  const openedRef = React.useRef<string | null>(null);
  React.useEffect(() => {
    if (!linkedTaskId || openedRef.current === linkedTaskId) return;
    if (!tasks.some((task) => task.id === linkedTaskId) && archivedTask?.id !== linkedTaskId) return;
    openedRef.current = linkedTaskId;
    open(linkedTaskId);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `open` only sets state
  }, [linkedTaskId, tasks, archivedTask]);
}
