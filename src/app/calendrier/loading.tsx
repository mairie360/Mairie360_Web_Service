import { Card, Skeleton } from "@mairie360/lib-components/primitives";
import { CalendarHeader } from "@/modules/calendar/components/CalendarPage/components/CalendarHeader";
import { CalendarLoadingSkeleton } from "@/modules/calendar/components/CalendarPage/components/CalendarLoadingSkeleton";
import { CalendarSidebar } from "@/modules/calendar/components/CalendarPage/components/CalendarSidebar";
import '@/modules/calendar/calendar.css';

/** Nothing is read yet: the panels only draw their skeletons. */
const NO_STATS = { month: '', total: 0, items: [] };

/**
 * Loading boundary of the route. MAIR-1380 (artifact frame `calendrier/mois/chargement`): the page keeps its title and
 * its buttons (« Créer » only appears once the data is ready, MAIR-884), the month grid is drawn in skeleton and the
 * two side panels show their own skeletons, like the client page that follows it. The load is announced once.
 */
export default function LoadingCalendar() {
  return (
    <section aria-busy="true" aria-label="Chargement du calendrier" className="calendar-page p-4 sm:px-6 sm:pb-8 sm:pt-5">
      <p role="status" aria-live="polite" className="sr-only">Chargement du calendrier…</p>
      <CalendarHeader />
      <div className="calendar-board mt-5 grid items-start gap-5">
        <Card className="calendar-panel min-h-[620px] overflow-hidden p-4" style={{ borderRadius: 12 }} aria-label="Calendrier">
          <div aria-hidden="true" className="calendar-panel-head -mx-4 -mt-4 mb-4 flex items-center gap-3 border-b border-[var(--mairie-border)] px-4 py-3.5">
            <Skeleton className="!h-8 !w-40" />
          </div>
          <CalendarLoadingSkeleton variant="month" padding="0" />
        </Card>
        <CalendarSidebar className="calendar-sidebar" state="loading" upcoming={[]} stats={NO_STATS} />
      </div>
    </section>
  );
}
