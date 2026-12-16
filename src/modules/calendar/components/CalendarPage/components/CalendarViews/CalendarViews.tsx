"use client";
import type { Ref } from "react";
import { DataState } from "@mairie360/lib-components/primitives";

import { CalendarLoadingSkeleton } from '../CalendarLoadingSkeleton';
import { CalendarFilters } from './components/CalendarFilters';
import { CalendarLegend } from './components/CalendarLegend';
import { CalendarToolbar } from './components/CalendarToolbar';
import { DaySchedule } from './components/DaySchedule';
import { MonthGrid } from './components/MonthGrid';
import { NoMatchingEvents } from './components/NoMatchingEvents';
import { WeekGrid } from './components/WeekGrid';
import type { useCalendarPage } from '@/modules/calendar/page/use-calendar-page';
import type { CalendarPanelState } from '../../calendar-types';

type Calendar = ReturnType<typeof useCalendarPage>;

type CalendarViewsProps = { calendar: Calendar; gridRef: Ref<HTMLDivElement>; state?: CalendarPanelState; titleId?: string };

/**
 * Toolbar and the month, week or day grid of the current view. MAIR-911: the toolbar stays while the
 * period loads (skeleton) or cannot be read (unavailable state with « Réessayer »). MAIR-1380 (artifact): the toolbar
 * is the head of the card, above a 1 px rule; the filters only come with the grid.
 */
export const CalendarViews = ({ calendar, gridRef, state = "default", titleId }: CalendarViewsProps) => {
  // Filters hide the events that do not match; when none of the period is left, the empty state replaces the grid.
  const noMatch = state === "default" && Boolean(calendar.noMatchingEvents);
  return (
  <>
    {/* Before the browser initialisation the period would be the server's date: no toolbar yet. */}
    {calendar.ready && <CalendarToolbar className="calendar-panel-head -mx-4 -mt-4 mb-4 border-b border-[var(--mairie-border)] px-4 py-3.5"
      title={calendar.periodTitle} titleId={titleId} view={calendar.view} onPrevious={calendar.handlePrevious} onNext={calendar.handleNext} onToday={calendar.handleToday} onViewChange={calendar.setView} />}
    {calendar.ready && calendar.filters && state === "default" && (
      <CalendarFilters filters={calendar.filters} categories={calendar.categories} services={calendar.services}
        activeCount={calendar.activeFilterCount} shownCount={calendar.filterCounts.shown} totalCount={calendar.filterCounts.total}
        onChange={calendar.setFilters} onClear={calendar.clearFilters} />
    )}
    {/* Decorative skeleton, the load is announced by the page's permanent status region. */}
    {state === "loading" && <CalendarLoadingSkeleton variant="month" padding="none" />}
    {state === "unavailable" && (
      <DataState className="calendar-unavailable py-10" state="unavailable" title="Le calendrier est temporairement indisponible."
        description={<span role="alert">Le service ne répond pas. Vos événements restent enregistrés.</span>} onRetry={() => void calendar.refreshData()} />
    )}
    {noMatch && <NoMatchingEvents className="mt-3.5" onClear={calendar.clearFilters} />}
    {state === "default" && !noMatch && <div className="calendar-grid-viewport mt-3.5" ref={gridRef}>
      {calendar.view === "month" && <MonthGrid className="calendar-month-grid" currentDate={calendar.currentDate} selectedDate={calendar.selectedDate} events={calendar.displayedEvents} onSelectDate={(date) => calendar.handleSelectSlot(date, "09:00")} onEventClick={calendar.handleEventClick} onShowDay={calendar.handleShowDay} />}
      {calendar.view === "week" && <WeekGrid className="calendar-week-grid" currentDate={calendar.currentDate} selectedDate={calendar.selectedDate} events={calendar.displayedEvents} onSelectDate={calendar.handleSelectDate} onSelectSlot={calendar.handleSelectSlot} onEventClick={calendar.handleEventClick} onShowDay={calendar.handleShowDay} />}
      {calendar.view === "day" && <DaySchedule currentDate={calendar.selectedDate} events={calendar.displayedEvents} onSelectSlot={calendar.handleSelectSlot} onEventClick={calendar.handleEventClick} />}
    </div>}
    {/* MAIR-1121: the colours of the grid, under it. */}
    {state === "default" && !noMatch && <CalendarLegend className="mt-3.5" />}
  </>
  );
};
