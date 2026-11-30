import { createNonce } from '@mairie360/lib-components/shared';
import { communeName } from '@/lib/commune';
import { loadProjectsRoute } from '@/modules/projects/lib/server-projects-page';
import ProjectsClient from './projects-client';
import '@/modules/projects/projects.css';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Projets', description: 'Module de gestion des projets municipaux.' };

type PageProps = { searchParams?: Promise<Record<string, string | string[] | undefined>> };

export default async function ProjectsPage({ searchParams }: PageProps) {
  const initial = await loadProjectsRoute(await searchParams);
  // Each document render owns a fresh client lifetime of the section.
  return (
    <ProjectsClient
      key={createNonce()}
      initial={initial}
      commune={communeName()}
    />
  );
}
