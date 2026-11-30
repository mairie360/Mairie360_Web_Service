'use client';

import React from 'react';
import { ProjectsWorkspace, useProjectsController } from '@/modules/projects/components/ProjectsWorkspace';
import type { InitialProjectsPage } from '@/modules/projects/lib/project-page-receipt';

export default function ProjectsClient({ initial, commune }: { initial?: InitialProjectsPage; commune?: string }) {
  const controller = useProjectsController({ initial });
  return <ProjectsWorkspace {...controller} commune={commune} />;
}
