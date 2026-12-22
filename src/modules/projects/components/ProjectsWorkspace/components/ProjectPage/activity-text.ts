import type { ActivityItem } from '@/modules/projects/types/project';

/**
 * MAIR-1089: the sentence of an activity entry (« Alice Martin a commenté », « Marie Durand a changé l’état de
 * « Relevé » »). The history label of Project API (« Statut modifié »…) is shown under it; a comment shows its text.
 * MAIR-1506: the closure and the reopening of the project are about no task, and say everything in their sentence; an
 * entry without a task title still reads as a sentence.
 */
export function describeActivity(item: ActivityItem) {
  const author = item.author?.name ?? 'La plateforme';
  switch (item.kind) {
    case 'comment':
      return { action: `${author} a commenté le projet`, detail: item.message ?? '' };
    case 'task_created':
      return { action: `${author} a créé ${item.taskTitle ? `la tâche « ${item.taskTitle} »` : 'une tâche'}`, detail: '' };
    case 'status_changed':
      return { action: `${author} a changé l’état ${item.taskTitle ? `de « ${item.taskTitle} »` : 'd’une tâche'}`, detail: item.label };
    case 'project_closed':
      return { action: `${author} a clôturé le projet`, detail: '' };
    case 'project_reopened':
      return { action: `${author} a rouvert le projet`, detail: '' };
    default: {
      // Without any task (a kind this front does not know yet), the change is the project's.
      const target = item.taskTitle ? `la tâche « ${item.taskTitle} »` : item.taskId || item.kind === 'task_updated' ? 'une tâche' : 'le projet';
      return { action: `${author} a modifié ${target}`, detail: item.label };
    }
  }
}
