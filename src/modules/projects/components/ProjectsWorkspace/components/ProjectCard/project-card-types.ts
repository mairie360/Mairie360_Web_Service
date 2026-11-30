import type { Project } from '@/modules/projects/types/project';

export type ProjectCardVariant = 'kanban' | 'grid';

export type ProjectCardProps = {
  project: Project;
  variant?: ProjectCardVariant;
  duplicationPending?: boolean;
  duplicationVerificationRequired?: boolean;
  onOpen?: (project: Project) => void;
  onDuplicate?: (project: Project) => void;
  onDelete?: (project: Project) => void;
  /** MAIR-1134: « Modifier » of the card menu. */
  onEdit?: (project: Project) => void;
  /** « Changer le statut » of the card menu (MAIR-829). */
  onChangeStatus?: (project: Project, status: Project['status']) => void | Promise<void>;
};
