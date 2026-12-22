'use client';

import { CalendarSidebar } from './components/CalendarSidebar';
import { parseDateInput } from '@/modules/calendar/page/date-utils';
import { useInstanceToday } from '@/lib/use-instance-today';
import { Button, Card, ErrorAlert, RetryButton, ToastProvider } from "@mairie360/lib-components/primitives";
import { useFrameSlot } from "@/components/AppFrame";
import { navigateToLogin } from '@/modules/calendar/lib/logout';
import { prepareUpcomingScrollRegion } from './upcoming-scroll-region';
import { useCalendarTodayMarker } from './use-calendar-today-marker';
import { useCalendarToasts } from './use-calendar-toasts';
import { useShellSession } from './use-shell-session';
import { CalendarHeader } from './components/CalendarHeader';
import { CalendarLoadingStatus } from './components/CalendarLoadingStatus';
import { CalendarModals } from './components/CalendarModals';
import { CalendarViews } from './components/CalendarViews';
import { useCalendarPage } from '@/modules/calendar/page/use-calendar-page';

import type { InitialCalendarPage } from '@/modules/calendar/lib/calendar-bootstrap-receipt';

/** Id of the period heading, which names the calendar card. */
const PERIOD_TITLE_ID = 'calendar-period-title';

/** The calendar page: header, status bar, the grid of the current view, the side panels and the dialogs. */
export default function CalendarClient({ initial, commune }: { initial?: InitialCalendarPage; commune?: string }) {
  return (
    <ToastProvider regionLabel="Notifications du calendrier" placement="bottom-end">
      <CalendarScreen initial={initial} commune={commune} />
    </ToastProvider>
  );
}

function CalendarScreen({ initial, commune }: { initial?: InitialCalendarPage; commune?: string }) {
  const calendar = useCalendarPage(initial);
  useCalendarToasts(calendar);
  // MAIR-911: one state for the three panels — skeletons during the first read and an explicit refresh,
  // the unavailable states after a failed read; write errors stay in the dialogs and the toasts.
  // Before the browser takes over, a refused server read is shown at once (no endless skeleton).
  const state = !calendar.ready
    ? (calendar.readError ? 'unavailable' : 'loading')
    : calendar.panelsLoading ? 'loading' : calendar.readError ? 'unavailable' : 'default';
  // MAIR-1471: which events come next and « Aujourd’hui » / « Demain » depend on the clock, and the server's is not the
  // browser's: « À venir » keeps its skeleton during the server render and the hydration, then lists the events.
  const today = useInstanceToday();
  const upcomingState = state !== 'default' ? state : today === null ? 'loading' : calendar.upcomingState;
  // The grid only exists in the default state: the today marker attaches again when it comes back.
  const gridRef = useCalendarTodayMarker(calendar.view, state === 'default' && !calendar.noMatchingEvents ? calendar.currentDate.getTime() : -1);

  const shell = useShellSession(calendar.currentUser);
  // The shared shell shows this account, signs out through the section and drives the calendar's own search from
  // its header field: the events are dimmed on every keystroke while the header lists the global results, and
  // « Rechercher « q » dans Calendrier » keeps that filter.
  useFrameSlot({
    user: { name: shell.user.name || undefined, role: shell.user.role || undefined },
    commune,
    onLogout: shell.logout,
    search: { scopeLabel: "Calendrier", value: calendar.searchQuery, onChange: calendar.setSearchQuery },
  });

  return (
    <>
      {/* The module area of the shared shell has no padding: the page gives the artifact's 20 × 24 px, 32 px at the
          bottom (`.cal-slot`, MAIR-1380), 16 px on a phone. */}
      <div className="calendar-page p-4 sm:px-6 sm:pb-8 sm:pt-5">
      {shell.logoutError && <div className="mb-4">
        <ErrorAlert title={shell.logoutError} onDismiss={shell.dismissLogoutError} />
        <div className="mt-3 flex flex-wrap gap-3">
          <RetryButton variant="outline" tone="neutral" onClick={() => void shell.logout()} />
          <Button variant="outline" tone="neutral" label="Retour à la connexion" onClick={() => navigateToLogin({ explicit: true })} />
        </div>
      </div>}
      <CalendarHeader onCreate={calendar.ready ? () => calendar.openCreateModal() : undefined}
        onRefresh={calendar.ready ? () => void calendar.refreshData() : undefined} loading={calendar.loading} />
      {/* RGAA 7.5: mounted with the page, only its text follows the panels' loading state. */}
      <CalendarLoadingStatus state={state} />
      <div className="calendar-board mt-5 grid items-start gap-5" ref={prepareUpcomingScrollRegion}>
        {/* The card is named by the period heading of its one-line toolbar (« Calendrier » before the browser initialisation).
            Artifact `.panel` (MAIR-1380): 12 px radius, 16 px padding, the toolbar as its head. */}
        <Card className="calendar-panel min-h-[620px] overflow-hidden p-4 !rounded-[12px]"
          aria-labelledby={calendar.ready ? PERIOD_TITLE_ID : undefined} aria-label={calendar.ready ? undefined : 'Calendrier'}
          aria-busy={state === 'loading' || undefined}>
          <CalendarViews calendar={calendar} gridRef={gridRef} state={state} titleId={PERIOD_TITLE_ID} />
        </Card>
        <CalendarSidebar className="calendar-sidebar" state={state} onRetry={() => void calendar.refreshData()} upcoming={calendar.upcoming} upcomingState={upcomingState} upcomingFiltered={calendar.activeFilterCount > 0} categories={calendar.categories} today={today === null ? undefined : parseDateInput(today)} stats={calendar.stats} onEventClick={calendar.handleEventClick} />
      </div>
      </div>
      <CalendarModals calendar={calendar} />
    </>
  );
}
