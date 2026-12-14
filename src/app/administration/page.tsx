import { redirect } from 'next/navigation';
import AdministrationPage from '@/modules/administration/components/AdministrationPage';
import { loadAdministrationRoute } from '@/modules/administration/lib/initial-administration';
import '@/modules/administration/administration.css';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Administration', description: 'Utilisateurs, rôles, groupes et sessions de la mairie.' };

type PageProps = { searchParams?: Promise<Record<string, string | string[] | undefined>> };

export default async function AdministrationRoute(props: PageProps) {
  const route = await loadAdministrationRoute(await props?.searchParams);
  // The administration is for administrators: any other confirmed account goes back to the dashboard.
  if (route.refused) redirect('/');
  return <AdministrationPage key={route.key} initialState={route.initialState} initialSearch={route.initialSearch} commune={route.commune} />;
}
