import { WorkspaceLoading } from '@/modules/projects/components/ProjectsWorkspace/components/WorkspaceLoading';

/**
 * MAIR-1379 (artifact `projets/liste/chargement`): while the route streams, the page header, the filter bar (disabled)
 * and five Kanban columns of Skeleton cards, the same first paint as the section before its page is read.
 */
export default function LoadingProjects() {
  return <WorkspaceLoading />;
}
