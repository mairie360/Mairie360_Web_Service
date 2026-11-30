import React from 'react';
import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { createNonce } from '@mairie360/lib-components/shared';
import { readPageUrlState } from '@/lib/page-url-state';
import { projectUrlSchema, searchFromPageParams } from '@/modules/projects/lib/project-page-query';
import { loadInitialProjectsPage } from '@/modules/projects/lib/server-projects-page';
import { communeName } from '@/lib/commune';
import ProjectsClient from './projects-client';
import '@/modules/projects/projects.css';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Projets', description: 'Module de gestion des projets municipaux.' };

export default async function ProjectsPage({ searchParams }: { searchParams?: Promise<Record<string, string | string[] | undefined>> }) {
  const query = readPageUrlState(searchFromPageParams(await searchParams ?? {}), projectUrlSchema);
  const initial = await loadInitialProjectsPage((await cookies()).get('accessToken')?.value, query);
  return <ProjectsClient key={createNonce()} initial={initial} commune={communeName()} />;
}
