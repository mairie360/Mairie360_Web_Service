import { ElearningModule } from '@/modules/elearning/components/ElearningModule';
import { loadElearningRoute } from '@/modules/elearning/lib/initial-catalog';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Formation en cours', description: 'Lecture d’une formation.' };

type PageProps = { searchParams?: Promise<Record<string, string | string[] | undefined>> };

/** The course screen: a focused task, rendered by the root layout without the shell of the front. */
export default async function CoursePage(props: PageProps) {
  const route = await loadElearningRoute(await props?.searchParams);
  return <ElearningModule focus key={route.key} initialState={route.initialState} initialSearch={route.initialSearch} commune={route.commune} />;
}
