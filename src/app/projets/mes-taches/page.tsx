import { MyTasks } from '@/modules/projects/components/MyTasks';
import { searchFromPageParams } from '@/modules/projects/lib/project-page-query';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Mes tâches', description: 'Tâches en attente de l’agent, tous projets confondus.' };

type PageProps = { searchParams?: Promise<Record<string, string | string[] | undefined>> };

/** MAIR-1506 (F19): « Voir les tâches » of the dashboard. The browser reads the tasks; the server only hands the page of the address. */
export default async function MyTasksPage({ searchParams }: PageProps) {
  return <MyTasks initialSearch={searchFromPageParams((await searchParams) ?? {})} />;
}
