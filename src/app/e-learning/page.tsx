import { redirect } from 'next/navigation';
import { ElearningModule } from '@/modules/elearning/components/ElearningModule';
import { loadElearningRoute } from '@/modules/elearning/lib/initial-catalog';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'E-learning', description: 'Formations des agents de la mairie.' };

type PageProps = { searchParams?: Promise<Record<string, string | string[] | undefined>> };

export default async function ElearningPage(props: PageProps) {
  const route = await loadElearningRoute(await props?.searchParams);
  // A link naming a course to play opens the course screen, which has its own route.
  if (route.courseHref) redirect(route.courseHref);
  return <ElearningModule key={route.key} initialState={route.initialState} initialSearch={route.initialSearch} commune={route.commune} />;
}
