'use client';

import { Skeleton } from '@mairie360/lib-components/primitives';
import { PROJECT_COLUMN_ORDER } from '../../project-card-meta';
import { PAGE_SUBTITLE } from '../../page-text';
import { DEFAULT_PROJECT_VIEWS, ProjectFiltersBar } from '../ProjectFiltersBar';
import { WorkspaceHeader } from '../WorkspaceHeader';

const noop = () => {};

/**
 * First paint, before the projects page is read (MAIR-828). MAIR-1379 (artifact): the page header and the filter bar as
 * they will be, their controls disabled, then one column of Skeleton cards per Kanban status (two, one under
 * « Terminé »). The read is announced by a visually hidden status.
 */
export const WorkspaceLoading = () => (
  <section className="projects-initial-loading w-full p-6" aria-busy="true">
    <WorkspaceHeader title="Projets" subtitle={PAGE_SUBTITLE} />
    <ProjectFiltersBar
      disabled
      search=""
      status="all"
      priority="all"
      dueRange=""
      statusOptions={[]}
      priorityOptions={[]}
      viewMode="kanban"
      views={[...DEFAULT_PROJECT_VIEWS]}
      onSearchChange={noop}
      onStatusChange={noop}
      onPriorityChange={noop}
      onDueRangeChange={noop}
      onViewModeChange={noop}
    />
    <p role="status" className="sr-only">Chargement du tableau des projets...</p>
    <div data-projects-loading-columns="" className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-5">
      {PROJECT_COLUMN_ORDER.map((column) => (
        <div key={column} className="flex flex-col gap-3">
          <Skeleton className="h-6 w-32" />
          <Skeleton.Card />
          {column !== 'done' && <Skeleton.Card />}
        </div>
      ))}
    </div>
  </section>
);
