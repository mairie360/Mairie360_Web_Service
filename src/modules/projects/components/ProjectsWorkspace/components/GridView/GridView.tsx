'use client';

import { ProjectCard } from '../ProjectCard';
import type { Project } from '@/modules/projects/types/project';
import { ProjectsEmptyState as EmptyState } from '../ProjectsEmptyState';

export function GridView({
  projects,
  duplicatingProjectIds = [],
  unverifiedDuplicationSourceIds,
  onProjectOpen,
  onProjectDuplicate,
  onProjectDelete,
  onProjectEdit,
  onProjectStatusChange,
  onResetFilters,
}: {
  projects: Project[];
  duplicatingProjectIds?: string[];
  unverifiedDuplicationSourceIds?: ReadonlySet<string>;
  onProjectOpen: (project: Project) => void;
  onProjectDuplicate: (project: Project) => void;
  onProjectDelete: (project: Project) => void;
  onProjectEdit?: (project: Project) => void;
  onProjectStatusChange?: (project: Project, status: Project['status']) => void | Promise<void>;
  /** Shown in the empty state when a search or a filter hides every project (MAIR-829). */
  onResetFilters?: () => void;
}) {
  if (projects.length === 0) return <EmptyState onReset={onResetFilters} />;

  return (
    // MAIR-1379 (artifact): as many 280 px (or wider) columns as fit, four on a desktop.
    <div data-projects-grid="" className="grid grid-cols-[repeat(auto-fill,minmax(280px,1fr))] gap-4">
      {projects.map((project) => (
        <ProjectCard
          key={project.id}
          project={project}
          variant="grid"
          duplicationPending={duplicatingProjectIds.includes(project.id)}
          duplicationVerificationRequired={unverifiedDuplicationSourceIds?.has(project.id)}
          onOpen={onProjectOpen}
          onDuplicate={onProjectDuplicate}
          onDelete={onProjectDelete}
          onEdit={onProjectEdit}
          onChangeStatus={onProjectStatusChange}
        />
      ))}
    </div>
  );
}
