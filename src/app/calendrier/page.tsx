import { createNonce } from '@mairie360/lib-components/shared';
import { communeName } from '@/lib/commune';
import CalendarClient from '@/modules/calendar/components/CalendarPage';
import { loadCalendarRoute } from '@/modules/calendar/lib/server-calendar-page';
import '@/modules/calendar/calendar.css';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Calendrier', description: 'Calendrier partagé de la mairie.' };

type PageProps = { searchParams?: Promise<Record<string, string | string[] | undefined>> };

export default async function CalendarPage({ searchParams }: PageProps) {
  const initial = await loadCalendarRoute(await searchParams);
  // Each document render owns a fresh client lifetime of the section.
  return (
    <CalendarClient
      key={createNonce()}
      initial={initial}
      commune={communeName()}
    />
  );
}
